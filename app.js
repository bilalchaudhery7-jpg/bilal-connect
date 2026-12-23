'use strict';
const SUPABASE_URL=window.BC_CONFIG.url, SUPABASE_KEY=window.BC_CONFIG.key;
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce',storage:window.localStorage}});window.db=db;
const $=id=>document.getElementById(id);let user=null,profile=null,view='chats',active=null,channel=null,device=null,identity=null,authMode='login',authInProgress=false;
const enc=new TextEncoder(),dec=new TextDecoder();
function applyAppearance(mode){
 const theme=mode==='light'?'light':'dark';
 document.documentElement.dataset.theme=theme;
 try{localStorage.setItem('bc-appearance',theme)}catch{}
 document.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===theme)));
}
let savedAppearance='dark';try{savedAppearance=localStorage.getItem('bc-appearance')||'dark'}catch{}
applyAppearance(savedAppearance);
document.addEventListener('click',e=>{
 const choice=e.target.closest('[data-theme-choice]');if(!choice)return;
 applyAppearance(choice.dataset.themeChoice);
 toast(choice.dataset.themeChoice==='light'?'White mode enabled.':'Dark mode enabled.');
});

function toast(t){const n=$('toast');n.textContent=t;n.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>n.classList.remove('show'),2800)}
function b64(a){return btoa(String.fromCharCode(...new Uint8Array(a)))}
function un64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
function uuid(){return crypto.randomUUID()}
function setAuthMessage(t,error=false){$('auth-message').textContent=t;$('auth-message').classList.toggle('error',error)}
let bcPushLoadPromise=null;
function loadScriptOnce(id,src){return new Promise((resolve,reject)=>{if(document.getElementById(id))return resolve();const s=document.createElement('script');s.id=id;s.src=src;s.async=true;s.onload=resolve;s.onerror=()=>reject(new Error('Could not load '+src));document.head.appendChild(s)})}
function ensurePushIntegration(){
 if(bcPushLoadPromise)return bcPushLoadPromise;
 bcPushLoadPromise=(async()=>{
  if(window.Capacitor?.isNativePlatform?.()){
   await loadScriptOnce('bc-onesignal-native','./onesignal-native.js');
   const until=Date.now()+12000;
   while(!window.bcRequestNativePushOnSignup&&Date.now()<until)await new Promise(r=>setTimeout(r,100));
   return window.BilalConnectOneSignal||null;
  }
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  await loadScriptOnce('bc-onesignal-web-sdk','https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js');
  await loadScriptOnce('bc-onesignal-web-client','./onesignal-client.js');
  return window.BCOneSignalReady||null;
 })().catch(error=>{bcPushLoadPromise=null;console.warn('[Bilal Connect] Push integration deferred:',error);return null});
 return bcPushLoadPromise;
}
async function requestPushOnSignup(){try{await ensurePushIntegration();if(window.Capacitor?.isNativePlatform?.())await window.bcRequestNativePushOnSignup?.();else{await window.BCOneSignalReady;await window.bcEnablePushNotifications?.()}}catch(e){console.warn('Signup push permission was not enabled:',e)}}
function onlyGmail(v){return /^[a-z0-9._%+-]+@gmail\.com$/i.test(v)}
function showAuth(){user=null;window.BC_USER=null;window.BC_ACTIVE_CONVERSATION=null;$('app').classList.add('hidden');$('auth').classList.remove('hidden')}
function showApp(){ window.BC_USER=user;window.BC_REFRESH_SIDEBAR=loadSidebar;$('auth').classList.add('hidden');$('app').classList.remove('hidden');$('my-email').textContent=user.email||'';loadSidebar();window.dispatchEvent(new Event('bc:authenticated'));void ensurePushIntegration(); }
async function ensureProfile(){const {data,error}=await db.rpc('bc_get_profile',{p_user_id:user.id});if(error)throw error;const existing=Array.isArray(data)?data[0]:data;if(existing){profile=existing;return}
 const base=(user.user_metadata?.full_name||user.email.split('@')[0]).replace(/[^a-z0-9_]/gi,'').slice(0,18)||'member';
 const row={user_id:user.id,display_name:user.user_metadata?.full_name||user.email.split('@')[0],username:base+'_'+user.id.slice(0,5).toLowerCase(),about:''};
 const r=await db.from('bc_profiles').upsert(row,{onConflict:'user_id'});if(r.error)throw r.error;profile={...row};}
function authTabs(){document.querySelectorAll('[data-auth-tab]').forEach(b=>b.onclick=()=>{authMode=b.dataset.authTab;document.querySelectorAll('[data-auth-tab]').forEach(x=>x.classList.toggle('active',x===b));$('name-wrap').classList.toggle('hidden',authMode!=='signup');$('auth-submit').textContent=authMode==='signup'?'Create account':'Login';$('password').autocomplete=authMode==='signup'?'new-password':'current-password';setAuthMessage('')})}
window.BC_AUTH_HANDLER_READY=true;
$('auth-form').addEventListener('submit',async e=>{e.preventDefault();const email=$('email').value.trim().toLowerCase(),password=$('password').value;if(!onlyGmail(email))return setAuthMessage('Please use a Gmail address ending in @gmail.com.',true);$('auth-submit').disabled=true;authInProgress=true;setAuthMessage('Please wait…');try{if(authMode==='signup'){const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:$('display-name').value.trim()},emailRedirectTo:location.origin+location.pathname}});if(error)throw error;if(data.session){user=data.user;await ensureProfile();await setupDevice();await requestPushOnSignup();showApp()}else setAuthMessage('Account created. Verify your Gmail inbox, then log in.')}else{const loginResult=await Promise.race([db.auth.signInWithPassword({email,password}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Login server did not respond in 25 seconds. Check your internet connection and try again.')),25000))]);const {data,error}=loginResult;if(error)throw error;user=data.user;window.BC_USER=user;try{await ensureProfile()}catch(profileError){console.error('[Bilal Connect] Profile setup:',profileError)}showApp();try{await setupDevice()}catch(deviceError){console.error('[Bilal Connect] Device setup:',deviceError);toast('Login successful. Encryption device setup needs attention: '+(deviceError.message||'unknown error'))}}}catch(err){setAuthMessage(err.message||'Authentication failed',true)}finally{authInProgress=false;$('auth-submit').disabled=false}});
$('google-login').onclick=async()=>{try{setAuthMessage('Opening Google…');const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname,queryParams:{prompt:'select_account'}}});if(error)throw error}catch(e){setAuthMessage(e.message,true)}};
$('signout').onclick=async()=>{await db.auth.signOut();showAuth()};
$('top-settings')?.addEventListener('click',()=>document.querySelector('[data-view="settings"]')?.click());
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('bilal-connect-crypto-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function keyGet(k){const d=await openDB();return new Promise((res,rej)=>{const r=d.transaction('keys').objectStore('keys').get(k);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function keySet(k,v){const d=await openDB();return new Promise((res,rej)=>{const tx=d.transaction('keys','readwrite');tx.objectStore('keys').put(v,k);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
async function setupDevice(){let saved=await keyGet('identity:'+user.id);if(!saved){const identityPair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);const prekeyPair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);saved={identityPair,prekeyPair,deviceId:null};await keySet('identity:'+user.id,saved)}identity=saved;const identityPub=await crypto.subtle.exportKey('jwk',identity.identityPair.publicKey);const prekeyPub=await crypto.subtle.exportKey('jwk',identity.prekeyPair.publicKey);const prekeyText=JSON.stringify(prekeyPub);const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},identity.identityPair.privateKey,enc.encode(prekeyText));const fields={identity_key_public:JSON.stringify(identityPub),signed_prekey_public:prekeyText,signed_prekey_signature:b64(signature),signed_prekey_id:1,registration_id:crypto.getRandomValues(new Uint32Array(1))[0]%2147483647+1,last_seen_at:new Date().toISOString()};if(saved.deviceId){const {data,error}=await db.from('bc_devices').select('id').eq('id',saved.deviceId).eq('user_id',user.id).maybeSingle();if(error)throw error;if(data){device=data.id;const r=await db.from('bc_devices').update(fields).eq('id',device);if(r.error)throw r.error}else saved.deviceId=null}if(!saved.deviceId){const r=await db.from('bc_devices').insert({...fields,user_id:user.id,device_label:/Android|iPhone|Mobile/i.test(navigator.userAgent)?'Mobile device':'Web browser'}).select('id').single();if(r.error)throw r.error;device=r.data.id;saved.deviceId=device;await keySet('identity:'+user.id,saved)}if(window.BC_DEVICE_HEARTBEAT_TIMER)clearInterval(window.BC_DEVICE_HEARTBEAT_TIMER);window.BC_DEVICE_HEARTBEAT_TIMER=setInterval(()=>{if(user?.id&&device)db.from('bc_devices').update({last_seen_at:new Date().toISOString()}).eq('id',device).eq('user_id',user.id).is('revoked_at',null).then(({error})=>{if(error)console.warn('Device presence heartbeat:',error.message)})},60000)}
window.BC_GET_CRYPTO=()=>({identity,device,user});
async function deriveWrapKey(privateKey,publicJwk,conversationId){const peer=await crypto.subtle.importKey('jwk',JSON.parse(publicJwk),{name:'ECDH',namedCurve:'P-256'},false,[]);const bits=await crypto.subtle.deriveBits({name:'ECDH',public:peer},privateKey,256);const material=await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode(conversationId),info:enc.encode('bilal-connect-envelope-v1')},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encryptForConversation(text,conversationId,messageId){const {data:members,error}=await db.from('bc_conversation_members').select('user_id').eq('conversation_id',conversationId);if(error)throw error;const memberIds=[...new Set((members||[]).map(x=>x.user_id))];const {data:devices,error:de}=await db.from('bc_devices').select('id,user_id,identity_key_public,signed_prekey_public,signed_prekey_signature').in('user_id',memberIds).is('revoked_at',null);if(de)throw de;if(!devices?.length||!devices.some(d=>d.id===device))throw new Error('No active recipient encryption device found. Ask the other person to sign in once on their device.');const msgKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);const raw=await crypto.subtle.exportKey('raw',msgKey),iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(conversationId+':'+messageId)},msgKey,enc.encode(text));const envelopes=[];for(const d of devices){if(!d.identity_key_public||!d.signed_prekey_public||!d.signed_prekey_signature)continue;const signer=await crypto.subtle.importKey('jwk',JSON.parse(d.identity_key_public),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);const valid=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},signer,un64(d.signed_prekey_signature),enc.encode(d.signed_prekey_public));if(!valid)continue;const eph=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const wrap=await deriveWrapKey(eph.privateKey,d.signed_prekey_public,conversationId);const eiv=crypto.getRandomValues(new Uint8Array(12));const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv:eiv},wrap,raw);envelopes.push({message_id:messageId,recipient_device_id:d.id,envelope_ciphertext:JSON.stringify({v:1,epk:await crypto.subtle.exportKey('jwk',eph.publicKey),iv:b64(eiv),ct:b64(ct)})})}if(!envelopes.length)throw new Error('Recipient encryption keys are not ready.');return{ciphertext:b64(cipher),nonce:b64(iv),envelopes}}
window.BC_ACTIVE_USER=()=>user;window.BC_REFRESH_MESSAGES=loadMessages;window.BC_ENCRYPT_FOR_CONVERSATION=encryptForConversation;window.BC_SEND_ENCRYPTED=async(text,messageType='text')=>{if(!active||!user)throw new Error('Open a chat first.');const id=uuid(),encrypted=await encryptForConversation(text,active.id,id);const row={id,conversation_id:active.id,sender_id:user.id,sender_device_id:device,message_type:messageType,ciphertext:encrypted.ciphertext,nonce:encrypted.nonce,protocol_version:'BC-E2EE-P256-HKDF-AESGCM-v1',client_message_id:uuid()};const {error}=await db.from('bc_messages').insert(row);if(error)throw error;const {error:ee}=await db.from('bc_message_envelopes').insert(encrypted.envelopes);if(ee)throw ee;try{const {data:members}=await db.from('bc_conversation_members').select('user_id,muted_until').eq('conversation_id',active.id);for(const member of (members||[])){if(member.user_id===user.id)continue;const muted=member.muted_until&&new Date(member.muted_until)>new Date();if(muted)continue;void db.functions.invoke('send-push',{body:{recipient_id:member.user_id,event_type:'message',message_id:id,sender_name:profile?.display_name||user.email?.split('@')[0]||'Bilal Connect',body:messageType==='text'?'New encrypted message':('New '+messageType+' message')}}).then(({error})=>{if(error)console.warn('[BC push] Message notification failed:',error.message)});}}catch(pushError){console.warn('[BC push] Could not queue notification:',pushError)}await loadMessages();return id;};
async function decryptMessage(m){try{const {data:env,error}=await db.from('bc_message_envelopes').select('envelope_ciphertext').eq('message_id',m.id).eq('recipient_device_id',device).maybeSingle();if(error||!env)return '[Encrypted message — this device has no key envelope]';const e=JSON.parse(env.envelope_ciphertext);const wrap=await deriveWrapKey(identity.prekeyPair.privateKey,JSON.stringify(e.epk),m.conversation_id);const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(e.iv)},wrap,un64(e.ct));const key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(m.nonce),additionalData:enc.encode(m.conversation_id+':'+m.id)},key,un64(m.ciphertext));return dec.decode(plain)}catch(e){console.warn('Message decrypt failed',e);return '[Could not decrypt — verify this device key]'}}
async function loadSidebar() {
  if (!user) return;
  const { data: members, error } = await db.from('bc_conversation_members')
    .select('conversation_id,pinned_at,favorite_at,archived_at,muted_until')
    .eq('user_id', user.id).limit(100);
  if (error) {
    $('side-list').innerHTML = '<div class="empty">Could not load chats: ' + escapeHTML(error.message) + '</div>';
    return;
  }
  const visibleMembers = (members || [])
    .filter(x => {const locked=!!localStorage.getItem('bc-app-lock-chat:'+user.id+':'+x.conversation_id)||!!localStorage.getItem('bc-chat-lock:'+user.id+':'+x.conversation_id);if(window.BC_SHOW_LOCKED)return locked;if(locked)return false;return window.BC_SHOW_ARCHIVED?!!x.archived_at:!x.archived_at;})
    .sort((a, b) => Number(!!b.pinned_at) - Number(!!a.pinned_at));
  const ids = visibleMembers.map(x => x.conversation_id);
  if (!ids.length) {
    $('side-list').innerHTML = '<div class="empty">No chats yet. Tap ＋ to choose a saved contact.</div>';
    return;
  }
  const { data: convs } = await db.from('bc_conversations')
    .select('id,kind,title,updated_at').in('id', ids)
    .order('updated_at', { ascending: false }).limit(100);
  (convs || []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const { data: all } = await db.from('bc_conversation_members')
    .select('conversation_id,user_id').in('conversation_id', ids);
  const others = [...new Set((all || []).filter(x => x.user_id !== user.id).map(x => x.user_id))];
  const [{ data: profiles }, { data: contacts }, { data: recentMessages }] = await Promise.all([
    others.length ? db.from('bc_profiles').select('user_id,display_name,username,avatar_path').in('user_id', others) : Promise.resolve({ data: [] }),
    db.from('bc_contacts').select('contact_id').eq('user_id', user.id),
    db.from('bc_messages').select('id,conversation_id,sender_id').in('conversation_id', ids).is('deleted_at',null).order('sent_at',{ascending:false}).limit(500)
  ]);
  const mids=(recentMessages||[]).map(m=>m.id);
  const {data: receipts}=mids.length?await db.from('bc_message_receipts').select('message_id,read_at').eq('user_id',user.id).in('message_id',mids):{data:[]};
  const readMap=new Map((receipts||[]).map(r=>[r.message_id,r.read_at]));
  const unreadByConversation=new Map();
  (recentMessages||[]).forEach(m=>{if(m.sender_id!==user.id&&!readMap.get(m.id))unreadByConversation.set(m.conversation_id,(unreadByConversation.get(m.conversation_id)||0)+1)});
  // Favorites are per-user chat pins, separate from starred individual messages.
  const favoriteConversations=new Set(visibleMembers.filter(m=>m.favorite_at).map(m=>m.conversation_id));
  // Reuse signed avatar URLs across sidebar refreshes. Re-signing on every
  // refresh changes the URL and forces browsers to reload the same photo.
  const avatarUrls=new Map();
  window.BC_AVATAR_URL_CACHE=window.BC_AVATAR_URL_CACHE||new Map();
  await Promise.all((profiles||[]).filter(p=>p.avatar_path).map(async p=>{
    const cached=window.BC_AVATAR_URL_CACHE.get(p.avatar_path);
    if(cached&&cached.expiresAt>Date.now()+60000){avatarUrls.set(p.user_id,cached.url);return}
    const {data,error}=await db.storage.from('bc-profile-media').createSignedUrl(p.avatar_path,3600);
    if(!error&&data?.signedUrl){avatarUrls.set(p.user_id,data.signedUrl);window.BC_AVATAR_URL_CACHE.set(p.avatar_path,{url:data.signedUrl,expiresAt:Date.now()+3500000})}
  }));
  // Deduplicate direct chats by peer user id. Keep groups distinct.
  const seenDirectPeers = new Set();
  const visibleConvs = (convs || []).filter(c => {
    if (c.kind !== 'direct') return true;
    const peerIds = [...new Set((all || []).filter(x => x.conversation_id === c.id && x.user_id !== user.id).map(x => x.user_id))];
    if (peerIds.length !== 1) return true;
    if (seenDirectPeers.has(peerIds[0])) return false;
    seenDirectPeers.add(peerIds[0]);
    return true;
  });
  // One visible direct conversation per peer; legacy duplicate records are preserved.
  const nextSidebarHTML = visibleConvs.map(c => {
    const p = (profiles || []).find(x =>
      (all || []).some(a => a.conversation_id === c.id && a.user_id === x.user_id)
    );
    const name = c.title || p?.display_name || 'Private chat';
    const photo=c.kind==='direct'&&p?.avatar_path?avatarUrls.get(p.user_id):'';
    const count=unreadByConversation.get(c.id)||0;
    const favorite=favoriteConversations.has(c.id);
    return '<div class="person ' + (active?.id === c.id ? 'active' : '') +
      '" data-conv="' + c.id + '" data-kind="'+escapeHTML(c.kind)+'" data-favorite="'+(favorite?'1':'')+'"><div class="avatar">' +
      (photo?'<img src="'+escapeHTML(photo)+'" alt="">':escapeHTML(name[0] || 'C')) + '</div><div class="details"><strong>' +
      escapeHTML(name) + '</strong><small>' +
      (c.kind === 'group' ? 'Group conversation' : 'Encrypted conversation') +
      '</small></div><div class="bc-row-actions">'+
      '<button type="button" class="bc-row-action bc-row-favorite" data-row-action="favorite" aria-label="'+(favorite?'Remove favorite':'Add favorite')+'" aria-pressed="'+(favorite?'true':'false')+'" title="'+(favorite?'Remove favorite':'Add favorite')+'">'+(favorite?'★':'☆')+'</button>'+
      '<button type="button" class="bc-row-action" data-row-action="video" aria-label="Video call" title="Video call">▣</button>'+
      '<button type="button" class="bc-row-action" data-row-action="audio" aria-label="Voice call" title="Voice call">☎</button>'+
      '<button type="button" class="bc-row-action" data-row-action="more" aria-label="More chat options" title="More options">⋮</button>'+
      '</div>'+(count?'<span class="bc-unread-count">'+count+'</span>':'')+'</div>';
  }).join('') || '<div class="empty">No chats yet.</div>';
  const sideList=$('side-list');if(sideList.innerHTML!==nextSidebarHTML)sideList.innerHTML=nextSidebarHTML;
  document.querySelectorAll('[data-conv]').forEach(el => {
    el.onclick = event => {
      if(event.target.closest('[data-row-action]'))return;
      void openConversation(el.dataset.conv);
    };
    el.querySelectorAll('[data-row-action]').forEach(button=>{
      button.onclick=async event=>{
        event.preventDefault();event.stopPropagation();
        const id=el.dataset.conv,action=button.dataset.rowAction;
        button.disabled=true;
        try{
          if(action==='favorite'){
            const makeFavorite=button.getAttribute('aria-pressed')!=='true';
            const {data,error}=await db.from('bc_conversation_members').update({favorite_at:makeFavorite?new Date().toISOString():null}).eq('conversation_id',id).eq('user_id',user.id).select('conversation_id').maybeSingle();
            if(error)throw error;if(!data)throw new Error('Could not update favorite. Check chat membership permissions.');
            await loadSidebar();
          }else{
            await openConversation(id);
            if(action==='video')document.querySelector('#bc-chat-actions .bc-chat-video-call')?.click();
            if(action==='audio')document.querySelector('#bc-chat-actions .bc-chat-voice-call')?.click();
            if(action==='more')document.querySelector('#bc-chat-menu-toggle')?.click();
          }
        }catch(error){toast(error.message||'Chat action failed.');}
        finally{button.disabled=false;}
      };
    });
  });
  window.BC_APPLY_CHAT_FILTER?.();
}
function escapeHTML(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function openConversation(id){document.querySelector('.workspace')?.classList.remove('mobile-view-open');window.BC_ACTIVE_CONVERSATION=id;const {data:c,error}=await db.from('bc_conversations').select('*').eq('id',id).single();if(error)return toast(error.message);active=c;window.dispatchEvent(new CustomEvent('bc:conversation-opened',{detail:c}));const favBtn=$('favorite-current-chat');if(favBtn){const {data:myMember}=await db.from('bc_conversation_members').select('favorite_at').eq('user_id',user.id).eq('conversation_id',id).maybeSingle();const fav=!!myMember?.favorite_at;favBtn.textContent=fav?'★ Favorited':'☆ Favorite';favBtn.setAttribute('aria-pressed',String(fav));favBtn.title=fav?'Remove from favorites':'Add to favorites';} $('welcome').classList.add('hidden');$('people-view').classList.add('hidden');$('profile-view')?.classList.add('hidden');$('status-view').classList.add('hidden');$('settings-view').classList.add('hidden');$('chat').classList.remove('hidden');document.querySelector('.workspace').classList.add('chat-open');const {data:members}=await db.from('bc_conversation_members').select('user_id').eq('conversation_id',id);const peer=(members||[]).find(x=>x.user_id!==user.id);const {data:p}=peer?await db.from('bc_profiles').select('display_name,username,avatar_path').eq('user_id',peer.user_id).maybeSingle():{data:null};$('chat-title').textContent=c.title||p?.display_name||'Private chat';let photo='';if(p?.avatar_path){const signed=await db.storage.from('bc-profile-media').createSignedUrl(p.avatar_path,3600);photo=signed.data?.signedUrl||'';}$('peer-avatar').innerHTML=photo?'<img src="'+escapeHTML(photo)+'" alt="">':escapeHTML(($('chat-title').textContent[0]||'?').toUpperCase());$('chat-title').onclick=()=>peer&&openProfile(peer.user_id);$('peer-avatar').onclick=()=>peer&&openProfile(peer.user_id);await loadMessages();const {data:incoming}=await db.from('bc_messages').select('id').eq('conversation_id',id).neq('sender_id',user.id).is('deleted_at',null).limit(100);if(incoming?.length){const now=new Date().toISOString();for(const m of incoming){const {data:receipt}=await db.from('bc_message_receipts').select('message_id').eq('message_id',m.id).eq('user_id',user.id).maybeSingle();if(receipt)await db.from('bc_message_receipts').update({read_at:now}).eq('message_id',m.id).eq('user_id',user.id);else await db.from('bc_message_receipts').insert({message_id:m.id,user_id:user.id,read_at:now,delivered_at:now});}}if(channel)await db.removeChannel(channel);channel=db.channel('bc-chat-'+id).on('postgres_changes',{event:'*',schema:'public',table:'bc_messages',filter:'conversation_id=eq.'+id},()=>loadMessages()).on('postgres_changes',{event:'INSERT',schema:'public',table:'bc_message_envelopes',filter:'recipient_device_id=eq.'+device},()=>{if(active?.id===id)void loadMessages()}).subscribe();await loadSidebar()}
document.getElementById('chat-back')?.addEventListener('click',()=>{document.querySelector('[data-view="chats"]')?.click();});


async function setChatFavorite(conversationId, makeFavorite){
 if(!user?.id||!conversationId)throw new Error('Sign in and open a chat first.');
 // Favorite belongs to this user's membership row, not the whole conversation.
 // Favorites are independent from pinning and stored on this user's membership row.
 const favoriteAt=makeFavorite?new Date().toISOString():null;
 const {data,error}=await db.from('bc_conversation_members')
   .update({favorite_at:favoriteAt})
   .eq('conversation_id',conversationId)
   .eq('user_id',user.id)
   .select('conversation_id,favorite_at')
   .maybeSingle();
 if(error)throw error;
 if(!data)throw new Error('Could not save favorite status for your chat. Please check membership permissions.');
 await loadSidebar();
 const button=$('favorite-current-chat');
 if(button){
   const saved=!!data.favorite_at;
   button.textContent=saved?'★ Favorited':'☆ Favorite';
   button.setAttribute('aria-pressed',String(saved));
   button.title=saved?'Remove from favorites':'Add to favorites';
 }
}
$('favorite-current-chat')?.addEventListener('click',async()=>{
 if(!active||!user)return;
 const isFavorite=$('favorite-current-chat').getAttribute('aria-pressed')==='true';
 $('favorite-current-chat').disabled=true;
 try{await setChatFavorite(active.id,!isFavorite);toast(isFavorite?'Removed from favorites.':'Added to favorites.');}
 catch(e){toast(e.message||'Could not update favorite status');}
 finally{$('favorite-current-chat').disabled=false;}
});
async function clearOneChat(conversationId, quiet=false){
 if(!user||!conversationId)throw new Error('Open a chat first.');
 const now=new Date().toISOString();
 const {error}=await db.from('bc_chat_clears').upsert({user_id:user.id,conversation_id:conversationId,cleared_at:now},{onConflict:'user_id,conversation_id'});
 if(error)throw error;
 if(active?.id===conversationId)await loadMessages();
 await loadSidebar();
 if(!quiet)toast('Chat cleared for you. Other participants still have their messages.');
}
$('clear-current-chat')?.addEventListener('click',async()=>{
 if(!active)return;
 if(!confirm('Clear all messages and call entries from this chat for you? Other participants will keep their chat. This cannot be undone here.'))return;
 const button=$('clear-current-chat');button.disabled=true;
 try{await clearOneChat(active.id)}catch(e){toast(e.message||'Could not clear chat')}finally{button.disabled=false}
});
$('clear-all-chats')?.addEventListener('click',async()=>{
 if(!user)return;
 if(!confirm('Clear all messages and call entries from all your chats? This affects only your view. Other users’ chats and group memberships will not change. This cannot be undone here.'))return;
 const button=$('clear-all-chats');button.disabled=true;
 try{
  const {data:members,error}=await db.from('bc_conversation_members').select('conversation_id').eq('user_id',user.id);
  if(error)throw error;
  const now=new Date().toISOString();
  const rows=(members||[]).map(x=>({user_id:user.id,conversation_id:x.conversation_id,cleared_at:now}));
  if(rows.length){const {error:saveError}=await db.from('bc_chat_clears').upsert(rows,{onConflict:'user_id,conversation_id'});if(saveError)throw saveError;}
  if(active)await loadMessages();
  await loadSidebar();
  toast('All chats cleared for you. Other participants are not affected.');
 }catch(e){toast(e.message||'Could not clear chats')}finally{button.disabled=false}
});
async function loadMessages(){
 if(!active)return;
 const {data:clearMarker,error:clearError}=await db.from('bc_chat_clears').select('cleared_at').eq('user_id',user.id).eq('conversation_id',active.id).maybeSingle();
 if(clearError){$('messages').innerHTML='<div class="empty">'+escapeHTML(clearError.message)+'</div>';return}
 const clearedAt=clearMarker?.cleared_at||'1970-01-01T00:00:00.000Z';
 const [{data,error},{data:calls,error:callError}]=await Promise.all([
  db.from('bc_messages').select('id,conversation_id,sender_id,ciphertext,nonce,sent_at,message_type,edited_at,reply_to').eq('conversation_id',active.id).is('deleted_at',null).gt('sent_at',clearedAt).order('sent_at',{ascending:false}).limit(50),
  db.from('bc_call_sessions').select('id,initiated_by,call_type,status,created_at,started_at,ended_at').eq('conversation_id',active.id).gt('created_at',clearedAt).order('created_at',{ascending:false}).limit(30)
 ]);
 if(error){$('messages').innerHTML='<div class="empty">'+escapeHTML(error.message)+'</div>';return}
 const messages=(data||[]).reverse();
 const recentCalls=(calls||[]).reverse();
 // Resolve sender identity once per chat so incoming messages can show the
 // sender's real profile photo and display name, like WhatsApp.
 const senderIds=[...new Set(messages.map(m=>m.sender_id).filter(Boolean))];
 const senderProfiles=new Map();
 if(senderIds.length){
  const {data:senderRows,error:senderProfileError}=await db.from('bc_profiles').select('user_id,display_name,username,avatar_path').in('user_id',senderIds);
  if(senderProfileError)console.warn('[BC message sender profiles]',senderProfileError.message);
  await Promise.all((senderRows||[]).map(async p=>{
   let avatarUrl='';
   if(p.avatar_path){const {data:photo,error:photoError}=await db.storage.from('bc-profile-media').createSignedUrl(p.avatar_path,3600);if(!photoError)avatarUrl=photo?.signedUrl||'';}
   senderProfiles.set(p.user_id,{name:p.display_name||p.username||'Bilal Connect user',avatarUrl});
  }));
 }
 const {data:starred}=messages.length?await db.from('bc_starred_messages').select('message_id').eq('user_id',user.id).in('message_id',messages.map(m=>m.id)):{data:[]};
 const starredIds=new Set((starred||[]).map(x=>x.message_id));
 const {data:reactions}=messages.length?await db.from('bc_message_reactions').select('message_id,reaction,user_id').in('message_id',messages.map(m=>m.id)):{data:[]};
 const timeline=[];
 for(const m of messages){
  const plain=await decryptMessage(m);let bodyHTML=escapeHTML(plain);let mediaMeta=null;
  try{
   const meta=JSON.parse(plain);
   if(meta?.kind==='attachment'&&meta.path&&meta.key&&meta.iv){
    mediaMeta=meta;
    const type=String(meta.type||'').toLowerCase(),name=String(meta.name||'').toLowerCase(),messageType=String(m.message_type||'').toLowerCase();
    // Trust the recorded MIME type first. The .webm extension is shared by
    // audio and video, so it must never override audio/webm voice notes.
    const hasMime=!!type&&type!=='application/octet-stream';
    const inferredImage=type.startsWith('image/')||(!hasMime&&messageType==='image')||(!hasMime&&!messageType&&/\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(name));
    const inferredVideo=type.startsWith('video/')||(!hasMime&&messageType==='video')||(!hasMime&&!messageType&&!name.startsWith('voice-note-')&&/\.(mp4|m4v|webm|mov|ogv)$/i.test(name));
    const inferredAudio=type.startsWith('audio/')||(!hasMime&&['audio','voice'].includes(messageType))||(!hasMime&&!messageType&&(/\.(mp3|m4a|ogg|opus|wav)$/i.test(name)||name.startsWith('voice-note-')));
    const mediaTag=inferredImage?'<img class="bc-chat-media" data-preview-media alt="'+escapeHTML(meta.name||'Shared image')+'">':
      inferredVideo?'<video class="bc-chat-media" data-preview-media controls playsinline preload="metadata"></video>':
      inferredAudio?'<div class="bc-voice-player" data-voice-player><button type="button" class="bc-voice-play" data-voice-play aria-label="Play voice message">▶</button><div class="bc-voice-track"><div class="bc-voice-wave" data-voice-wave>'+Array.from({length: 32},(_,i)=>'<i style="--h:'+([8,13,19,11,24,16,29,14,21,31,17,25,12,28,18,32,15,23,11,27,19,30,14,22,9,26,17,31,13,24,18,10][i])+'px"></i>').join('')+'</div><small data-voice-time>0:00</small></div><audio class="bc-chat-audio" data-preview-media preload="metadata"></audio></div>':'';
    const mediaPrimary=!!mediaTag;
    bodyHTML='<div class="encrypted-attachment '+(mediaPrimary?'has-inline-media':'')+'" data-attachment-preview>'+mediaTag+(mediaPrimary?'':'<strong>'+escapeHTML(meta.name||'Attachment')+'</strong><small>'+escapeHTML(meta.type||'Encrypted file')+' · '+Math.ceil((meta.size||0)/1024)+' KB</small>')+'<button type="button" class="message-tool" data-download="1" data-path="'+escapeHTML(meta.path)+'" data-key="'+meta.key+'" data-iv="'+meta.iv+'" data-name="'+escapeHTML(meta.name||'attachment')+'" data-type="'+escapeHTML(meta.type||'application/octet-stream')+'">Download original</button>';
   }
  }catch{}
  const rx=(reactions||[]).filter(x=>x.message_id===m.id);
  const summary=[...new Set(rx.map(x=>x.reaction))].map(e=>e+' '+rx.filter(x=>x.reaction===e).length).join(' · ');
  const mine=m.sender_id===user.id;
  const sender=senderProfiles.get(m.sender_id)||{name:'Bilal Connect user',avatarUrl:''};
  const senderAvatar=sender.avatarUrl?'<img src="'+escapeHTML(sender.avatarUrl)+'" alt="" loading="lazy">':escapeHTML((sender.name||'B').trim().charAt(0).toUpperCase());
  const senderHeader=!mine?'<div class="bc-message-sender"><span class="bc-message-avatar">'+senderAvatar+'</span><strong>'+escapeHTML(sender.name)+'</strong></div>':'';
  const html='<div class="bubble '+(mine?'mine':'')+(!mine?' bc-incoming-message':'')+'" data-message-id="'+m.id+'">'+senderHeader+bodyHTML+'<div class="message-tools"><button type="button" class="message-tool" data-star="'+m.id+'">'+(starredIds.has(m.id)?'★':'☆')+'</button><button type="button" class="message-tool" data-react="'+m.id+'">☺</button></div>'+(summary?'<small class="reaction-summary">'+escapeHTML(summary)+'</small>':'')+'<time>'+new Date(m.sent_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+'</time></div>';
  timeline.push({at:new Date(m.sent_at).getTime(),html});
 }
 if(!callError)for(const c of recentCalls){
  const outgoing=c.initiated_by===user.id;
  const label=c.call_type==='video'?'Video call':'Voice call';
  const icon=c.call_type==='video'?'📹':'📞';
  const result=c.status==='ended'?'Call ended':c.status==='ringing'?'No answer / ringing':c.status==='accepted'?'Connected':'Call '+c.status;
  const html='<div class="bc-chat-call-log '+(outgoing?'mine':'')+'"><span>'+icon+'</span><div><strong>'+label+'</strong><small>'+(outgoing?'Outgoing':'Incoming')+' · '+escapeHTML(result)+'</small></div><time>'+new Date(c.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+'</time></div>';
  timeline.push({at:new Date(c.created_at).getTime(),html});
 }
 timeline.sort((a,b)=>a.at-b.at);
 $('messages').innerHTML=timeline.map(x=>x.html).join('')||'<div class="empty">No messages yet. Send the first encrypted message.</div>';
 const loadEncryptedPreview=async el=>{
  const wrap=el.closest('[data-attachment-preview]'),btn=wrap?.querySelector('[data-download]');if(!btn)return;
  try{
   el.classList.add('bc-media-loading');
   const {data:file,error:downloadError}=await db.storage.from('bc-encrypted-media').download(btn.dataset.path);if(downloadError)throw downloadError;
   if(!file)throw new Error('Encrypted media file is missing from storage.');
   const raw=await crypto.subtle.importKey('raw',un64(btn.dataset.key),{name:'AES-GCM'},false,['decrypt']);
   const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(btn.dataset.iv)},raw,await file.arrayBuffer());
   const mime=btn.dataset.type&&btn.dataset.type!=='application/octet-stream'?btn.dataset.type:(el.tagName==='IMG'?'image/jpeg':el.tagName==='VIDEO'?'video/mp4':'audio/webm');
   const url=URL.createObjectURL(new Blob([plain],{type:mime}));
   el.controls=el.tagName!=='IMG';el.preload='metadata';
   el.addEventListener('error',()=>{btn.hidden=false;},{once:true});
   el.src=url;el.dataset.objectUrl=url;el.load();
   if(el.tagName==='AUDIO'){
    const player=wrap.querySelector('[data-voice-player]'),play=player?.querySelector('[data-voice-play]'),time=player?.querySelector('[data-voice-time]'),wave=player?.querySelector('[data-voice-wave]');
    const clock=value=>{const n=Math.max(0,Math.floor(Number(value)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
    const paint=()=>{if(time)time.textContent=clock(el.duration&&Number.isFinite(el.duration)?el.duration:el.currentTime);if(wave){const ratio=el.duration&&Number.isFinite(el.duration)?el.currentTime/el.duration:0;[...wave.children].forEach((bar,i)=>bar.classList.toggle('played',i<Math.round(ratio*wave.children.length)));}};
    if(play&&!play.dataset.bound){play.dataset.bound='1';play.addEventListener('click',()=>{if(el.paused){void el.play().catch(()=>toast('Could not play this voice message.'));}else el.pause();});el.addEventListener('play',()=>{play.textContent='Ⅱ';play.setAttribute('aria-label','Pause voice message')});el.addEventListener('pause',()=>{play.textContent='▶';play.setAttribute('aria-label','Play voice message')});el.addEventListener('ended',()=>{el.currentTime=0;paint()});el.addEventListener('timeupdate',paint);el.addEventListener('loadedmetadata',paint);el.addEventListener('durationchange',paint);paint();}
   }
   // Keep the original download as a fallback only; normal media plays inline like WhatsApp.
   btn.hidden=true;
   el.classList.remove('bc-media-loading');
   if(el.tagName==='AUDIO'){el.setAttribute('playsinline','');el.volume=1;}
  }catch(e){
   console.warn('Inline media preview failed',e);el.classList.remove('bc-media-loading');btn.hidden=false;
   let note=wrap.querySelector('[data-preview-error]');
   if(!note){note=document.createElement('small');note.dataset.previewError='1';note.className='bc-media-error';wrap.insertBefore(note,btn);}
   note.textContent='Media preview failed: '+(e.message||'file unavailable')+'. Download original to open it.';
  }
 };
 document.querySelectorAll('[data-preview-media]').forEach(el=>void loadEncryptedPreview(el));
 document.querySelectorAll('[data-star]').forEach(b=>b.onclick=async()=>{const id=b.dataset.star;const existing=starredIds.has(id);const result=existing?await db.from('bc_starred_messages').delete().eq('message_id',id).eq('user_id',user.id):await db.from('bc_starred_messages').insert({message_id:id,user_id:user.id});if(result.error)toast(result.error.message);else await loadMessages()});
 document.querySelectorAll('[data-react]').forEach(b=>b.onclick=async()=>{const emoji=prompt('Reaction emoji?','👍');if(!emoji)return;const {error}=await db.from('bc_message_reactions').insert({message_id:b.dataset.react,user_id:user.id,reaction:emoji});if(error&&error.code!=='23505')toast(error.message);else await loadMessages()});
 document.querySelectorAll('[data-download]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const {data:file,error}=await db.storage.from('bc-encrypted-media').download(b.dataset.path);if(error)throw error;const raw=await crypto.subtle.importKey('raw',un64(b.dataset.key),{name:'AES-GCM'},false,['decrypt']);const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(b.dataset.iv)},raw,await file.arrayBuffer());const url=URL.createObjectURL(new Blob([plain],{type:b.dataset.type}));const a=document.createElement('a');a.href=url;a.download=b.dataset.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch(e){toast('Attachment: '+e.message)}finally{b.disabled=false}});
 $('messages').scrollTop=$('messages').scrollHeight;
}
$('composer').addEventListener('submit',async e=>{e.preventDefault();if(!active)return;const text=$('message-input').value.trim();if(!text)return;const input=$('message-input');input.disabled=true;try{const id=uuid(),encrypted=await encryptForConversation(text,active.id,id);const row={id,conversation_id:active.id,sender_id:user.id,sender_device_id:device,message_type:'text',ciphertext:encrypted.ciphertext,nonce:encrypted.nonce,protocol_version:'BC-E2EE-P256-HKDF-AESGCM-v1',client_message_id:uuid(),reply_to:window.BC_REPLY_TO||null};const {error}=await db.from('bc_messages').insert(row);if(error)throw error;const {error:ee}=await db.from('bc_message_envelopes').insert(encrypted.envelopes);if(ee)throw ee;input.value='';window.BC_REPLY_TO=null;input.placeholder='Write an encrypted message…';await loadMessages()}catch(err){toast(err.message||'Message could not be sent')}finally{input.disabled=false;input.focus()}});
async function loadPrivacySettings(){
 if(!user)return;
 const msg=$('settings-message');msg.textContent='Loading…';
 const [{data:s,error},{data:p, error:pe}]=await Promise.all([
  db.from('bc_user_settings').select('*').eq('user_id',user.id).maybeSingle(),
  db.rpc('bc_get_profile',{p_user_id:user.id})
 ]);
 if(error||pe){msg.textContent=(error||pe).message;return}
 const ownProfile=Array.isArray(p)?p[0]:p;
 profile={...(profile||{}),...(ownProfile||{})};
 $('settings-display-name').value=ownProfile?.display_name||'';
 $('settings-profile-name').textContent=ownProfile?.display_name||'Your profile';
 $('settings-profile-handle').textContent='@'+(ownProfile?.username||'member');
 let ownPhotoUrl='';
 if(ownProfile?.avatar_path){const photo=await db.storage.from('bc-profile-media').createSignedUrl(ownProfile.avatar_path,3600);ownPhotoUrl=photo.data?.signedUrl||'';}
 $('settings-profile-avatar').innerHTML=ownPhotoUrl?'<img src="'+escapeHTML(ownPhotoUrl)+'" alt="Your profile photo">':escapeHTML((ownProfile?.display_name||user.email||'U')[0].toUpperCase());
 $('my-avatar').innerHTML=ownPhotoUrl?'<img src="'+escapeHTML(ownPhotoUrl)+'" alt="">':escapeHTML((ownProfile?.display_name||user.email||'U')[0].toUpperCase());
 $('settings-about').value=ownProfile?.about||'';
 $('read-receipts').checked=s?.read_receipts_enabled??true;
 $('online-visibility').value=s?.online_visibility||'contacts';
 $('last-seen').value=s?.last_seen_visibility||'contacts';
 $('photo-visibility').value=s?.profile_photo_visibility||'contacts';
 $('about-visibility').value=s?.about_visibility||'contacts';
 $('notifications-enabled').checked=s?.notifications_enabled??true;
 $('chat-wallpaper').value=s?.chat_wallpaper||'default';
 $('lock-pin-state').textContent=s?.lock_pin_hash?'A screen lock PIN is currently set.':'No screen lock PIN is set.';$('settings-account-email').textContent=user.email||'';
 $('lock-pin').value='';
 msg.textContent='All settings loaded.';
}
async function deriveSettingsPin(pin,salt){
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},material,256);
 return b64(bits);
}
$('privacy-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!user)return;
 const button=e.submitter;button.disabled=true;$('settings-message').textContent='Saving settings…';
 try{
  const profileChanges={display_name:$('settings-display-name').value.trim(),about:$('settings-about').value.trim(),updated_at:new Date().toISOString()};
  const profileUpdate=await db.from('bc_profiles').update(profileChanges).eq('user_id',user.id);
  if(profileUpdate.error)throw profileUpdate.error;
  const row={user_id:user.id,read_receipts_enabled:$('read-receipts').checked,online_visibility:$('online-visibility').value,last_seen_visibility:$('last-seen').value,profile_photo_visibility:$('photo-visibility').value,about_visibility:$('about-visibility').value,notifications_enabled:$('notifications-enabled').checked,chat_wallpaper:$('chat-wallpaper').value,updated_at:new Date().toISOString()};
  const pin=$('lock-pin').value.trim();
  if(pin){
   if(!/^\d{4,8}$/.test(pin))throw new Error('PIN must contain 4 to 8 digits.');
   const salt=crypto.getRandomValues(new Uint8Array(16));
   row.lock_pin_salt=b64(salt);row.lock_pin_hash=await deriveSettingsPin(pin,salt);
  }
  const {error}=await db.from('bc_user_settings').upsert(row,{onConflict:'user_id'});
  if(error)throw error;
  profile={...(profile||{}),...profileChanges};
  $('my-name').textContent=profileChanges.display_name||user.email.split('@')[0];
  $('lock-pin').value='';await loadPrivacySettings();msgToast('Settings saved successfully.');
 }catch(error){$('settings-message').textContent=error.message||'Settings could not be saved.'}
 finally{button.disabled=false}
});
function msgToast(message){const node=$('toast');if(node){node.textContent=message;node.classList.add('show');setTimeout(()=>node.classList.remove('show'),2500)}}
$('settings-photo-upload').addEventListener('click',()=>$('settings-photo-file').click());
$('settings-photo-file').addEventListener('change',async e=>{
 const file=e.target.files?.[0];if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){toast('Choose a JPG, PNG or WebP image up to 5 MB.');e.target.value='';return}
 const button=$('settings-photo-upload');button.disabled=true;
 const path=user.id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
 try{
  const upload=await db.storage.from('bc-profile-media').upload(path,file,{contentType:file.type,upsert:false});
  if(upload.error)throw upload.error;
  const update=await db.from('bc_profiles').update({avatar_path:path,updated_at:new Date().toISOString()}).eq('user_id',user.id);
  if(update.error){await db.storage.from('bc-profile-media').remove([path]);throw update.error}
  const previous=profile?.avatar_path;profile={...(profile||{}),avatar_path:path};
  if(previous&&previous!==path)await db.storage.from('bc-profile-media').remove([previous]);
  await loadPrivacySettings();toast('Profile photo updated.');
 }catch(error){toast(error.message||'Profile photo could not be uploaded.')}
 finally{button.disabled=false;e.target.value=''}
});
$('remove-lock-pin').addEventListener('click',async()=>{
 if(!user)return;
 const {error}=await db.from('bc_user_settings').update({lock_pin_hash:null,lock_pin_salt:null,updated_at:new Date().toISOString()}).eq('user_id',user.id);
 if(error){$('settings-message').textContent=error.message;return}
 $('lock-pin-state').textContent='No screen lock PIN is set.';$('settings-message').textContent='Screen lock PIN removed.';
});

let peopleTab='contacts';
async function showPeople(){
 view='people';
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 $('side-title').textContent='People';$('people-search').classList.add('hidden');
 $('side-list').innerHTML='<div class="empty">Your saved contacts.</div>';
 $('welcome').classList.add('hidden');$('chat').classList.add('hidden');
 $('people-view').classList.remove('hidden');$('profile-view')?.classList.add('hidden');$('status-view').classList.add('hidden');$('settings-view').classList.add('hidden');
 $('communities-view')?.classList.add('hidden');$('calls-view')?.classList.add('hidden');$('admin-view')?.classList.add('hidden');
 $('bc-admin-nav')?.classList.remove('active');document.querySelector('.workspace').classList.remove('chat-open');document.querySelector('.workspace').classList.add('mobile-view-open');
 await loadPeopleDirectory('contacts');
}
async function loadPeopleDirectory(tab='contacts'){
 peopleTab=tab;
 document.querySelectorAll('[data-people-tab]').forEach(b=>b.classList.toggle('active',b.dataset.peopleTab===tab));
 $('people-query-wrap').classList.toggle('hidden',tab==='contacts');
 if(tab==='add') return searchPeople();
 return loadMyContacts();
}
async function searchPeople(){
 const q=$('people-query').value.trim().toLowerCase();
 const root=$('people-results');
 if(!q){root.innerHTML='<div class="empty">Enter the exact Gmail address, then tap Find account.</div>';return}
 if(!onlyGmail(q)){root.innerHTML='<div class="empty">Please enter a valid Gmail address ending in @gmail.com.</div>';return}
 root.innerHTML='<div class="empty">Checking your verified Gmail and searching the exact address…</div>';
 let result;
 try { result=await db.rpc('bc_find_user_by_email',{p_email:q}); }
 catch(e){root.innerHTML='<div class="empty">Search failed: '+escapeHTML(e.message||'Please try again.')+'</div>';return}
 if(result.error){root.innerHTML='<div class="empty">Search failed: '+escapeHTML(result.error.message)+'</div>';return}
 const {data:contacts,error:contactsError}=await db.from('bc_contacts').select('contact_id').eq('user_id',user.id);
 if(contactsError){root.innerHTML='<div class="empty">'+escapeHTML(contactsError.message)+'</div>';return}
 const ids=new Set((contacts||[]).map(x=>x.contact_id));
 const data=(result.data||[]).filter(p=>!ids.has(p.user_id));
 root.innerHTML=data.map(p=>'<article class="bc-person-card"><button type="button" class="bc-profile-open" data-open-profile="'+p.user_id+'"><span class="bc-person-avatar">'+escapeHTML((p.display_name||p.username||'P')[0].toUpperCase())+'</span><span class="bc-person-details"><strong>'+escapeHTML(p.display_name||p.username)+'</strong><small>@'+escapeHTML(p.username||'')+'</small></span></button><div class="bc-person-actions"><button type="button" class="primary" data-start-chat="'+p.user_id+'" data-save-before-chat="1">Message</button><button type="button" class="ghost" data-add-contact="'+p.user_id+'">＋ Save contact</button></div></article>').join('')||'<div class="empty">No verified Bilal Connect account was found for this exact Gmail address.</div>';
}
async function loadMyContacts(){
 const root=$('people-results');root.innerHTML='<div class="empty">Loading your saved contacts…</div>';
 const {data:contacts,error}=await db.from('bc_contacts').select('contact_id,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(300);
 if(error){root.innerHTML='<div class="empty">'+escapeHTML(error.message)+'</div>';return}
 const ids=(contacts||[]).map(c=>c.contact_id);
 const profileQuery=ids.length?await db.from('bc_profiles').select('user_id,display_name,username').in('user_id',ids):{data:[],error:null};
 const profiles=profileQuery.data;
 const profileError=profileQuery.error;
 if(profileError){root.innerHTML='<div class="empty">'+escapeHTML(profileError.message)+'</div>';return}
 const accountCards=(profiles||[]).map(p=>'<article class="bc-person-card bc-saved-contact" data-contact-card="'+p.user_id+'" role="button" tabindex="0" aria-label="Open chat with '+escapeHTML(p.display_name||p.username)+'"><span class="bc-person-avatar">'+escapeHTML((p.display_name||p.username||'P')[0].toUpperCase())+'</span><span class="bc-person-details"><strong>'+escapeHTML(p.display_name||p.username)+'</strong><small>@'+escapeHTML(p.username||'')+'</small><small class="bc-contact-hint">Gmail-discovered Bilal Connect contact</small></span><div class="bc-person-actions"><button type="button" class="primary" data-start-chat="'+p.user_id+'">Open chat</button><button type="button" class="ghost" data-remove-contact="'+p.user_id+'">Remove</button></div></article>').join('');
 root.innerHTML=accountCards||'<div class="empty">No saved Gmail contacts yet. Choose Add contact and search by exact Gmail address.</div>';
}
$('people-results').addEventListener('click',async event=>{
 const add=event.target.closest('[data-add-contact]'),remove=event.target.closest('[data-remove-contact]'),message=event.target.closest('[data-start-chat]'),open=event.target.closest('[data-open-profile]');
 if(add){add.disabled=true;const {error}=await db.from('bc_contacts').insert({user_id:user.id,contact_id:add.dataset.addContact});if(error&&error.code!=='23505'){toast(error.message);add.disabled=false;return}toast('Contact saved.');await loadPeopleDirectory('contacts');}
 else if(remove){remove.disabled=true;const {error}=await db.from('bc_contacts').delete().eq('user_id',user.id).eq('contact_id',remove.dataset.removeContact);if(error){toast(error.message);remove.disabled=false;return}toast('Contact removed.');await loadMyContacts();loadSidebar();}
 else if(message){await startChat(message.dataset.startChat,message.dataset.saveBeforeChat==='1');}
 else if(open){await openProfile(open.dataset.openProfile);}
 else {const card=event.target.closest('[data-contact-card]');if(card)await startChat(card.dataset.contactCard);}
});
$('people-results').addEventListener('keydown',event=>{const card=event.target.closest('[data-contact-card]');if(card&&(event.key==='Enter'||event.key===' ')){event.preventDefault();void startChat(card.dataset.contactCard)}});
$('people-search-button').addEventListener('click',()=>{if(peopleTab==='add')void searchPeople()});
$('people-query').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();if(peopleTab==='add')void searchPeople()}});
document.querySelectorAll('[data-people-tab]').forEach(b=>b.addEventListener('click',()=>void loadPeopleDirectory(b.dataset.peopleTab)));
async function openProfile(profileId=user.id){
 const own=profileId===user.id,root=$('profile-view');
 ['people-view','settings-view','status-view','communities-view','calls-view','admin-view','chat'].forEach(id=>$(id)?.classList.add('hidden'));
 root.classList.remove('hidden');$('welcome').classList.add('hidden');$('side-title').textContent=own?'My profile':'Profile';
 root.innerHTML='<div class="bc-profile-loading">Loading profile…</div>';
 const {data,error}=await db.rpc('bc_get_profile',{p_user_id:profileId});
 if(error){root.innerHTML='<div class="empty">'+escapeHTML(error.message)+'</div>';return}
 const p=Array.isArray(data)?data[0]:data;
 if(!p){root.innerHTML='<div class="empty">Profile is unavailable.</div>';return}
 const emailResult=await db.rpc('bc_get_profile_email',{p_user_id:profileId});
 const visibleEmail=emailResult.error?'':(emailResult.data||'');
 let avatarUrl='';
 if(p.avatar_path&&p.photo_visible){
  const signed=await db.storage.from('bc-profile-media').createSignedUrl(p.avatar_path,3600);
  avatarUrl=signed.data?.signedUrl||'';
 }
 const avatarMarkup=avatarUrl?'<img src="'+escapeHTML(avatarUrl)+'" alt="Profile photo">':escapeHTML((p.display_name||p.username||'U')[0].toUpperCase());
 root.innerHTML='<div class="bc-profile-page"><button type="button" class="ghost" id="profile-back">← Back</button><div class="bc-profile-hero"><div class="bc-profile-avatar">'+avatarMarkup+'</div><div><h2>'+escapeHTML(p.display_name||'User')+'</h2><p>@'+escapeHTML(p.username||'member')+'</p></div></div><section class="bc-profile-section"><h3>About</h3><p>'+(p.about_visible&&p.about?escapeHTML(p.about):'<span class="muted">About is hidden by privacy settings.</span>')+'</p></section><section class="bc-profile-section"><h3>Account</h3>'+'<p>'+escapeHTML(visibleEmail|| (own?user.email:'Email unavailable'))+'</p>'+'</section>'+(p.admin_view?'<p class="bc-admin-view-note">Administrator view: full profile visibility.</p>':'')+(own?'<div class="bc-profile-photo-actions"><input id="profile-photo-file" type="file" accept="image/jpeg,image/png,image/webp" hidden><button type="button" class="ghost" id="profile-photo-upload">Change profile photo</button></div><button type="button" class="primary" id="profile-edit">Edit profile & privacy</button>':'<div class="bc-profile-actions"><button type="button" class="primary" id="profile-message">Message</button><button type="button" class="danger" id="profile-report">Report profile</button></div>')+'</div>';
 $('profile-back').onclick=()=>showPeople();
 $('profile-edit')?.addEventListener('click',()=>document.querySelector('[data-view="settings"]').click());
 $('profile-photo-upload')?.addEventListener('click',()=>$('profile-photo-file').click());
 $('profile-photo-file')?.addEventListener('change',async e=>{
  const file=e.target.files?.[0];if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){toast('Choose a JPG, PNG or WebP image up to 5 MB.');e.target.value='';return}
  const path=user.id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
  const upload=await db.storage.from('bc-profile-media').upload(path,file,{contentType:file.type,upsert:false});
  if(upload.error){toast(upload.error.message);return}
  const update=await db.from('bc_profiles').update({avatar_path:path,updated_at:new Date().toISOString()}).eq('user_id',user.id);
  if(update.error){await db.storage.from('bc-profile-media').remove([path]);toast(update.error.message);return}
  if(p.avatar_path)await db.storage.from('bc-profile-media').remove([p.avatar_path]);
  profile={...(profile||{}),avatar_path:path};toast('Profile photo updated.');await openProfile(user.id);
 });
 $('profile-message')?.addEventListener('click',()=>startChat(profileId));
 $('profile-report')?.addEventListener('click',async()=>{
  const reason=prompt('Why are you reporting this profile? (Spam, fake account, harassment, abuse, other)');
  if(reason===null)return;
  const clean=reason.trim().slice(0,500);
  if(!clean){toast('Please enter a report reason.');return}
  const button=$('profile-report');if(button)button.disabled=true;
  const {error:reportError}=await db.from('bc_reports').insert({reporter_id:user.id,target_user_id:profileId,reason:clean,status:'open'});
  if(reportError){toast(reportError.message||'Could not submit report.');if(button)button.disabled=false;return}
  toast('Report sent to the admin team.');if(button)button.textContent='Reported';
 });
}
async function startChat(peerId,saveBeforeChat=false){try{const {data:contact,error:contactError}=await db.from('bc_contacts').select('contact_id').eq('user_id',user.id).eq('contact_id',peerId).maybeSingle();if(contactError)throw contactError;if(!contact&&saveBeforeChat){const {error}=await db.from('bc_contacts').insert({user_id:user.id,contact_id:peerId});if(error&&error.code!=='23505')throw error;}else if(!contact)throw new Error('Save this person to your contacts before starting a chat.');const id=await db.rpc('bc_create_conversation',{p_kind:'direct',p_title:null,p_member_ids:[peerId]});if(id.error)throw id.error;await loadSidebar();await openConversation(id.data)}catch(e){toast(e.message||'Could not start chat')}}
$('new-chat').onclick=showPeople;

document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
 const v=b.dataset.view;
 if(v==='people'){void showPeople();return}
 view=v;
 $('side-title').textContent=({status:'Updates',communities:'Communities',calls:'Calls',settings:'Settings',chats:'Messages'})[v]||'Messages';
 $('people-search').classList.add('hidden');
 ['people-view','profile-view','status-view','settings-view','communities-view','calls-view','admin-view','chat'].forEach(id=>$(id)?.classList.add('hidden'));$('bc-admin-nav')?.classList.remove('active');
 $('welcome').classList.toggle('hidden',v!=='chats');
 document.querySelector('.workspace').classList.remove('chat-open');
 if(v==='chats'){document.querySelector('.workspace').classList.remove('mobile-view-open');}else{document.querySelector('.workspace').classList.add('mobile-view-open');}
 document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===b));
 if(v==='status'){$('status-view').classList.remove('hidden');$('side-list').innerHTML='<div class="empty">Your updates and shared posts.</div>';}
 else if(v==='communities'){$('communities-view').classList.remove('hidden');void window.BC_LOAD_COMMUNITIES?.();}
 else if(v==='calls'){$('calls-view').classList.remove('hidden');void window.BC_LOAD_CALLS?.();}
 else if(v==='settings'){$('settings-view').classList.remove('hidden');loadPrivacySettings();}
 else {loadSidebar();}
});
$('refresh-chat').onclick=loadMessages;
async function boot(){authTabs();const {data,error}=await db.auth.getSession();if(error)console.error(error);if(data.session){user=data.session.user;if(!onlyGmail(user.email||'')){await db.auth.signOut();return showAuth()}try{await ensureProfile()}catch(e){console.error('Profile setup:',e)}showApp();try{await setupDevice()}catch(e){console.error('Device setup:',e);toast('Login successful. Encryption device setup needs attention: '+e.message)}}else showAuth();db.auth.onAuthStateChange(async(event,session)=>{if(event==='SIGNED_IN'&&session?.user&&!user&&!authInProgress){user=session.user;if(!onlyGmail(user.email||'')){await db.auth.signOut();return}try{await ensureProfile()}catch(e){console.error('Profile setup:',e)}showApp();try{await setupDevice()}catch(e){console.error('Device setup:',e);toast('Encryption device setup needs attention: '+e.message)}}if(event==='SIGNED_OUT'){user=null;profile=null;active=null;showAuth()}})}
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('Service worker:',e)));
boot();


// WhatsApp-style list controls and bottom navigation
(function(){
 const search=document.getElementById('chat-search');
 const archived=document.getElementById('archived-toggle');
 let filter='all';
 function applyListFilter(){
  const q=(search?.value||'').trim().toLowerCase();
  const rows=[...document.querySelectorAll('#side-list .person[data-conv]')];
  rows.forEach(row=>{
   const text=(row.textContent||'').toLowerCase();
   const kind=(row.dataset.kind||'').toLowerCase();
   const isGroup=kind==='group'||kind==='community';
   const unread=Number(row.querySelector('.bc-unread-count')?.textContent||0)>0;
   const favorite=row.dataset.favorite==='1'||row.getAttribute('data-favorite')==='true';
   const matchesSearch=!q||text.includes(q);
   const matchesFilter=filter==='all'||(filter==='groups'&&isGroup)||(filter==='unread'&&unread)||(filter==='favorites'&&favorite);
   const visible=matchesSearch&&matchesFilter;
   // Some .person layout rules override the browser's default [hidden] styling.
   // Set display explicitly so every filter reliably removes non-matching rows.
   row.hidden=!visible;
   row.style.display=visible?'':'none';
  });
 }
 window.BC_APPLY_CHAT_FILTER=applyListFilter;
 search?.addEventListener('input',applyListFilter);
 document.querySelectorAll('[data-chat-filter]').forEach(btn=>btn.addEventListener('click',()=>{
  filter=btn.dataset.chatFilter;
  document.querySelectorAll('[data-chat-filter]').forEach(x=>x.classList.toggle('active',x===btn));
  applyListFilter();
 }));
 archived?.addEventListener('click',()=>{
  window.BC_SHOW_ARCHIVED=!window.BC_SHOW_ARCHIVED;
  archived.classList.toggle('selected',!!window.BC_SHOW_ARCHIVED);
  archived.querySelector('strong').textContent=window.BC_SHOW_ARCHIVED?'Back to chats':'Archived';
  if(window.BC_REFRESH_SIDEBAR) window.BC_REFRESH_SIDEBAR();
 });
 document.addEventListener('click',e=>{
  const btn=e.target.closest('.wa-bottom-nav [data-view]');
  if(!btn)return;
  document.querySelectorAll('.wa-bottom-nav button').forEach(x=>x.classList.toggle('active',x===btn));
  const v=btn.dataset.view;
  if(v==='communities'){
   document.querySelector('.workspace').classList.remove('chat-open');
   document.getElementById('chat').classList.add('hidden');
   document.getElementById('welcome').classList.add('hidden');
   document.getElementById('people-view').classList.remove('hidden');
   document.getElementById('status-view').classList.add('hidden');
   document.getElementById('settings-view').classList.add('hidden');
   document.getElementById('people-view').innerHTML='<h2>Communities</h2><p class="muted">Your group conversations appear here. Open People to create a group or start a chat.</p>';
   document.getElementById('side-title').textContent='Communities';
  } else if(v==='calls'){
   document.querySelector('.workspace').classList.remove('chat-open');
   document.getElementById('chat').classList.add('hidden');
   document.getElementById('welcome').classList.add('hidden');
   document.getElementById('people-view').classList.remove('hidden');
   document.getElementById('status-view').classList.add('hidden');
   document.getElementById('settings-view').classList.add('hidden');
   document.getElementById('people-view').innerHTML='<h2>Calls</h2><p class="muted">Voice and video calls are available from an opened conversation. Choose a chat to start a call.</p>';
   document.getElementById('side-title').textContent='Calls';
  }
 });
 const oldRefresh=window.BC_REFRESH_SIDEBAR;
 if(oldRefresh) window.BC_REFRESH_SIDEBAR=async()=>{await oldRefresh();applyListFilter()};
})();
