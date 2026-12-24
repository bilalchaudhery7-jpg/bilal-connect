'use strict';
/* Bilal Connect feature pack: group creation, per-user chat controls and WebRTC calls.
   Media uses WebRTC DTLS-SRTP. A production TURN relay must be configured for reliable calls
   across restrictive mobile/carrier networks. */
(() => {
  const db = () => window.db;
  let me = null, call = null, pc = null, localStream = null, signalChannel = null, seenSignals = new Set(), pendingIceCandidates = [];
  const $ = id => document.getElementById(id);
  const mediaMime = file => {
    const supplied = String(file?.type || '').toLowerCase();
    if (supplied && supplied !== 'application/octet-stream') return supplied;
    const ext = String(file?.name || '').toLowerCase().split('.').pop();
    return ({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',avif:'image/avif',heic:'image/heic',heif:'image/heif',mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime',ogv:'video/ogg','3gp':'video/3gpp',mkv:'video/x-matroska',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',opus:'audio/ogg',wav:'audio/wav',pdf:'application/pdf',txt:'text/plain'})[ext] || supplied || 'application/octet-stream';
  };

  const toast = message => {
    const node = $('toast');
    if (node) { node.textContent = message; node.classList.add('show'); setTimeout(() => node.classList.remove('show'), 3000); }
    else console.info('[BC]', message);
  };
  const currentConversation = () => window.BC_ACTIVE_CONVERSATION || null;
  const getUser = async () => {
    const { data } = await db().auth.getUser();
    me = data?.user || null;
    return me;
  };
  const sendSignal = async (type, payload, recipientId, callId = call?.id) => {
    if (!me || !callId || !recipientId) return;
    const { error } = await db().from('bc_call_signals').insert({
      call_id: callId, sender_id: me.id, recipient_id: recipientId, signal_type: type, payload: payload || {}
    });
    if (error) throw error;
  };
  let closingCallIds = new Set();
  let callRingTimer = null;
  let callDisconnectTimer = null;
  const clearCallTimers = () => { if(callRingTimer){clearTimeout(callRingTimer);callRingTimer=null;} if(callDisconnectTimer){clearTimeout(callDisconnectTimer);callDisconnectTimer=null;} };
  const closeCall = async (notifyPeer = true) => {
    const ending = call;
    if (!ending || !ending.id || closingCallIds.has(ending.id)) {
      if (!ending) {
        if (pc) { try { pc.close(); } catch (_) {} }
        if (localStream) localStream.getTracks().forEach(track => { try { track.stop(); } catch (_) {} });
        pc = null; localStream = null; pendingIceCandidates = [];
        $('bc-call-panel')?.classList.add('hidden');
      }
      return;
    }
    const endingId = ending.id;
    clearCallTimers();
    closingCallIds.add(endingId);
    const peerId = ending.peerId;
    const activePc = pc;
    const activeStream = localStream;
    // Clear local state first so late ICE/answer events cannot revive this call.
    call = null; pc = null; localStream = null; pendingIceCandidates = [];
    try { activePc?.close(); } catch (error) { console.warn('[BC call peer cleanup]', error); }
    try { activeStream?.getTracks().forEach(track => track.stop()); } catch (error) { console.warn('[BC call media cleanup]', error); }
    const panel = $('bc-call-panel');
    if (panel) {
      panel.classList.add('hidden');
      panel.querySelectorAll('video,audio').forEach(media => { try { media.pause(); media.srcObject = null; } catch (_) {} });
    }
    // Attempt hangup and session update independently; one failure must not
    // prevent local cleanup or the other notification attempt.
    if (notifyPeer && peerId && me) {
      try { await sendSignal('hangup', {}, peerId, endingId); }
      catch (error) { console.warn('[BC call hangup signal]', error); }
    }
    try {
      const { error } = await db().from('bc_call_sessions')
        .update({ status: 'ended', ended_at: new Date().toISOString() })
        .eq('id', endingId);
      if (error) console.warn('[BC call session end]', error.message);
    } catch (error) { console.warn('[BC call session end]', error); }
    setTimeout(() => closingCallIds.delete(endingId), 30000);
  };
  const addIce = async candidate => {
    if (!call?.peerId || !call?.id) return;
    await sendSignal('ice', candidate.toJSON ? candidate.toJSON() : candidate, call.peerId);
  };
  const createPeer = async peerId => {
    pc = new RTCPeerConnection({ iceServers: (Array.isArray(window.BC_ICE_SERVERS) && window.BC_ICE_SERVERS.length ? window.BC_ICE_SERVERS : [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]) });
    pc.onicecandidate = event => { if (event.candidate) void addIce(event.candidate).catch(e => toast(e.message)); };
    pc.ontrack = event => {
      let media = call?.type === 'video' ? $('bc-remote-video') : $('bc-remote-audio');
      if (!media) {
        media = document.createElement(call?.type === 'video' ? 'video' : 'audio');
        media.id = call?.type === 'video' ? 'bc-remote-video' : 'bc-remote-audio';
        media.autoplay = true; media.playsInline = true;
        if (call?.type === 'video') media.className = 'bc-call-remote-video';
        $('bc-call-panel').appendChild(media);
      }
      media.srcObject = event.streams[0];
      media.muted = false; media.volume = 1; media.autoplay = true; media.playsInline = true;
      void media.play().catch(() => toast('Call connected. Tap the call screen once to enable sound.'));
      const panel=$('bc-call-panel');
      if(panel&&!panel.dataset.audioUnlockBound){
        panel.dataset.audioUnlockBound='1';
        panel.addEventListener('click',()=>{
          const remote=panel.querySelector('#bc-remote-video,#bc-remote-audio');
          if(remote){remote.muted=false;remote.volume=1;void remote.play().catch(e=>toast('Audio playback: '+e.message));}
        });
      }
    };
    const activePeer = pc;
    pc.onconnectionstatechange = () => {
      if (pc !== activePeer || !call) return;
      const status = $('bc-call-state');
      if (status) status.textContent = 'Call: ' + activePeer.connectionState;
      if (activePeer.connectionState === 'connected') {
        if (callDisconnectTimer) { clearTimeout(callDisconnectTimer); callDisconnectTimer = null; }
        if (call) call.connectedAt = Date.now();
      } else if (activePeer.connectionState === 'disconnected') {
        if (callDisconnectTimer) clearTimeout(callDisconnectTimer);
        callDisconnectTimer = setTimeout(() => {
          if (pc === activePeer && call && activePeer.connectionState !== 'connected') {
            toast('Connection lost. Ending call.');
            void closeCall(true);
          }
        }, 12000);
      } else if (['failed','closed'].includes(activePeer.connectionState)) {
        void closeCall(true);
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (pc !== activePeer || !call) return;
      if (activePeer.iceConnectionState === 'failed') {
        toast('Call network connection failed. Check network or TURN configuration.');
        void closeCall(true);
      }
    };
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.type === 'video' });
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    const localVideo = $('bc-local-video');
    if (localVideo && call.type === 'video') { localVideo.srcObject = localStream; localVideo.muted = true; }
    return pc;
  };
  const showIncomingCall = async row => {
    const payload=row.payload||{};
    const type=payload.call_type==='video'?'video':'audio';
    let callerName='Bilal Connect user',avatarUrl='',conversationId='';
    try{
      const {data:session}=await db().from('bc_call_sessions').select('conversation_id').eq('id',row.call_id).maybeSingle();
      if(session?.conversation_id){
        conversationId=session.conversation_id;
        const {data:members}=await db().from('bc_conversation_members').select('user_id').eq('conversation_id',session.conversation_id);
        const peer=(members||[]).find(x=>x.user_id===row.sender_id);
        if(peer){
          const {data:profile}=await db().from('bc_profiles').select('display_name,username,avatar_path').eq('user_id',peer.user_id).maybeSingle();
          callerName=profile?.display_name||profile?.username||callerName;
          if(profile?.avatar_path){const {data}=await db().storage.from('bc-profile-media').createSignedUrl(profile.avatar_path,300);avatarUrl=data?.signedUrl||'';}
        }
      }
    }catch(e){console.warn('[BC incoming call profile]',e);}
    return await new Promise(resolve=>{
      document.getElementById('bc-incoming-call')?.remove();
      const overlay=document.createElement('section');overlay.id='bc-incoming-call';overlay.className='bc-incoming-call '+(type==='video'?'is-video':'is-audio');
      const avatar=avatarUrl?'<img class="bc-incoming-avatar" src="'+avatarUrl.replace(/"/g,'&quot;')+'" alt="">':'<div class="bc-incoming-avatar bc-incoming-avatar-fallback">'+String(callerName).trim().charAt(0).toUpperCase()+'</div>';
      overlay.innerHTML='<div class="bc-incoming-top"><span>Bilal Connect</span><span class="bc-incoming-encryption">🔒 End-to-end encrypted</span></div><div class="bc-incoming-person"><div class="bc-incoming-label">INCOMING '+(type==='video'?'VIDEO':'VOICE')+' CALL</div>'+avatar+'<h1></h1><p></p><div class="bc-incoming-ringing"><i></i><i></i><i></i></div></div><div class="bc-incoming-actions"><button type="button" class="bc-incoming-decline"><span>☎</span><small>Decline</small></button><button type="button" class="bc-incoming-message"><span>▤</span><small>Message</small></button><button type="button" class="bc-incoming-accept"><span>☎</span><small>Swipe up to accept</small></button></div>';
      overlay.querySelector('h1').textContent=callerName;
      overlay.querySelector('p').textContent=type==='video'?'Incoming video call…':'Incoming voice call…';
      document.body.appendChild(overlay);
      let settled=false;
      const finish=accepted=>{if(settled)return;settled=true;overlay.remove();resolve(accepted);};
      overlay.querySelector('.bc-incoming-decline').addEventListener('click',()=>finish(false));
      overlay.querySelector('.bc-incoming-accept').addEventListener('click',()=>finish(true));
      overlay.querySelector('.bc-incoming-message').addEventListener('click',()=>finish('message'));
      overlay.addEventListener('keydown',e=>{if(e.key==='Escape')finish(false);});
      overlay.querySelector('.bc-incoming-accept').focus({preventScroll:true});
      if(navigator.vibrate)navigator.vibrate([250,150,250]);
    });
  };
  const acceptOffer = async row => {
    const payload=row.payload||{};
    call={id:row.call_id,peerId:row.sender_id,type:payload.call_type==='video'?'video':'audio'};
    const accepted=await showIncomingCall(row);
    if(accepted==='message'){
      let conversationId = null;
      try {
        const {data:session,error}=await db().from('bc_call_sessions').select('conversation_id').eq('id',row.call_id).maybeSingle();
        if(error)throw error;
        conversationId=session?.conversation_id||null;
      } catch(error) { console.warn('[BC incoming call message action]',error); }
      await sendSignal('busy',{},row.sender_id,row.call_id);await closeCall(false);
      document.querySelector('[data-view="chats"]')?.click();
      const chatRow=conversationId?document.querySelector('[data-conv="'+conversationId+'"]'):null;
      if(chatRow)chatRow.click();else toast('Open the caller chat from your Chats list.');
      return;
    }
    if(!accepted){await sendSignal('busy',{},row.sender_id,row.call_id);await closeCall(false);return;}
    $('bc-call-panel')?.classList.remove('hidden');
    $('bc-call-panel')?.classList.toggle('is-video',call.type==='video');
    $('bc-call-panel')?.classList.toggle('is-audio',call.type!=='video');
    if ($('bc-call-state')) $('bc-call-state').textContent='Connecting '+call.type+' call…';
    try {
      await createPeer(row.sender_id);
      await pc.setRemoteDescription(payload.description);
      for(const candidate of pendingIceCandidates.splice(0))await pc.addIceCandidate(candidate);
      const answer=await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal('answer',{description:pc.localDescription},row.sender_id,row.call_id);
      clearCallTimers();
      const {error:updateError}=await db().from('bc_call_sessions').update({status:'accepted'}).eq('id',row.call_id);
      if(updateError)console.warn('[BC call accepted status]',updateError.message);
      if ($('bc-call-state')) $('bc-call-state').textContent='Connected · '+call.type+' call';
    } catch(error) {
      await closeCall(true);
      throw error;
    }
  };
  const handleSignal = async row => {
    if (!row || row.recipient_id !== me?.id || seenSignals.has(row.id)) return;
    seenSignals.add(row.id);
    try {
      if (row.signal_type === 'offer') {
        if (call && call.id !== row.call_id) {
          await sendSignal('busy', {}, row.sender_id, row.call_id);
          return;
        }
        return await acceptOffer(row);
      }
      if (!call || call.id !== row.call_id) return;
      if (row.signal_type === 'answer' && pc && !pc.currentRemoteDescription) {
        clearCallTimers();
        await pc.setRemoteDescription(row.payload.description);
        for (const candidate of pendingIceCandidates.splice(0)) await pc.addIceCandidate(candidate);
      } else if (row.signal_type === 'ice' && pc && row.payload) {
        if (pc.remoteDescription) await pc.addIceCandidate(row.payload);
        else pendingIceCandidates.push(row.payload);
      } else if (['hangup','busy'].includes(row.signal_type)) {
        toast(row.signal_type === 'busy' ? 'The other user is busy.' : 'Call ended.');
        await closeCall(false);
      }
    } catch (error) { toast('Call error: ' + (error.message || error)); await closeCall(false); }
  };
  const startCall = async type => {
    const conversationId = currentConversation();
    if (!conversationId) return toast('Open a chat first.');
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return toast('This browser does not support calls. Open the installed Android app or a supported browser.');
    const { data: members, error } = await db().from('bc_conversation_members').select('user_id').eq('conversation_id', conversationId);
    if (error) throw error;
    const peer = (members || []).find(item => item.user_id !== me.id);
    if (!peer) return toast('Calls currently support one-to-one conversations.');
    const { data: session, error: createError } = await db().from('bc_call_sessions').insert({
      conversation_id: conversationId, initiated_by: me.id, call_type: type, status: 'ringing'
    }).select('id').single();
    if (createError) throw createError;
    call = { id: session.id, peerId: peer.user_id, type };
    $('bc-call-panel')?.classList.remove('hidden');
    $('bc-call-panel')?.classList.toggle('is-video',type==='video');
    $('bc-call-panel')?.classList.toggle('is-audio',type!=='video');
    if ($('bc-call-state')) $('bc-call-state').textContent = type === 'video' ? 'Starting video call…' : 'Starting voice call…';
    try {
      await createPeer(peer.user_id);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal('offer', { description: pc.localDescription, call_type: type }, peer.user_id);
      // Also wake the recipient when their browser tab is backgrounded or suspended.
      // The existing send-push Edge Function validates membership and sends a short-lived call alert.
      try {
        const { error: pushError } = await db().functions.invoke('send-push', {
          body: {
            recipient_id: peer.user_id,
            event_type: 'incoming_call',
            call_id: call.id,
            is_video: type === 'video',
            sender_name: me.user_metadata?.full_name || me.email?.split('@')[0] || 'Bilal Connect'
          }
        });
        if (pushError) console.warn('[BC incoming call push]', pushError.message);
      } catch (pushError) {
        console.warn('[BC incoming call push]', pushError);
      }
      if ($('bc-call-state')) $('bc-call-state').textContent = 'Calling…';
      clearCallTimers();
      const ringingCallId = call.id;
      callRingTimer = setTimeout(async () => {
        if (!call || call.id !== ringingCallId || call.connectedAt) return;
        toast('No answer. Call ended.');
        await closeCall(true);
      }, 45000);
    } catch(error) {
      await closeCall(false);
      throw error;
    }
  };
  // Publish the call entry point immediately after its implementation is defined.
  // The previous export sat at the very end of this large file, so an unrelated
  // feature initialization error could leave every call button reporting "not initialized".
  window.BC_START_CALL = async type => {
    if (!me) await getUser();
    if (!me) throw new Error('Please sign in again before starting a call.');
    if (!currentConversation()) throw new Error('Open a one-to-one chat before calling.');
    return startCall(type === 'video' ? 'video' : 'audio');
  };
  const ensureCallSubscription = async () => {
    if (!me) return;
    startCallRecovery();
    if (window.BC_ACTIVE_CALL_CHANNEL) return;
    window.BC_ACTIVE_CALL_CHANNEL = db().channel('bc-calls-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bc_call_signals', filter: 'recipient_id=eq.' + me.id }, payload => void handleSignal(payload.new))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bc_call_sessions' }, payload => {
        if (call?.id && payload.new?.id === call.id && payload.new?.status === 'ended') {
          toast('Call ended.');
          void closeCall(false);
        }
      })
      .subscribe((status, error) => {
        window.BC_CALLS_REALTIME_READY = status === 'SUBSCRIBED';
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[BC calls] Realtime subscription:', status, error || '');
          window.BC_ACTIVE_CALL_CHANNEL = null;
          window.BC_CALLS_REALTIME_READY = false;
          setTimeout(() => { if (me && navigator.onLine) void ensureCallSubscription(); }, 2500);
        }
      });
    const since = new Date(Date.now() - 90000).toISOString();
    const { data } = await db().from('bc_call_signals').select('*').eq('recipient_id', me.id).eq('signal_type', 'offer').gt('created_at', since).order('created_at', { ascending: true }).limit(5);
    for (const row of (data || [])) {
      const { data: session } = await db().from('bc_call_sessions').select('status').eq('id', row.call_id).maybeSingle();
      if (session?.status === 'ringing') await handleSignal(row);
    }
  };
  // Realtime is the fast path; polling is a recovery path for mobile browsers
  // that suspend or lose a Supabase Realtime websocket in the background.
  let callRecoveryTimer = null;
  let lastCallSignalPoll = new Date(Date.now() - 90000).toISOString();
  const pollCallRecovery = async () => {
    if (!me || !navigator.onLine) return;
    const realtimeReady = window.BC_CALLS_REALTIME_READY === true;
    if (!realtimeReady) try {
      const { data: rows, error } = await db().from('bc_call_signals')
        .select('*').eq('recipient_id', me.id).gt('created_at', lastCallSignalPoll)
        .order('created_at', { ascending: true }).limit(30);
      if (error) throw error;
      for (const row of rows || []) {
        if (row.created_at > lastCallSignalPoll) lastCallSignalPoll = row.created_at;
        await handleSignal(row);
      }
      if (rows?.length) {
        lastCallSignalPoll = new Date(new Date(lastCallSignalPoll).getTime() - 1000).toISOString();
      }
    } catch (error) {
      console.warn('[BC calls] Recovery poll:', error.message || error);
    }
    if (call?.id) {
      const activeId = call.id;
      try {
        const { data: session, error } = await db().from('bc_call_sessions')
          .select('status').eq('id', activeId).maybeSingle();
        if (!error && call?.id === activeId && session?.status === 'ended') {
          toast('Call ended.');
          await closeCall(false);
        }
      } catch (error) {
        console.warn('[BC calls] Session recovery:', error.message || error);
      }
    }
  };
  const startCallRecovery = () => {
    if (callRecoveryTimer) return;
    callRecoveryTimer = setInterval(() => { void pollCallRecovery(); }, 3000);
  };
  const addGroupMembers = async () => {
    const id=currentConversation();
    if(!id) return toast('Open a group first.');
    const {data:group,error:groupError}=await db().from('bc_conversations').select('id,kind,title').eq('id',id).single();
    if(groupError)throw groupError;
    if(group.kind!=='group')return toast('Open a group chat to add members.');
    const names=prompt('Enter saved contact usernames separated by commas (without @):');
    if(!names?.trim())return;
    const usernames=[...new Set(names.split(',').map(s=>s.trim().replace(/^@/,'').toLowerCase()).filter(Boolean))];
    const {data:people,error}=await db().from('bc_profiles').select('user_id,username').in('username',usernames).limit(100);
    if(error)throw error;
    const ids=(people||[]).filter(p=>p.user_id!==me.id).map(p=>p.user_id);
    const missing=usernames.filter(n=>!(people||[]).some(p=>(p.username||'').toLowerCase()===n));
    if(missing.length)toast('Not found: '+missing.join(', '));
    if(!ids.length)return toast('No matching members found.');
    const {data:added,error:addError}=await db().rpc('bc_add_group_members',{p_conversation_id:id,p_member_ids:ids});
    if(addError)throw addError;
    toast(Number(added||0)+' member(s) added.');
    if(typeof window.BC_REFRESH_SIDEBAR==='function')await window.BC_REFRESH_SIDEBAR();
    if(window.BC_LOAD_COMMUNITIES)await window.BC_LOAD_COMMUNITIES();
  };
  const createGroup = async () => {
    const title = prompt('Group name?');
    if (!title?.trim()) return;
    const names = prompt('Enter member usernames separated by commas (without @):');
    if (!names?.trim()) return;
    const usernames = [...new Set(names.split(',').map(s => s.trim().replace(/^@/, '').toLowerCase()).filter(Boolean))];
    const { data: people, error } = await db().from('bc_profiles').select('user_id,username').in('username', usernames).limit(50);
    if (error) throw error;
    const ids = (people || []).map(p => p.user_id).filter(id => id !== me.id);
    const missing = usernames.filter(name => !(people || []).some(p => p.username.toLowerCase() === name));
    if (missing.length) toast('Not found: ' + missing.join(', '));
    if (!ids.length) return toast('Add at least one existing member username.');
    const { data, error: createError } = await db().rpc('bc_create_conversation', { p_kind: 'group', p_title: title.trim(), p_member_ids: ids });
    if (createError) throw createError;
    toast('Group created.');
    document.querySelector('[data-view="chats"]')?.click();
    if (typeof window.BC_REFRESH_SIDEBAR === 'function') await window.BC_REFRESH_SIDEBAR();
    if (data) {
      window.BC_ACTIVE_CONVERSATION = data;
      document.querySelector('[data-conv="' + data + '"]')?.click();
    }
  };
  const updateMembership = async patch => {
    const id = currentConversation();
    if (!id) return toast('Open a chat first.');
    const { error } = await db().from('bc_conversation_members').update(patch).eq('conversation_id', id).eq('user_id', me.id);
    if (error) throw error;
    toast('Chat setting updated.');
    if (typeof window.BC_REFRESH_SIDEBAR === 'function') await window.BC_REFRESH_SIDEBAR();
  };

  const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const un64 = value => Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
  const statusWrapKey = async (privateKey, publicJwk, statusId) => {
    const peer = await crypto.subtle.importKey('jwk', JSON.parse(publicJwk), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, privateKey, 256);
    const material = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(statusId), info: new TextEncoder().encode('bilal-connect-status-envelope-v1') }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt','decrypt']);
  };
  const makeStatusEnvelope = async (rawKey, recipient, statusId) => {
    const signer = await crypto.subtle.importKey('jwk', JSON.parse(recipient.identity_key_public), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, signer, un64(recipient.signed_prekey_signature), new TextEncoder().encode(recipient.signed_prekey_public));
    if (!valid) return null;
    const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const wrap = await statusWrapKey(ephemeral.privateKey, recipient.signed_prekey_public, statusId);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrap, rawKey);
    return { status_id: statusId, recipient_device_id: recipient.id, envelope_ciphertext: JSON.stringify({ v: 1, epk: await crypto.subtle.exportKey('jwk', ephemeral.publicKey), iv: b64(iv), ct: b64(ciphertext) }) };
  };
  const decryptStatus = async status => {
    const local = window.BC_GET_CRYPTO?.();
    if (!local?.identity?.prekeyPair?.privateKey || !local.device) return '[This device has no status key]';
    const { data: envelope, error } = await db().from('bc_status_envelopes').select('envelope_ciphertext').eq('status_id', status.id).eq('recipient_device_id', local.device).maybeSingle();
    if (error || !envelope) return '[Status is not shared with this device]';
    const e = JSON.parse(envelope.envelope_ciphertext);
    const wrap = await statusWrapKey(local.identity.prekeyPair.privateKey, JSON.stringify(e.epk), status.id);
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(e.iv) }, wrap, un64(e.ct));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(status.nonce), additionalData: new TextEncoder().encode(status.id) }, await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']), un64(status.ciphertext));
    return new TextDecoder().decode(plain);
  };
  const parseStatusPayload = value => {
    try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' ? parsed : { kind: 'text', caption: value }; }
    catch (_) { return { kind: 'text', caption: value }; }
  };
  const downloadStatusMedia = async payload => {
    if (!payload?.media?.path || !payload.media.key || !payload.media.iv) throw new Error('Original media metadata is missing.');
    const { data, error } = await db().storage.from('bc-status-media').download(payload.media.path);
    if (error) throw error;
    const key = await crypto.subtle.importKey('raw', un64(payload.media.key), { name: 'AES-GCM' }, false, ['decrypt']);
    const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(payload.media.iv) }, key, await data.arrayBuffer());
    return new Blob([clear], { type: payload.media.type || 'application/octet-stream' });
  };
  const statusAudienceIds = async (audience, usernames) => {
    if (audience === 'all') {
      const { data, error } = await db().from('bc_profiles').select('user_id').limit(1000);
      if (error) throw error;
      return [...new Set([me.id, ...(data || []).map(x => x.user_id)])];
    }
    if (audience === 'selected') {
      const names = [...new Set(usernames.split(',').map(x => x.trim().replace(/^@/, '').toLowerCase()).filter(Boolean))];
      if (!names.length) throw new Error('Selected audience ke liye usernames likhein.');
      const { data, error } = await db().from('bc_profiles').select('user_id,username').in('username', names);
      if (error) throw error;
      const ids = (data || []).map(x => x.user_id);
      if (!ids.length) throw new Error('Koi selected username nahi mila.');
      return [...new Set([me.id, ...ids])];
    }
    const { data: contacts, error } = await db().from('bc_contacts').select('contact_id').eq('user_id', me.id);
    if (error) throw error;
    return [...new Set([me.id, ...(contacts || []).map(x => x.contact_id)])];
  };
  const publishStatus = async ({ text, file = null, audience = 'contacts', selected = '', sharedStatusId = null, refresh = true, notify = true } = {}) => {
    if (file) { const mime = mediaMime(file); if (mime !== file.type) file = new File([file], file.name, { type: mime, lastModified: file.lastModified }); }
    const caption = String(text || '').trim();
    if (!caption && !file && !sharedStatusId) throw new Error('Write a status or choose a photo/video.');
    if (file && file.size > 48 * 1024 * 1024) throw new Error('Status photos/videos must be 48 MB or smaller. The original file is uploaded without quality conversion.');
    if (file && !(mediaMime(file).startsWith('image/') || mediaMime(file).startsWith('video/'))) throw new Error('Choose a supported photo or video file.');
    const ids = await statusAudienceIds(audience, selected);
    const { data: devices, error } = await db().from('bc_devices').select('id,user_id,identity_key_public,signed_prekey_public,signed_prekey_signature').in('user_id', ids).is('revoked_at', null);
    if (error) throw error;
    if (!devices?.some(d => d.user_id === me.id && d.id === window.BC_GET_CRYPTO?.()?.device)) throw new Error('Sign in again on this device to register its encryption keys.');
    const statusId = crypto.randomUUID();
    const statusKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt','decrypt']);
    const rawStatusKey = await crypto.subtle.exportKey('raw', statusKey);
    const statusIv = crypto.getRandomValues(new Uint8Array(12));
    let mediaPath = null, mediaPayload = null, encryptedMedia = null;
    if (file) {
      const mediaKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt','decrypt']);
      const rawMediaKey = await crypto.subtle.exportKey('raw', mediaKey);
      const mediaIv = crypto.getRandomValues(new Uint8Array(12));
      encryptedMedia = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: mediaIv }, mediaKey, await file.arrayBuffer());
      mediaPath = me.id + '/' + statusId + '.bin';
      mediaPayload = { path: mediaPath, name: file.name, type: mediaMime(file), size: file.size, key: b64(rawMediaKey), iv: b64(mediaIv) };
    }
    const payload = file ? JSON.stringify({ kind: 'media', caption, media: mediaPayload }) : caption;
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: statusIv, additionalData: new TextEncoder().encode(statusId) }, statusKey, new TextEncoder().encode(payload));
    const mediaType = file ? (mediaMime(file).startsWith('video/') ? 'video' : 'image') : (sharedStatusId ? 'shared_post' : 'text');
    const { error: insertError } = await db().from('bc_statuses').insert({
      id: statusId, user_id: me.id, ciphertext: b64(cipher), nonce: b64(statusIv),
      media_path: mediaPath, media_type: mediaType, shared_status_id: sharedStatusId,
      audience, expires_at: new Date(Date.now()+24*60*60*1000).toISOString()
    });
    if (insertError) throw insertError;
    try {
      if (file && encryptedMedia) {
        const { error: uploadError } = await db().storage.from('bc-status-media').upload(mediaPath, new Blob([encryptedMedia], { type: 'application/octet-stream' }), { contentType: 'application/octet-stream', upsert: false });
        if (uploadError) throw uploadError;
      }
      if (audience === 'selected') {
        const selectedIds = ids.filter(id => id !== me.id);
        if (selectedIds.length) {
          const { error: audienceError } = await db().from('bc_status_audience').insert(selectedIds.map(viewer_id => ({ status_id: statusId, viewer_id })));
          if (audienceError) throw audienceError;
        }
      }
      const envelopes = [];
      for (const recipient of (devices || [])) {
        if (!recipient.identity_key_public || !recipient.signed_prekey_public || !recipient.signed_prekey_signature) continue;
        const envelope = await makeStatusEnvelope(rawStatusKey, recipient, statusId);
        if (envelope) envelopes.push(envelope);
      }
      if (!envelopes.length) throw new Error('Recipient device keys are missing. Status has not been shared.');
      const { error: envError } = await db().from('bc_status_envelopes').insert(envelopes);
      if (envError) throw envError;
    } catch (error) {
      if (mediaPath) await db().storage.from('bc-status-media').remove([mediaPath]);
      await db().from('bc_statuses').delete().eq('id', statusId);
      throw error;
    }
    if (notify) toast(sharedStatusId ? 'Original post shared to Updates.' : 'Status shared. It expires in 24 hours.');
    if (refresh) await loadStatuses();
  };
  const publishStatusFromForm = async () => {
    const picker = $('bc-status-file');
    const files = Array.from(picker?.files || []);
    const text = $('bc-status-text')?.value || '';
    const audience = $('bc-status-audience')?.value || 'contacts';
    const selected = $('bc-status-selected')?.value || '';
    if (!files.length) {
      await publishStatus({ text, audience, selected });
    } else {
      let completed = 0, uploadError = null;
      for (let index = 0; index < files.length; index++) {
        const submit = $('bc-status-form')?.querySelector('button[type="submit"]');
        if (submit) submit.textContent = 'Uploading ' + (index + 1) + ' of ' + files.length + '…';
        try {
          await publishStatus({ text, file: files[index], audience, selected, refresh: false, notify: false });
          completed++;
        } catch (error) { uploadError = error; break; }
      }
      if (completed) await loadStatuses();
      if (uploadError) {
        if (!completed) throw uploadError;
        toast(completed + ' of ' + files.length + ' statuses shared. The remaining files were not uploaded: ' + (uploadError.message || 'upload failed'));
        $('bc-status-text').value = '';
        if (picker) picker.value = '';
        if ($('bc-status-file-name')) $('bc-status-file-name').textContent = 'No photo or video selected';
        $('bc-status-preview')?.replaceChildren();
        clearStatusPreviewUrls();
        return;
      }
      toast(files.length + (files.length === 1 ? ' status shared.' : ' statuses shared.') + ' Each expires 24 hours after upload.');
    }
    $('bc-status-text').value = '';
    if (picker) picker.value = '';
    if ($('bc-status-file-name')) $('bc-status-file-name').textContent = 'No photo or video selected';
    const preview = $('bc-status-preview');
    if (preview) preview.replaceChildren();
    if (typeof clearStatusPreviewUrls === 'function') clearStatusPreviewUrls();
  };
  const shareOriginalStatus = async (status, plainContent) => {
    const parsed = parseStatusPayload(plainContent);
    let file = null;
    const caption = parsed.caption || '';
    if (parsed.kind === 'media' && parsed.media) {
      const blob = await downloadStatusMedia(parsed);
      file = new File([blob], parsed.media.name || 'shared-status-media', { type: parsed.media.type || blob.type });
    }
    await publishStatus({ text: caption, file, audience: 'contacts', sharedStatusId: status.id });
  };
  let statusPreviewUrls = [];
  const clearStatusPreviewUrls = () => { for (const url of statusPreviewUrls) URL.revokeObjectURL(url); statusPreviewUrls = []; };
  const statusCache = new Map();
  const loadStatuses = async () => {
    if (!me) return;
    const root = $('bc-status-list'); if (!root) return;
    root.textContent = 'Loading updates…'; statusCache.clear();
    const {data,error} = await db().from('bc_statuses').select('id,user_id,ciphertext,nonce,media_path,media_type,shared_status_id,audience,expires_at,created_at').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(100);
    if(error){root.textContent=error.message;return;}
    const statuses=data||[], ids=statuses.map(s=>s.id);
    const [lr,cr]=ids.length?await Promise.all([db().from('status_likes').select('status_id,user_id').in('status_id',ids),db().from('status_comments').select('id,status_id,user_id,comment,created_at').in('status_id',ids).order('created_at',{ascending:true})]):[{data:[]},{data:[]}];
    if(lr.error||cr.error){root.textContent=(lr.error||cr.error).message;return;}
    const likes=lr.data||[], comments=cr.data||[];
    const pids=[...new Set([...statuses.map(s=>s.user_id),...comments.map(x=>x.user_id)])];
    const {data:profiles}=pids.length?await db().from('bc_profiles').select('user_id,display_name,username').in('user_id',pids):{data:[]};
    const names=new Map((profiles||[]).map(p=>[p.user_id,p.display_name||p.username||'Contact']));
    const rows=[];
    for(const status of statuses){
      const content=await decryptStatus(status); if(content.startsWith('[Status is not shared')||content.startsWith('[This device'))continue;
      const parsed=parseStatusPayload(content); statusCache.set(status.id,{status,content});
      const profile=(profiles||[]).find(p=>p.user_id===status.user_id);
      let views=''; if(status.user_id===me.id){const {count}=await db().from('bc_status_views').select('*',{count:'exact',head:true}).eq('status_id',status.id);views='<small class="muted"> · '+(count||0)+' views</small>';}else{await db().from('bc_status_views').upsert({status_id:status.id,viewer_id:me.id},{onConflict:'status_id,viewer_id',ignoreDuplicates:true});}
      let mediaHtml=''; if(parsed.kind==='media'&&parsed.media){try{const blob=await downloadStatusMedia(parsed);const url=URL.createObjectURL(blob);const mime=mediaMime(new File([blob],parsed.media.name||'status-media',{type:parsed.media.type||blob.type}));mediaHtml=mime.startsWith('video/')?'<video class="bc-status-media" controls playsinline preload="metadata" src="'+url+'"></video>':mime.startsWith('image/')?'<img class="bc-status-media" alt="Shared status photo" src="'+url+'">':'<a class="ghost" href="'+url+'" target="_blank" rel="noopener">Open original media</a>';}catch(_){mediaHtml='<p class="muted">Media could not be opened on this device.</p>';}}
      const owner=status.user_id===me.id?'Your update':(profile?.display_name||profile?.username||'Contact');
      const caption=parsed.caption||(parsed.kind==='text'?parsed.caption:'');
      const sl=likes.filter(x=>x.status_id===status.id), sc=comments.filter(x=>x.status_id===status.id), liked=sl.some(x=>x.user_id===me.id);
      const commentHtml=sc.map(x=>'<div class="bc-status-comment"><strong>'+escapeHTML(names.get(x.user_id)||'Contact')+'</strong><p>'+escapeHTML(x.comment)+'</p><small>'+new Date(x.created_at).toLocaleString()+'</small></div>').join('');
      rows.push('<article class="bc-status-item"><div class="bc-status-head"><strong>'+escapeHTML(owner)+'</strong><small>'+new Date(status.created_at).toLocaleString()+'</small></div>'+(status.shared_status_id?'<small class="bc-status-shared">↗ Shared original post</small>':'')+mediaHtml+(caption?'<p>'+escapeHTML(caption)+'</p>':'')+'<div class="bc-status-foot"><small class="muted">Expires '+new Date(status.expires_at).toLocaleTimeString()+views+'</small><span class="bc-status-actions"><button type="button" class="ghost" data-like-status="'+status.id+'">'+(liked?'♥ Liked':'♡ Like')+' · '+sl.length+'</button><button type="button" class="ghost" data-focus-status-comment="'+status.id+'">Comment · '+sc.length+'</button><button type="button" class="ghost bc-share-status" data-share-status="'+status.id+'">↗ Share original post</button>'+(status.user_id===me.id?'<button type="button" class="bc-delete-status" data-delete-status="'+status.id+'">Delete</button>':'')+'</span></div><div class="bc-status-comments">'+commentHtml+'</div><form class="bc-status-comment-form" data-status-comment-form="'+status.id+'"><input name="comment" maxlength="1000" placeholder="Write a comment…" required><button type="submit" class="primary">Send</button></form></article>');
    }
    root.innerHTML=rows.join('')||'<p class="muted">No active updates yet. Share a text, photo or video update.</p>';
  };

  const uploadEncryptedFile = async (file, forcedType = null) => {
    const mime = mediaMime(file); if (mime !== file.type) file = new File([file], file.name, { type: mime, lastModified: file.lastModified });
    const conversationId = window.BC_ACTIVE_CONVERSATION;
    if (!conversationId || !me) throw new Error('Open a chat first.');
    if (file.size > 48 * 1024 * 1024) throw new Error('File limit is 48 MB.');
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt','decrypt']);
    const rawKey = await crypto.subtle.exportKey('raw', key);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await file.arrayBuffer());
    const path = conversationId + '/' + me.id + '/' + crypto.randomUUID() + '.bin';
    const { error: uploadError } = await db().storage.from('bc-encrypted-media').upload(path, new Blob([cipher], { type: 'application/octet-stream' }), { contentType: 'application/octet-stream', upsert: false });
    if (uploadError) throw uploadError;
    const type = forcedType || (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file');
    const metadata = JSON.stringify({ kind: 'attachment', path, name: file.name, type: mime, size: file.size, key: b64(rawKey), iv: b64(iv) });
    try {
      const messageId = await window.BC_SEND_ENCRYPTED(metadata, type);
      const { error: recordError } = await db().from('bc_attachments').insert({
        conversation_id: conversationId, message_id: messageId, uploader_id: me.id,
        object_path: path, encrypted_file_key: 'key-is-inside-e2ee-message-envelope',
        mime_type: mime, byte_size: file.size
      });
      if (recordError) console.warn('[BC attachments] Optional index row was not saved:',recordError.message);
      toast('Media sent.');
    } catch (error) {
      await db().storage.from('bc-encrypted-media').remove([path]);
      throw error;
    }
  };
  let recorder = null, recordingStream = null, voiceChunks = [];
  const toggleVoiceRecording = async button => {
    if (recorder?.state === 'recording') {
      recorder.stop();
      button.textContent = '🎙 Voice note';
      button.disabled = true;
      return;
    }
    if (!window.isSecureContext) throw new Error('Microphone permission requires HTTPS. Open the secure Bilal Connect website.');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Voice recording is not supported in this browser.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation:true, noiseSuppression:true, autoGainControl:true } });
    recordingStream = stream;
    voiceChunks = [];
    const choices=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'];
    const mime=choices.find(type=>MediaRecorder.isTypeSupported?.(type));
    recorder = mime ? new MediaRecorder(stream,{mimeType:mime}) : new MediaRecorder(stream);
    const activeRecorder=recorder;
    activeRecorder.ondataavailable = event => { if (event.data?.size) voiceChunks.push(event.data); };
    activeRecorder.onerror = event => { toast(event.error?.message || 'Voice recording failed.'); };
    activeRecorder.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      const blob = new Blob(voiceChunks, { type: activeRecorder.mimeType || 'audio/webm' });
      button.disabled = true;
      try {
        if (!blob.size) throw new Error('No audio was recorded. Please try again.');
        const ext=blob.type.includes('mp4')?'m4a':blob.type.includes('ogg')?'ogg':'webm';
        const file = new File([blob], 'voice-note-' + Date.now() + '.' + ext, { type: blob.type || 'audio/webm' });
        await uploadEncryptedFile(file, 'voice');
      } catch (error) { toast(error.message || error); }
      finally { button.disabled=false;button.textContent='🎙 Voice note';voiceChunks=[];if(recorder===activeRecorder)recorder=null;recordingStream=null; }
    };
    activeRecorder.start();
    button.textContent = '■ Stop recording';
    toast('Recording voice note… Tap Stop recording when finished.');
  };

  const loadCommunities = async () => {
    if (!me || !$('bc-community-list')) return;
    const root = $('bc-community-list'); root.textContent = 'Loading communities…';
    const { data: memberships, error } = await db().from('bc_conversation_members').select('conversation_id,member_role,joined_at').eq('user_id', me.id).limit(200);
    if (error) { root.textContent = error.message; return; }
    const ids = (memberships || []).map(x => x.conversation_id);
    if (!ids.length) { root.innerHTML = '<p class="muted">No communities yet. Create your first group.</p>'; return; }
    const { data: groups, error: groupError } = await db().from('bc_conversations').select('id,title,description,created_at,updated_at').in('id', ids).eq('kind','group').order('updated_at',{ascending:false});
    if (groupError) { root.textContent = groupError.message; return; }
    const rows = [];
    for (const group of (groups || [])) {
      const { count } = await db().from('bc_conversation_members').select('*',{count:'exact',head:true}).eq('conversation_id',group.id);
      rows.push('<button type="button" class="bc-community-card" data-community-conv="'+group.id+'"><strong>'+escapeHTML(group.title || 'Community')+'</strong><small>'+Number(count || 0)+' members · '+new Date(group.updated_at).toLocaleDateString()+'</small><p>'+escapeHTML(group.description || 'Open community chat')+'</p></button>');
    }
    root.innerHTML = rows.join('') || '<p class="muted">No communities yet. Create your first group.</p>';
    root.querySelectorAll('[data-community-conv]').forEach(button => button.addEventListener('click', () => {
      const row = document.querySelector('[data-conv="'+button.dataset.communityConv+'"]');
      if (row) row.click(); else { document.querySelector('[data-view="chats"]')?.click(); toast('Open this community from your Chats list.'); }
    }));
  };
  const loadCallHistory = async () => {
    if (!me || !$('bc-call-history')) return;
    const root = $('bc-call-history'); root.textContent = 'Loading call history…';
    const { data: memberships, error } = await db().from('bc_conversation_members').select('conversation_id').eq('user_id',me.id).limit(200);
    if (error) { root.textContent = error.message; return; }
    const ids = (memberships || []).map(x => x.conversation_id);
    if (!ids.length) { root.innerHTML = '<p class="muted">No calls yet. Start an audio or video call from a chat.</p>'; return; }
    const { data: hiddenRows, error: hiddenError } = await db().from('bc_user_hidden_calls').select('call_id').eq('user_id',me.id);
    if (hiddenError) { root.textContent = hiddenError.message; return; }
    const hiddenIds = new Set((hiddenRows||[]).map(x=>x.call_id));
    const { data: calls, error: callError } = await db().from('bc_call_sessions').select('id,conversation_id,call_type,status,created_at,started_at,ended_at').in('conversation_id',ids).order('created_at',{ascending:false}).limit(200);
    if (callError) { root.textContent = callError.message; return; }
    const rows=(calls||[]).filter(x=>!hiddenIds.has(x.id)).slice(0,100);
    const convIds = [...new Set(rows.map(x => x.conversation_id))];
    const { data: conversations } = convIds.length ? await db().from('bc_conversations').select('id,title,kind').in('id',convIds) : {data:[]};
    const titles = new Map((conversations || []).map(x => [x.id,x.title || (x.kind==='group'?'Community call':'Direct call')]));
    if(!rows.length){root.innerHTML='<p class="muted">No calls yet. Start an audio or video call from a chat.</p>';return;}
    root.innerHTML='<div class="bc-call-bulkbar"><label><input type="checkbox" id="bc-call-select-all"> Select all</label><button type="button" class="danger" id="bc-call-delete-selected" disabled>Delete selected (0)</button></div><div class="bc-call-select-list">'+rows.map(c=>'<article class="bc-call-history-item"><label class="bc-call-select-row"><input type="checkbox" data-user-call-select value="'+escapeHTML(c.id)+'"><span><strong>'+escapeHTML(c.call_type)+' call</strong><small>'+escapeHTML(titles.get(c.conversation_id)||'Conversation')+' · '+escapeHTML(c.status)+' · '+new Date(c.created_at).toLocaleString()+'</small></span></label></article>').join('')+'</div>';
    const selectAll=root.querySelector('#bc-call-select-all'),del=root.querySelector('#bc-call-delete-selected'),checks=[...root.querySelectorAll('[data-user-call-select]')];
    const update=()=>{const n=checks.filter(x=>x.checked).length;del.disabled=!n;del.textContent='Delete selected ('+n+')';selectAll.checked=n===checks.length;selectAll.indeterminate=n>0&&n<checks.length;};
    checks.forEach(x=>x.addEventListener('change',update));
    selectAll.addEventListener('change',()=>{checks.forEach(x=>x.checked=selectAll.checked);update();});
    del.addEventListener('click',async()=>{
      const selected=checks.filter(x=>x.checked).map(x=>x.value);
      if(!selected.length)return;
      if(!confirm('Delete '+selected.length+' selected call record(s) from your call history? Other participants will keep their history.'))return;
      del.disabled=true;
      const {data,error}=await db().rpc('bc_user_delete_calls',{p_call_ids:selected});
      if(error){toast('Calls could not be deleted: '+error.message);del.disabled=false;return;}
      toast(Number(data||0)+' call record(s) deleted from your history.');
      await loadCallHistory();
    });
  };
  window.BC_LOAD_COMMUNITIES = loadCommunities;
  window.BC_LOAD_CALLS = loadCallHistory;
  const chatLockKey = id => 'bc-chat-lock:' + me.id + ':' + id;
  const appLockChatKey = id => 'bc-app-lock-chat:' + me.id + ':' + id;
  const appLockPinKey = 'bc-app-lock-pin:' + me.id;
  const hashPin = async pin => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pin)))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const isChatInAppLock = id => !!(localStorage.getItem(appLockChatKey(id)) || localStorage.getItem(chatLockKey(id)));
  const appLockButton = $('bc-app-lock-toggle');
  const refreshAppLockCount = async () => {
    if(!me||!appLockButton)return;
    const {data,error}=await db().from('bc_conversation_members').select('conversation_id').eq('user_id',me.id).limit(300);
    if(error)return;
    const count=(data||[]).filter(x=>isChatInAppLock(x.conversation_id)).length;
    const badge=$('bc-app-lock-count');if(badge)badge.textContent=String(count);
  };
  appLockButton?.addEventListener('click',async()=>{
    if(window.BC_SHOW_LOCKED){window.BC_SHOW_LOCKED=false;window.BC_APP_LOCK_UNLOCKED=false;appLockButton.classList.remove('selected');appLockButton.setAttribute('aria-pressed','false');appLockButton.querySelector('strong').textContent='App Lock';window.BC_SHOW_ARCHIVED=false;$('archived-toggle')?.classList.remove('selected');if(window.BC_REFRESH_SIDEBAR)await window.BC_REFRESH_SIDEBAR();return;}
    const {data,error}=await db().from('bc_conversation_members').select('conversation_id').eq('user_id',me.id).limit(300);
    if(error){toast(error.message);return;}
    const locked=(data||[]).filter(x=>isChatInAppLock(x.conversation_id));
    if(!locked.length){toast('No chats selected for App Lock. Open a chat, tap ⋮, then choose App Lock.');return;}
    let pinHash=localStorage.getItem(appLockPinKey);
    if(!pinHash){pinHash=(data||[]).map(x=>localStorage.getItem(chatLockKey(x.conversation_id))).find(Boolean)||null;if(pinHash)localStorage.setItem(appLockPinKey,pinHash);}
    if(!pinHash){toast('Set your personal App Lock PIN from a chat menu first.');return;}
    const pin=prompt('Enter your personal App Lock PIN:');if(pin===null)return;
    if(await hashPin(pin)!==pinHash){toast('Incorrect PIN.');return;}
    window.BC_SHOW_LOCKED=true;window.BC_APP_LOCK_UNLOCKED=true;window.BC_SHOW_ARCHIVED=false;appLockButton.classList.add('selected');appLockButton.setAttribute('aria-pressed','true');appLockButton.querySelector('strong').textContent='Back to chats';$('archived-toggle')?.classList.remove('selected');if(window.BC_REFRESH_SIDEBAR)await window.BC_REFRESH_SIDEBAR();
  });
  window.addEventListener('bc:authenticated',()=>{window.BC_SHOW_LOCKED=false;window.BC_APP_LOCK_UNLOCKED=false;void refreshAppLockCount();});
  const showChatLock = async id => {
    if(window.BC_APP_LOCK_UNLOCKED||!isChatInAppLock(id)||$('bc-chat-lock-overlay'))return;
    const overlay=document.createElement('div');overlay.id='bc-chat-lock-overlay';overlay.className='bc-chat-lock-overlay';
    overlay.innerHTML='<div class="bc-chat-lock-card"><div class="bc-chat-lock-icon">🔒</div><strong>App Lock</strong><p>Enter your personal App Lock PIN to view this chat.</p><input id="bc-chat-unlock-pin" type="password" inputmode="numeric" maxlength="8" placeholder="Enter PIN"><button id="bc-chat-unlock" type="button">Unlock chat</button><small id="bc-chat-lock-error" role="alert"></small></div>';
    $('chat')?.appendChild(overlay);
    $('bc-chat-unlock').onclick=async()=>{const pin=$('bc-chat-unlock-pin').value;const stored=localStorage.getItem(appLockPinKey)||localStorage.getItem(chatLockKey(id));if(await hashPin(pin)!==stored){$('bc-chat-lock-error').textContent='Incorrect PIN. Try again.';return;}overlay.remove();toast('Chat unlocked.');};
  };
  const syncChatActionButtons = async () => {
    const id=currentConversation();if(!id||!me)return;
    const {data:m,error}=await db().from('bc_conversation_members').select('pinned_at,muted_until,archived_at').eq('conversation_id',id).eq('user_id',me.id).maybeSingle();
    if(error||!m)return;
    const box=$('bc-chat-actions');if(!box)return;
    const states={pin:{active:!!m.pinned_at,on:'📌 Unpin chat',off:'📌 Pin chat'},mute:{active:!!m.muted_until&&new Date(m.muted_until)>new Date(),on:'🔔 Unmute chat',off:'🔕 Mute chat'},archive:{active:!!m.archived_at,on:'📤 Unarchive',off:'📥 Archive'}};
    for(const [key,state] of Object.entries(states)){const button=box.querySelector('[data-chat-action="'+key+'"]');if(button){button.textContent=state.active?state.on:state.off;button.setAttribute('aria-pressed',String(state.active));}}
  };
  const addControls = () => {
    const statusView = $('status-view');
    const statusNav = document.querySelector('[data-view="status"]');
    const statusMount = $('bc-status-mount');
    if (statusView && ! $('bc-status-form')) {
      const target = statusMount || statusView;
      target.insertAdjacentHTML('beforeend', '<form id="bc-status-form" class="bc-status-form"><h3>Share an update</h3><textarea id="bc-status-text" maxlength="700" placeholder="Write a status or caption…"></textarea><label class="bc-status-upload">＋ Add original photo or video<input id="bc-status-file" type="file" accept="image/*,video/*"></label><small id="bc-status-file-name" class="muted">No photo or video selected</small><label>Who can see it?<select id="bc-status-audience"><option value="contacts">My contacts</option><option value="all">Everyone</option><option value="selected">Selected usernames</option></select></label><input id="bc-status-selected" class="hidden" placeholder="user1, user2"><button class="primary" type="submit">Post status</button></form><div id="bc-status-list"></div>');
    }
    const statusForm = $('bc-status-form');
    const statusList = $('bc-status-list');
    if (statusForm && !statusForm.dataset.handlersBound) {
      statusForm.dataset.handlersBound = '1';
      $('bc-status-file')?.addEventListener('change', () => {
        clearStatusPreviewUrls();
        const files = Array.from($('bc-status-file').files || []);
        const name = $('bc-status-file-name');
        if (name) name.textContent = files.length ? files.map(file => file.name).join(' · ') : 'No photo or video selected';
        const preview = $('bc-status-preview');
        if (!preview) return;
        preview.replaceChildren();
        for (const file of files.slice(0, 8)) {
          if (!(mediaMime(file).startsWith('image/') || mediaMime(file).startsWith('video/'))) continue;
          const url = URL.createObjectURL(file);
          statusPreviewUrls.push(url);
          const item = document.createElement('div');
          item.className = 'bc-status-preview-item';
          const media = document.createElement(mediaMime(file).startsWith('video/') ? 'video' : 'img');
          media.src = url;
          if (media.tagName === 'VIDEO') { media.muted = true; media.playsInline = true; media.preload = 'metadata'; }
          else media.alt = file.name;
          const label = document.createElement('small');
          label.textContent = file.name;
          item.append(media, label);
          preview.appendChild(item);
        }
        if (files.length > 8) {
          const note = document.createElement('small');
          note.className = 'muted';
          note.textContent = '+' + (files.length - 8) + ' more selected';
          preview.appendChild(note);
        }
      });
      $('bc-status-audience')?.addEventListener('change', () => $('bc-status-selected').classList.toggle('hidden', $('bc-status-audience').value !== 'selected'));
      statusForm.addEventListener('submit', event => { event.preventDefault(); event.stopImmediatePropagation(); const submit = statusForm.querySelector('button[type="submit"]'); if(submit.disabled)return; submit.disabled = true; const originalLabel=submit.textContent; submit.textContent='Uploading…'; void publishStatusFromForm().catch(e => { console.error('[BC status upload]',e); toast(e.message || 'Status could not be uploaded. Your page has not been reloaded.'); }).finally(() => { submit.disabled = false; submit.textContent=originalLabel; }); }, true);
      statusList?.addEventListener('click', event => {
        const share = event.target.closest('[data-share-status]');
        if (share) { const item = statusCache.get(share.dataset.shareStatus); if (item) { share.disabled = true; void shareOriginalStatus(item.status, item.content).catch(e => toast(e.message || e)).finally(() => { share.disabled = false; }); } return; }
        const button = event.target.closest('[data-delete-status]');
        if (!button) return;
        const id = button.dataset.deleteStatus, item = statusCache.get(id);
        if (!item || item.status.user_id !== me.id) return toast('You can delete only your own update.');
        if (!confirm('Delete this active status? It will disappear for everyone who can see it.')) return;
        button.disabled = true;
        void (async () => { try { if (item.status.media_path) { const { error: mediaError } = await db().storage.from('bc-status-media').remove([item.status.media_path]); if (mediaError) throw mediaError; } const { error } = await db().from('bc_statuses').delete().eq('id', id).eq('user_id', me.id); if (error) throw error; statusCache.delete(id); toast('Status deleted.'); await loadStatuses(); } catch (error) { button.disabled = false; toast(error.message || 'Could not delete status.'); } })();
      });
      statusList?.addEventListener('click', async event => {
        const like = event.target.closest('[data-like-status]');
        if (like) { const id=like.dataset.likeStatus; like.disabled=true; try { const existing=await db().from('status_likes').select('id').eq('status_id',id).eq('user_id',me.id).maybeSingle(); if(existing.error)throw existing.error; const result=existing.data?await db().from('status_likes').delete().eq('status_id',id).eq('user_id',me.id):await db().from('status_likes').insert({status_id:id,user_id:me.id}); if(result.error)throw result.error; await loadStatuses(); } catch(e) { toast(e.message||'Could not update status like.'); like.disabled=false; } return; }
        const focus=event.target.closest('[data-focus-status-comment]');
        if(focus) statusList.querySelector('[data-status-comment-form="'+focus.dataset.focusStatusComment+'"] input')?.focus();
      });
      statusList?.addEventListener('submit', async event => { const form=event.target.closest('[data-status-comment-form]'); if(!form)return; event.preventDefault(); const input=form.querySelector('input[name="comment"]'), comment=input?.value.trim(); if(!comment)return; const submit=form.querySelector('button[type="submit"]'); submit.disabled=true; try { const {error}=await db().from('status_comments').insert({status_id:form.dataset.statusCommentForm,user_id:me.id,comment}); if(error)throw error; await loadStatuses(); } catch(e) { toast(e.message||'Could not send status comment.'); submit.disabled=false; } });
    }
    if (statusNav && !statusNav.dataset.statusLoadBound) { statusNav.dataset.statusLoadBound='1'; statusNav.addEventListener('click', () => { if (me) void loadStatuses(); }); }
    const sideHeading=document.querySelector('.side-heading');
    if(sideHeading&&!$('bc-new-group')){const group=document.createElement('button');group.id='bc-new-group';group.className='round';group.title='Create group';group.textContent='👥';group.addEventListener('click',()=>void createGroup().catch(e=>toast(e.message)));sideHeading.appendChild(group);const archived=document.createElement('button');archived.id='bc-show-archived';archived.className='round';archived.title='Show archived chats';archived.textContent='🗂';archived.addEventListener('click',()=>{window.BC_SHOW_ARCHIVED=!window.BC_SHOW_ARCHIVED;archived.title=window.BC_SHOW_ARCHIVED?'Show active chats':'Show archived chats';if(typeof window.BC_REFRESH_SIDEBAR==='function')void window.BC_REFRESH_SIDEBAR();});sideHeading.appendChild(archived);}
    const header=document.querySelector('#chat .chat-head');
    if(header&&!$('bc-add-group-members')){const button=document.createElement('button');button.id='bc-add-group-members';button.type='button';button.className='ghost';button.textContent='＋ Add member';button.title='Add members to this group';button.hidden=true;button.addEventListener('click',()=>document.getElementById('bc-group-info')?.click());header.appendChild(button);}
    if(header&&$('bc-chat-actions')&&$('bc-chat-actions').parentElement!==header){header.appendChild($('bc-chat-actions'));}
    if(header&&!$('bc-chat-actions')){
      const box=document.createElement('div');box.id='bc-chat-actions';box.className='bc-chat-actions';
      const toggle=document.createElement('button');toggle.type='button';toggle.id='bc-chat-menu-toggle';toggle.className='bc-chat-menu-toggle';toggle.setAttribute('aria-label','Chat options');toggle.setAttribute('aria-expanded','false');toggle.textContent='⋮';
      const menu=document.createElement('div');menu.id='bc-chat-menu';menu.className='bc-chat-menu hidden';menu.setAttribute('role','menu');
      for(const [key,label] of [['pin','📌 Pin chat'],['mute','🔕 Mute chat'],['archive','📥 Archive chat'],['lock','🔒 App Lock'],['favorite','☆ Favorite'],['clear','🧹 Clear chat']]){const button=document.createElement('button');button.type='button';button.dataset.chatAction=key;button.setAttribute('role','menuitem');button.textContent=label;menu.appendChild(button);}
      toggle.addEventListener('click',e=>{e.stopPropagation();const opening=menu.classList.contains('hidden');menu.classList.toggle('hidden');toggle.setAttribute('aria-expanded',String(opening));});
      document.addEventListener('click',e=>{if(!box.contains(e.target)){menu.classList.add('hidden');toggle.setAttribute('aria-expanded','false');}});
      menu.addEventListener('click',async e=>{
        const button=e.target.closest('[data-chat-action]');if(!button)return;const action=button.dataset.chatAction,id=currentConversation();menu.classList.add('hidden');toggle.setAttribute('aria-expanded','false');
        try{
          if(action==='favorite'){$('favorite-current-chat')?.click();return;}if(action==='clear'){$('clear-current-chat')?.click();return;}if(action==='lock'){const selected=isChatInAppLock(id);let pinHash=localStorage.getItem(appLockPinKey);if(!pinHash){const pin=prompt('Create your personal 4–8 digit App Lock PIN:');if(!pin)return;if(!/^\d{4,8}$/.test(pin))throw new Error('PIN must contain 4 to 8 digits.');if(pin!==prompt('Confirm your App Lock PIN:'))throw new Error('PINs do not match.');pinHash=await hashPin(pin);localStorage.setItem(appLockPinKey,pinHash);}else{const pin=prompt('Enter your personal App Lock PIN to '+(selected?'remove':'add')+' this chat:');if(pin===null)return;if(await hashPin(pin)!==pinHash)throw new Error('Incorrect App Lock PIN.');}if(selected){localStorage.removeItem(appLockChatKey(id));localStorage.removeItem(chatLockKey(id));toast('Chat removed from your App Lock.');}else{localStorage.setItem(appLockChatKey(id),'1');localStorage.removeItem(chatLockKey(id));toast('Chat added to your App Lock.');}await refreshAppLockCount();if(window.BC_REFRESH_SIDEBAR)await window.BC_REFRESH_SIDEBAR();return;}if(action==='pin'){const {data:m,error}=await db().from('bc_conversation_members').select('pinned_at').eq('conversation_id',id).eq('user_id',me.id).single();if(error)throw error;await updateMembership({pinned_at:m.pinned_at?null:new Date().toISOString()});toast(m.pinned_at?'Chat unpinned.':'Chat pinned.');}
          if(action==='mute'){const {data:m,error}=await db().from('bc_conversation_members').select('muted_until').eq('conversation_id',id).eq('user_id',me.id).single();if(error)throw error;const muted=!!m.muted_until&&new Date(m.muted_until)>new Date();await updateMembership({muted_until:muted?null:new Date(Date.now()+7*86400000).toISOString()});toast(muted?'Chat notifications unmuted.':'Chat muted for 7 days.');}
          if(action==='archive'){const {data:m,error}=await db().from('bc_conversation_members').select('archived_at').eq('conversation_id',id).eq('user_id',me.id).single();if(error)throw error;const archived=!!m.archived_at;await updateMembership({archived_at:archived?null:new Date().toISOString()});toast(archived?'Chat unarchived.':'Chat archived.');if(!archived){window.BC_SHOW_ARCHIVED=false;$('chat')?.classList.add('hidden');$('welcome')?.classList.remove('hidden');document.querySelector('.workspace')?.classList.remove('chat-open');}}
          await syncChatActionButtons();
        }catch(error){toast(error.message||'Chat action failed.');}
      });
      const audioCall=document.createElement('button');audioCall.type='button';audioCall.className='bc-chat-call-button';audioCall.title='Voice call';audioCall.setAttribute('aria-label','Voice call');audioCall.textContent='☎';audioCall.title='Voice call';audioCall.addEventListener('click',()=>void startCall('audio').catch(e=>toast(e.message||'Could not start voice call')));
      const videoCall=document.createElement('button');videoCall.type='button';videoCall.className='bc-chat-call-button';videoCall.title='Video call';videoCall.setAttribute('aria-label','Video call');videoCall.textContent='▣';videoCall.title='Video call';videoCall.addEventListener('click',()=>void startCall('video').catch(e=>toast(e.message||'Could not start video call')));
      audioCall.classList.add('bc-chat-voice-call');videoCall.classList.add('bc-chat-video-call');toggle.classList.add('bc-chat-more');const favoriteButton=$('favorite-current-chat');if(favoriteButton){favoriteButton.classList.add('bc-chat-favorite-button');box.appendChild(favoriteButton);}box.append(videoCall,audioCall,toggle,menu);header.appendChild(box);
    }
    const composer = $('composer');
    if (composer) {
      const input = $('message-input');
      const submit = composer.querySelector('button[type="submit"]');
      // Keep one copy of each control and repair missing controls independently.
      if (!$('bc-emoji-button')) {
        const emoji=document.createElement('button');emoji.id='bc-emoji-button';emoji.type='button';emoji.className='ghost';emoji.textContent='☺';emoji.title='Choose emoji';emoji.setAttribute('aria-label','Choose emoji');
        const panel=document.createElement('div');panel.id='bc-emoji-panel';panel.className='bc-emoji-panel hidden';panel.setAttribute('role','group');panel.setAttribute('aria-label','Emoji picker');
        for(const symbol of ['😀','😂','🥰','😍','😊','😉','😭','😎','🤔','👍','🙏','❤️','🔥','🎉','👏','💯']){const item=document.createElement('button');item.type='button';item.textContent=symbol;item.addEventListener('click',()=>{if(input){const a=input.selectionStart??input.value.length,b=input.selectionEnd??input.value.length;input.setRangeText(symbol,a,b,'end');input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();}panel.classList.add('hidden');});panel.appendChild(item);}
        emoji.addEventListener('click',e=>{e.stopPropagation();panel.classList.toggle('hidden');});
        composer.insertBefore(emoji,input||composer.firstChild);composer.appendChild(panel);
        document.addEventListener('click',e=>{if(!panel.contains(e.target)&&e.target!==emoji)panel.classList.add('hidden');});
      }
      if (!$('bc-attach')) {const b=document.createElement('button');b.id='bc-attach';b.type='button';b.className='ghost';b.textContent='📎';b.title='Attach photo, video, audio or file';b.setAttribute('aria-label','Attach media');b.addEventListener('click',()=>$('bc-file-picker')?.click());composer.insertBefore(b,submit||null);}
      if (!$('bc-file-picker')) {const p=document.createElement('input');p.id='bc-file-picker';p.type='file';p.accept='image/*,video/*,audio/*,application/pdf,text/plain';p.multiple=true;p.className='hidden';p.addEventListener('change',async()=>{const files=[...(p.files||[])];if(!files.length)return;const b=$('bc-attach');if(b)b.disabled=true;try{for(const file of files)await uploadEncryptedFile(file);}catch(error){toast(error.message||'File could not be sent');}finally{if(b)b.disabled=false;p.value='';}});composer.appendChild(p);}
      if (!$('bc-camera')) {const b=document.createElement('button');b.id='bc-camera';b.type='button';b.className='ghost';b.textContent='📷';b.title='Camera';b.setAttribute('aria-label','Camera');b.addEventListener('click',()=>$('bc-camera-picker')?.click());composer.insertBefore(b,submit||null);}
      if (!$('bc-camera-picker')) {const p=document.createElement('input');p.id='bc-camera-picker';p.type='file';p.accept='image/*,video/*';p.setAttribute('capture','environment');p.className='hidden';p.addEventListener('change',async()=>{const file=p.files?.[0];if(!file)return;const b=$('bc-camera');if(b)b.disabled=true;try{await uploadEncryptedFile(file);}catch(error){toast(error.message||'Media could not be sent');}finally{if(b)b.disabled=false;p.value='';}});composer.appendChild(p);}
      if (!$('bc-voice-note')) {const b=document.createElement('button');b.id='bc-voice-note';b.type='button';b.className='ghost';b.textContent='🎙';b.title='Record voice message';b.setAttribute('aria-label','Record voice message');b.addEventListener('click',()=>void toggleVoiceRecording(b).catch(error=>toast(error.message||'Voice recording failed')));composer.appendChild(b);}
      if (input && submit && !input.dataset.bcComposerModeBound) {
        input.dataset.bcComposerModeBound='1';
        const sync=()=>{const hasText=!!input.value.trim();$('bc-voice-note')?.classList.toggle('hidden',hasText);submit.classList.toggle('hidden',!hasText);};
        input.addEventListener('input',sync);sync();
      }
      // Explicit WhatsApp order: emoji, text, attachment, camera, mic/send.
      const emoji=$('bc-emoji-button'),attach=$('bc-attach'),picker=$('bc-file-picker'),camera=$('bc-camera'),cameraPicker=$('bc-camera-picker'),voice=$('bc-voice-note');
      if(emoji&&input)composer.insertBefore(emoji,input);
      if(input)composer.appendChild(input);
      if(attach)composer.appendChild(attach);
      if(camera)composer.appendChild(camera);
      if(voice)composer.appendChild(voice);
      if(submit){submit.textContent='➤';submit.setAttribute('aria-label','Send message');composer.appendChild(submit);}
      if(picker)composer.appendChild(picker);
      if(cameraPicker)composer.appendChild(cameraPicker);
      if(emoji){const panel=$('bc-emoji-panel');if(panel)composer.appendChild(panel);}
    }
    // Bind both pre-existing HTML controls and dynamically-created controls.
    if (composer && !composer.dataset.bcActionDelegationBound) {
      composer.dataset.bcActionDelegationBound = '1';
      composer.addEventListener('click', event => {
        const button = event.target.closest('#bc-attach,#bc-camera,#bc-voice-note');
        if (!button) return;
        event.preventDefault();
        if (button.id === 'bc-attach') $('bc-file-picker')?.click();
        if (button.id === 'bc-camera') $('bc-camera-picker')?.click();
        if (button.id === 'bc-voice-note') void toggleVoiceRecording(button).catch(error => toast(error.message || 'Voice recording failed'));
      });
      composer.addEventListener('change', async event => {
        const picker = event.target;
        if (picker.id !== 'bc-file-picker' && picker.id !== 'bc-camera-picker') return;
        const files = picker.id === 'bc-file-picker' ? Array.from(picker.files || []) : [picker.files?.[0]].filter(Boolean);
        if (!files.length) return;
        const button = $(picker.id === 'bc-file-picker' ? 'bc-attach' : 'bc-camera');
        if (button) button.disabled = true;
        try { for (const file of files) await uploadEncryptedFile(file); }
        catch (error) { toast(error.message || 'Media could not be sent'); }
        finally { if (button) button.disabled = false; picker.value = ''; }
      });
    }
    // Static call buttons were previously rendered without click handlers in some cached layouts.
    // Bind them by selector every time the chat header is repaired, exactly once per element.
    const bindCallButton = (selector, type) => {
      document.querySelectorAll(selector).forEach(button => {
        if (button.dataset.bcCallBound === '1') return;
        button.dataset.bcCallBound = '1';
        button.addEventListener('click', event => {
          event.preventDefault();
          button.disabled = true;
          void startCall(type).catch(error => { console.error('[BC call start]', error); toast(error.message || 'Could not start call'); })
            .finally(() => { button.disabled = false; });
        });
      });
    };
    // Repair controls independently on every open; do not assume a previous partial mount succeeded.
    const activeHeader = document.querySelector('#chat .chat-head');
    let activeActions = $('bc-chat-actions');
    if (activeHeader && !activeActions) {
      activeActions = document.createElement('div');
      activeActions.id = 'bc-chat-actions'; activeActions.className = 'bc-chat-actions';
      activeHeader.appendChild(activeActions);
    }
    if (activeActions) {
      const favorite = $('favorite-current-chat');
      if (favorite && favorite.parentElement !== activeActions) { favorite.classList.add('bc-chat-favorite-button'); activeActions.prepend(favorite); }
      if (!activeActions.querySelector('.bc-chat-video-call')) {
        const video=document.createElement('button'); video.type='button'; video.className='bc-chat-call-button bc-chat-video-call'; video.title='Video call'; video.setAttribute('aria-label','Video call'); video.textContent='▣';
        activeActions.appendChild(video);
      }
      if (!activeActions.querySelector('.bc-chat-voice-call')) {
        const audio=document.createElement('button'); audio.type='button'; audio.className='bc-chat-call-button bc-chat-voice-call'; audio.title='Voice call'; audio.setAttribute('aria-label','Voice call'); audio.textContent='☎';
        activeActions.appendChild(audio);
      }
      if (!activeActions.querySelector('#bc-chat-menu-toggle')) {
        const more=document.createElement('button'); more.type='button'; more.id='bc-chat-menu-toggle'; more.className='bc-chat-more'; more.title='More options'; more.setAttribute('aria-label','More chat options'); more.textContent='⋮'; activeActions.appendChild(more);
      }
      let menu=activeActions.querySelector('#bc-chat-menu');
      let more=activeActions.querySelector('#bc-chat-menu-toggle');
      if(!more){more=document.createElement('button');more.type='button';more.id='bc-chat-menu-toggle';more.className='bc-chat-more';more.title='More options';more.setAttribute('aria-label','More chat options');more.textContent='⋮';activeActions.appendChild(more);}
      if(!menu){
        menu=document.createElement('div');menu.id='bc-chat-menu';menu.className='bc-chat-menu hidden';menu.setAttribute('role','menu');
        for(const [key,label] of [['pin','📌 Pin chat'],['mute','🔕 Mute chat'],['archive','📥 Archive chat'],['lock','🔒 App Lock'],['favorite','☆ Favorite'],['clear','🧹 Clear chat']]){
          const item=document.createElement('button');item.type='button';item.dataset.chatAction=key;item.setAttribute('role','menuitem');item.textContent=label;menu.appendChild(item);
        }
        activeActions.appendChild(menu);
      }
      if(!more.dataset.bound){
        more.dataset.bound='1';
        more.addEventListener('click',event=>{event.stopPropagation();const opening=menu.classList.contains('hidden');menu.classList.toggle('hidden');more.setAttribute('aria-expanded',String(opening));});
        document.addEventListener('click',event=>{if(!activeActions.contains(event.target)){menu.classList.add('hidden');more.setAttribute('aria-expanded','false');}});
        menu.addEventListener('click',async event=>{
          const item=event.target.closest('[data-chat-action]');if(!item)return;
          const action=item.dataset.chatAction,id=currentConversation();menu.classList.add('hidden');more.setAttribute('aria-expanded','false');
          try{
            if(action==='favorite'){$('favorite-current-chat')?.click();return;}
            if(action==='clear'){$('clear-current-chat')?.click();return;}
            if(action==='lock'){
              const selected=isChatInAppLock(id);let pinHash=localStorage.getItem(appLockPinKey);
              if(!pinHash){const pin=prompt('Create your personal 4–8 digit App Lock PIN:');if(!pin)return;if(!/^\\d{4,8}$/.test(pin))throw new Error('PIN must contain 4 to 8 digits.');if(pin!==prompt('Confirm your App Lock PIN:'))throw new Error('PINs do not match.');pinHash=await hashPin(pin);localStorage.setItem(appLockPinKey,pinHash);}
              else{const pin=prompt('Enter your personal App Lock PIN to '+(selected?'remove':'add')+' this chat:');if(pin===null)return;if(await hashPin(pin)!==pinHash)throw new Error('Incorrect App Lock PIN.');}
              if(selected){localStorage.removeItem(appLockChatKey(id));localStorage.removeItem(chatLockKey(id));toast('Chat removed from your App Lock.');}
              else{localStorage.setItem(appLockChatKey(id),'1');localStorage.removeItem(chatLockKey(id));toast('Chat added to your App Lock.');}
              await refreshAppLockCount();if(window.BC_REFRESH_SIDEBAR)await window.BC_REFRESH_SIDEBAR();return;
            }
            if(action==='pin'){const {data:m,error}=await db().from('bc_conversation_members').select('pinned_at').eq('conversation_id',id).eq('user_id',me.id).single();if(error)throw error;await updateMembership({pinned_at:m.pinned_at?null:new Date().toISOString()});toast(m.pinned_at?'Chat unpinned.':'Chat pinned.');}
            if(action==='mute'){const {data:m,error}=await db().from('bc_conversation_members').select('muted_until').eq('conversation_id',id).eq('user_id',me.id).single();if(error)throw error;const muted=!!m.muted_until&&new Date(m.muted_until)>new Date();await updateMembership({muted_until:muted?null:new Date(Date.now()+7*86400000).toISOString()});toast(muted?'Chat notifications unmuted.':'Chat muted for 7 days.');}
            if(action==='archive'){const {data:m,error}=await db().from('bc_conversation_members').select('archived_at').eq('conversation_id',id).eq('user_id',me.id).single();if(error)throw error;const archived=!!m.archived_at;await updateMembership({archived_at:archived?null:new Date().toISOString()});toast(archived?'Chat unarchived.':'Chat archived.');if(!archived){window.BC_SHOW_ARCHIVED=false;$('chat')?.classList.add('hidden');$('welcome')?.classList.remove('hidden');document.querySelector('.workspace')?.classList.remove('chat-open');}}
            await syncChatActionButtons();if(window.BC_REFRESH_SIDEBAR)await window.BC_REFRESH_SIDEBAR();
          }catch(error){toast(error.message||'Chat action failed.');}
        });
      }
    }
    // Mount each composer control separately so one missing button cannot suppress the others.
    const activeComposer=$('composer');
    if(activeComposer){
      if(!$('bc-attach')){const b=document.createElement('button');b.id='bc-attach';b.type='button';b.className='ghost';b.textContent='📎';b.title='Attach photo, video, audio or file';b.addEventListener('click',()=>$('bc-file-picker')?.click());activeComposer.insertBefore(b,activeComposer.querySelector('button[type="submit"]'));}
      if(!$('bc-file-picker')){const p=document.createElement('input');p.id='bc-file-picker';p.type='file';p.accept='image/*,video/*,audio/*,application/pdf,text/plain';p.multiple=true;p.className='hidden';p.addEventListener('change',async()=>{const files=[...(p.files||[])];if(!files.length)return;const b=$('bc-attach');if(b)b.disabled=true;try{for(const file of files)await uploadEncryptedFile(file);}catch(error){toast(error.message||'File could not be sent');}finally{if(b)b.disabled=false;p.value='';}});activeComposer.appendChild(p);}
      if(!$('bc-camera')){const b=document.createElement('button');b.id='bc-camera';b.type='button';b.className='ghost';b.textContent='📷';b.title='Camera';b.setAttribute('aria-label','Camera');b.addEventListener('click',()=>$('bc-camera-picker')?.click());activeComposer.insertBefore(b,activeComposer.querySelector('button[type="submit"]'));}
      if(!$('bc-camera-picker')){const p=document.createElement('input');p.id='bc-camera-picker';p.type='file';p.accept='image/*,video/*';p.setAttribute('capture','environment');p.className='hidden';p.addEventListener('change',async()=>{const file=p.files?.[0];if(!file)return;const b=$('bc-camera');if(b)b.disabled=true;try{await uploadEncryptedFile(file);}catch(error){toast(error.message||'Media could not be sent');}finally{if(b)b.disabled=false;p.value='';}});activeComposer.appendChild(p);}
      if(!$('bc-voice-note')){const b=document.createElement('button');b.id='bc-voice-note';b.type='button';b.className='ghost';b.textContent='🎙';b.title='Record voice message';b.setAttribute('aria-label','Record voice message');b.addEventListener('click',()=>void toggleVoiceRecording(b).catch(error=>toast(error.message||'Voice recording failed')));activeComposer.appendChild(b);}
    }
    const createCommunityButton = $('bc-create-community'); if (createCommunityButton && !createCommunityButton.dataset.bound) { createCommunityButton.dataset.bound = '1'; createCommunityButton.addEventListener('click', () => void createGroup().catch(e => toast(e.message || e))); }
    const chat = $('chat');
    if (chat && !$('bc-call-panel')) {
      const panel = document.createElement('div'); panel.id = 'bc-call-panel'; panel.className = 'bc-call-panel hidden';
      panel.innerHTML = '<strong id="bc-call-state">Call</strong><div class="bc-call-video-grid"><video id="bc-local-video" autoplay playsinline muted></video><video id="bc-remote-video" autoplay playsinline></video></div><audio id="bc-remote-audio" autoplay playsinline></audio><button id="bc-end-call" type="button" class="danger">End call</button>';
      chat.insertBefore(panel, $('messages'));
      $('bc-end-call').addEventListener('click', () => void closeCall(true));
    }
  };
  // Expose a guarded, repeatable initializer so the main app can recover controls
  // after cached-script restores, authentication, or a conversation DOM update.
  // BC_START_CALL is exported immediately after startCall is defined above.
  window.BC_UPLOAD_ENCRYPTED_FILE = file => uploadEncryptedFile(file);
  window.BC_TOGGLE_VOICE_RECORDING = button => toggleVoiceRecording(button);
  window.BC_ENSURE_CHAT_CONTROLS = () => {
    try { addControls(); return true; }
    catch (error) { console.error('[BC chat controls mount]', error); return false; }
  };
  window.addEventListener('bc:conversation-opened',event=>{
    window.BC_ENSURE_CHAT_CONTROLS?.();
    void syncChatActionButtons();
    const openedId=event.detail?.conversationId||currentConversation();if(openedId)void showChatLock(openedId);
    const button=$('bc-add-group-members');
    if(button)button.hidden=event.detail?.kind!=='group';
  });
  // The main app announces successful auth after restoring its session.
  // Re-run feature initialization here so the Updates composer is always mounted.
  window.addEventListener('bc:authenticated', async () => {
    try {
      const sessionUser = window.BC_USER || await getUser();
      if (sessionUser) me = sessionUser;
      if (!me) return;
      window.BC_ENSURE_CHAT_CONTROLS?.();
      await loadStatuses();
    } catch (error) {
      console.warn('[BC status restore]', error);
      const root = $('bc-status-list');
      if (root) root.textContent = 'Updates could not load. Please refresh and try again.';
    }
  });
  const init = async () => {
    // Mount the chat UI immediately; do not wait for Supabase auth/network.
    // The previous ordering left the WhatsApp controls absent whenever getUser()
    // was slow or rejected on a mobile connection.
    window.BC_ENSURE_CHAT_CONTROLS?.();
    const observer = new MutationObserver(() => window.BC_ENSURE_CHAT_CONTROLS?.());
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('bc:conversation-opened', () => window.BC_ENSURE_CHAT_CONTROLS?.());
    window.addEventListener('online', () => {
      if (me && !window.BC_ACTIVE_CALL_CHANNEL) void ensureCallSubscription();
    });
    try {
      await getUser();
      if (me) {
        window.BC_ENSURE_CHAT_CONTROLS?.();
        await ensureCallSubscription();
        await loadStatuses();
      }
    } catch (error) {
      console.warn('[BC feature pack auth init]', error);
      // UI controls remain available; authenticated actions will show their own
      // sign-in/network error rather than silently disappearing.
    }
    db().auth.onAuthStateChange(async (_event, session) => {
      me = session?.user || null;
      if (me) {
        window.BC_ENSURE_CHAT_CONTROLS?.();
        await ensureCallSubscription();
      } else {
        await closeCall(false);
        if (window.BC_ACTIVE_CALL_CHANNEL) {
          await db().removeChannel(window.BC_ACTIVE_CALL_CHANNEL);
          window.BC_ACTIVE_CALL_CHANNEL = null;
        }
      }
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(() => void init().catch(e => console.warn('[BC feature pack]', e)), 100));
  else setTimeout(() => void init().catch(e => console.warn('[BC feature pack]', e)), 100);
})();
