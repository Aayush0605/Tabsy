(()=>{
'use strict';
const KEY='tabsy-data-v1',THEME='tabsy-theme';
const $=s=>document.querySelector(s); let money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:(group()?.currency||'INR'),maximumFractionDigits:2}).format(Number(n)||0);
const uid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36);
const today=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
const seed=()=>({version:1,activeGroupId:null,groups:[]});
// Shared, imported and stored data is untrusted: sanitise fields that reach HTML attributes.
function clean(v){
 if(v&&Array.isArray(v.groups))return {version:1,activeGroupId:typeof v.activeGroupId==='string'?v.activeGroupId:null,groups:v.groups.map(tabsySchema.group).filter(g=>g&&g.id)};
 return tabsySchema.group(v)||seed();
}
let state=load(),page='overview';
function load(){try{const v=JSON.parse(localStorage.getItem(KEY));if(v&&Array.isArray(v.groups))return clean(v)}catch(e){}return seed()}
const BACKUP_DB='tabsy-browser-backups',BACKUP_STORE='snapshots';
function backupDB(){return new Promise((resolve,reject)=>{if(!('indexedDB'in window))return reject(new Error('IndexedDB unavailable'));const req=indexedDB.open(BACKUP_DB,1);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(BACKUP_STORE))db.createObjectStore(BACKUP_STORE,{keyPath:'id'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function writeBrowserBackup(snapshot){try{const db=await backupDB();await new Promise((resolve,reject)=>{const tx=db.transaction(BACKUP_STORE,'readwrite'),store=tx.objectStore(BACKUP_STORE);store.put({id:Date.now(),savedAt:new Date().toISOString(),data:JSON.parse(JSON.stringify(snapshot))});const all=store.getAll();all.onsuccess=()=>all.result.sort((a,b)=>b.id-a.id).slice(12).forEach(x=>store.delete(x.id));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()}catch(e){try{localStorage.setItem(KEY+'-recovery',JSON.stringify(snapshot))}catch(_){console.warn('Tabsy automatic backup could not be saved',e)}}}
async function restoreBrowserBackup(){try{const db=await backupDB(),items=await new Promise((resolve,reject)=>{const req=db.transaction(BACKUP_STORE,'readonly').objectStore(BACKUP_STORE).getAll();req.onsuccess=()=>resolve(req.result.sort((a,b)=>b.id-a.id));req.onerror=()=>reject(req.error)});db.close();if(!items.length)return toast('No automatic browser backups found');const latest=items[0];if(!confirm('Restore the automatic backup from '+new Date(latest.savedAt).toLocaleString()+'? Current data will be replaced.'))return;state=clean(latest.data);localStorage.setItem(KEY,JSON.stringify(state));render();toast('Browser backup restored')}catch(e){const raw=localStorage.getItem(KEY+'-recovery');if(!raw)return toast('No automatic browser backup is available');try{const snapshot=JSON.parse(raw);if(!confirm('Restore the local recovery copy? Current data will be replaced.'))return;state=clean(snapshot);localStorage.setItem(KEY,JSON.stringify(state));render();toast('Local recovery restored')}catch(_){toast('Local recovery copy is damaged')}}}
let DEVICE='';try{DEVICE=localStorage.getItem('tabsy-device')||'';if(!DEVICE){DEVICE=globalThis.crypto?.randomUUID?.()||Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');localStorage.setItem('tabsy-device',DEVICE)}}catch(_){}
const api=(u,o={})=>fetch(u,{...o,headers:{...o.headers,'x-tabsy-device':DEVICE}});
function setBase(code,g){try{localStorage.setItem('tabsy-base-'+code,JSON.stringify(g,(k,v)=>k==='receipt'&&typeof v==='string'?'#'+v.length:v))}catch(_){}}
function getBase(code){try{return JSON.parse(localStorage.getItem('tabsy-base-'+code))}catch(_){return null}}
// Update in place so an open popup still points at the group that gets saved.
function adopt(target,source){for(const k of Object.keys(target))delete target[k];return Object.assign(target,source)}
function applyServer(code,data){if(data.group)setBase(code,data.group);const i=state.groups.findIndex(x=>x.shareCode===code);if(i<0||!data.group)return;const incoming=clean(data.group);incoming.id=state.groups[i].id;incoming.shareCode=code;incoming._sharedUpdatedAt=data.updatedAt;adopt(state.groups[i],incoming);localStorage.setItem(KEY,JSON.stringify(state));if(!$('#modalRoot').innerHTML)render()}
let shareTimers=new Map(),shareBusy=new Set(),syncFailed=new Set();
async function apiJson(response){const raw=await response.text();let data=null;try{data=raw?JSON.parse(raw):null}catch(_){}if(!data||typeof data!=='object')throw new Error('Sharing service returned an invalid response (HTTP '+response.status+'). Please check the Worker deployment.');return data}
function syncSharedGroup(g){if(!g?.shareCode||!navigator.onLine)return;const code=g.shareCode;clearTimeout(shareTimers.get(code));shareTimers.set(code,setTimeout(async()=>{shareTimers.delete(code);if(shareBusy.has(code))return syncSharedGroup(g);shareBusy.add(code);let sent;try{const response=await api('/api/groups/'+encodeURIComponent(code),{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({group:sent=JSON.parse(JSON.stringify(g)),base:getBase(code)})});const data=await apiJson(response);if(response.status===404)delete g._dirty;if(!response.ok)throw new Error(data.error||'Group sync failed');syncFailed.delete(code);g._sharedUpdatedAt=data.updatedAt;if(!shareTimers.has(code))applyServer(code,data);else setBase(code,sent)}catch(error){console.warn('Tabsy group sync:',error);if(!syncFailed.has(code)){syncFailed.add(code);toast((error.message||'Could not sync group.')+' Your changes are saved on this device.')}}finally{shareBusy.delete(code)}},650))}
async function createGroupInvite(){const g=group();if(!g)return toast('Create a group first');if(g.shareCode)return showGroupInvite(g);try{const response=await api('/api/groups',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({group:g})});const data=await apiJson(response);if(!response.ok)throw new Error(data.error||'Could not create invite');g.shareCode=data.code;g._sharedUpdatedAt=data.updatedAt;applyServer(data.code,data);showGroupInvite(g)}catch(error){toast(error.message||'Group sharing is not available yet')}}
function showGroupInvite(g){const code=g.shareCode,link=location.origin+location.pathname+'?join='+encodeURIComponent(code);modal('Invite people to '+esc(g.name),'<p class="muted">Anyone with this code can view and edit this group, including expenses, contributions, payments and fund records.</p><div class="card"><small class="muted">Unique group code</small><div class="stat-value" style="letter-spacing:4px">'+esc(code)+'</div></div><div class="field"><label>Invite link</label><input id="groupInviteLink" readonly value="'+esc(link)+'"></div><div class="actions"><button id="copyGroupCode">Copy code</button><button class="secondary" id="copyGroupLink">Copy invite link</button></div><p class="notice">Keep this invite private. Treat it like a group password.</p>');$('#copyGroupCode').onclick=()=>copyInvite(code);$('#copyGroupLink').onclick=()=>copyInvite(link)}
async function copyInvite(value){try{await navigator.clipboard.writeText(value);toast('Copied to clipboard')}catch(_){const input=document.createElement('textarea');input.value=value;document.body.appendChild(input);input.select();document.execCommand('copy');input.remove();toast('Copied to clipboard')}}
function joinGroupUI(prefill=''){modal('Join a group','<p class="muted">Enter the unique code shared by a group member.</p><form id="joinGroupForm" class="form-grid">'+formField('10-character invite code','code','text',prefill,'maxlength="10" autocapitalize="characters" autocomplete="off"')+'<div class="field full"><button>Join group</button></div></form>');$('#joinGroupForm').onsubmit=async e=>{e.preventDefault();const code=String(new FormData(e.target).get('code')||'').trim().toUpperCase();if(!/^[A-HJ-NP-Z2-9]{10}$/.test(code))return toast('Enter a valid 10-character code');const button=e.target.querySelector('button');button.disabled=true;button.textContent='Joining…';try{const response=await api('/api/groups/'+encodeURIComponent(code));const data=await apiJson(response);if(!response.ok)throw new Error(data.error||'Could not find group');const incoming=data.group&&clean(data.group);if(!incoming||!Array.isArray(incoming.members)||!Array.isArray(incoming.expenses))throw new Error('Group data is invalid');incoming.shareCode=code;incoming._sharedUpdatedAt=data.updatedAt;setBase(code,incoming);const existing=state.groups.findIndex(x=>x.shareCode===code||x.id===incoming.id);if(existing>=0)state.groups[existing]=incoming;else state.groups.push(incoming);state.activeGroupId=incoming.id;closeModal();save();toast('Joined '+incoming.name)}catch(error){button.disabled=false;button.textContent='Join group';toast(error.message||'Could not join group')}}}
function syncPending(){state.groups.forEach(g=>{if(g.shareCode&&g._dirty&&!shareTimers.has(g.shareCode)&&!shareBusy.has(g.shareCode))syncSharedGroup(g)})}
async function refreshSharedGroup(){const g=group();if($('#modalRoot')?.innerHTML||!g?.shareCode||g._dirty||!navigator.onLine||shareBusy.has(g.shareCode)||shareTimers.has(g.shareCode))return;try{const response=await api('/api/groups/'+encodeURIComponent(g.shareCode),{cache:'no-store'});if(!response.ok)return;const data=await apiJson(response);if(!data.group||!data.updatedAt||data.updatedAt<=String(g._sharedUpdatedAt||''))return;if(g._dirty||shareBusy.has(g.shareCode)||shareTimers.has(g.shareCode)||$('#modalRoot')?.innerHTML)return;const incoming=clean(data.group);incoming.shareCode=g.shareCode;incoming._sharedUpdatedAt=data.updatedAt;setBase(g.shareCode,incoming);const index=state.groups.findIndex(x=>x.id===g.id);if(index>=0){adopt(state.groups[index],incoming);localStorage.setItem(KEY,JSON.stringify(state));writeBrowserBackup(state);render()}}catch(error){console.warn('Tabsy refresh:',error)}}
function save(){const snapshot=JSON.stringify(state);localStorage.setItem(KEY,snapshot);try{localStorage.setItem(KEY+'-recovery',snapshot)}catch(_){}writeBrowserBackup(state);syncSharedGroup(group());render()}
function group(){return state.groups.find(g=>g.id===state.activeGroupId)||state.groups[0]||null}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function toast(s){$('#toastRoot').innerHTML='<div class="toast">'+esc(s)+'</div>';setTimeout(()=>$('#toastRoot').innerHTML='',2300)}
function modal(title,body){$('#modalRoot').innerHTML='<div class="modal" id="modalBackdrop"><div class="modal-box"><div class="section-title"><h2>'+title+'</h2><button class="ghost" id="closeModal">✕</button></div>'+body+'</div></div>';$('#closeModal').onclick=closeModal;$('#modalBackdrop').onclick=e=>{if(e.target.id==='modalBackdrop')closeModal()}}
function closeModal(){$('#modalRoot').innerHTML=''}
function formField(label,name,type='text',value='',attrs=''){return '<div class="field"><label>'+label+'</label><input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+' required></div>'}
function currentMembers(g){return g?g.members:[]}
function calc(g){
 // Integer-paise ledger: deterministic allocation for equal, amount and percentage splits.
 const cents=n=>Math.round((Number(n)||0)*100);
 const balCents=Object.fromEntries(g.members.map(m=>[m.id,0]));
 const pairwise=Object.fromEntries(g.members.map(m=>[m.id,Object.fromEntries(g.members.map(n=>[n.id,0]))]));
 for(const e of g.expenses||[]){
  const total=cents(e.amount);
  const ids=(e.splitIds?.length?e.splitIds:g.members.map(m=>m.id)).filter(id=>balCents[id]!==undefined);
  if(!ids.length)continue;
  if(balCents[e.payerId]!==undefined)balCents[e.payerId]+=total;
  let allocations=null;
  if(e.splitCents&&typeof e.splitCents==='object'){
   const candidate=ids.map(id=>Math.max(0,Math.round(Number(e.splitCents[id])||0)));
   if(candidate.reduce((sum,n)=>sum+n,0)===total)allocations=candidate;
  }
  // Earlier releases stored custom amounts and percentages in the shares field.
  if(!allocations&&e.shares&&typeof e.shares==='object'&&e.splitMode&&e.splitMode!=='equal'){
   const candidate=ids.map(id=>cents(e.shares[id]));
   const delta=total-candidate.reduce((sum,n)=>sum+n,0);
   if(candidate.every(n=>n>=0)&&Math.abs(delta)<=Math.max(2,ids.length)){
    const largest=candidate.reduce((best,n,index)=>n>candidate[best]?index:best,0);
    candidate[largest]+=delta;
    if(candidate[largest]>=0)allocations=candidate;
   }
  }
  if(!allocations){
   const base=Math.floor(total/ids.length),remainder=total-base*ids.length;
   allocations=ids.map((_,index)=>base+(index<remainder?1:0));
  }
  ids.forEach((id,index)=>{balCents[id]-=allocations[index];if(id!==e.payerId&&pairwise[id]?.[e.payerId]!==undefined)pairwise[id][e.payerId]+=allocations[index]});
 }
 for(const p of g.payments||[]){
  const amount=cents(p.amount);
  if(balCents[p.fromId]!==undefined)balCents[p.fromId]+=amount;
  if(balCents[p.toId]!==undefined)balCents[p.toId]-=amount;
  if(pairwise[p.fromId]?.[p.toId]!==undefined)pairwise[p.fromId][p.toId]-=amount;
 }
 const bal=Object.fromEntries(Object.entries(balCents).map(([id,value])=>[id,value/100]));
 const debtors=[],creditors=[];
 Object.entries(balCents).forEach(([id,value])=>{if(value<0)debtors.push({id,cents:-value});if(value>0)creditors.push({id,cents:value})});
 debtors.sort((x,y)=>y.cents-x.cents);creditors.sort((x,y)=>y.cents-x.cents);
 const transfers=[];let i=0,j=0;
 while(i<debtors.length&&j<creditors.length){
  const amount=Math.min(debtors[i].cents,creditors[j].cents);
  if(amount>0)transfers.push({from:debtors[i].id,to:creditors[j].id,amount:amount/100});
  debtors[i].cents-=amount;creditors[j].cents-=amount;
  if(debtors[i].cents===0)i++;if(creditors[j].cents===0)j++;
 }
 const direct=[];g.members.forEach((from,index)=>g.members.slice(index+1).forEach(to=>{const net=pairwise[from.id][to.id]-pairwise[to.id][from.id];if(net>0)direct.push({from:from.id,to:to.id,amount:net/100});else if(net<0)direct.push({from:to.id,to:from.id,amount:-net/100})}));
 return {bal,transfers,direct,total:(g.expenses||[]).reduce((sum,e)=>sum+cents(e.amount),0)/100};
}
function personName(g,id){return g.members.find(m=>m.id===id)?.name||'Removed member'}
function groupBar(g){
 const bar=$('#groupBar');if(!bar)return;
 bar.innerHTML=(state.groups.length?'<button class="ghost" id="allGroupsBtn">▦ All groups</button>':'')+state.groups.map(x=>'<button class="'+(x.id===g?.id?'secondary':'ghost')+'" data-switch="'+x.id+'">'+esc(x.name)+'</button>').join('')+'<button class="ghost" id="barNewGroup">＋ New group</button><button class="ghost" id="barJoin">Join with code</button>'+(g?'<button class="ghost" id="barInvite">👥 Invite</button><button class="ghost" id="barTools">🧰 Tools</button><button class="ghost" id="barManage">⚙ Manage / Delete</button>':'');
 if(g?.role==='open'&&g.shareCode){const c=document.createElement('button');c.textContent='I created this group';bar.appendChild(c);c.onclick=async()=>{if(!confirm('Become admin of this group?'))return;const r=await api('/api/groups/'+g.shareCode,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({group:g,base:getBase(g.shareCode),claim:true})});if(r.ok)applyServer(g.shareCode,await r.json())}}
 $('#barJoin').onclick=()=>joinGroupUI();if(g){$('#barInvite').onclick=createGroupInvite;$('#barTools').onclick=featureHub;$('#barManage').onclick=()=>groupSettings(g)}
 bar.querySelectorAll('[data-switch]').forEach(b=>b.onclick=()=>{state.activeGroupId=b.dataset.switch;save()});
 $('#barNewGroup').onclick=newGroup;const all=$('#allGroupsBtn');if(all)all.onclick=allGroups;
}
function allGroups(){
 const month=today().slice(0,7),fmt=(x,n)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:x.currency||'INR'}).format(n),sum=list=>list.reduce((t,e)=>t+Number(e.amount||0),0);
 const cards=state.groups.map(x=>{const spent=sum(x.expenses.filter(e=>(e.date||'').startsWith(month))),budget=Number(x.monthlyBudget||0);return '<div class="card" style="margin-bottom:10px"><div class="section-title"><h3>'+esc(x.name)+'</h3><button class="secondary" data-open="'+x.id+'">Open</button></div><div class="row"><span class="muted">Total spent</span><strong>'+fmt(x,sum(x.expenses))+'</strong></div><div class="row"><span class="muted">This month'+(budget?' / budget':'')+'</span><strong>'+fmt(x,spent)+(budget?' / '+fmt(x,budget):'')+'</strong></div>'+(budget?'<div class="bar"><span style="width:'+Math.min(100,spent/budget*100)+'%"></span></div>':'')+'<div class="actions"><button class="ghost" data-add="'+x.id+'">＋ Expense</button><button class="ghost" data-budget="'+x.id+'">Set budget</button></div></div>'}).join('');
 const recent=state.groups.flatMap(x=>x.expenses.map(e=>({x,e}))).sort((a,b)=>(b.e.date||'').localeCompare(a.e.date||'')).slice(0,15).map(({x,e})=>'<div class="row"><div><strong>'+esc(e.title)+'</strong><small>'+esc(x.name)+' · '+esc(e.date)+'</small></div><span class="amount">'+fmt(x,Number(e.amount))+'</span></div>').join('');
 modal('All groups',cards+'<h3>Latest transactions</h3>'+(recent||'<p class="muted">None yet.</p>'));
 const pick=(attr,then)=>document.querySelectorAll('[data-'+attr+']').forEach(b=>b.onclick=()=>{state.activeGroupId=b.getAttribute('data-'+attr);closeModal();save();then&&then()});
 pick('open');pick('add',()=>addExpense());pick('budget',()=>editBudget(group()));
}
function render(){
 const g=group();if(g)state.activeGroupId=g.id;
 groupBar(g);
 $('#groupList').innerHTML=state.groups.map(x=>'<button class="group-item '+(g&&x.id===g.id?'selected':'')+'" data-group="'+x.id+'"><span>'+esc(x.name)+'</span><span class="pill">'+x.members.length+'</span></button>').join('')||'<p class="muted" style="padding:8px">No groups yet</p>';
 document.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>{state.activeGroupId=b.dataset.group;save()});
 document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
 const titles={overview:['Overview','A clear picture of your shared spending.'],expenses:['Expenses','Every shared purchase, in one place.'],people:['People & funds','Members, contributions and group fund.'],settlements:['Settlements','Simple transfers to balance the group.'],insights:['Insights','Understand where the group spends.']};
 $('#pageTitle').textContent=titles[page][0];$('#pageSub').textContent=titles[page][1];
 $('#addExpenseBtn').classList.toggle('hidden',!g||page==='people');
 if(!g){$('#stats').innerHTML='';$('#pageContent').innerHTML='<div class="card empty"><h3>Start with a group</h3><p>Create a group, add members and record shared expenses.</p><button id="emptyCreate">Create your first group</button></div>';$('#emptyCreate').onclick=newGroup;return}
 const c=calc(g),memberCount=g.members.length,expenseCount=g.expenses.length;
 $('#stats').innerHTML='<div class="card"><div class="stat-label">Total expenses</div><div class="stat-value">'+money(c.total)+'</div></div><div class="card"><div class="stat-label">Members</div><div class="stat-value">'+memberCount+'</div></div><div class="card"><div class="stat-label">Transactions</div><div class="stat-value">'+expenseCount+'</div></div>';
 if(page==='overview')overview(g,c);if(page==='expenses')expenses(g);if(page==='people')people(g);if(page==='settlements')settlements(g,c);if(page==='insights')insights(g,c);
}
function overview(g,c){
 const recent=[...g.expenses].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
 $('#pageContent').innerHTML='<div class="content-grid"><div class="card"><div class="section-title"><h3>Recent expenses</h3><button class="ghost" data-goto="expenses">View all</button></div>'+expenseRows(g,recent)+'</div><div class="card"><div class="section-title"><h3>Group balance</h3><span class="pill">'+g.members.length+' people</span></div>'+g.members.map(m=>'<div class="row"><div><strong>'+esc(m.name)+'</strong><small>Net position</small></div><span class="amount" style="color:'+(c.bal[m.id]>=0?'var(--accent)':'var(--danger)')+'">'+(c.bal[m.id]>=0?'+':'−')+money(Math.abs(c.bal[m.id]))+'</span></div>').join('')+'<div class="actions"><button class="secondary" data-goto="settlements">View settlements</button></div></div></div><div class="card" style="margin-top:14px"><div class="section-title"><h3>Quick actions</h3></div><div class="actions"><button id="quickExpense">＋ Add expense</button><button class="secondary" id="quickPerson">＋ Add member</button><button class="secondary" id="quickFund">＋ Record contribution</button><button class="ghost" id="quickBudget">◎ Set monthly budget</button></div></div>'+budgetCard(g);
 bindGoto();$('#quickExpense').onclick=addExpense;$('#quickPerson').onclick=addPerson;$('#quickFund').onclick=addContribution;$('#quickBudget').onclick=()=>editBudget(g);$('#setBudgetCard')?.addEventListener('click',()=>editBudget(g))
}

function budgetCard(g){
 const budget=Number(g.monthlyBudget||0),month=today().slice(0,7);
 const spent=(g.expenses||[]).filter(e=>(e.date||'').slice(0,7)===month).reduce((s,e)=>s+Number(e.amount||0),0);
 if(!budget)return '<section class="card" style="margin-top:14px"><div class="section-title"><div><h3>Monthly group budget</h3><small class="muted">Set a spending limit and track progress.</small></div><span class="pill">Not set</span></div><button class="secondary" id="setBudgetCard">＋ Set budget</button></section>';
 const pct=Math.round(spent/budget*100),remaining=budget-spent;
 return '<section class="card" style="margin-top:14px"><div class="section-title"><div><h3>Monthly group budget</h3><small class="muted">'+new Date().toLocaleDateString(undefined,{month:'long',year:'numeric'})+'</small></div><button class="ghost" id="setBudgetCard">Edit</button></div><div class="stat-value">'+money(spent)+' <span class="muted" style="font-size:13px;font-weight:600">/ '+money(budget)+'</span></div><div class="budget-track"><span class="'+(pct>100?'over':'')+'" style="width:'+Math.min(100,pct)+'%"></span></div><div class="budget-meta"><span>'+Math.min(999,pct)+'% used</span><strong>'+(remaining>=0?money(remaining)+' left':money(-remaining)+' over budget')+'</strong></div></section>';
}
function editBudget(g){
 if(adminOnly(g))return;
 modal('Monthly group budget','<p class="muted">Set a shared spending limit for the current month. Tabsy will track expenses against it automatically.</p><form id="budgetForm" class="form-grid">'+formField('Monthly budget','budget','number',g.monthlyBudget||'','min="1" step="0.01"')+'<div class="field full"><button>Save budget</button><button type="button" class="ghost" id="removeBudget">Remove budget</button></div></form>');
 $('#budgetForm').onsubmit=e=>{e.preventDefault();const amount=Number(new FormData(e.target).get('budget'));if(!(amount>0))return toast('Enter a budget greater than zero');g.monthlyBudget=amount;closeModal();save();toast('Monthly budget saved')};
 $('#removeBudget').onclick=()=>{delete g.monthlyBudget;closeModal();save();toast('Budget removed')};
}

function expenseRows(g,items){return items.length?items.map(e=>'<div class="row"><div><strong>'+esc(e.title)+'</strong><small>'+esc(personName(g,e.payerId))+' · '+esc(e.date)+'</small></div><span class="amount">'+money(e.amount)+'</span></div>').join(''):'<div class="empty">No expenses recorded yet.</div>'}

function bindGoto(){document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>go(b.dataset.goto))}
function go(p){page=p;render()}
function newGroup(){modal('Create a group','<form id="groupForm" class="form-grid">'+formField('Group name','name')+formField('First member','member')+'<div class="field full"><button>Create group</button></div></form>');$('#groupForm').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target),g={id:uid(),name:d.get('name').trim(),members:[{id:uid(),name:d.get('member').trim()}],expenses:[],contributions:[]};if(!g.name||!g.members[0].name)return;state.groups.push(g);state.activeGroupId=g.id;closeModal();save();toast('Group created')}}
function addPerson(){const g=group();if(!g)return;modal('Add a member','<form id="personForm" class="form-grid">'+formField('Member name','name')+'<div class="field full"><button>Add member</button></div></form>');$('#personForm').onsubmit=e=>{e.preventDefault();const n=new FormData(e.target).get('name').trim();if(!n)return;g.members.push({id:uid(),name:n});closeModal();save();toast('Member added')}}

function addContribution(){const g=group();if(!g)return;modal('Record a contribution','<form id="contribForm" class="form-grid"><div class="field"><label>Member</label><select name="member">'+g.members.map(m=>'<option value="'+m.id+'">'+esc(m.name)+'</option>').join('')+'</select></div>'+formField('Amount','amount','number','','min="0.01" step="0.01"')+formField('Date','date','date',today())+formField('Note (optional)','note')+'<div class="field full"><button>Save contribution</button></div></form>');$('#contribForm').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target),amount=Number(d.get('amount'));if(!(amount>0))return toast('Enter a valid amount');g.contributions=g.contributions||[];g.contributions.push({id:uid(),memberId:d.get('member'),amount,date:d.get('date')||today(),note:d.get('note')});closeModal();save();toast('Contribution saved')}}

function exportDetailedCSV(g,c){
 const rows=[['TABSY GROUP REPORT',g.name],['Generated',new Date().toLocaleString()],[],['EXPENSES'],['Date','Title','Category','Amount','Paid by','Split between'],...g.expenses.map(x=>[x.date,x.title,x.category||'Other',x.amount,personName(g,x.payerId),(x.splitIds||g.members.map(m=>m.id)).map(id=>personName(g,id)).join('; ')]),[],['CATEGORY TOTALS'],['Category','Amount'],...Object.entries(g.expenses.reduce((o,x)=>{const k=x.category||'Other';o[k]=(o[k]||0)+Number(x.amount);return o},{})),[],['MEMBER BALANCES'],['Member','Net balance'],...g.members.map(m=>[m.name,c.bal[m.id]||0]),[],['CONTRIBUTIONS'],['Date','Member','Amount','Note'],...(g.contributions||[]).map(x=>[x.date,personName(g,x.memberId),x.amount,x.note||'']),[],['SETTLEMENTS'],['Date','From','To','Amount','Note'],...(g.payments||[]).map(x=>[x.date,personName(g,x.fromId),personName(g,x.toId),x.amount,x.note||''])];
 const csv=rows.map(row=>row.map(v=>'"'+String(typeof v==='string'&&/^[=+\-@\t\r]/.test(v)?"'"+v:v??'').replace(/"/g,'""')+'"').join(',')).join('\n'),a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download='tabsy-detailed-report-'+today()+'.csv';a.click();URL.revokeObjectURL(a.href)
}
function printGroupReport(g,c){
 const es=[...(g.expenses||[])].sort((a,b)=>(a.date||'').localeCompare(b.date||'')),ps=g.payments||[],fs=g.contributions||[],total=es.reduce((s,e)=>s+Number(e.amount||0),0),fmt=n=>money(Number(n)||0);
 const cats=Object.entries(es.reduce((o,e)=>{const k=e.category||'Other';o[k]=(o[k]||0)+Number(e.amount||0);return o},{})).sort((a,b)=>b[1]-a[1]),days=Object.entries(es.reduce((o,e)=>{const k=e.date||'Undated';o[k]=(o[k]||0)+Number(e.amount||0);return o},{})).sort((a,b)=>a[0].localeCompare(b[0]));
 const payers=g.members.map(m=>[m.name,es.filter(e=>e.payerId===m.id).reduce((s,e)=>s+Number(e.amount||0),0)]),top=es.slice().sort((a,b)=>b.amount-a.amount).slice(0,5),repaid=ps.reduce((s,p)=>s+Number(p.amount||0),0),dates=es.map(e=>e.date).filter(Boolean).sort(),range=dates.length?dates[0]+' – '+dates[dates.length-1]:'No dates recorded';
 const w=window.open('','_blank');if(!w)return toast('Allow pop-ups to generate the report');let angle=0;const colors=['#2879d8','#5b9bea','#8795ef','#a68bc5','#4eadd4','#789fca'],stops=cats.map((x,i)=>{const p=angle;angle+=total?x[1]/total*100:0;return colors[i%6]+' '+p+'% '+angle+'%'}).join(',')||'#eee 0 100%';
 const pct=n=>total?(Number(n)/total*100).toFixed(1)+'%':'0%',bars=(arr,mx)=>arr.map((x,i)=>'<div class="barrow"><span>'+esc(x[0])+'</span><div><i style="width:'+(x[1]/Math.max(1,mx)*100)+'%;background:'+colors[i%6]+'"></i></div><b>'+fmt(x[1])+'</b></div>').join('')||'<p>No data</p>';
 const legend=cats.map((x,i)=>'<div><i style="background:'+colors[i%6]+'"></i>'+esc(x[0])+' <b>'+fmt(x[1])+' · '+pct(x[1])+'</b></div>').join('');
 const ledger=days.map(d=>'<tr class="day"><td colspan="5">'+esc(d[0])+' · '+es.filter(e=>e.date===d[0]).length+' items</td><td class="r">'+fmt(d[1])+'</td></tr>'+es.filter(e=>e.date===d[0]).map(e=>'<tr><td>'+esc(e.title)+'</td><td>'+esc(e.category||'Other')+'</td><td>'+esc(personName(g,e.payerId))+'</td><td>'+esc((e.splitIds||g.members.map(m=>m.id)).map(id=>personName(g,id)).join(', '))+'</td><td>'+esc(e.date||'—')+'</td><td class="r">'+fmt(e.amount)+'</td></tr>').join('')).join('');
 const css='*{box-sizing:border-box}html,body{margin:0;padding:0;background:#0b1420;color:#edf5ff;font:12px/1.48 Arial,sans-serif}body{background:linear-gradient(145deg,#0b1420,#12243a 55%,#0b1420)}.page{width:210mm;min-height:297mm;margin:10px auto;background:#fff;color:#17283b;padding:14mm 13mm;position:relative;page-break-after:always;overflow:hidden}.page:last-child{page-break-after:auto}.brand{display:inline-block;color:#286bc2;font-weight:800;letter-spacing:1.5px;font-size:10px}.hero{display:flex;justify-content:space-between;gap:18px;padding:17px 19px;border-radius:17px;background:linear-gradient(115deg,#102d49,#235ca2 62%,#438fdb);color:#fff;position:relative;overflow:hidden}.hero:after{content:"";position:absolute;width:180px;height:180px;border:1px solid rgba(255,255,255,.2);border-radius:50%;right:-45px;top:-90px;box-shadow:0 0 0 20px rgba(255,255,255,.04),0 0 0 42px rgba(255,255,255,.03)}.hero .brand,.hero .meta,.hero small{color:#d8efff}.hero h1{color:#fff;margin:8px 0;font-size:27px;letter-spacing:-.7px}.meta,small{color:#718398}.hero small{white-space:nowrap;position:relative;z-index:1}h1{font-size:28px;letter-spacing:-.7px;margin:8px 0;color:#142d46}h2{color:#245da7;font-size:16px;margin:19px 0 8px;padding-bottom:6px;border-bottom:1px solid #dce9f1}table{width:100%;border-collapse:collapse;margin:8px 0 13px}td,th{border-bottom:1px solid #e5edf3;padding:7px 6px;text-align:left;font-size:9px}th{background:#eaf3f9;color:#3c617b;font-size:9px;text-transform:uppercase;letter-spacing:.5px}.r{text-align:right}.transfer{background:linear-gradient(100deg,#e5efff,#e8f2ff);border:1px solid #d0e1f8;padding:11px 13px;margin:6px 0;border-radius:11px;display:flex;justify-content:space-between;font-weight:bold;color:#173c53}.transfer b{color:#286bc2;font-size:16px}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:13px}.stat{background:linear-gradient(145deg,#f1f6ff,#eaf1ff);border:1px solid #dceaf1;border-radius:12px;padding:10px 9px}.stat small{display:block;color:#718398;font-size:9px}.stat b{font-size:16px;color:#173c53}.note{background:#fff6e4;padding:12px;margin-top:12px;border-left:4px solid #e5b65c;border-radius:8px;color:#66512a}.grid{display:grid;grid-template-columns:1fr 1fr;gap:11px;margin-top:12px}.panel{background:linear-gradient(145deg,#f7fbfe,#f1f7fb);border:1px solid #dce8f0;border-radius:13px;padding:12px;color:#19344c}.panel h3{margin:0 0 10px;font-size:12px;color:#234d6c}.donutrow{display:flex;align-items:center;gap:11px}.donut{width:108px;height:108px;border-radius:50%;background:conic-gradient('+stops+');flex:none;position:relative;box-shadow:0 5px 14px rgba(22,72,104,.12)}.donut:after{content:"";position:absolute;inset:23px;background:#f7fbfe;border-radius:50%}.legend{display:grid;gap:6px;font-size:9px;flex:1}.legend div{display:flex;justify-content:space-between;gap:5px}.legend i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:4px}.barrow{display:grid;grid-template-columns:75px 1fr 60px;gap:6px;align-items:center;margin:8px 0;font-size:9px}.barrow div{height:8px;background:#e4edf3;border-radius:8px;overflow:hidden}.barrow i{display:block;height:100%;border-radius:8px}.barrow b{text-align:right;color:#24465f}.item{display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid #e3edf3;font-size:9px}.day{background:#e5efff;color:#245da7;font-weight:bold}.ledger td,.ledger th{font-size:8px;padding:5px 4px}.footer{position:absolute;bottom:7mm;left:13mm;right:13mm;border-top:1px solid #e2ebf1;padding-top:6px;display:flex;justify-content:space-between;color:#8192a2;font-size:8px}.page:before{content:"";position:absolute;top:0;left:0;right:0;height:4px;background:linear-gradient(90deg,#438ff0,#58b9ed,#8b8de8)}@page{size:A4;margin:0}@media print{html,body{background:white}.page{margin:0;width:210mm;min-height:297mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}}';
 const p1='<section class="page"><div class="hero"><div><div class="brand">TABSY · GROUP EXPENSE REPORT</div><h1>'+esc(g.name)+'</h1><div class="meta">'+esc(range)+' · '+g.members.map(m=>esc(m.name)).join(', ')+' · '+esc(g.currency||'INR')+'</div></div><small>Generated '+new Date().toLocaleDateString('en-IN')+'</small></div><h2>Settle up</h2>'+c.transfers.map(t=>'<div class="transfer"><span>'+esc(personName(g,t.from))+' pays '+esc(personName(g,t.to))+'</span><b>'+fmt(t.amount)+'</b></div>').join('')+'<div class="stats"><div class="stat"><small>Total spend</small><b>'+fmt(total)+'</b></div><div class="stat"><small>Average per person</small><b>'+fmt(g.members.length?total/g.members.length:0)+'</b></div><div class="stat"><small>Already repaid</small><b>'+fmt(repaid)+'</b></div><div class="stat"><small>Still to settle</small><b>'+fmt(c.transfers.reduce((s,t)=>s+t.amount,0))+'</b></div></div><h2>How each balance is worked out</h2><table><tr><th>Member</th><th class="r">Paid</th><th class="r">Net balance</th></tr>'+g.members.map(m=>'<tr><td>'+esc(m.name)+'</td><td class="r">'+fmt(es.filter(e=>e.payerId===m.id).reduce((s,e)=>s+Number(e.amount||0),0))+'</td><td class="r">'+(c.bal[m.id]>=0?'+':'−')+fmt(Math.abs(c.bal[m.id]||0))+'</td></tr>').join('')+'</table><small>Balance is based on recorded expense splits and repayments. Positive means owed; negative means owing.</small><h2>Check before paying</h2><div class="note"><b>Shared fund is separate.</b> Contributions recorded: '+fmt(fs.reduce((s,x)=>s+Number(x.amount||0),0))+'. Contributions are not automatically treated as repayments. Confirm fund spending and remaining cash separately.</div><div class="footer"><span>Tabsy · '+esc(g.name)+'</span><span>Page 1</span></div></section>';
 const p2='<section class="page"><div class="brand">TABSY · SPENDING ANALYSIS</div><h1>Where the money went</h1><p class="meta">'+esc(g.name)+' · '+esc(range)+'</p><div class="grid"><div class="panel"><h3>Category share</h3><div class="donutrow"><div class="donut"></div><div class="legend">'+legend+'</div></div></div><div class="panel"><h3>Category totals</h3>'+bars(cats,Math.max(1,...cats.map(x=>x[1])))+'</div></div><div class="grid"><div class="panel"><h3>Spend by day</h3>'+bars(days,Math.max(1,...days.map(x=>x[1])))+'</div><div class="panel"><h3>Who paid up front</h3>'+bars(payers,Math.max(1,...payers.map(x=>x[1])))+'</div></div><div class="grid"><div class="panel"><h3>Biggest expenses</h3>'+top.map(e=>'<div class="item"><span>'+esc(e.title)+' <small>· '+esc(e.date)+'</small></span><b>'+fmt(e.amount)+' · '+pct(e.amount)+'</b></div>').join('')+'</div><div class="panel"><h3>Repayments made</h3><table><tr><th>Date</th><th>From → To</th><th class="r">Amount</th></tr>'+ps.map(p=>'<tr><td>'+esc(p.date)+'</td><td>'+esc(personName(g,p.fromId))+' → '+esc(personName(g,p.toId))+'</td><td class="r">'+fmt(p.amount)+'</td></tr>').join('')+'</table><b>Total repaid: '+fmt(repaid)+'</b></div></div><h2>Shared-fund contributions</h2><table><tr><th>Date</th><th>Member</th><th>Note</th><th class="r">Amount</th></tr>'+fs.map(x=>'<tr><td>'+esc(x.date)+'</td><td>'+esc(personName(g,x.memberId))+'</td><td>'+esc(x.note||'—')+'</td><td class="r">'+fmt(x.amount)+'</td></tr>').join('')+'</table><div class="footer"><span>Tabsy · '+esc(g.name)+'</span><span>Page 2</span></div></section>';
 const p3='<section class="page"><div class="brand">TABSY · COMPLETE EXPENSE LEDGER</div><h1>All '+es.length+' expenses</h1><p class="meta">'+esc(g.name)+' · '+esc(range)+' · Amounts in '+esc(g.currency||'INR')+'</p><table class="ledger"><tr><th>Description</th><th>Category</th><th>Paid by</th><th>Split</th><th>Date</th><th class="r">Amount</th></tr>'+ledger+'<tr><th colspan="5">Total</th><th class="r">'+fmt(total)+'</th></tr></table><h2>Settlement instructions</h2><table><tr><th>From → To</th><th class="r">Amount</th></tr>'+c.transfers.map(t=>'<tr><td>'+esc(personName(g,t.from))+' → '+esc(personName(g,t.to))+'</td><td class="r">'+fmt(t.amount)+'</td></tr>').join('')+'</table><div class="footer"><span>Tabsy · '+esc(g.name)+'</span><span>Page 3</span></div></section>';
 w.document.open();w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Tabsy detailed report</title><style>'+css+'</style></head><body>'+p1+p2+p3+'</body></html>');w.document.close();setTimeout(()=>{w.focus();w.print()},500);
}

function exportBackup(){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='tabsy-backup-'+today()+'.json';a.click();URL.revokeObjectURL(a.href);toast('Backup downloaded')}
function importBackup(file){const r=new FileReader();r.onload=()=>{try{const v=JSON.parse(r.result),idOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x),dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),amountOK=x=>Number.isFinite(Number(x))&&Number(x)>0;if(!v||!Array.isArray(v.groups)||v.groups.length>500)throw Error('groups');for(const g of v.groups){if(!g||!idOK(g.id)||typeof g.name!=='string'||!g.name.trim()||g.name.length>100||!Array.isArray(g.members)||!Array.isArray(g.expenses)||g.members.length>500||g.expenses.length>10000)throw Error('group');if(g.members.some(m=>!m||!idOK(m.id)||typeof m.name!=='string'||!m.name.trim()||m.name.length>100))throw Error('member');if(g.expenses.some(x=>!x||!idOK(x.id)||typeof x.title!=='string'||x.title.length>200||!amountOK(x.amount)||!idOK(x.payerId)||!dateOK(x.date)||(x.splitIds!==undefined&&(!Array.isArray(x.splitIds)||x.splitIds.some(id=>!idOK(id))))))throw Error('expense');if(g.contributions!==undefined&&(!Array.isArray(g.contributions)||g.contributions.some(x=>!x||!idOK(x.id)||!idOK(x.memberId)||!amountOK(x.amount)||!dateOK(x.date))))throw Error('contribution');if(g.payments!==undefined&&(!Array.isArray(g.payments)||g.payments.some(x=>!x||!idOK(x.id)||!idOK(x.fromId)||!idOK(x.toId)||x.fromId===x.toId||!amountOK(x.amount)||!dateOK(x.date))))throw Error('payment');g.contributions=g.contributions||[];g.payments=g.payments||[]}if(!confirm('Replace current Tabsy data with this backup?'))return;v.activeGroupId=v.groups.some(g=>g.id===v.activeGroupId)?v.activeGroupId:(v.groups[0]?.id||null);state=clean(v);save();toast('Backup restored')}catch(e){toast('Backup is invalid or damaged. Your current data was not changed.')}};r.readAsText(file)}

$('#newGroupBtn').onclick=newGroup;$('#addExpenseBtn').onclick=()=>addExpense();$('#exportBtn').onclick=()=>{modal('Your data','<p class="muted">Download a JSON backup or restore a previous one. Keep your backup somewhere safe.</p><div class="actions"><button id="downloadBackup">Download backup</button><button class="secondary" id="restoreBackup">Restore backup</button><input id="backupFile" type="file" accept="application/json" class="hidden"></div>');$('#downloadBackup').onclick=exportBackup;$('#restoreBackup').onclick=()=>$('#backupFile').click();$('#backupFile').onchange=e=>{if(e.target.files[0])importBackup(e.target.files[0]);closeModal()}};function applyTheme(mode){const dark=mode!=='light';document.body.classList.toggle('dark',dark);localStorage.setItem(THEME,dark?'dark':'light');const b=$('#themeBtn');if(b){b.textContent=dark?'☀️':'🌙';b.title=dark?'Switch to light theme':'Switch to dark theme';b.setAttribute('aria-label',b.title)}}
applyTheme(localStorage.getItem(THEME)||'dark');$('#themeBtn').onclick=()=>applyTheme(document.body.classList.contains('dark')?'light':'dark');
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));

/* Extended trial-release workflows */
function settlements(g,c){
 g.payments=g.payments||[];
 $('#pageContent').innerHTML=`<div class="card"><div class="section-title"><h3>Suggested transfers</h3><button id="recordPayment">＋ Record payment</button></div>${c.transfers.length?c.transfers.map(t=>'<div class="row"><div><strong>'+esc(personName(g,t.from))+' <span class="muted">pays</span> '+esc(personName(g,t.to))+'</strong><small>Outstanding shared expenses</small></div><span class="amount">'+money(t.amount)+'</span></div>').join(''):'<div class="empty">Everyone is settled up. Add expenses to calculate balances.</div>'}</div><div class="card" style="margin-top:14px"><div class="section-title"><h3>Payment history</h3><span class="pill">${g.payments.length} payments</span></div>${g.payments.length?g.payments.slice().reverse().map(p=>'<div class="row"><div><strong>'+esc(personName(g,p.fromId))+' paid '+esc(personName(g,p.toId))+'</strong><small>'+esc(p.date)+(p.note?' · '+esc(p.note):'')+(p.byMember?' · added by a member':'')+'</small></div><div style="display:flex;gap:8px;align-items:center"><strong>'+money(p.amount)+'</strong>'+(g.role==='member'?'':'<button class="ghost" data-delete-payment="'+p.id+'">Undo</button>')+'</div></div>').join(''):'<div class="empty">No payments recorded.</div>'}</div>`;
 if((g.currency||'INR')==='INR')c.transfers.forEach(t=>{const b=document.createElement('button');b.className='ghost';b.textContent='Pay '+personName(g,t.to)+' '+money(t.amount)+' via UPI';b.style.cssText='margin:12px 8px 0 0';$('#pageContent .card').appendChild(b);b.onclick=()=>{const key='tabsy-upi-'+t.to,id=(prompt('UPI ID of '+personName(g,t.to),localStorage.getItem(key)||'')||'').trim();if(!id)return;if(!/^[\w.-]+@[a-zA-Z][\w.-]*$/.test(id))return toast('That does not look like a UPI ID');localStorage.setItem(key,id);location.href='upi://pay?pa='+encodeURIComponent(id)+'&pn='+encodeURIComponent(personName(g,t.to))+'&am='+t.amount.toFixed(2)+'&cu=INR'}});
 if(c.transfers.length){const w=document.createElement('button');w.className='secondary';w.textContent='Remind on WhatsApp';w.style.marginTop='12px';$('#pageContent .card').appendChild(w);w.onclick=()=>window.open('https://wa.me/?text='+encodeURIComponent(g.name+' settlements:\n'+c.transfers.map(t=>personName(g,t.from)+' pays '+personName(g,t.to)+' '+money(t.amount)).join('\n')),'_blank')}
 $('#recordPayment').onclick=()=>recordPayment(g);
 document.querySelectorAll('[data-delete-payment]').forEach(b=>b.onclick=()=>{if(confirm('Undo this recorded payment?')){g.payments=g.payments.filter(p=>p.id!==b.dataset.deletePayment);save();toast('Payment reversed')}});
}

/* Group, contribution and analytics improvements */
function groupSettings(g){
 if(g.role==='member')return toast('Only the admin can manage this group');
 modal('Manage group','<form id="groupSettingsForm" class="form-grid">'+formField('Group name','name','text',g.name)+'<div class="field full"><button>Save group name</button></div></form><div class="actions"><button class="danger" id="deleteGroupBtn" type="button">Delete this group</button></div><p class="notice">Deleting a group removes its expenses, payments and contributions from this device. Export a backup first if you may need this data.</p>');
 if(g.shareCode&&g.role==='admin'){const all=document.createElement('button');all.className='danger';all.type='button';all.textContent='Delete for everyone';$('#deleteGroupBtn').after(all);all.onclick=async()=>{if(!confirm('Delete this group for ALL members? This cannot be undone.'))return;try{const res=await api('/api/groups/'+g.shareCode,{method:'DELETE'});if(!res.ok)throw 0;state.groups=state.groups.filter(x=>x.id!==g.id);state.activeGroupId=state.groups[0]?.id||null;closeModal();save();toast('Group deleted for everyone')}catch(_){toast('Could not delete. Try again online.')}}}
 $('#groupSettingsForm').onsubmit=e=>{e.preventDefault();const name=new FormData(e.target).get('name').trim();if(!name)return toast('Enter a group name');g.name=name;closeModal();save();toast('Group updated')};
 $('#deleteGroupBtn').onclick=()=>{if(!confirm('Permanently delete this group and all its records?'))return;state.groups=state.groups.filter(x=>x.id!==g.id);state.activeGroupId=state.groups[0]?.id||null;closeModal();save();toast('Group deleted')};
}
const baseOverview=overview;
overview=function(g,c){
 baseOverview(g,c);
 const cards=$('#pageContent .content-grid');
 if(cards){const box=document.createElement('div');box.className='card';box.style.marginTop='14px';box.innerHTML='<div class="section-title"><h3>Group settings</h3><button class="secondary" id="manageGroupBtn">Manage group</button></div><p class="muted">Rename this group or permanently delete its local records.</p>';cards.after(box);$('#manageGroupBtn').onclick=()=>groupSettings(g)}
};
function people(g){
 g.contributions=g.contributions||[];
 $('#pageContent').innerHTML='<div class="content-grid"><div class="card"><div class="section-title"><h3>Group members</h3><button id="addPerson">＋ Add</button></div>'+g.members.map(m=>'<div class="row"><div><strong>'+esc(m.name)+'</strong><small>'+money(g.contributions.filter(x=>x.memberId===m.id).reduce((s,x)=>s+Number(x.amount),0))+' contributed</small></div>'+(g.role==='member'?'':'<div style="display:flex;gap:6px"><button class="ghost" data-edit-member="'+m.id+'">Edit</button><button class="ghost" data-remove="'+m.id+'">Remove</button></div>')+'</div>').join('')+'</div><div class="card"><div class="section-title"><h3>Shared fund</h3><button id="addContribution">＋ Record</button></div><div class="stat-value">'+money(g.contributions.reduce((s,x)=>s+Number(x.amount),0))+'</div><p class="muted">Total recorded contributions</p>'+(g.contributions.slice().reverse().map(x=>'<div class="row"><div><strong>'+esc(personName(g,x.memberId))+'</strong><small>'+esc(x.date)+(x.note?' · '+esc(x.note):'')+'</small></div><div style="display:flex;align-items:center;gap:6px"><strong>'+money(x.amount)+'</strong>'+(g.role==='member'?'':'<button class="ghost" data-edit-contribution="'+x.id+'">Edit</button><button class="ghost" data-delete-contribution="'+x.id+'">✕</button>')+'</div></div>').join('')||'<div class="empty">No contributions yet.</div>')+'</div></div>';
 $('#addPerson').onclick=addPerson;$('#addContribution').onclick=addContribution;
 document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{if(g.members.length<=1)return toast('A group needs at least one member');if(!confirm('Remove this member? Their historical records remain but may show as removed.'))return;const memberId=b.dataset.remove,hasHistory=g.expenses.some(e=>e.payerId===memberId||(e.splitIds||g.members.map(x=>x.id)).includes(memberId))||(g.contributions||[]).some(x=>x.memberId===memberId)||(g.payments||[]).some(x=>x.fromId===memberId||x.toId===memberId);if(hasHistory){toast('This member has financial history. Keep them in the group to preserve past balances.');return}g.members=g.members.filter(m=>m.id!==memberId);save()});
 document.querySelectorAll('[data-edit-member]').forEach(b=>b.onclick=()=>editMember(g,b.dataset.editMember));
 document.querySelectorAll('[data-edit-contribution]').forEach(b=>b.onclick=()=>editContribution(g,b.dataset.editContribution));
 document.querySelectorAll('[data-delete-contribution]').forEach(b=>b.onclick=()=>{if(!confirm('Delete this contribution?'))return;g.contributions=g.contributions.filter(x=>x.id!==b.dataset.deleteContribution);save();toast('Contribution deleted')});
}
function editMember(g,id){
 const m=g.members.find(x=>x.id===id);if(!m)return;
 modal('Edit member','<form id="memberEditForm" class="form-grid">'+formField('Member name','name','text',m.name)+'<div class="field full"><button>Save changes</button></div></form>');
 $('#memberEditForm').onsubmit=e=>{e.preventDefault();const m=g.members.find(x=>x.id===id);if(!m)return closeModal();const name=new FormData(e.target).get('name').trim();if(!name)return toast('Enter a name');m.name=name;closeModal();save();toast('Member updated')};
}
function editContribution(g,id){
 const x=(g.contributions||[]).find(v=>v.id===id);if(!x)return;
 modal('Edit contribution','<form id="contributionEditForm" class="form-grid"><div class="field"><label>Member</label><select name="member">'+g.members.map(m=>'<option value="'+m.id+'" '+(m.id===x.memberId?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></div>'+formField('Amount','amount','number',x.amount,'min="0.01" step="0.01"')+formField('Date','date','date',x.date)+formField('Note (optional)','note','text',x.note||'')+'<div class="field full"><button>Save changes</button></div></form>');
 $('#contributionEditForm').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target),amount=Number(d.get('amount'));if(!(amount>0))return toast('Enter a valid amount');const x=(g.contributions||[]).find(v=>v.id===id);if(!x)return closeModal();Object.assign(x,{memberId:d.get('member'),amount,date:d.get('date')||today(),note:d.get('note')});closeModal();save();toast('Contribution updated')};
}

/* Tabsy advanced feature pack */
const CURRENCIES=['INR','USD','EUR','GBP','AUD','CAD','AED','SGD','JPY'];
const baseSave=save;
save=function(){
 try{
  const old=localStorage.getItem(KEY);
  if(old && old.length<1500000 && old!==JSON.stringify(state))try{localStorage.setItem(KEY+'-recovery',old)}catch(_){}
  const previous=old?JSON.parse(old).groups||[]:[];
  const plain=x=>JSON.stringify(x,(k,v)=>k==='_dirty'?undefined:v);
  state.groups.forEach(x=>{const before=previous.find(y=>y.id===x.id);if(x.shareCode&&before&&plain(before)!==plain(x))x._dirty=true});
  const g=group(),oldG=previous.find(x=>x.id===g?.id);
  if(g){
   const changes=[];
   [['expenses','expense'],['payments','payment'],['contributions','contribution'],['members','member']].forEach(([k,n])=>{
    const a=new Map((oldG?.[k]||[]).map(x=>[x.id,JSON.stringify(x)])),b=new Map((g[k]||[]).map(x=>[x.id,JSON.stringify(x)]));
    b.forEach((v,id)=>{if(!a.has(id))changes.push('Added '+n);else if(a.get(id)!==v)changes.push('Updated '+n)});
    a.forEach((v,id)=>{if(!b.has(id))changes.push('Removed '+n)});
   });
   if(changes.length){g.activity=g.activity||[];g.activity.push({id:uid(),at:new Date().toISOString(),text:changes.slice(0,3).join(' · ')});g.activity=g.activity.slice(-300)}
  }
 }catch(_){}
 try{baseSave();syncPending()}catch(e){toast('Storage is full. Export a backup and free device space.')}
};
function runRecurring(){
 let changed=false;const now=today();
 state.groups.forEach(g=>{
  g.recurring=g.recurring||[];
  g.recurring.forEach(r=>{
   let guard=0;
   while(r.active&&r.nextDate&&r.nextDate<=now&&guard++<24){
    if(!g.expenses.some(e=>e.id==='rec-'+r.id+'-'+r.nextDate||(e.recurringId===r.id&&e.date===r.nextDate)))g.expenses.push({id:'rec-'+r.id+'-'+r.nextDate,title:r.title,category:r.category||'Other',amount:r.amount,payerId:r.payerId,splitIds:r.splitIds||g.members.map(m=>m.id),date:r.nextDate,recurringId:r.id});
    const d=new Date(r.nextDate+'T12:00:00');if(r.frequency==='weekly')d.setDate(d.getDate()+7);else{const day=r.day||(r.day=d.getDate());d.setDate(1);d.setMonth(d.getMonth()+1);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()))}
    r.nextDate=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');changed=true;
   }
  });
 });if(changed)save();
}
function featureHub(){
 const g=group();if(!g)return toast('Create a group first');
 modal('Tabsy tools','<p class="muted">Advanced controls for this group.</p><div class="actions" style="display:grid;grid-template-columns:1fr 1fr"><button class="secondary" id="toolRecurring">Recurring expenses</button><button class="secondary" id="toolBudget">Monthly budgets</button><button class="secondary" id="toolActivity">Activity history</button><button class="secondary" id="toolCurrency">Group currency</button><button class="secondary" id="toolRecovery">Recover previous data</button><button class="secondary" id="toolConvert">Currency calculator</button></div><p class="notice">Exchange rates are entered manually. Group currency changes display only; it does not convert stored amounts.</p>');
 $('#toolRecurring').onclick=()=>recurringUI(g);$('#toolBudget').onclick=()=>budgetUI(g);$('#toolActivity').onclick=()=>activityUI(g);$('#toolCurrency').onclick=()=>currencyUI(g);$('#toolRecovery').onclick=recoverLocal;$('#toolConvert').onclick=convertUI;
}
function recurringUI(g){if(adminOnly(g))return;
 g.recurring=g.recurring||[];
 modal('Recurring expenses','<form id="recForm" class="form-grid">'+formField('Expense name','title')+formField('Amount','amount','number','','min="0.01" step="0.01"')+'<div class="field"><label>Paid by</label><select name="payer">'+g.members.map(m=>'<option value="'+m.id+'">'+esc(m.name)+'</option>').join('')+'</select></div><div class="field"><label>Frequency</label><select name="frequency"><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select></div>'+formField('First date','date','date',today())+'<div class="field full"><button>Save recurring rule</button></div></form><h3>Saved rules</h3>'+g.recurring.map(x=>'<div class="row"><div><strong>'+esc(x.title)+'</strong><small>'+money(x.amount)+' · '+esc(x.frequency)+' · '+esc(x.nextDate)+'</small></div><button class="ghost" data-rec="'+x.id+'">'+(x.active?'Pause':'Resume')+'</button></div>').join(''));
 $('#recForm').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target),v=Number(d.get('amount'));if(!(v>0))return toast('Enter a valid amount');g.recurring.push({id:uid(),title:d.get('title').trim()||'Recurring expense',amount:v,payerId:d.get('payer'),frequency:d.get('frequency'),nextDate:d.get('date')||today(),day:Number((d.get('date')||today()).slice(8)),splitIds:g.members.map(m=>m.id),active:true});closeModal();runRecurring();save();toast('Recurring rule saved')};
 document.querySelectorAll('[data-rec]').forEach(b=>b.onclick=()=>{const r=g.recurring.find(x=>x.id===b.dataset.rec);r.active=!r.active;save();recurringUI(g)});
}
function budgetUI(g){if(adminOnly(g))return;
 g.budgets=g.budgets||{};const cats=['Food & drinks','Groceries','Transport','Stay','Shopping','Entertainment','Bills','Other'],month=today().slice(0,7);
 const spent=c=>g.expenses.filter(e=>(e.date||'').slice(0,7)===month&&(e.category||'Other')===c).reduce((s,e)=>s+Number(e.amount),0);
 modal('Monthly budgets','<form id="budgetForm" class="form-grid"><div class="field"><label>Category</label><select name="category">'+cats.map(c=>'<option>'+c+'</option>').join('')+'</select></div>'+formField('Monthly limit','limit','number','','min="0.01" step="0.01"')+'<div class="field full"><button>Save budget</button></div></form><h3>'+month+' progress</h3>'+cats.filter(c=>Number(g.budgets[c])>0).map(c=>'<div style="margin:12px 0"><div class="row"><strong>'+esc(c)+'</strong><small>'+money(spent(c))+' / '+money(g.budgets[c])+'</small></div><div class="bar"><span style="width:'+Math.min(100,spent(c)/g.budgets[c]*100)+'%;background:'+(spent(c)>=g.budgets[c]?'var(--danger)':'var(--accent)')+'"></span></div></div>').join('')||'<p class="muted">No budgets configured.</p>');
 $('#budgetForm').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target),v=Number(d.get('limit'));if(!(v>0))return toast('Enter a valid limit');g.budgets[d.get('category')]=v;save();budgetUI(g)};
}
function activityUI(g){modal('Activity history',(g.activity||[]).slice().reverse().map(x=>'<div class="row"><div><strong>'+esc(x.text)+'</strong><small>'+esc(new Date(x.at).toLocaleString())+'</small></div></div>').join('')||'<div class="empty">Activity appears here as records change.</div>')}
function currencyUI(g){if(adminOnly(g))return;modal('Group currency','<p class="muted">This changes display currency only. Existing amounts are not converted.</p><form id="currencyForm"><div class="field"><label>Currency</label><select name="currency">'+CURRENCIES.map(c=>'<option '+((g.currency||'INR')===c?'selected':'')+'>'+c+'</option>').join('')+'</select></div><div class="actions"><button>Save</button></div></form>');$('#currencyForm').onsubmit=e=>{e.preventDefault();g.currency=new FormData(e.target).get('currency');closeModal();save();toast('Currency updated')}}
function convertUI(){modal('Currency calculator','<form id="convertForm" class="form-grid">'+formField('Amount','amount','number','','step="any"')+'<div class="field"><label>From</label><select name="from">'+CURRENCIES.map(c=>'<option>'+c+'</option>').join('')+'</select></div><div class="field"><label>To</label><select name="to">'+CURRENCIES.map(c=>'<option '+(c==='INR'?'selected':'')+'>'+c+'</option>').join('')+'</select></div>'+formField('Rate (1 from = ? to)','rate','number','','step="any" min="0.0000001"')+'<div class="field full"><button>Convert</button><strong id="conversionResult"></strong></div></form><p class="notice">Enter a current exchange rate manually; no live rate feed is used.</p>');$('#convertForm').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target);$('#conversionResult').textContent=(Number(d.get('amount'))*Number(d.get('rate'))).toLocaleString(undefined,{maximumFractionDigits:2})+' '+d.get('to')}}
function recoverLocal(){restoreBrowserBackup()}
function receiptField(src){return '<div class="field full"><label>Receipt image (JPG, PNG or WebP; max 8 MB)</label><input id="receiptFile" type="file" accept="image/jpeg,image/png,image/webp"><div id="receiptPreview">'+(src?'<img alt="Receipt" src="'+src+'" style="max-width:100%;max-height:110px">':'')+'</div></div>'}
function adminOnly(g){if(g?.role!=='member')return false;toast('Only the admin can change this');return true}
const CATEGORIES=['Food & drinks','Groceries','Transport','Stay','Shopping','Entertainment','Bills','Other'];
function expenseForm(g,id){
 if(!g.members.length)return toast('Add a member first');
 const item=id?g.expenses.find(e=>e.id===id):null;if(id&&!item)return;
 const cats=item?.category&&!CATEGORIES.includes(item.category)?[...CATEGORIES,item.category]:CATEGORIES;
 const chosen=item?.splitIds?.length?item.splitIds:g.members.map(m=>m.id),current=item?.splitMode||'equal';
 const share=m=>{if(!item||current==='equal'||!chosen.includes(m.id))return '';const v=Number(item.shares?.[m.id]??(item.splitCents?.[m.id]||0)/100)||0;return Math.round((current==='percent'?v/item.amount*100:v)*10000)/10000};
 const option=(value,label,on)=>'<option value="'+esc(value)+'"'+(on?' selected':'')+'>'+esc(label)+'</option>';
 modal(item?'Edit expense':'Add expense','<form id="expenseForm" class="form-grid">'+formField('What was it for?','title','text',item?.title||'')+'<div class="field"><label>Category</label><select name="category">'+cats.map(x=>option(x,x,item?.category===x)).join('')+'</select></div>'+formField('Amount','amount','number',item?.amount??'','min="0.01" step="0.01"')+'<div class="field"><label>Paid by</label><select name="payer">'+g.members.map(m=>option(m.id,m.name,item?.payerId===m.id)).join('')+'</select></div>'+formField('Date','date','date',item?.date||today())+'<div class="field"><label>Split method</label><select name="mode" id="splitMode">'+[['equal','Equal'],['amount','Custom amounts'],['percent','Percentages']].map(([v,l])=>option(v,l,current===v)).join('')+'</select></div><div class="field full"><label>Members and shares</label><div id="splitRows">'+g.members.map(m=>'<label style="display:flex;gap:8px;align-items:center;margin:5px 0"><input type="checkbox" name="split" value="'+m.id+'"'+(chosen.includes(m.id)?' checked':'')+'><span style="min-width:95px">'+esc(m.name)+'</span><input data-share="'+m.id+'" type="number" step="any" min="0" value="'+share(m)+'" placeholder="Share" style="max-width:120px"></label>').join('')+'</div><small id="splitHelp" class="muted"></small></div>'+receiptField(item?.receipt||'')+(item?.receipt?'<div class="field full"><label><input type="checkbox" name="removeReceipt"> Remove receipt</label></div>':'')+'<div class="field full"><button>'+(item?'Save changes':'Save expense')+'</button></div></form>');
 const mode=$('#splitMode');function sync(){document.querySelectorAll('[data-share]').forEach(x=>{x.disabled=mode.value==='equal';x.placeholder=mode.value==='percent'?'%':'₹'});$('#splitHelp').textContent=mode.value==='equal'?'Equal split calculated automatically.':mode.value==='percent'?'Percentages must total 100%.':'Amounts must equal the expense total.'}mode.onchange=sync;sync();
 $('#receiptFile').onchange=e=>compressReceipt(e.target.files[0],src=>$('#receiptPreview').innerHTML=src?'<img alt="Receipt preview" src="'+src+'" style="max-width:100%;max-height:110px">':'');
 let saving=false;
 $('#expenseForm').onsubmit=e=>{e.preventDefault();if(saving)return;const d=new FormData(e.target),total=Number(d.get('amount')),ids=d.getAll('split'),m=d.get('mode');if(!(total>0)||!ids.length)return toast('Enter amount and select members');let shares={};if(m==='equal')ids.forEach(x=>shares[x]=total/ids.length);else{const vals=ids.map(x=>Number(e.target.querySelector('[data-share="'+x+'"]').value)),sum=vals.reduce((a,b)=>a+b,0);if(vals.some(v=>!Number.isFinite(v)||v<0))return toast('Enter valid shares');if(m==='percent'&&Math.abs(sum-100)>.01)return toast('Percentages must total 100%');if(m==='amount'&&Math.abs(sum-total)>.01)return toast('Shares must equal total');ids.forEach((x,i)=>shares[x]=m==='percent'?total*vals[i]/100:vals[i])}
  const values={title:d.get('title').trim()||'Shared expense',category:d.get('category'),amount:total,payerId:d.get('payer'),splitIds:ids,splitMode:m,shares,date:d.get('date')||today()},remove=d.get('removeReceipt');
  saving=true;compressReceipt($('#receiptFile').files[0],src=>{const target=id?g.expenses.find(x=>x.id===id):{id:uid()};if(!target){closeModal();return toast('This expense was removed by someone else')}Object.assign(target,values);delete target.splitCents;if(src)target.receipt=src;else if(remove)delete target.receipt;if(!id)g.expenses.push(target);closeModal();save();toast(id?'Expense updated':'Expense saved')})};
}
function addExpense(){const g=group();if(g)expenseForm(g)}
function editExpense(g,id){expenseForm(g,id)}
function compressReceipt(file,done){if(!file)return done('');if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024)return toast('Choose an image under 8 MB');const rd=new FileReader();rd.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,1000/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);done(c.toDataURL('image/jpeg',.62))};im.src=rd.result};rd.readAsDataURL(file)}

function recordPayment(g){modal('Record settlement payment','<form id="paymentForm" class="form-grid"><div class="field"><label>Paid by</label><select name="from">'+g.members.map(m=>'<option value="'+m.id+'">'+esc(m.name)+'</option>').join('')+'</select></div><div class="field"><label>Paid to</label><select name="to">'+g.members.map((m,i)=>'<option value="'+m.id+'" '+(i===1?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></div>'+formField('Amount','amount','number','','min="0.01" step="0.01"')+'<div class="field full"><button>Save payment</button></div></form><p class="notice">A payment cannot exceed the payer’s current net debt.</p>');$('#paymentForm').onsubmit=e=>{e.preventDefault();const d=new FormData(e.target),from=d.get('from'),to=d.get('to'),v=Number(d.get('amount')),debt=calc(g).bal[from];if(from===to)return toast('Choose different members');if(!(v>0))return toast('Enter a valid amount');const credit=calc(g).bal[to];if(debt>=-.005||credit<=.005)return toast('Choose a member who is owed money');if(v>Math.min(Math.abs(debt),credit)+0.000001)return toast('Payment exceeds the debt or the recipient’s outstanding credit');g.payments=g.payments||[];g.payments.push({id:uid(),fromId:from,toId:to,amount:v,date:today(),note:''});closeModal();save();toast('Payment recorded')}}

function expenses(g){
 const items=[...(g.expenses||[])].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 const categories=[...new Set(items.map(e=>e.category||'Other'))].sort();
 $('#pageContent').innerHTML='<section class="card"><div class="section-title"><div><h3>All expenses</h3><span class="muted" id="expenseCount">'+items.length+' records</span></div><button class="ghost" id="clearExpenseFilters" type="button">Clear filters</button></div>'+
 '<div class="field" style="margin-bottom:12px"><label for="expenseSearch">Search expenses</label><input id="expenseSearch" type="search" placeholder="Search title, payer, category or date" aria-label="Search expenses"></div>'+
 '<div class="form-grid" id="expenseFilters" style="margin-bottom:14px">'+
 '<div class="field"><label for="fxCat">Category</label><select id="fxCat"><option value="">All categories</option>'+categories.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('')+'</select></div>'+
 '<div class="field"><label for="fxPayer">Paid by</label><select id="fxPayer"><option value="">Everyone</option>'+g.members.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+'</option>').join('')+'</select></div>'+
 '<div class="field"><label for="fxMin">Minimum amount</label><input type="number" id="fxMin" min="0" step="0.01" inputmode="decimal" placeholder="0"></div>'+
 '<div class="field"><label for="fxMax">Maximum amount</label><input type="number" id="fxMax" min="0" step="0.01" inputmode="decimal" placeholder="No limit"></div>'+
 '<div class="field"><label for="fxFrom">From date</label><input type="date" id="fxFrom"></div>'+
 '<div class="field"><label for="fxTo">To date</label><input type="date" id="fxTo"></div></div>'+
 '<div id="expenseResults" aria-live="polite"></div></section>';
 const controls=['#expenseSearch','#fxCat','#fxPayer','#fxMin','#fxMax','#fxFrom','#fxTo'].map(sel=>$(sel));
 const results=$('#expenseResults');
 const apply=()=>{
  const q=$('#expenseSearch').value.trim().toLocaleLowerCase(),cat=$('#fxCat').value,payer=$('#fxPayer').value;
  const minRaw=$('#fxMin').value,maxRaw=$('#fxMax').value;
  const min=minRaw===''?null:Number(minRaw),max=maxRaw===''?null:Number(maxRaw),from=$('#fxFrom').value,to=$('#fxTo').value;
  if((min!==null&&(!Number.isFinite(min)||min<0))||(max!==null&&(!Number.isFinite(max)||max<0))||(min!==null&&max!==null&&min>max)){
   results.innerHTML='<div class="empty">Check the amount range. Minimum must not exceed maximum.</div>';$('#expenseCount').textContent='Invalid filter';return;
  }
  if(from&&to&&from>to){results.innerHTML='<div class="empty">The start date must be on or before the end date.</div>';$('#expenseCount').textContent='Invalid date range';return}
  const list=items.filter(e=>{
   const text=[e.title,personName(g,e.payerId),e.category||'Other',e.date].join(' ').toLocaleLowerCase(),amount=Number(e.amount)||0,date=e.date||'';
   return (!q||text.includes(q))&&(!cat||(e.category||'Other')===cat)&&(!payer||e.payerId===payer)&&(min===null||amount>=min)&&(max===null||amount<=max)&&(!from||date>=from)&&(!to||date<=to);
  });
  $('#expenseCount').textContent=list.length+' of '+items.length+' records';
  results.innerHTML=list.map(e=>'<div class="row"><div style="min-width:0"><strong>'+esc(e.title||'Shared expense')+'</strong><small>'+esc(personName(g,e.payerId))+' · '+esc(e.category||'Other')+' · '+esc(e.date||'')+(e.receipt?' · Receipt attached':'')+' · Split '+(e.splitIds?.length||g.members.length)+' ways</small></div><div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;justify-content:flex-end"><strong class="amount">'+money(e.amount)+'</strong>'+(e.receipt?'<button class="ghost" data-receipt="'+esc(e.id)+'" type="button">Receipt</button>':'')+(g.role==='member'&&!(e.mine&&e.editAllowed)?(e.mine?'<button class="ghost" data-request="'+esc(e.id)+'">'+(e.editRequested?'Requested':'Request edit')+'</button>':''):(e.editRequested?'<button class="secondary" data-allow="'+esc(e.id)+'">Allow edit</button>':'')+'<button class="ghost" data-edit-expense="'+esc(e.id)+'" type="button">Edit</button><button class="ghost" data-delete-expense="'+esc(e.id)+'" type="button" aria-label="Delete expense">✕</button>')+'</div></div>').join('')||'<div class="empty"><h3>No matching expenses</h3><p>Try changing or clearing your filters.</p></div>';
  results.querySelectorAll('[data-edit-expense]').forEach(b=>b.onclick=()=>editExpense(g,b.dataset.editExpense));
  results.querySelectorAll('[data-delete-expense]').forEach(b=>b.onclick=()=>{if(confirm('Delete this expense?')){g.expenses=g.expenses.filter(x=>x.id!==b.dataset.deleteExpense);save();toast('Expense deleted')}});
  results.querySelectorAll('[data-request]').forEach(b=>b.onclick=()=>{g.expenses.find(x=>x.id===b.dataset.request).editRequested=true;save();toast('Request sent to admin')});
  results.querySelectorAll('[data-allow]').forEach(b=>b.onclick=()=>{const x=g.expenses.find(x=>x.id===b.dataset.allow);x.editAllowed=true;x.editRequested=false;save();toast('Edit allowed once')});
  results.querySelectorAll('[data-receipt]').forEach(b=>b.onclick=()=>{const e=g.expenses.find(x=>x.id===b.dataset.receipt);if(e?.receipt)modal('Receipt','<img alt="Receipt for '+esc(e.title)+'" src="'+e.receipt+'" style="width:100%;max-height:65vh;object-fit:contain">')});
 };
 controls.forEach(x=>x.addEventListener('input',apply));
 $('#clearExpenseFilters').onclick=()=>{controls.forEach(x=>x.value='');apply()};
 apply();
}

/* Filterable reference-style insights and scoped report exports. */
function insights(g,c){
 const colors=['#9b8cff','#72b9ff','#f0bd72','#ff9cba','#75d5b1','#b6a0ff','#f59e0b'];
 const all=[...(g.expenses||[])].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 const cats=[...new Set(all.map(e=>e.category||'Other'))].sort();
 const first=all.reduce((v,e)=>!v||e.date<v?e.date:v,'')||today(),last=all.reduce((v,e)=>!v||e.date>v?e.date:v,'')||today();
 $('#pageContent').innerHTML=`
 <section class="card insight-hero"><div class="insight-hero-top"><div><span class="insight-eyebrow">GROUP SPENDING · INSIGHTS</span><div class="insight-period" id="ir-period">All time</div></div><span class="insight-icon">↗</span></div><div class="insight-total" id="ir-total">${money(c.total)}</div><div class="insight-meta"><span id="ir-count">${all.length} expenses</span><span id="ir-top">Group spending</span></div></section>
 <section class="card insight-filters"><div class="section-title"><h3>Explore spending</h3><button class="ghost" id="ir-reset">Reset</button></div><div class="insight-filter-grid">
 <div class="field"><label>Period</label><select id="ir-range"><option value="all">All time</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option><option value="custom">Custom range</option></select></div>
 <div class="field"><label>Member</label><select id="ir-member"><option value="">Everyone</option>${g.members.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+'</option>').join('')}</select></div>
 <div class="field"><label>Category</label><select id="ir-cat"><option value="">All categories</option>${cats.map(x=>'<option>'+esc(x)+'</option>').join('')}</select></div>
 <div class="field"><label>From</label><input id="ir-from" type="date" value="${first}" disabled></div><div class="field"><label>To</label><input id="ir-to" type="date" value="${last}" disabled></div></div><p class="insight-filter-note" id="ir-note">Filter by date, member or category.</p></section>
 <div class="analytics-grid"><section class="card chart-card"><div class="chart-head"><div><h3>Spending by category</h3><small class="muted">Category distribution</small></div><span class="pill" id="ir-cat-count"></span></div><div class="donut-wrap"><div class="donut" id="ir-donut"><div class="donut-center"><strong id="ir-donut-count">0</strong><span>categories</span></div></div></div><div class="legend" id="ir-legend"></div></section>
 <section class="card chart-card"><div class="chart-head"><div><h3>Spending over time</h3><small class="muted">Monthly totals</small></div><span class="pill">Monthly</span></div><div class="vbars insight-vbars" id="ir-bars"></div></section></div>
 <div class="analytics-grid" style="margin-top:14px"><section class="card chart-card"><h3>By member</h3><div id="ir-members"></div></section><section class="card chart-card"><h3>Spending summary</h3><div id="ir-summary"></div></section></div>
 <section class="card report-panel insight-report"><div class="section-title"><div><span class="insight-eyebrow">YOUR DATA · READY TO SHARE</span><h3>Detailed group report</h3><small class="muted">Filtered expense ledger, category totals, balances and settlements.</small></div><span class="pill">Export</span></div><div class="report-actions"><button id="ir-pdf">Print / Save PDF</button><button class="secondary" id="ir-csv">Detailed CSV</button><button class="ghost" id="ir-json">Full JSON backup</button></div><p class="notice">PDF opens the print dialog. CSV works with spreadsheet apps. JSON preserves the complete group backup.</p></section>`;
 const el=id=>$('#'+id),shift=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()-n);return x.toISOString().slice(0,10)};
 function draw(){
  const range=el('ir-range').value,member=el('ir-member').value,cat=el('ir-cat').value,custom=range==='custom';
  el('ir-from').disabled=el('ir-to').disabled=!custom;
  const to=custom?el('ir-to').value:range==='all'?'':today(),from=custom?el('ir-from').value:range==='all'?'':shift(today(),Number(range));
  if(from&&to&&from>to){el('ir-note').textContent='Start date must be before end date.';return}
  const list=all.filter(e=>(!member||e.payerId===member)&&(!cat||(e.category||'Other')===cat)&&(!from||(e.date||'')>=from)&&(!to||(e.date||'')<=to));
  const total=list.reduce((s,e)=>s+Number(e.amount||0),0),groups={};
  list.forEach(e=>{const k=e.category||'Other';groups[k]=(groups[k]||0)+Number(e.amount||0)});
  const entries=Object.entries(groups).sort((a,b)=>b[1]-a[1]),catTotal=entries.reduce((s,x)=>s+x[1],0),top=entries[0];
  el('ir-total').textContent=money(total);el('ir-count').textContent=list.length+' expenses';el('ir-top').textContent=top?'Highest: '+top[0]:'No category data';
  el('ir-period').textContent=range==='all'?'All time':range==='custom'?(from||'Any date')+' – '+(to||'Today'):'Last '+range+' days';
  el('ir-note').textContent=list.length+' matching expenses · '+money(total)+' total';
  let a=0;const stops=entries.map((x,i)=>{const s=a;a+=catTotal?x[1]/catTotal*100:0;return colors[i%colors.length]+' '+s+'% '+a+'%'}).join(',');
  el('ir-donut').style.background=entries.length?'conic-gradient('+stops+')':'rgba(255,255,255,.08)';
  el('ir-donut-count').textContent=entries.length;el('ir-cat-count').textContent=entries.length+' categories';
  el('ir-legend').innerHTML=entries.map((x,i)=>'<div><div class="legend-row"><span class="legend-dot" style="background:'+colors[i%colors.length]+'"></span><span>'+esc(x[0])+'</span><strong>'+money(x[1])+' · '+(catTotal?Math.round(x[1]/catTotal*100):0)+'%</strong></div><div class="hbar"><span style="width:'+(catTotal?x[1]/catTotal*100:0)+'%;background:'+colors[i%colors.length]+'"></span></div></div>').join('')||'<div class="empty">No expenses in this selection.</div>';
  const monthly={};list.forEach(e=>{const k=(e.date||'').slice(0,7);if(k)monthly[k]=(monthly[k]||0)+Number(e.amount||0)});
  let months=Object.keys(monthly).sort().slice(-8);const peak=Math.max(1,...months.map(k=>monthly[k]));
  el('ir-bars').innerHTML=months.map(k=>'<div class="vbar-col" title="'+k+' · '+money(monthly[k])+'"><div class="vbar" style="height:'+Math.max(4,monthly[k]/peak*100)+'%"></div><small>'+k.slice(5)+'</small></div>').join('')||'<span class="muted">No monthly data</span>';
  const paid=g.members.map(m=>({name:m.name,value:list.filter(e=>e.payerId===m.id).reduce((s,e)=>s+Number(e.amount||0),0)})),max=Math.max(1,...paid.map(x=>x.value));
  el('ir-members').innerHTML=paid.map((m,i)=>'<div class="member-insight"><div class="row"><strong>'+esc(m.name)+'</strong><span class="amount">'+money(m.value)+'</span></div><div class="hbar"><span style="width:'+m.value/max*100+'%;background:'+colors[i%colors.length]+'"></span></div></div>').join('');
  const avg=list.length?total/list.length:0;
  el('ir-summary').innerHTML='<div class="row"><span class="muted">Total expenses</span><strong>'+money(total)+'</strong></div><div class="row"><span class="muted">Average expense</span><strong>'+money(avg)+'</strong></div><div class="row"><span class="muted">Highest category</span><strong>'+(top?esc(top[0]):'—')+'</strong></div><div class="row"><span class="muted">Contributions</span><strong>'+money((g.contributions||[]).reduce((s,x)=>s+Number(x.amount||0),0))+'</strong></div>';
  const scoped={...g,expenses:list},scopedCalc=c; // balances stay all-time, like payments
  el('ir-pdf').onclick=()=>printGroupReport(scoped,scopedCalc);el('ir-csv').onclick=()=>exportDetailedCSV(scoped,scopedCalc);
 }
 ['ir-range','ir-member','ir-cat','ir-from','ir-to'].forEach(id=>el(id).addEventListener('change',draw));
 el('ir-reset').onclick=()=>{el('ir-range').value='all';el('ir-member').value='';el('ir-cat').value='';el('ir-from').value=first;el('ir-to').value=last;draw()};
 el('ir-json').onclick=exportBackup;draw();
}

function tabsySplashInit(){
 const splash=document.getElementById('tabsySplash');if(!splash)return;
 const close=()=>{splash.classList.add('is-leaving');setTimeout(()=>splash.remove(),600)};
 document.getElementById('splashEnter')?.addEventListener('click',()=>{close();if(!group())setTimeout(newGroup,220)});
 document.getElementById('splashSkip')?.addEventListener('click',close);
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)setTimeout(close,500);
}

tabsySplashInit();
state.groups.forEach(g=>{if(g.shareCode&&!getBase(g.shareCode))setBase(g.shareCode,g)});
render();
runRecurring();
const action=new URLSearchParams(location.search).get('action');if(action&&group()){window.dismissTabsySplash?.();if(action==='add-expense')addExpense();if(action==='settlements')go('settlements')}
const inviteFromUrl=new URLSearchParams(location.search).get('join');if(inviteFromUrl)setTimeout(()=>joinGroupUI(inviteFromUrl),250);
setInterval(()=>{syncPending();refreshSharedGroup()},12000);
// Send anything saved while the app was closed or offline before pulling updates.
state.groups.forEach(g=>syncSharedGroup(g));
window.addEventListener('online',()=>{state.groups.forEach(g=>syncSharedGroup(g))});
})();