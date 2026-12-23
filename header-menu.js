'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const db=()=>window.db;
 const me=()=>window.BC_ACTIVE_USER?.();
 const menu=$('top-menu'),toggle=$('top-menu-toggle');
 if(!menu||!toggle)return;
 const close=()=>{menu.classList.add('hidden');toggle.setAttribute('aria-expanded','false')};
 const open=()=>{menu.classList.remove('hidden');toggle.setAttribute('aria-expanded','true')};
 toggle.addEventListener('click',e=>{e.stopPropagation();menu.classList.contains('hidden')?open():close()});
 document.addEventListener('click',e=>{if(!e.target.closest('#top-menu')&&!e.target.closest('#top-menu-toggle'))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 const nav=key=>document.querySelector('[data-view="'+key+'"]')?.click();
 const toast=s=>{const n=$('toast');if(n){n.textContent=s;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),2600)}};
 $('top-camera')?.addEventListener('click',()=>{nav('status');setTimeout(()=>{const picker=$('bc-status-file');if(picker)picker.click()},500)});
 let selectionMode=false;
 const selected=new Set();
 function renderSelection(){
  document.querySelectorAll('#side-list .person[data-conv]').forEach(row=>{
   let check=row.querySelector('.bc-chat-select');
   if(selectionMode&&!check){
    check=document.createElement('input');check.type='checkbox';check.className='bc-chat-select';check.setAttribute('aria-label','Select chat');
    check.addEventListener('click',e=>e.stopPropagation());
    check.addEventListener('change',()=>{if(check.checked)selected.add(row.dataset.conv);else selected.delete(row.dataset.conv);updateSelectionToolbar()});
    row.prepend(check);
   }else if(!selectionMode&&check)check.remove();
   if(check)check.checked=selected.has(row.dataset.conv);
  });
  updateSelectionToolbar();
 }
 function updateSelectionToolbar(){
  let bar=$('bc-selection-toolbar');
  if(!selectionMode){bar?.remove();return}
  if(!bar){bar=document.createElement('div');bar.id='bc-selection-toolbar';bar.className='bc-selection-toolbar';$('side-list')?.before(bar)}
  bar.innerHTML='<strong>'+selected.size+' selected</strong><button type="button" data-select-action="read">Mark as read</button><button type="button" data-select-action="archive">Archive</button><button type="button" data-select-action="done">Done</button>';
  bar.querySelector('[data-select-action="done"]').onclick=()=>{selectionMode=false;selected.clear();renderSelection()};
  bar.querySelector('[data-select-action="archive"]').onclick=()=>void archiveSelected();
  bar.querySelector('[data-select-action="read"]').onclick=()=>void markSelectedRead();
 }
 async function markConversationsRead(ids){
  const user=me();if(!user||!ids.length)return;
  const {data:messages,error}=await db().from('bc_messages').select('id,sender_id').in('conversation_id',ids).neq('sender_id',user.id).is('deleted_at',null).limit(1000);
  if(error)throw error;
  const now=new Date().toISOString();
  const rows=(messages||[]).map(m=>({message_id:m.id,user_id:user.id,delivered_at:now,read_at:now}));
  if(rows.length){const result=await db().from('bc_message_receipts').upsert(rows,{onConflict:'message_id,user_id'});if(result.error)throw result.error}
  toast('Selected chats marked as read.');
 }
 async function markSelectedRead(){try{await markConversationsRead([...selected])}catch(e){toast(e.message||'Could not mark chats as read')}}
 async function archiveSelected(){
  const user=me();if(!user||!selected.size)return toast('Select at least one chat.');
  try{const ids=[...selected];const {error}=await db().from('bc_conversation_members').update({archived_at:new Date().toISOString()}).eq('user_id',user.id).in('conversation_id',ids);if(error)throw error;selected.clear();selectionMode=false;renderSelection();await window.BC_REFRESH_SIDEBAR?.();toast('Selected chats archived.')}catch(e){toast(e.message||'Could not archive chats')}
 }
 async function showLinkedDevices(){
  const user=me();if(!user)return;
  const {data,error}=await db().from('bc_devices').select('device_label,created_at,last_seen_at,revoked_at').eq('user_id',user.id).order('last_seen_at',{ascending:false}).limit(30);
  if(error)return toast('Linked devices: '+error.message);
  const lines=(data||[]).map(d=>(d.device_label||'Device')+' · '+(d.revoked_at?'Revoked':'Active')+' · '+(d.last_seen_at?new Date(d.last_seen_at).toLocaleString():'No recent activity'));
  alert(lines.length?'Linked devices\\n\\n'+lines.join('\\n'):'No linked devices found.');
 }
 async function showStarred(){
  const user=me();if(!user)return;
  const {data:stars,error}=await db().from('bc_starred_messages').select('message_id').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
  if(error)return toast('Starred messages: '+error.message);
  if(!stars?.length)return toast('You have no starred messages yet.');
  const ids=stars.map(x=>x.message_id);
  const {data:messages,error:messageError}=await db().from('bc_messages').select('id,conversation_id,sender_id,sent_at').in('id',ids);
  if(messageError)return toast(messageError.message);
  const byId=new Map((messages||[]).map(m=>[m.id,m]));
  const ordered=stars.map(s=>byId.get(s.message_id)).filter(Boolean);
  const choices=ordered.map((m,i)=>(i+1)+'. '+new Date(m.sent_at).toLocaleString()+' · '+m.conversation_id.slice(0,8));
  const choice=prompt('Starred messages\\nEnter a number to open its chat:\\n\\n'+choices.join('\\n'));
  const index=Number(choice)-1,selectedMessage=ordered[index];
  if(selectedMessage){nav('chats');setTimeout(()=>document.querySelector('[data-conv="'+selectedMessage.conversation_id+'"]')?.click(),150)}
 }
 menu.addEventListener('click',async e=>{
  const item=e.target.closest('[data-menu-action]');if(!item)return;
  const action=item.dataset.menuAction;close();
  if(action==='new-group'){if($('bc-new-group'))$('bc-new-group').click();else{nav('communities');setTimeout(()=>$('bc-create-community')?.click(),250)}}
  else if(action==='new-community'){nav('communities');setTimeout(()=>$('bc-create-community')?.click(),250)}
  else if(action==='broadcast-lists'){toast('Broadcast lists are not available in this release yet.')}
  else if(action==='linked-devices')await showLinkedDevices();
  else if(action==='starred')await showStarred();
  else if(action==='select-chats'){selectionMode=!selectionMode;if(!selectionMode)selected.clear();renderSelection();toast(selectionMode?'Select chats using the circles beside each conversation.':'Selection closed.')}
  else if(action==='mark-read'){try{const user=me();const {data,error}=await db().from('bc_conversation_members').select('conversation_id').eq('user_id',user.id).is('archived_at',null).limit(300);if(error)throw error;await markConversationsRead((data||[]).map(x=>x.conversation_id))}catch(err){toast(err.message||'Could not mark chats as read')}}
  else if(action==='app-lock'){nav('settings');setTimeout(()=>$('lock-pin')?.scrollIntoView({behavior:'smooth',block:'center'}),180)}
  else if(action==='settings')nav('settings');
  else if(action==='logout')$('signout')?.click();
 });
 const list=$('side-list');
 if(list){new MutationObserver(()=>{if(selectionMode)renderSelection()}).observe(list,{childList:true,subtree:true});}
 window.addEventListener('bc:authenticated',()=>{selected.clear();selectionMode=false;renderSelection()});
})();
