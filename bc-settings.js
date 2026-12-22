(() => {
'use strict';
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let unlocked=new Set();
const pref=(type,id)=>db.from('chat_preferences').select('*').eq('user_id',me.id).eq('chat_type',type).eq('chat_id',String(id)).maybeSingle();
const savePref=(type,id,values)=>db.from('chat_preferences').upsert({user_id:me.id,chat_type:type,chat_id:String(id),...values},{onConflict:'user_id,chat_type,chat_id'});
function salt(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))}
async function hash(pin,s){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:Uint8Array.from(atob(s),c=>c.charCodeAt(0)),iterations:310000,hash:'SHA-256'},key,256);return btoa(String.fromCharCode(...new Uint8Array(bits)))}
async function verifyPin(){const {data,error}=await db.from('chat_lock_credentials').select('pin_salt,pin_hash').eq('user_id',me.id).maybeSingle();if(error){toast(error.message);return false}if(!data){toast('Settings mein pehle Chat Lock PIN set karein.');return false}const pin=prompt('Locked Chats PIN enter karein');if(!pin)return false;if(!/^\d{6}$/.test(pin)||await hash(pin,data.pin_salt)!==data.pin_hash){toast('Wrong PIN');return false}return true}
function addUI(){
 const side=document.querySelector('.sidebar'),main=document.querySelector('.main'),chat=$('page-chats');if(!side||!main||!chat||$('bcSettingsNav'))return;
 const nav=document.createElement('button');nav.id='bcSettingsNav';nav.className='navbtn';nav.dataset.page='settings';nav.innerHTML='<span class="nav-icon">⚙️</span><span class="nav-label">User Settings</span>';side.append(nav);nav.onclick=()=>go('settings');
 const section=document.createElement('section');section.id='page-settings';section.className='section';section.innerHTML='<div class="card"><h2>User Settings</h2><label><input id="bcNotify" type="checkbox" checked> Notifications enabled</label><br><label><input id="bcCalls" type="checkbox" checked> Incoming call notifications</label><br><label><input id="bcBackground" type="checkbox" checked> Background activity</label><div class="field"><label>Appearance</label><select id="bcAppearance"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></div><button onclick="bcSaveSettings()">Save settings</button></div><div class="card"><h3>Device permissions</h3><button class="secondary" onclick="bcRequestDevicePermissions()">Camera & microphone permission</button><button class="secondary" onclick="bcRequestNotificationPermission()">Notification permission</button><p class="small muted">Android battery: Settings → Apps → Bilal Connect → Battery → allow background usage. Menu may differ by phone.</p></div><div class="card"><h3>Chat Lock PIN</h3><input id="bcPinInput" type="password" inputmode="numeric" maxlength="6" placeholder="New 6-digit PIN"><button onclick="bcSetPin()">Set / Change PIN</button></div><div class="card"><h3>Account</h3><p class="small muted">Logout only from here. Sessions may end if revoked or app data is cleared.</p><button class="secondary" onclick="logout()">Log out</button></div>';
 main.append(section);$('logoutBtn')?.classList.add('hidden');
 const folders=document.createElement('div');folders.id='bcFolders';folders.className='card';folders.innerHTML='<div class="row" style="gap:8px;flex-wrap:wrap"><button class="secondary" onclick="bcFolder(\'archived\')">🗃️ Archived Chats</button><button class="secondary" onclick="bcFolder(\'locked\')">🔒 Locked Chats</button><button class="secondary" onclick="bcFolder(\'all\')">💬 All Chats</button></div><div id="bcFolderRows"></div>';chat.insertBefore(folders,chat.firstChild);
}
window.bcSetPin=async()=>{const pin=$('bcPinInput').value;if(!/^\d{6}$/.test(pin))return toast('6 digit PIN enter karein');const s=salt(),h=await hash(pin,s);const {error}=await db.from('chat_lock_credentials').upsert({user_id:me.id,pin_salt:s,pin_hash:h,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)return toast(error.message);$('bcPinInput').value='';toast('Chat Lock PIN saved')};
window.bcSaveSettings=async()=>{const row={user_id:me.id,notifications_enabled:$('bcNotify').checked,call_notifications_enabled:$('bcCalls').checked,background_activity_enabled:$('bcBackground').checked,appearance:$('bcAppearance').value,updated_at:new Date().toISOString()};const {error}=await db.from('user_app_settings').upsert(row,{onConflict:'user_id'});if(error)return toast(error.message);document.body.classList.toggle('dark-mode',row.appearance==='dark');toast('Settings saved')};
window.bcRequestNotificationPermission=async()=>{if('Notification'in window)toast('Notification permission: '+await Notification.requestPermission());else toast('Android Settings → Apps → Bilal Connect → Notifications allow karein')};
window.bcFolder=async kind=>{const host=$('bcFolderRows');host.innerHTML='Loading…';const {data,error}=await db.from('chat_preferences').select('chat_type,chat_id,is_archived,is_locked').eq('user_id',me.id);if(error){host.textContent=error.message;return}const rows=(data||[]).filter(p=>kind==='archived'?p.is_archived:kind==='locked'?p.is_locked:!p.is_archived&&!p.is_locked);const ids=rows.filter(x=>x.chat_type==='direct').map(x=>x.chat_id),gids=rows.filter(x=>x.chat_type==='group').map(x=>x.chat_id);const [us,gs]=await Promise.all([ids.length?db.from('profiles').select('id,full_name,display_name,username').in('id',ids):Promise.resolve({data:[]}),gids.length?db.from('groups').select('id,name').in('id',gids):Promise.resolve({data:[]})]);host.innerHTML=rows.map(p=>{const item=p.chat_type==='direct'?(us.data||[]).find(x=>x.id===p.chat_id):(gs.data||[]).find(x=>String(x.id)===p.chat_id);const name=item?.full_name||item?.display_name||item?.username||item?.name||'Chat';return '<div class="row between" style="padding:10px;border-bottom:1px solid #8885"><span>'+ (p.is_locked?'🔒 ':'🗃️ ')+esc(name)+'</span><span><button class="secondary" onclick="bcOpenFolderChat(\''+p.chat_type+'\',\''+esc(p.chat_id)+'\','+!!p.is_locked+')">Open</button>'+(p.is_archived?'<button class="secondary" onclick="bcUnarchive(\''+p.chat_type+'\',\''+esc(p.chat_id)+'\')">Restore</button>':'')+'</span></div>'}).join('')||'<p class="small muted">No chats here.</p>'};
window.bcUnarchive=async(type,id)=>{const {error}=await savePref(type,id,{is_archived:false});if(error)return toast(error.message);toast('Chat restored');await bcFolder('archived');await loadChatList()};
window.bcOpenFolderChat=async(type,id,locked)=>{if(locked&&!unlocked.has(type+':'+id)){if(!await verifyPin())return;unlocked.add(type+':'+id)}if(type==='direct')openDirectChat(id);else openGroupChat(id)};
window.bcLockActiveChat=async()=>{if(!activeChat)return toast('Pehle chat select karein');const {data,error}=await db.from('chat_lock_credentials').select('user_id').eq('user_id',me.id).maybeSingle();if(error)return toast(error.message);if(!data){toast('Pehle Settings mein Chat Lock PIN set karein');go('settings');return}const {error:e}=await savePref(activeChat.type,activeChat.id,{is_locked:true,is_archived:false});if(e)return toast(e.message);toast('Chat locked');await bcFolder('locked');await loadChatList()};
window.bcArchiveActiveChat=async()=>{if(!activeChat)return toast('Pehle chat select karein');const {error}=await savePref(activeChat.type,activeChat.id,{is_archived:true});if(error)return toast(error.message);activeChat=null;toast('Chat archived');await loadChatList();await bcFolder('archived')};
const od=window.openDirectChat,og=window.openGroupChat;
if(od)window.openDirectChat=async function(id){const {data}=await pref('direct',id);if(data?.is_locked&&!unlocked.has('direct:'+id)){if(!await verifyPin())return;unlocked.add('direct:'+id)}return od.apply(this,arguments)};
if(og)window.openGroupChat=async function(id){const {data}=await pref('group',id);if(data?.is_locked&&!unlocked.has('group:'+id)){if(!await verifyPin())return;unlocked.add('group:'+id)}return og.apply(this,arguments)};
const origGo=window.go;if(origGo)window.go=function(p){origGo(p);if(p==='settings')bcLoadSettings()};
async function bcLoadSettings(){const {data,error}=await db.from('user_app_settings').select('*').eq('user_id',me.id).maybeSingle();if(error){toast('Settings migration abhi apply nahi hui');return}$('bcNotify').checked=data?.notifications_enabled??true;$('bcCalls').checked=data?.call_notifications_enabled??true;$('bcBackground').checked=data?.background_activity_enabled??true;$('bcAppearance').value=data?.appearance||'system'}
const originalChatLoader=window.loadChatList;
if(originalChatLoader)window.loadChatList=async function(){await originalChatLoader.apply(this,arguments);if(!me)return;const {data,error}=await db.from('chat_preferences').select('chat_type,chat_id').eq('user_id',me.id).eq('is_locked',true);if(error){console.warn('Locked chat filter:',error.message);return}for(const p of data||[]){const selector=p.chat_type==='direct'?'openDirectChat':'openGroupChat';document.querySelectorAll('#chatList .chat-row').forEach(row=>{const action=row.getAttribute('onclick')||'';if(action.includes(selector)&&action.includes(String(p.chat_id)))row.remove()})}};
const watch=new MutationObserver(()=>{const h=$('chatConversationPane')?.querySelector('.chat-conversation-header');if(h&&!$('bcLockBtn')){const b=document.createElement('button');b.id='bcLockBtn';b.className='secondary';b.textContent='🔒';b.title='Lock this chat';b.onclick=bcLockActiveChat;h.append(b);const a=document.createElement('button');a.id='bcArchiveBtn';a.className='secondary';a.textContent='🗃️';a.title='Archive this chat';a.onclick=bcArchiveActiveChat;h.append(a)}});watch.observe(document.body,{childList:true,subtree:true});
document.addEventListener('DOMContentLoaded',addUI);addUI();window.addEventListener('pagehide',()=>unlocked.clear());

window.bcRequestDevicePermissions=async()=>{
  try{
    if(navigator.mediaDevices?.getUserMedia){
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});
      stream.getTracks().forEach(t=>t.stop());
      toast('Camera aur microphone permissions allowed.');
      return true;
    }
    toast('Android Settings → Apps → Bilal Connect → Permissions mein Camera aur Microphone allow karein.');
    return false;
  }catch(e){
    console.warn('[Bilal Connect] Device permission request:',e);
    toast(e.name==='NotAllowedError'?'Camera/Microphone permission deny hai. Android App Settings mein allow karein.':(e.message||'Permission request failed.'));
    return false;
  }
};
window.bcRequestNotificationPermission=async()=>{
  try{
    if(window.BilalConnectOneSignal?.Notifications){
      const granted=await window.BilalConnectOneSignal.Notifications.requestPermission(false);
      toast(granted?'Notifications permission allowed.':'Notifications permission not granted.');
      return !!granted;
    }
    if('Notification'in window){
      const permission=await Notification.requestPermission();
      toast('Notification permission: '+permission);
      return permission==='granted';
    }
    toast('Android Settings → Apps → Bilal Connect → Notifications allow karein.');
    return false;
  }catch(e){toast('Notification permission error: '+(e.message||e));return false;}
};
const bcPreviousSaveSettings=window.bcSaveSettings;
window.bcSaveSettings=async()=>{
  await bcPreviousSaveSettings();
  const enabled=$('bcNotify')?.checked!==false;
  try{
    const O=window.BilalConnectOneSignal;
    if(O?.User?.pushSubscription){
      if(enabled)await O.User.pushSubscription.optIn();
      else await O.User.pushSubscription.optOut();
    }
  }catch(e){console.warn('[Bilal Connect] Push preference sync:',e);toast('Settings save ho gayi, lekin push subscription sync nahi ho saki.');}
};

})();
