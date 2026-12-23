'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let enabled=false, searchTimer=null;
  const db=()=>window.db;
  const toast=t=>{const n=$('toast');if(n){n.textContent=t;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),2600)}};
  function showPanel(){
    ['welcome','chat','people-view','status-view','settings-view','communities-view','calls-view'].forEach(id=>$(id)?.classList.add('hidden'));
    $('admin-view')?.classList.remove('hidden');
    document.querySelector('.workspace')?.classList.remove('chat-open');
    document.querySelectorAll('[data-view]').forEach(b=>b.classList.remove('active'));$('bc-admin-nav')?.classList.add('active');
    $('side-title').textContent='Admin dashboard';
    $('side-list').innerHTML='<div class="empty">Admin tools are open in the main panel.</div>';
    void loadAll();
  }
  async function checkAccess(){
    if(!window.BC_USER||!db())return;
    const {data,error}=await db().rpc('bc_is_admin');
    if(error||data!==true){$('bc-admin-nav')?.classList.add('hidden');enabled=false;return}
    enabled=true;$('bc-admin-nav')?.classList.remove('hidden');
  }
  async function loadStats(){
    const {data,error}=await db().rpc('bc_admin_overview');
    if(error)throw error;
    const labels=[['users','Users'],['devices','Active devices'],['conversations','Chats'],['groups','Communities'],['messages','Encrypted messages'],['statuses','Active statuses'],['calls','Calls'],['open_reports','Open reports'],['resolved_reports','Resolved']];
    $('bc-admin-stats').innerHTML=labels.map(([k,label])=>'<div class="bc-admin-stat"><strong>'+Number(data?.[k]||0).toLocaleString()+'</strong><small>'+label+'</small></div>').join('');
  }
  async function loadReports(){
    const {data,error}=await db().rpc('bc_admin_list_reports',{p_limit:100});
    if(error)throw error;
    $('bc-admin-reports').innerHTML=(data||[]).map(r=>'<article class="bc-admin-report"><div class="meta"><strong>'+esc(r.reason)+'</strong><small>From '+esc(r.reporter_name)+' · '+(r.target_name?'About '+esc(r.target_name):'Message report')+' · '+new Date(r.created_at).toLocaleString()+'</small><span class="bc-admin-tag">'+esc(r.status)+'</span></div>'+(r.status==='open'?'<button class="primary" data-resolve="'+r.id+'">Mark resolved</button>':'<button class="ghost" data-reopen="'+r.id+'">Reopen</button>')+'</article>').join('')||'<div class="bc-admin-empty">No reports found.</div>';
    document.querySelectorAll('[data-resolve],[data-reopen]').forEach(b=>b.onclick=async()=>{b.disabled=true;const status=b.dataset.resolve?'resolved':'open';const {error}=await db().rpc('bc_admin_set_report_status',{p_report_id:b.dataset.resolve||b.dataset.reopen,p_status:status});if(error){toast(error.message);b.disabled=false;return}await loadReports();await loadStats()});
  }
  async function loadUsers(q=''){
    const {data,error}=await db().rpc('bc_admin_list_users',{p_search:q,p_limit:50});
    if(error)throw error;
    $('bc-admin-users').innerHTML=(data||[]).map(u=>'<article class="bc-admin-user"><div class="meta"><strong>'+esc(u.display_name)+'</strong><small>@'+esc(u.username||'')+' · Joined '+new Date(u.created_at).toLocaleDateString()+'</small></div></article>').join('')||'<div class="bc-admin-empty">No matching users.</div>';
  }
  async function loadGroups(){
    const {data,error}=await db().rpc('bc_admin_list_groups',{p_limit:100});
    if(error)throw error;
    $('bc-admin-groups').innerHTML=(data||[]).map(g=>'<article class="bc-admin-user"><div class="meta"><strong>'+esc(g.title)+'</strong><small>Owner '+esc(g.creator_name)+' · '+Number(g.members||0)+' members · '+new Date(g.created_at).toLocaleDateString()+'</small></div></article>').join('')||'<div class="bc-admin-empty">No communities yet.</div>';
  }
  async function loadStatuses(){
    const {data,error}=await db().rpc('bc_admin_list_statuses',{p_limit:100});
    if(error)throw error;
    $('bc-admin-statuses').innerHTML=(data||[]).map(s=>'<article class="bc-admin-user"><div class="meta"><strong>'+esc(s.owner_name)+' · '+esc(s.media_type)+'</strong><small>Audience '+esc(s.audience)+' · '+new Date(s.created_at).toLocaleString()+' · expires '+new Date(s.expires_at).toLocaleString()+(s.shared_status_id?' · original post shared':'')+'</small></div></article>').join('')||'<div class="bc-admin-empty">No statuses found.</div>';
  }
  async function loadCalls(){
    const {data,error}=await db().rpc('bc_admin_list_calls',{p_limit:200});
    if(error)throw error;
    const rows=data||[];
    $('bc-admin-calls').innerHTML=(rows.length?rows.map(c=>'<article class="bc-admin-user"><div class="meta"><strong>'+esc(c.call_type)+' call · '+esc(c.status)+'</strong><small>'+esc(c.initiator_name)+' · '+new Date(c.created_at).toLocaleString()+'</small></div><button type="button" class="danger" data-delete-call="'+esc(c.id)+'">Delete</button></article>').join(''):'<div class="bc-admin-empty">No calls found.</div>');
    document.querySelectorAll('[data-delete-call]').forEach(button=>button.onclick=async()=>{
      if(!confirm('Delete this call record permanently?'))return;
      button.disabled=true;
      const {error}=await db().rpc('bc_admin_delete_call',{p_call_id:button.dataset.deleteCall});
      if(error){toast('Call could not be deleted: '+error.message);button.disabled=false;return}
      toast('Call record deleted.');await loadCalls();await loadStats();
    });
    const bulk=$('bc-admin-delete-all-calls');
    if(bulk){bulk.disabled=!rows.length;bulk.onclick=async()=>{
      if(!rows.length||!confirm('Permanently delete ALL call history records? This cannot be undone.'))return;
      bulk.disabled=true;
      const {data:deleted,error}=await db().rpc('bc_admin_delete_all_calls');
      if(error){toast('Call history could not be cleared: '+error.message);bulk.disabled=false;return}
      toast(Number(deleted||0)+' call record(s) deleted.');await loadCalls();await loadStats();
    };}
  }
  async function loadAll(){
    if(!enabled)return;
    try{await Promise.all([loadStats(),loadReports(),loadUsers($('bc-admin-user-search')?.value||''),loadGroups(),loadStatuses(),loadCalls()])}
    catch(e){toast('Admin data could not load: '+e.message)}
  }
  function init(){
    $('bc-admin-nav')?.addEventListener('click',showPanel);
    $('bc-admin-user-search')?.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>void loadUsers($('bc-admin-user-search').value).catch(e=>toast(e.message)),300)});
    setInterval(()=>{if(window.BC_USER&&!enabled)void checkAccess()},1800);
    setInterval(()=>{if(enabled&&!$('admin-view')?.classList.contains('hidden'))void loadAll()},30000);
    window.addEventListener('bc:authenticated',()=>void checkAccess());
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  const original=window.BC_ADMIN_ACCESS_READY;
  window.BC_ADMIN_ACCESS_READY=checkAccess;
})();