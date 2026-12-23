'use strict';
/* Bilal Connect feature pack: group creation, per-user chat controls and WebRTC calls.
   Media uses WebRTC DTLS-SRTP. A production TURN relay must be configured for reliable calls
   across restrictive mobile/carrier networks. */
(() => {
  const db = () => window.db;
  let me = null, call = null, pc = null, localStream = null, signalChannel = null, seenSignals = new Set();
  const $ = id => document.getElementById(id);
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
  const closeCall = async (notifyPeer = true) => {
    try {
      if (notifyPeer && call?.peerId) await sendSignal('hangup', {}, call.peerId);
      if (call?.id) {
        await db().from('bc_call_sessions').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', call.id);
      }
      if (pc) pc.close();
      if (localStream) localStream.getTracks().forEach(track => track.stop());
      pc = null; localStream = null; call = null;
      $('bc-call-panel')?.classList.add('hidden');
      if (window.BC_ACTIVE_CALL_CHANNEL) {
        await db().removeChannel(window.BC_ACTIVE_CALL_CHANNEL);
        window.BC_ACTIVE_CALL_CHANNEL = null;
      }
    } catch (error) { console.warn('[BC call cleanup]', error); }
  };
  const addIce = async candidate => {
    if (!call?.peerId || !call?.id) return;
    await sendSignal('ice', candidate.toJSON ? candidate.toJSON() : candidate, call.peerId);
  };
  const createPeer = async peerId => {
    pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pc.onicecandidate = event => { if (event.candidate) void addIce(event.candidate).catch(e => toast(e.message)); };
    pc.ontrack = event => {
      let audio = $('bc-remote-audio');
      if (!audio) {
        audio = document.createElement('audio'); audio.id = 'bc-remote-audio'; audio.autoplay = true; audio.playsInline = true;
        $('bc-call-panel').appendChild(audio);
      }
      audio.srcObject = event.streams[0];
      void audio.play().catch(() => toast('Tap the call panel to enable speaker audio.'));
    };
    pc.onconnectionstatechange = () => {
      const status = $('bc-call-state');
      if (status) status.textContent = 'Call: ' + pc.connectionState;
      if (['failed','closed'].includes(pc.connectionState)) void closeCall(false);
    };
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.type === 'video' });
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    const localVideo = $('bc-local-video');
    if (localVideo && call.type === 'video') { localVideo.srcObject = localStream; localVideo.muted = true; }
    return pc;
  };
  const acceptOffer = async row => {
    const payload = row.payload || {};
    call = { id: row.call_id, peerId: row.sender_id, type: payload.call_type || 'audio' };
    $('bc-call-panel')?.classList.remove('hidden');
    $('bc-call-state').textContent = 'Incoming ' + call.type + ' call';
    if (!confirm('Incoming ' + call.type + ' call. Accept?')) {
      await sendSignal('busy', {}, row.sender_id, row.call_id);
      await closeCall(false);
      return;
    }
    await createPeer(row.sender_id);
    await pc.setRemoteDescription(payload.description);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await sendSignal('answer', { description: pc.localDescription }, row.sender_id, row.call_id);
    await db().from('bc_call_sessions').update({ status: 'accepted' }).eq('id', row.call_id);
  };
  const handleSignal = async row => {
    if (!row || row.recipient_id !== me?.id || seenSignals.has(row.id)) return;
    seenSignals.add(row.id);
    try {
      if (row.signal_type === 'offer') return await acceptOffer(row);
      if (!call || call.id !== row.call_id) return;
      if (row.signal_type === 'answer' && pc && !pc.currentRemoteDescription) {
        await pc.setRemoteDescription(row.payload.description);
      } else if (row.signal_type === 'ice' && pc && row.payload) {
        await pc.addIceCandidate(row.payload);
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
    $('bc-call-panel').classList.remove('hidden');
    $('bc-call-state').textContent = 'Calling…';
    await createPeer(peer.user_id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await sendSignal('offer', { description: pc.localDescription, call_type: type }, peer.user_id);
  };
  const ensureCallSubscription = async () => {
    if (!me) return;
    if (window.BC_ACTIVE_CALL_CHANNEL) await db().removeChannel(window.BC_ACTIVE_CALL_CHANNEL);
    window.BC_ACTIVE_CALL_CHANNEL = db().channel('bc-calls-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bc_call_signals', filter: 'recipient_id=eq.' + me.id }, payload => void handleSignal(payload.new))
      .subscribe();
    const since = new Date(Date.now() - 90000).toISOString();
    const { data } = await db().from('bc_call_signals').select('*').eq('recipient_id', me.id).eq('signal_type', 'offer').gt('created_at', since).order('created_at', { ascending: true }).limit(5);
    for (const row of (data || [])) {
      const { data: session } = await db().from('bc_call_sessions').select('status').eq('id', row.call_id).maybeSingle();
      if (session?.status === 'ringing') await handleSignal(row);
    }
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
  const addControls = () => {
    const sideHeading = document.querySelector('.side-heading');
    if (sideHeading && !$('bc-new-group')) {
      const group = document.createElement('button'); group.id = 'bc-new-group'; group.className = 'round'; group.title = 'Create group'; group.textContent = '👥';
      group.addEventListener('click', () => void createGroup().catch(e => toast(e.message)));
      sideHeading.appendChild(group);
    }
    const header = document.querySelector('.chat-head');
    if (header && !$('bc-chat-actions')) {
      const box = document.createElement('div'); box.id = 'bc-chat-actions'; box.className = 'bc-chat-actions';
      [['📞','Audio call','audio'],['📹','Video call','video'],['📌','Pin chat','pin'],['🔕','Mute chat','mute'],['📥','Archive','archive']].forEach(([label,title,action]) => {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'ghost'; button.textContent = label; button.title = title;
        button.addEventListener('click', () => {
          const actions = {
            audio: () => startCall('audio'),
            video: () => startCall('video'),
            pin: () => updateMembership({ pinned_at: new Date().toISOString() }),
            mute: () => updateMembership({ muted_until: new Date(Date.now()+7*86400000).toISOString() }),
            archive: () => updateMembership({ archived_at: new Date().toISOString() })
          };
          Promise.resolve(actions[action]()).catch(e => toast(e.message || 'Action failed'));
        });
        box.appendChild(button);
      });
      header.appendChild(box);
    }
    const chat = $('chat');
    if (chat && !$('bc-call-panel')) {
      const panel = document.createElement('div'); panel.id = 'bc-call-panel'; panel.className = 'bc-call-panel hidden';
      panel.innerHTML = '<strong id="bc-call-state">Call</strong><video id="bc-local-video" autoplay playsinline muted></video><button id="bc-end-call" type="button" class="danger">End call</button>';
      chat.insertBefore(panel, $('messages'));
      $('bc-end-call').addEventListener('click', () => void closeCall(true));
    }
  };
  const init = async () => {
    await getUser();
    if (me) {
      addControls();
      await ensureCallSubscription();
    }
    const observer = new MutationObserver(() => { if (me) addControls(); });
    observer.observe(document.body, { childList: true, subtree: true });
    db().auth.onAuthStateChange(async (_event, session) => {
      me = session?.user || null;
      if (me) {
        addControls();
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
