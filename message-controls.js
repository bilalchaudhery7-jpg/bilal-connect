'use strict';
(() => {
  const db = () => window.db;
  const $ = id => document.getElementById(id);
  const toast = s => { const n=$('toast'); if(n){n.textContent=s;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),2600);} };
  const enc = new TextEncoder();
  const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
  const un64 = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  let busy = false;
  async function refreshControls() {
    if (!window.BC_REPLY_TO) $('bc-reply-composer-preview')?.remove();
    if (busy || !window.BC_ACTIVE_USER?.() || !window.BC_ACTIVE_CONVERSATION) return;
    busy = true;
    try {
      const me=window.BC_ACTIVE_USER(), conv=window.BC_ACTIVE_CONVERSATION;
      const bubbles=[...document.querySelectorAll('#messages .bubble[data-message-id]')];
      for(const bubble of bubbles) {
        if(bubble.dataset.controlsReady) continue;
        bubble.dataset.controlsReady='1';
        const id=bubble.dataset.messageId, tools=bubble.querySelector('.message-tools');
        if(!tools) continue;
        const reply=document.createElement('button'); reply.className='message-tool'; reply.type='button'; reply.textContent='↩'; reply.title='Reply / comment'; reply.onclick=async()=>{window.BC_REPLY_TO=id;const input=$('message-input'),form=input?.closest('form');if(form){let bar=$('bc-reply-composer-preview');if(!bar){bar=document.createElement('div');bar.id='bc-reply-composer-preview';bar.className='bc-reply-composer-preview';form.parentNode.insertBefore(bar,form);}bar.textContent='Loading message…';try{const {data:msg,error}=await db().from('bc_messages').select('id,conversation_id,sender_id,ciphertext,nonce').eq('id',id).single();if(error)throw error;const plain=await decrypt(msg);const {data:profile}=await db().from('bc_profiles').select('display_name,username').eq('user_id',msg.sender_id).maybeSingle();bar.replaceChildren();const label=document.createElement('strong');label.textContent='Replying to '+(profile?.display_name||profile?.username||'message');const preview=document.createElement('span');preview.textContent=plain.slice(0,160);const cancel=document.createElement('button');cancel.type='button';cancel.textContent='×';cancel.title='Cancel reply';cancel.onclick=()=>{window.BC_REPLY_TO=null;bar.remove();input.placeholder='Write an encrypted message…';};bar.append(label,preview,cancel);}catch(e){bar.textContent='Reply selected · '+(e.message||'Preview unavailable');}input.placeholder='Write your reply…';input.focus();}}; tools.append(reply);
        if(bubble.classList.contains('mine')) {
          const edit=document.createElement('button'); edit.className='message-tool'; edit.type='button'; edit.textContent='Edit'; edit.onclick=async()=>{
            try {
              const {data:msg,error}=await db().from('bc_messages').select('id,conversation_id,sender_id,ciphertext,nonce').eq('id',id).single(); if(error) throw error;
              const plain=await decrypt(msg); const next=prompt('Edit message:',plain); if(next===null||!next.trim()||next===plain)return;
              const encrypted=await window.BC_ENCRYPT_FOR_CONVERSATION(next.trim(),conv,id);
              const env=await db().from('bc_message_envelopes').upsert(encrypted.envelopes,{onConflict:'message_id,recipient_device_id'}); if(env.error)throw env.error;
              const upd=await db().from('bc_messages').update({ciphertext:encrypted.ciphertext,nonce:encrypted.nonce,edited_at:new Date().toISOString()}).eq('id',id).eq('sender_id',me.id); if(upd.error)throw upd.error;
              await window.BC_REFRESH_MESSAGES();
            } catch(e){toast('Edit failed: '+e.message)}
          }; tools.append(edit);
          const del=document.createElement('button'); del.className='message-tool'; del.type='button'; del.textContent='Delete'; del.onclick=async()=>{
            if(!confirm('Delete this message for everyone?'))return;
            const r=await db().from('bc_messages').update({deleted_at:new Date().toISOString()}).eq('id',id).eq('sender_id',me.id);
            if(r.error)toast(r.error.message);else await window.BC_REFRESH_MESSAGES();
          }; tools.append(del);
        }
      }
      const {data:settings}=await db().from('bc_user_settings').select('read_receipts_enabled').eq('user_id',me.id).maybeSingle();
      const idsOwn=bubbles.filter(b=>b.classList.contains('mine')).map(b=>b.dataset.messageId);
      if(idsOwn.length) {
        const {data:receipts}=await db().from('bc_message_receipts').select('message_id,read_at,delivered_at').in('message_id',idsOwn);
        const byMessage=new Map((receipts||[]).map(r=>[r.message_id,r]));
        for(const bubble of bubbles.filter(b=>b.classList.contains('mine'))) {
          let status=bubble.querySelector('.bc-receipt-status');
          if(!status){status=document.createElement('small');status.className='bc-receipt-status';bubble.append(status);}
          const receipt=byMessage.get(bubble.dataset.messageId);
          status.textContent=receipt?.read_at?' ✓✓':receipt?.delivered_at?' ✓':'';
          status.title=receipt?.read_at?'Read':receipt?.delivered_at?'Delivered':'Sent';
        }
      }
      const {data:replyRows}=await db().from('bc_messages').select('id,reply_to').in('id',bubbles.map(b=>b.dataset.messageId)).not('reply_to','is',null);
      for(const row of replyRows||[]) {
        const bubble=bubbles.find(b=>b.dataset.messageId===row.id);
        if(!bubble||bubble.querySelector('.bc-reply-preview'))continue;
        const {data:parent}=await db().from('bc_messages').select('id,conversation_id,sender_id,ciphertext,nonce').eq('id',row.reply_to).maybeSingle();
        const preview=document.createElement('small');preview.className='bc-reply-preview';preview.textContent='↪ Replying to a message';
        if(parent){try{preview.textContent='↪ '+(await decrypt(parent)).slice(0,90)}catch{}}
        bubble.insertBefore(preview,bubble.firstChild);
      }
      if(settings?.read_receipts_enabled!==false && bubbles.length) {
        const ids=bubbles.filter(b=>!b.classList.contains('mine')).map(b=>b.dataset.messageId);
        if(ids.length) {
          const now=new Date().toISOString();
          const r=await db().from('bc_message_receipts').upsert(ids.map(message_id=>({message_id,user_id:me.id,delivered_at:now,read_at:now})),{onConflict:'message_id,user_id'});
          if(r.error)console.warn('Read receipts:',r.error.message);
        }
      }
    } finally {busy=false;}
  }
  async function decrypt(m) {
    const cryptoState=window.BC_GET_CRYPTO?.(); if(!cryptoState?.identity||!cryptoState?.device) throw new Error('Device keys unavailable');
    const {data:env,error}=await db().from('bc_message_envelopes').select('envelope_ciphertext').eq('message_id',m.id).eq('recipient_device_id',cryptoState.device).maybeSingle();
    if(error||!env)throw new Error('Message key unavailable on this device');
    const e=JSON.parse(env.envelope_ciphertext);
    const peer=await crypto.subtle.importKey('jwk',e.epk,{name:'ECDH',namedCurve:'P-256'},false,[]);
    const bits=await crypto.subtle.deriveBits({name:'ECDH',public:peer},cryptoState.identity.prekeyPair.privateKey,256);
    const material=await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);
    const wrap=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode(m.conversation_id),info:enc.encode('bilal-connect-envelope-v1')},material,{name:'AES-GCM',length:256},false,['decrypt']);
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(e.iv)},wrap,un64(e.ct));
    const key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(m.nonce),additionalData:enc.encode(m.conversation_id+':'+m.id)},key,un64(m.ciphertext));
    return new TextDecoder().decode(plain);
  }
  const target=$('messages');
  if(target) new MutationObserver(()=>refreshControls()).observe(target,{childList:true,subtree:true});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&window.BC_REPLY_TO){window.BC_REPLY_TO=null;$('bc-reply-composer-preview')?.remove();$('message-input').placeholder='Write an encrypted message…';}});
  setInterval(()=>{if($('chat')&&!$('chat').classList.contains('hidden'))refreshControls()},4000);
})();