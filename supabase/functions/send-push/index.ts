import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const appId = Deno.env.get("ONESIGNAL_APP_ID") ?? "";
    const restKey = Deno.env.get("ONESIGNAL_REST_API_KEY") ?? "";
    const missingSecrets = [
      !url ? "SUPABASE_URL" : "",
      !anon ? "SUPABASE_ANON_KEY" : "",
      !appId ? "ONESIGNAL_APP_ID" : "",
      !restKey ? "ONESIGNAL_REST_API_KEY" : "",
    ].filter(Boolean);
    if (missingSecrets.length) {
      console.error("send-push missing server configuration:", missingSecrets.join(", "));
      return json({ error: "Push provider secrets are not configured.", missing_secrets: missingSecrets }, 503);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Authentication required" }, 401);

    const supabase = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Invalid session" }, 401);

    let input: Record<string, unknown>;
    try { input = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

    const recipientId = String(input.recipient_id ?? "");
    const eventType = String(input.event_type ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(recipientId) || recipientId === user.id ||
        !["message", "incoming_call"].includes(eventType)) {
      return json({ error: "Invalid recipient or event" }, 400);
    }

    const messageId = String(input.message_id ?? "");
    const callId = String(input.call_id ?? "");
    if (eventType === "message") {
      if (!/^[0-9a-f-]{36}$/i.test(messageId)) return json({ error: "Message id required" }, 400);
      const { data: message, error: messageError } = await supabase.from("bc2_messages")
        .select("id,conversation_id,sender_id").eq("id", messageId).eq("sender_id", user.id).maybeSingle();
      if (messageError || !message) return json({ error: "No matching sent message" }, 403);
      const { data: membership, error: memberError } = await supabase.from("bc2_conversation_members")
        .select("user_id").eq("conversation_id", message.conversation_id).eq("user_id", recipientId).maybeSingle();
      if (memberError || !membership) return json({ error: "Recipient is not in this conversation" }, 403);
    } else {
      if (!/^[0-9a-f-]{36}$/i.test(callId)) return json({ error: "Call id required" }, 400);
      const { data: call, error: callError } = await supabase.from("bc_call_sessions")
        .select("id,conversation_id,initiated_by").eq("id", callId).eq("initiated_by", user.id).maybeSingle();
      if (callError || !call) return json({ error: "No matching call session found" }, 403);
      const { data: membership, error: memberError } = await supabase.from("bc_conversation_members")
        .select("user_id").eq("conversation_id", call.conversation_id).eq("user_id", recipientId).maybeSingle();
      if (memberError || !membership) return json({ error: "Recipient is not in this conversation" }, 403);
    }

    const senderName = String(input.sender_name ?? user.user_metadata?.full_name ?? "Bilal Connect").slice(0, 80);
    const isCall = eventType === "incoming_call";
    const title = isCall ? (input.is_video === true ? "Incoming video call" : "Incoming voice call") : senderName;
    const body = isCall ? `${senderName} is calling you` : String(input.body ?? "You have a new message").slice(0, 180);
    const payload = {
      app_id: appId,
      target_channel: "push",
      include_aliases: { external_id: [recipientId] },
      headings: { en: title },
      contents: { en: body },
      data: { type: eventType, sender_id: user.id, recipient_id: recipientId, is_video: input.is_video === true },
      priority: 10,
      ttl: isCall ? 45 : 86400,
      existing_android_channel_id: isCall ? "bc_incoming_calls" : "bc_messages",
      android_visibility: 1,
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response: Response;
    try {
      response = await fetch("https://api.onesignal.com/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Key ${restKey}` },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown network error";
      console.error("send-push OneSignal request failed:", message);
      return json({ ok: false, error: "Could not reach OneSignal.", detail: message }, 502);
    } finally {
      clearTimeout(timeout);
    }

    const raw = await response.text();
    let result: unknown;
    try { result = raw ? JSON.parse(raw) : {}; }
    catch { result = { response_text: raw.slice(0, 1000) }; }

    if (!response.ok) {
      console.error("send-push OneSignal rejected request:", response.status, JSON.stringify(result).slice(0, 1000));
      return json({ ok: false, provider_status: response.status, provider_error: result }, 502);
    }
    return json({ ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown function error";
    console.error("send-push unexpected failure:", message);
    return json({ error: "Push function failed safely.", detail: message }, 500);
  }
});