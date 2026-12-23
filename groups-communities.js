'use strict';
(()=>{const $=id=>document.getElementById(id),db=()=>window.db;let me=null;const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const toast=s=>{const n=$('toast');if(n){n.textContent=s;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),2800)}};
const style=document.createElement('style');style.textContent='.bcx-overlay{position:fixed;inset:0;background:#0009;z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px}.bcx-modal{background:#17231f;color:#f5f7f6;width:min(560px,100%);max-height:88vh;overflow:auto;border:1px solid #ffffff22;border-radius:18px;padding:20px;box-shadow:0 18px 60px #0008}.bcx-field{display:grid;gap:6px;margin:12px 0}.bcx-field input,.bcx-field textarea,.bcx-field select{width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid #ffffff30;background:#101b18;color:inherit;font:inherit}.bcx-contacts{display:grid;gap:7px;max-height:240px;overflow:auto;margin:12px 0}.bcx-contact{display:flex;align-items:center;gap:10px;padding:9px;border-radius:10px;background:#ffffff0a}.bcx-contact input{width:18px;height:18px}.bcx-contact span,.bcx-meta{flex:1}.bcx-actions{display:flex;gap:9px;justify-content:flex-end;flex-wrap:wrap;margin-top:16px}.bcx-actions button,.bcx-card button{padding:10px 14px;border:0;border-radius:10px;cursor:pointer}.bcx-primary{background:#087e69;color:white}.bcx-secondary{background:#ffffff18;color:inherit}.bcx-card{display:flex;gap:12px;align-items:center;padding:13px;margin:9px 0;border:1px solid #ffffff20;border-radius:13px;background:#ffffff08}.bcx-card small,.bcx-contact small{display:block;color:#aab7b2;margin-top:4px}.bcx-invite{overflow-wrap:anywhere;font-size:12px;color:#9ddbc8}';document.head.appendChild(style);
const user=async()=>{const{data}=await db().auth.getUser();me=data?.user||null;return me};
const modal=(title,html)=>{document.getElementById('bcx-overlay')?.remove();const n=document.createElement('div');n.id='bcx-overlay';n.className='bcx-overlay';n.innerHTML='<section class="bcx-modal" role="dialog" aria-modal="true"><h2>'+esc(title)+'</h2>'+html+'</section>';n.onclick=e=>{if(e.target===n)n.remove()};document.body.appendChild(n);n.querySelector('[data-close]')?.addEventListener('click',()=>n.remove());return n};
const contacts=async()=>{const r=await db().rpc('bc_list_verified_contacts');if(r.error)throw r.error;const people=r.data||[];await Promise.all(people.map(async p=>{if(!p.avatar_path)return;const signed=await db().storage.from('bc-profile-media').createSignedUrl(p.avatar_path,3600);p.avatar_url=signed.data?.signedUrl||''}));return people.sort((a,b)=>(a.display_name||a.username||'').localeCompare(b.display_name||b.username||''))};
const picker=ps=>'<label class="bcx-field">Search contacts<input type="search" data-picker-search placeholder="Search name or username"></label><p class="muted" data-picker-count>0 selected · '+ps.length+' contacts</p><div class="bcx-contacts">'+(ps.length?ps.map(p=>'<label class="bcx-contact" style="display:flex;align-items:center;gap:12px"><input type="checkbox" data-pick value="'+esc(p.user_id)+'"><span class="bcx-contact-avatar" style="width:42px;height:42px;flex:0 0 42px;border-radius:50%;overflow:hidden;background:#24413f;display:grid;place-items:center">'+(p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="" style="width:100%;height:100%;object-fit:cover">':esc((p.display_name||p.username||'U').slice(0,1).toUpperCase()))+'</span><span><strong>'+esc(p.display_name||p.username||'User')+'</strong><small>'+esc(p.email||'Verified Gmail account')+'</small></span></label>').join(''):'<p class="muted" data-picker-empty>No contacts are saved yet. Add people from People/Contacts first.</p>')+'</div>';
const bindPicker=root=>{const search=root.querySelector('[data-picker-search]'),count=root.querySelector('[data-picker-count]'),list=root.querySelector('.bcx-contacts');const update=()=>{const q=(search?.value||'').trim().toLowerCase();list?.querySelectorAll('.bcx-contact').forEach(row=>{row.hidden=!row.textContent.toLowerCase().includes(q)});if(count)count.textContent=picked(root).length+' selected';};search?.addEventListener('input',update);root.querySelectorAll('[data-pick]').forEach(box=>box.addEventListener('change',update));update();};
const picked=root=>[...root.querySelectorAll('[data-pick]:checked')].map(x=>x.value);
const avatar=async (file,prefix)=>{if(!file)return null;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Choose JPG, PNG or WebP up to 5 MB.');const path=me.id+'/'+prefix+'-'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const r=await db().storage.from('bc-profile-media').upload(path,file,{contentType:file.type});if(r.error)throw r.error;return path};
const createGroup=async()=>{if(!await user())return;let ps;try{ps=await contacts()}catch(e){return toast(e.message)}const root=modal('New group','<p>Create a group and choose saved contacts.</p><label class="bcx-field">Group name<input id="bcx-name" maxlength="60" required></label><label class="bcx-field">Description<textarea id="bcx-desc" maxlength="500"></textarea></label><label class="bcx-field">Group privacy<select id="bcx-privacy"><option value="admins">Only admins can change group info</option><option value="all_members">All members can change group info</option></select></label><label class="bcx-field">Group profile photo<input id="bcx-photo" type="file" accept="image/jpeg,image/png,image/webp"></label><strong>Add participants</strong>'+picker(ps)+'<div class="bcx-actions"><button class="bcx-secondary" data-close>Cancel</button><button class="bcx-primary" id="bcx-go">Create group</button></div>');
bindPicker(root);
root.querySelector('#bcx-go').onclick=async()=>{const b=root.querySelector('#bcx-go'),name=root.querySelector('#bcx-name').value.trim(),ids=picked(root);if(name.length<2)return toast('Enter a group name.');if(!ids.length)return toast('Select at least one saved contact.');b.disabled=true;try{const r=await db().rpc('bc_create_group_v2',{p_title:name,p_description:root.querySelector('#bcx-desc').value.trim(),p_privacy:root.querySelector('#bcx-privacy').value,p_member_ids:ids});if(r.error)throw r.error;const path=await avatar(root.querySelector('#bcx-photo').files?.[0],'group');if(path){const u=await db().from('bc_conversations').update({group_avatar_path:path}).eq('id',r.data).eq('created_by',me.id);if(u.error)throw u.error}root.remove();toast('Group created.');document.querySelector('[data-view="chats"]')?.click();await window.BC_REFRESH_SIDEBAR?.();document.querySelector('[data-conv="'+r.data+'"]')?.click()}catch(e){toast(e.message);b.disabled=false}}};
const link=code=>location.origin+location.pathname+'?community='+encodeURIComponent(code);
const invite=(id,code)=>{const url=link(code),r=modal('Community invite link','<p>Anyone with this link can join. Share it only with people you trust.</p><p class="bcx-invite">'+esc(url)+'</p><div class="bcx-actions"><button data-close class="bcx-secondary">Close</button><button id="bcx-copy" class="bcx-primary">Copy link</button></div>');r.querySelector('#bcx-copy').onclick=async()=>{try{await navigator.clipboard.writeText(url);toast('Invite link copied')}catch(_){toast(url)}}};
const createCommunity=async()=>{if(!await user())return;let ps;try{ps=await contacts()}catch(e){return toast(e.message)}const root=modal('New community','<p>Create a community, add saved contacts and share its invite link.</p><label class="bcx-field">Community name<input id="bcx-name" maxlength="60" required></label><label class="bcx-field">Description<textarea id="bcx-desc" maxlength="500"></textarea></label><label class="bcx-field">Community profile photo<input id="bcx-photo" type="file" accept="image/jpeg,image/png,image/webp"></label><strong>Add members</strong>'+picker(ps)+'<div class="bcx-actions"><button class="bcx-secondary" data-close>Cancel</button><button class="bcx-primary" id="bcx-go">Create community</button></div>');
bindPicker(root);
root.querySelector('#bcx-go').onclick=async()=>{const b=root.querySelector('#bcx-go'),name=root.querySelector('#bcx-name').value.trim();if(name.length<2)return toast('Enter a community name.');b.disabled=true;try{const r=await db().rpc('bc_create_community',{p_name:name,p_description:root.querySelector('#bcx-desc').value.trim(),p_member_ids:picked(root)});if(r.error)throw r.error;const c=Array.isArray(r.data)?r.data[0]:r.data;const path=await avatar(root.querySelector('#bcx-photo').files?.[0],'community');if(path){const u=await db().rpc('bc_set_community_avatar',{p_community_id:c.community_id,p_avatar_path:path});if(u.error)throw u.error}root.remove();toast('Community created.');await loadCommunities();invite(c.community_id,c.invite_code)}catch(e){toast(e.message);b.disabled=false}}};
const details=async c=>{
 const r=await db().from('bc_community_members').select('user_id,member_role').eq('community_id',c.id);if(r.error)return toast(r.error.message);
 const ids=(r.data||[]).map(x=>x.user_id),pr=ids.length?await db().from('bc_profiles').select('user_id,display_name,username,avatar_path').in('user_id',ids):{data:[]};
 const mine=(r.data||[]).find(x=>x.user_id===me.id),admin=['owner','admin'].includes(mine?.member_role);
 const groupResult=await db().rpc('bc_list_community_groups',{p_community_id:c.id});
 const linkedGroups=groupResult.error?[]:(groupResult.data||[]);
 const root=modal(c.name,'<p>'+esc(c.description||'Community')+'</p><div class="bcx-actions" style="justify-content:flex-start"><button class="bcx-secondary" id="bcx-share">Share invite link</button>'+(admin?'<button class="bcx-secondary" id="bcx-add">＋ Add</button>':'')+'</div><h3>Groups ('+linkedGroups.length+')</h3><div class="bcx-contacts">'+(linkedGroups.length?linkedGroups.map(x=>'<button type="button" class="bcx-contact" data-community-open-group="'+esc(x.conversation_id)+'"><span><strong>'+esc(x.title||'Group')+'</strong><small>'+x.member_count+' members</small></span><span>Open</span></button>').join(''):'<p class="muted">No groups added yet.</p>')+'</div><h3>Members ('+ids.length+')</h3><div class="bcx-contacts">'+(r.data||[]).map(m=>{const p=(pr.data||[]).find(x=>x.user_id===m.user_id);return '<div class="bcx-contact"><span><strong>'+esc(p?.display_name||p?.username||'Member')+'</strong><small>'+esc(m.member_role)+'</small></span></div>'}).join('')+'</div><div class="bcx-actions"><button data-close class="bcx-secondary">Close</button></div>');
 root.querySelector('#bcx-share').onclick=()=>invite(c.id,c.invite_code);
 root.querySelectorAll('[data-community-open-group]').forEach(b=>b.onclick=()=>{root.remove();document.querySelector('[data-view="chats"]')?.click();setTimeout(()=>document.querySelector('[data-conv="'+b.dataset.communityOpenGroup+'"]')?.click(),180)});
 root.querySelector('#bcx-add')?.addEventListener('click',async()=>{
  root.remove();let ps;try{ps=await contacts()}catch(e){return toast(e.message)}
  const linked=new Set(linkedGroups.map(x=>x.conversation_id));
  const mineGroups=await db().from('bc_conversation_members').select('conversation_id,member_role').eq('user_id',me.id).in('member_role',['owner','admin']).limit(500);
  if(mineGroups.error)return toast(mineGroups.error.message);
  const groupIds=[...new Set((mineGroups.data||[]).map(x=>x.conversation_id))].filter(x=>!linked.has(x));
  const groups=groupIds.length?await db().from('bc_conversations').select('id,title,kind').in('id',groupIds).eq('kind','group').limit(300):{data:[]};
  if(groups.error)return toast(groups.error.message);
  const add=modal('Add to community','<h3>Groups</h3><label class="bcx-field">Search groups<input type="search" id="bcx-group-search" placeholder="Find a group"></label><p class="muted" id="bcx-group-count">0 groups selected</p><div class="bcx-contacts" id="bcx-community-groups">'+((groups.data||[]).length?(groups.data||[]).map(x=>'<label class="bcx-contact"><input type="checkbox" data-community-group-pick value="'+esc(x.id)+'"><span><strong>'+esc(x.title||'Group')+'</strong><small>Group you administer</small></span></label>').join(''):'<p class="muted">No groups you administer are available to add.</p>')+'</div><h3>Contacts</h3>'+picker(ps)+'<div class="bcx-actions"><button data-close class="bcx-secondary">Cancel</button><button class="bcx-primary" id="bcx-add-both">Add selected</button></div>');
  bindPicker(add);
  const groupSearch=add.querySelector('#bcx-group-search'),groupCount=add.querySelector('#bcx-group-count');
  const updateGroups=()=>{const q=(groupSearch?.value||'').trim().toLowerCase();add.querySelectorAll('[data-community-group-pick]').forEach(x=>{x.closest('.bcx-contact').hidden=!x.parentElement.textContent.toLowerCase().includes(q)});if(groupCount)groupCount.textContent=add.querySelectorAll('[data-community-group-pick]:checked').length+' groups selected'};
  groupSearch?.addEventListener('input',updateGroups);add.querySelectorAll('[data-community-group-pick]').forEach(x=>x.addEventListener('change',updateGroups));
  add.querySelector('#bcx-add-both').onclick=async()=>{
   const b=add.querySelector('#bcx-add-both'),memberIds=picked(add),selectedGroups=[...add.querySelectorAll('[data-community-group-pick]:checked')].map(x=>x.value);
   if(!memberIds.length&&!selectedGroups.length)return toast('Select at least one contact or group.');
   b.disabled=true;
   try{
    if(memberIds.length){const x=await db().rpc('bc_add_community_members',{p_community_id:c.id,p_member_ids:memberIds});if(x.error)throw x.error;}
    if(selectedGroups.length){const x=await db().rpc('bc_add_community_groups',{p_community_id:c.id,p_conversation_ids:selectedGroups});if(x.error)throw x.error;}
    add.remove();toast('Selected contacts and groups added.');details(c);
   }catch(e){toast(e.message||'Could not add to community.');b.disabled=false}
  };
 });
};
async function loadCommunities(){if(!await user())return;const root=$('bc-community-list');if(!root)return;root.innerHTML='<p>Loading…</p>';const m=await db().from('bc_community_members').select('community_id').eq('user_id',me.id).limit(200);if(m.error){root.textContent=m.error.message;return}const ids=(m.data||[]).map(x=>x.community_id);if(!ids.length){root.innerHTML='<p class="muted">No communities yet. Create one or join using an invite link.</p>';return}const r=await db().from('bc_communities').select('id,name,description,invite_code').in('id',ids).order('created_at',{ascending:false});if(r.error){root.textContent=r.error.message;return}root.innerHTML=(r.data||[]).map(c=>'<article class="bcx-card"><div class="bcx-meta"><strong>'+esc(c.name)+'</strong><small>'+esc(c.description)+'</small></div><button class="bcx-primary" data-open-c="'+c.id+'">Open</button></article>').join('');root.querySelectorAll('[data-open-c]').forEach(b=>b.onclick=()=>details(r.data.find(c=>c.id===b.dataset.openC)))}
async function joinInvite(){const code=new URLSearchParams(location.search).get('community');if(!code||!await user())return;const r=await db().rpc('bc_join_community',{p_invite_code:code});if(r.error){toast(r.error.message);return}const u=new URL(location.href);u.searchParams.delete('community');history.replaceState({},'',u);toast('You joined the community.');await loadCommunities();const c=await db().from('bc_communities').select('id,name,description,invite_code').eq('id',r.data).maybeSingle();if(c.data)details(c.data)}
document.addEventListener('click',e=>{const g=e.target.closest('#bc-new-group'),c=e.target.closest('#bc-create-community'),m=e.target.closest('[data-menu-action]');if(g){e.preventDefault();e.stopImmediatePropagation();createGroup()}else if(c){e.preventDefault();e.stopImmediatePropagation();createCommunity()}else if(m?.dataset.menuAction==='new-group'){e.preventDefault();e.stopImmediatePropagation();createGroup()}else if(m?.dataset.menuAction==='new-community'){e.preventDefault();e.stopImmediatePropagation();document.querySelector('[data-view="communities"]')?.click();loadCommunities()}},true);
document.querySelector('[data-view="communities"]')?.addEventListener('click',()=>setTimeout(loadCommunities,80));
db().auth.onAuthStateChange((_e,s)=>{me=s?.user||null;if(me)setTimeout(joinInvite,500)});window.BC_LOAD_COMMUNITIES=loadCommunities;window.addEventListener('load',()=>{user().then(()=>{if(me)joinInvite()})});

// Keep signed avatar URLs stable across sidebar refreshes and share in-flight requests.
window.BC_AVATAR_URL_CACHE=window.BC_AVATAR_URL_CACHE||new Map();
window.BC_AVATAR_URL_PENDING=window.BC_AVATAR_URL_PENDING||new Map();
const getGroupAvatarUrl=async path=>{
 const cached=window.BC_AVATAR_URL_CACHE.get(path);
 if(cached&&cached.expiresAt>Date.now()+60000)return cached.url;
 const pending=window.BC_AVATAR_URL_PENDING.get(path);
 if(pending)return pending;
 const request=db().storage.from('bc-profile-media').createSignedUrl(path,3600).then(({data,error})=>{
  if(error||!data?.signedUrl)return '';
  window.BC_AVATAR_URL_CACHE.set(path,{url:data.signedUrl,expiresAt:Date.now()+3500000});
  return data.signedUrl;
 }).finally(()=>window.BC_AVATAR_URL_PENDING.delete(path));
 window.BC_AVATAR_URL_PENDING.set(path,request);
 return request;
};
const setAvatarImage=(node,path,url)=>{
 if(!node||!url)return;
 if(node.querySelector('img')?.dataset.avatarPath===path)return;
 node.innerHTML='<img data-avatar-path="'+esc(path)+'" src="'+esc(url)+'" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';
};
const decorateGroupPhotos=async()=>{
 if(!me)return;
 const rows=[...document.querySelectorAll('#side-list [data-conv]')];
 const ids=rows.map(x=>x.dataset.conv);if(!ids.length)return;
 const r=await db().from('bc_conversations').select('id,kind,group_avatar_path').in('id',ids).eq('kind','group');
 if(r.error)return;
 const groups=r.data||[];
 await Promise.all(groups.map(async c=>{
  if(!c.group_avatar_path)return;
  const row=rows.find(x=>x.dataset.conv===c.id),av=row?.querySelector('.avatar');
  if(!av||av.querySelector('img')?.dataset.avatarPath===c.group_avatar_path)return;
  const url=await getGroupAvatarUrl(c.group_avatar_path);
  setAvatarImage(av,c.group_avatar_path,url);
 }));
 const active=window.BC_ACTIVE_CONVERSATION,c=groups.find(x=>x.id===active);
 if(c?.group_avatar_path&&$('peer-avatar')?.querySelector('img')?.dataset.avatarPath!==c.group_avatar_path){
  const url=await getGroupAvatarUrl(c.group_avatar_path);
  setAvatarImage($('peer-avatar'),c.group_avatar_path,url);
 }
};
const side=$('side-list');
if(side)new MutationObserver(()=>{
 clearTimeout(decorateGroupPhotos.timer);
 decorateGroupPhotos.timer=setTimeout(()=>void decorateGroupPhotos(),120);
}).observe(side,{childList:true,subtree:true});
document.addEventListener('click',e=>{
 if(e.target.closest('[data-conv]'))setTimeout(()=>void decorateGroupPhotos(),250);
},true);


/* Group details and post-creation member management. */
const openGroupManager=async()=>{
 if(!await user())return;
 const id=window.BC_ACTIVE_CONVERSATION;
 if(!id)return toast('Open a group first.');
 const g=await db().from('bc_conversations').select('id,kind,title,description,group_description,group_avatar_path,created_by,group_privacy,created_at').eq('id',id).maybeSingle();
 if(g.error) return toast(g.error.message);
 if(!g.data||g.data.kind!=='group')return toast('This conversation is not a group.');
 const mr=await db().from('bc_conversation_members').select('user_id,member_role,joined_at').eq('conversation_id',id).order('joined_at',{ascending:true});
 if(mr.error)return toast(mr.error.message);
 const members=mr.data||[],mine=members.find(x=>x.user_id===me.id),admin=['owner','admin'].includes(mine?.member_role);
 const ids=members.map(x=>x.user_id);
 const profiles=ids.length?await db().from('bc_profiles').select('user_id,display_name,username').in('user_id',ids):{data:[]};
 if(profiles.error)return toast(profiles.error.message);
 const names=profiles.data||[];
 const isOwner=mine?.member_role==='owner';
 const memberHTML=members.map(m=>{const p=names.find(x=>x.user_id===m.user_id);const role=m.member_role||'member';const manage=isOwner&&m.user_id!==me.id&&role!=='owner';return '<div class="bcx-contact"><span><strong>'+esc(p?.display_name||p?.username||'Member')+'</strong><small>@'+esc(p?.username||'member')+' · '+esc(role)+'</small></span>'+(manage?'<button class="bcx-secondary" type="button" data-group-role-user="'+esc(m.user_id)+'" data-next-role="'+(role==='admin'?'member':'admin')+'">'+(role==='admin'?'Remove admin':'Make admin')+'</button>':'')+'</div>'}).join('');
 const created=g.data.created_at?new Date(g.data.created_at).toLocaleString():'';
 const root=modal(g.data.title||'Group info','<p>'+esc(g.data.group_description||g.data.description||'Group conversation')+'</p><p class="bcx-invite">Group history is kept in this conversation. Created: '+esc(created)+'</p><h3>Members ('+members.length+')</h3><div class="bcx-contacts">'+memberHTML+'</div>'+(admin?'<h3>Group settings</h3><label class="bcx-field">Group name<input id="bcx-edit-title" maxlength="60" value="'+esc(g.data.title||'')+'"></label><label class="bcx-field">Description<textarea id="bcx-edit-description" maxlength="500">'+esc(g.data.group_description||g.data.description||'')+'</textarea></label><label class="bcx-field">Change group icon<input id="bcx-edit-photo" type="file" accept="image/jpeg,image/png,image/webp"></label><div class="bcx-actions"><button class="bcx-primary" id="bcx-save-group">Save group details</button><button class="bcx-primary" id="bcx-group-add">＋ Add members</button><button class="bcx-secondary" id="bcx-delete-group">Delete group</button></div>':'<p class="muted">Only group admins can edit group details or add members.</p>')+'<div class="bcx-actions"><button data-close class="bcx-secondary">Close</button></div>');
 root.querySelector('#bcx-save-group')?.addEventListener('click',async()=>{
   const b=root.querySelector('#bcx-save-group'),title=root.querySelector('#bcx-edit-title').value.trim(),description=root.querySelector('#bcx-edit-description').value.trim();
   if(title.length<2)return toast('Group name must be at least 2 characters.');
   b.disabled=true;
   try{
     const file=root.querySelector('#bcx-edit-photo').files?.[0],path=await avatar(file,'group');
     const saved=await db().rpc('bc_update_group_details',{p_conversation_id:id,p_title:title,p_description:description,p_group_avatar_path:path});
     if(saved.error)throw saved.error;
     root.remove();toast('Group details updated.');
     await window.BC_REFRESH_SIDEBAR?.();
     if(window.BC_ACTIVE_CONVERSATION===id){$('chat-title').textContent=title;await decorateGroupPhotos();}
     await openGroupManager();
   }catch(e){toast(e.message||'Could not update group details.');b.disabled=false}
 });
 root.querySelectorAll('[data-group-role-user]').forEach(button=>button.addEventListener('click',async()=>{
   const target=button.dataset.groupRoleUser,nextRole=button.dataset.nextRole;button.disabled=true;
   try{const changed=await db().rpc('bc_set_group_member_role',{p_conversation_id:id,p_member_id:target,p_role:nextRole});if(changed.error)throw changed.error;toast(nextRole==='admin'?'Group admin assigned.':'Group admin removed.');root.remove();await openGroupManager();}
   catch(e){toast(e.message||'Could not update group role.');button.disabled=false}
 }));
 root.querySelector('#bcx-delete-group')?.addEventListener('click',async()=>{
   if(!confirm('Delete this group for every member? This permanently removes its messages, attachments and call history.'))return;
   const b=root.querySelector('#bcx-delete-group');b.disabled=true;
   try{const removed=await db().rpc('bc_delete_group',{p_conversation_id:id});if(removed.error)throw removed.error;root.remove();window.BC_ACTIVE_CONVERSATION=null;$('chat')?.classList.add('hidden');$('welcome')?.classList.remove('hidden');document.querySelector('.workspace')?.classList.remove('chat-open');toast('Group deleted.');await window.BC_REFRESH_SIDEBAR?.();}
   catch(e){toast(e.message||'Could not delete group.');b.disabled=false}
 });
 root.querySelector('#bcx-group-add')?.addEventListener('click',async()=>{
   root.remove();
   let ps;try{ps=await contacts()}catch(e){return toast(e.message)}
   const existing=new Set(ids);
   ps=ps.filter(p=>!existing.has(p.user_id)&&p.user_id!==me.id);
   const add=modal('Add group members',picker(ps)+'<label class="bcx-field">Find another registered user by Gmail<input id="bcx-member-email" type="email" autocomplete="email" placeholder="name@gmail.com"></label><div class="bcx-actions" style="justify-content:flex-start"><button class="bcx-secondary" type="button" id="bcx-member-find">Find user</button></div><div class="bcx-actions"><button class="bcx-secondary" data-close>Cancel</button><button class="bcx-primary" id="bcx-group-add-go">Add selected</button></div>');
    bindPicker(add);
    add.querySelector('#bcx-member-find').onclick=async()=>{
      const button=add.querySelector('#bcx-member-find'),email=add.querySelector('#bcx-member-email').value.trim().toLowerCase();
      if(!/^[^\s@]+@gmail\.com$/.test(email))return toast('Enter a valid Gmail address.');
      button.disabled=true;
      try{
        const found=await db().rpc('bc_find_user_by_email',{p_email:email});
        if(found.error)throw found.error;
        const person=Array.isArray(found.data)?found.data[0]:found.data;
        if(person?.user_id){const saved=await db().from('bc_contacts').upsert({user_id:me.id,contact_id:person.user_id},{onConflict:'user_id,contact_id',ignoreDuplicates:true});if(saved.error)throw saved.error;}
        if(!person?.user_id)return toast('User not found or Gmail discovery is disabled.');
        if(person.user_id===me.id||existing.has(person.user_id))return toast('This user is already in the group.');
        const list=add.querySelector('.bcx-contacts');
        if([...list.querySelectorAll('[data-pick]')].some(x=>x.value===person.user_id))return toast('User is already listed.');
        const row=document.createElement('label');row.className='bcx-contact';row.innerHTML='<input type="checkbox" data-pick value="'+esc(person.user_id)+'"><span><strong>'+esc(person.display_name||person.username||'User')+'</strong><small>@'+esc(person.username||'member')+' · Gmail result</small></span>';
        list.appendChild(row);row.querySelector('[data-pick]').addEventListener('change',()=>{const count=add.querySelector('[data-picker-count]');if(count)count.textContent=picked(add).length+' selected';});
        add.querySelector('[data-picker-empty]')?.remove();toast('User found. Select the checkbox to add.');
      }catch(e){toast(e.message||'Could not find user.')}finally{button.disabled=false}
    };
    add.querySelector('#bcx-group-add-go').onclick=async()=>{
     const b=add.querySelector('#bcx-group-add-go'),selected=picked(add);
     if(!selected.length)return toast('Select at least one contact.');
     b.disabled=true;
     try{
       const result=await db().rpc('bc_add_group_members',{p_conversation_id:id,p_member_ids:selected});
       if(result.error)throw result.error;
       add.remove();toast((result.data||0)+' member(s) added to group.');
       await window.BC_REFRESH_SIDEBAR?.();
       await openGroupManager();
     }catch(e){toast(e.message||'Could not add group members');b.disabled=false}
   };
 });
};
const ensureGroupInfoButton=()=>{
 const head=document.querySelector('.chat-head');if(!head)return;
 let b=document.getElementById('bc-group-info');
 if(!b){b=document.createElement('button');b.id='bc-group-info';b.type='button';b.className='ghost';b.textContent='Group info';b.title='View group and add members';head.insertBefore(b,head.querySelector('#favorite-current-chat')||null);b.addEventListener('click',()=>void openGroupManager())}
 const id=window.BC_ACTIVE_CONVERSATION;
 if(!id){b.classList.add('hidden');return}
 db().from('bc_conversations').select('kind').eq('id',id).maybeSingle().then(r=>b.classList.toggle('hidden',r.data?.kind!=='group'));
};
document.addEventListener('click',e=>{if(e.target.closest('[data-conv]'))setTimeout(ensureGroupInfoButton,180)},true);
document.querySelector('[data-view="chats"]')?.addEventListener('click',()=>setTimeout(ensureGroupInfoButton,180));
new MutationObserver(()=>ensureGroupInfoButton()).observe(document.querySelector('.chat-head')||document.body,{childList:true,subtree:true});
setTimeout(ensureGroupInfoButton,500);

})();