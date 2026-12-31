/* ============================================================
   CleanCops — full prototype
   Storage: Supabase (PostgreSQL + Storage)
   ============================================================ */

// ─── SUPABASE CONFIG ─────────────────────────────────────────────────────────
// STAGING database (test data only). Production will need its own URL and key here before release.
// The publishable key is meant to be public: access is controlled by sign-in and the database rules.
const SUPABASE_URL = 'https://okxktwpktmlloaelueac.supabase.co';
const SUPABASE_KEY = 'sb_publishable_rotTbf2EBtyXeiHbvKmKTA_mebKgi2z';
// Another site must not be able to show this app inside its own page and trick people into clicking.
if(self!==top){ document.body.textContent='Please open CleanCops in its own tab.'; throw new Error('framed'); }
// Sign-in lasts until the browser tab is closed.
const _sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth:   {storage:window.sessionStorage},
  global: {fetch:(url,opts={})=>fetch(url,{...opts, signal:opts.signal||AbortSignal.timeout(60000)})},
});

// ─── 1. CONFIG & HELPERS ──────────────────────────────────────────────────────

let NOW = melbourneNow(); // refreshed on every redraw
const DAYS  = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MON   = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const COLORS= ['#0d9488','#2563eb','#7c3aed','#db2777','#ea580c','#0891b2','#84cc16','#65a30d'];
const DAY_LABELS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

function siteUnit(billing){ return billing==='Daily'?'/day':billing==='Fixed monthly'?'/mo':'/h'; }
const badEmail = v => !!v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const badRate  = id => { const v=el(id)?.value; return v==='' || !(Number(v)>=0); };
function rateUnitLabel(type){ return {daily:'/day', fixed:'/visit', weekly:'/wk', monthly:'/mo'}[type] || '/h'; }

// ─── ABN / ACN helpers ────────────────────────────────────────────────────────
function isCompanyEntity(entity){ return entity==='Company'; }
function abnAcnLabel(entity){ return isCompanyEntity(entity) ? 'ACN' : 'ABN'; }
function abnAcnDigitCount(entity){ return isCompanyEntity(entity) ? 9 : 11; }
function validateAbnDigits(raw){
  if(raw.length!==11 || !/^\d{11}$/.test(raw)) return false;
  const weights=[10,1,3,5,7,9,11,13,15,17,19];
  const digits=raw.split('').map(Number);
  digits[0]-=1;
  return digits.reduce((s,d,i)=>s+d*weights[i],0) % 89 === 0;
}
function validateAcnDigits(raw){
  if(raw.length!==9 || !/^\d{9}$/.test(raw)) return false;
  const weights=[8,7,6,5,4,3,2,1];
  const digits=raw.split('').map(Number);
  const remainder=digits.slice(0,8).reduce((s,d,i)=>s+d*weights[i],0) % 10;
  return ((10-remainder)%10) === digits[8];
}
function validateAbnAcn(entity, raw){ return isCompanyEntity(entity) ? validateAcnDigits(raw) : validateAbnDigits(raw); }
function fmtAbnAcnValue(digits, entity){
  if(isCompanyEntity(entity)){
    let v=digits.slice(0,9);
    if(v.length>3) v=v.slice(0,3)+' '+v.slice(3);
    if(v.length>7) v=v.slice(0,7)+' '+v.slice(7);
    return v;
  }
  let v=digits.slice(0,11);
  if(v.length>2) v=v.slice(0,2)+' '+v.slice(2);
  if(v.length>6) v=v.slice(0,6)+' '+v.slice(6);
  if(v.length>10) v=v.slice(0,10)+' '+v.slice(10);
  return v;
}
function abnAcnStatusHtml(entity, formattedValue){
  const raw=(formattedValue||'').replace(/\D/g,'');
  const label=abnAcnLabel(entity), need=abnAcnDigitCount(entity);
  if(raw.length<need) return `Enter ${need}-digit ${label}`;
  return validateAbnAcn(entity, raw)
    ? `<span style="color:var(--green)">✓ Valid ${label}</span>`
    : `<span style="color:#ef4444">✗ Invalid ${label} — check the number</span>`;
}

const el = id => document.getElementById(id);
const uid = () => crypto.randomUUID();

const esc   = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function sameDay(a,b){ return toDateStr(a)===toDateStr(b); }
function startOfWeekMon(d){ const t=new Date(d); t.setHours(0,0,0,0); const dow=(t.getDay()+6)%7; t.setDate(t.getDate()-dow); return t; }
function monthName(d){ return MON[d.getMonth()]+' '+d.getFullYear(); }
function fmtD(d){ return DAYS[d.getDay()]+' '+d.getDate()+' '+MON[d.getMonth()]; }
function fmtDShort(d){ return d.getDate()+' '+MON[d.getMonth()]; }
function fmtT(timeStr){
  if(!timeStr) return '';
  const[h,m]=timeStr.split(':').map(Number);
  const ap=h<12?'am':'pm'; const hh=h%12||12;
  return hh+(m?':'+pad(m):'')+ap;
}
function colorFor(name){ let h=0; for(const c of String(name)) h=(h+c.charCodeAt(0))%COLORS.length; return COLORS[h]; }
function initials(name){ return String(name).split(' ').map(p=>p[0]).join('').slice(0,2).toUpperCase(); }
// white or dark text, whichever is easier to read on this colour
function inkOn(hex){
  const n=parseInt(String(hex).slice(1),16), lin=v=>{ v/=255; return v<=.04045?v/12.92:((v+.055)/1.055)**2.4; };
  const l=.2126*lin(n>>16&255)+.7152*lin(n>>8&255)+.0722*lin(n&255);
  return 1.05/(l+.05)>=4.5 ? '#fff' : '#0f172a';
}
function av(name,color,cls=''){
  const bg=/^#[0-9a-f]{6}$/i.test(color)?color:colorFor(name);
  return `<span class="avatar ${cls}" aria-hidden="true" style="background:${bg};color:${inkOn(bg)}">${esc(initials(name))}</span>`;
}
// Photos and receipts store a full date and time. Older ones only had a time.
function whenText(ts){
  const d=new Date(ts);
  return isNaN(d) ? String(ts||'') : d.toLocaleString('en-AU',{timeZone:'Australia/Melbourne',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
}
function stars(n){ let h=''; for(let i=1;i<=5;i++) h+=`<span class="${i<=n?'':'off'}">★</span>`; return `<span class="stars">${h}</span>`; }

function sbadge(status){
  const m={
    scheduled:  ['b-slate','Scheduled'],
    in_progress:['b-amber','In progress'],
    completed:  ['b-green','Completed'],
    overdue:    ['b-red',  'Overdue'],
    sick:       ['b-purple','Sick leave'],
    rdo:        ['b-blue', 'RDO'],
    public_holiday: ['b-red','Public holiday'],
  };
  const[cls,lbl]=m[status]||['b-slate',status];
  return `<span class="badge ${cls}"><span class="dot"></span>${lbl}</span>`;
}

// ─── 2. STORAGE ───────────────────────────────────────────────────────────────

const TABLES = ['clients','sites','employees','shifts','jobs','empinvoices'];

// Private details live in separate tables that only some roles can read.
// The app works with one combined record, so loading joins them and saving splits them.
const DETAILS = {
  clients:   {client_private:   'legal address contact phone email c1name c1phone c1email c2name c2phone c2email since'},
  sites:     {site_private:     'billing budget chargeRate payRate contractStart'},
  shifts:    {shift_private:    'chargeRate chargeRateType payRate payRateType'},
  employees: {
    employee_pay:     'payRate payRateType superEligible',
    employee_private: 'email address entity abn abnVerified since passport passportFile passportPath ecName ecRel ecPhone pli pliRef policeCheck policeRef whiteCard whiteCardRef wwcCheck wwcRef workCover workCoverRef labourHireLicence labourHireLicenceRef forkliftLicence forkliftLicenceRef bankName bankAcctName bsb acctNo notes docs attachments',
  },
};
// What a record looks like when the signed-in person may not see its private details.
const HIDDEN = {
  sites:     {billing:'', budget:0, chargeRate:0, payRate:0},
  shifts:    {chargeRate:0, chargeRateType:'hourly', payRate:0, payRateType:'hourly'},
  employees: {payRate:0, payRateType:'hourly'},
};
// The database stores "nothing" as null in these columns; the forms use an empty string.
const BLANK_IS_NULL = new Set(('assignedTo supervisor date staffCount staffCategory daysPerWeek contractStart clockIn breakStart breakEnd clockOut '
  +'numPeople invoiceAmount cashAdvance cashAdvanceDate payDate uploadedAt').split(' '));
const TIMES = new Set(['startTime','endTime','clockIn','breakStart','breakEnd','clockOut']);

function toDb(rec){
  return Object.fromEntries(Object.entries(rec).map(([k,v])=>[k, BLANK_IS_NULL.has(k)&&v===''?null:v]));
}
function fromDb(table, rec){
  const out={};
  for(const [k,v] of Object.entries(rec)){
    if(v===null && BLANK_IS_NULL.has(k)) out[k]='';
    else out[k] = TIMES.has(k)&&v ? v.slice(0,5) : v;
  }
  if(table==='jobs'){
    // workers can write these lists, so do not trust ids that end up inside the page
    out.scope=(out.scope||[]).map(x=>({text:String(x.text??''), done:!!x.done, id:/^[\w-]{1,64}$/.test(x.id)?x.id:uid()}));
    if(out.feedback) out.feedback={...out.feedback, rating:Number(out.feedback.rating)||0};
  }
  return out;
}

// Supabase returns at most 1,000 rows per request, so read in pages.
async function fetchAll(table){
  const rows=[];
  for(;;){
    const {data,error}=await _sb.from(table).select('*').order('id').range(rows.length, rows.length+999);
    if(error) throw error;
    rows.push(...data);
    if(data.length<1000) return rows;
  }
}
const joinRows = (table, [main,...details]) => {
  const byId=details.map(rows=>new Map(rows.map(x=>[x.id,x])));
  return main.map(x=>fromDb(table, Object.assign({}, HIDDEN[table], ...byId.map(m=>m.get(x.id)), x)));
};
const withDetails = table => [table,...Object.keys(DETAILS[table]||{})];
async function loadTable(table){ db[table]=joinRows(table, await Promise.all(withDetails(table).map(fetchAll))); }
// Loads only the records that changed. A record that no longer comes back was deleted or is not ours to see.
async function loadRows(table, ids){
  const fresh=new Map(joinRows(table, await Promise.all(withDetails(table).map(async t=>{
    const {data,error}=await _sb.from(t).select('*').in('id',ids);
    if(error) throw error;
    return data;
  }))).map(x=>[x.id,x]));
  const gone=new Set(ids), kept=[];
  db[table].forEach(x=>{ if(!gone.has(x.id)) kept.push(x); else if(fresh.has(x.id)){ kept.push(fresh.get(x.id)); fresh.delete(x.id); } });
  db[table]=[...kept,...fresh.values()];
}
function errorText(e){
  const m=String(e?.message||e||'');
  if(/row-level security|permission denied/i.test(m) || e?.code==='PGRST116') return 'You do not have permission to do that.';
  if(/jwt|not authenticated/i.test(m)) return 'Your sign-in has expired. Please sign in again.';
  if(/timed out|timeout|abort/i.test(m)) return 'The connection is too slow. Refresh the page to check whether it was saved.';
  if(/fetch|network/i.test(m)) return 'No connection. Your change was not saved.';
  if(/mime type/i.test(m)) return 'That file type is not allowed.';
  if(/maximum allowed size/i.test(m)) return 'That file is too large (10 MB limit).';
  if(e?.code==='23503') return 'It is still linked to other records, so it cannot be deleted.';
  if(e?.code==='23505') return 'That record already exists. Refresh the page and try again.';
  if(/violates|invalid input/i.test(m)) return 'Some details are missing or not valid.';
  return m || 'Something went wrong.';
}
// Runs a save. Shows the message only once it has really been saved; otherwise says why not.
// The screen ignores clicks meanwhile, so a double click cannot save twice.
let saving=0;
function setSaving(n){ saving+=n; setInert(); }
function setInert(){
  el('modalRoot').inert=saving>0;
  el('appShell').inert=saving>0 || !!el('modalRoot').firstElementChild; // nothing behind an open window can be used
}
async function attempt(work, okMsg){
  if(saving) return null;
  setSaving(1);
  try{ const out=await work(); if(okMsg) toast(okMsg); return out===undefined?true:out; }
  catch(e){ console.error(e); toast('Not saved: '+errorText(e), true); return null; }
  finally{ setSaving(-1); }
}

// Every method waits for the database, and throws if the change was refused.
const Store = {
  split(table, patch){
    const main={...patch}, details=[];
    for(const [name,cols] of Object.entries(DETAILS[table]||{})){
      const part={};
      cols.split(' ').forEach(c=>{ if(c in main){ part[c]=main[c]; delete main[c]; } });
      if(Object.keys(part).length) details.push([name,part]);
    }
    return {main,details};
  },
  async patchRow(table, id, patch){
    const {data,error}=await _sb.from(table).update(toDb(patch)).eq('id',id).select();
    if(error) throw error;
    if(!data.length) throw new Error('permission denied'); // the rules matched no row
    return data[0];
  },
  put(table, rec){
    const old=(db[table]||[]).find(x=>x.id===rec.id);
    const next=fromDb(table, {...HIDDEN[table], ...old, ...rec});
    db[table]=old ? db[table].map(x=>x.id===rec.id?next:x) : [...(db[table]||[]), next];
    return next;
  },
  async add(table, item){
    const {main,details}=Store.split(table,item);
    const {data,error}=await _sb.from(table).insert(toDb(main)).select();
    if(error) throw error;
    try{
      const parts=await Promise.all(details.map(([name,part])=>Store.patchRow(name,item.id,part)));
      return Store.put(table, Object.assign({}, ...parts, data[0]));
    }catch(e){
      await _sb.from(table).delete().eq('id',item.id); // do not leave half a record behind
      throw e;
    }
  },
  async update(table, id, patch){
    const {main,details}=Store.split(table,patch);
    const parts=[];
    try{
      for(const [name,part] of details) parts.push(await Store.patchRow(name,id,part));
      if(Object.keys(main).length) parts.push(await Store.patchRow(table,id,main));
    }catch(e){
      if(parts.length) await loadTable(table).catch(()=>{}); // part was saved: show what is really stored
      throw e;
    }
    return Store.put(table, Object.assign({}, ...parts));
  },
  async remove(table, id){
    const {data,error}=await _sb.from(table).delete().eq('id',id).select('id');
    if(error) throw error;
    if(!data.length) throw new Error('permission denied');
    db[table]=db[table].filter(x=>x.id!==id);
  },
  // A job is only stored once someone does something with it, not when it is opened.
  async saveJob(id, patch){
    if(!drafts[id]) return Store.update('jobs',id,patch);
    const saved=await Store.add('jobs',{...drafts[id],...patch});
    delete drafts[id];
    return saved;
  },
};

// ── Files: private, opened through links that expire ──
async function sbUpload(folder, file){
  const safe=file.name.normalize('NFKD').replace(/[^\w.-]+/g,'_').slice(-80);
  const path=`${folder}/${Date.now()}_${uid().slice(0,8)}_${safe}`;
  const {error}=await _sb.storage.from('uploads').upload(path, file, {contentType:file.type||undefined});
  if(error) throw error;
  return path;
}
const signed={}; // path → {url, until}
async function fileUrl(path){
  if(signed[path]?.until>Date.now()) return signed[path].url;
  const {data,error}=await _sb.storage.from('uploads').createSignedUrl(path,3600);
  if(error) throw error;
  signed[path]={url:data.signedUrl, until:Date.now()+50*60*1000};
  return data.signedUrl;
}
// Called after the record is saved. A file that cannot be deleted stays private, so it is only logged.
async function deleteFiles(paths){
  const list=paths.filter(Boolean);
  if(!list.length) return;
  const {error}=await _sb.storage.from('uploads').remove(list);
  if(error) console.error('delete files',error);
}
async function openFile(path){
  if(!path){ toast('No file uploaded yet.'); return; }
  const w=window.open('','_blank'); // opened now, or the browser blocks it as a pop-up
  try{ const url=await fileUrl(path); if(w){ w.openedFrom=null; w.location.href=url; } else window.location.href=url; }
  catch(e){ w?.close(); console.error(e); toast('Could not open the file: '+errorText(e), true); }
}

// ─── 3. DB (live data) ───────────────────────────────────────────────────────

const db = {};
const drafts = {}; // jobs opened but not yet stored
let auth = null;   // {id, name, role, employeeId} of the signed-in person, from the database
function loadDB(){
  if(!db.clients)    db.clients    = [];
  if(!db.sites)      db.sites      = [];
  if(!db.employees)  db.employees  = [];
  if(!db.shifts)     db.shifts     = [];
  if(!db.jobs)       db.jobs       = [];
  if(!db.invoices)   db.invoices   = [];
  if(!db.payslips)   db.payslips   = [];
  if(!db.empinvoices)db.empinvoices= [];
}

// ─── 5. STATE ─────────────────────────────────────────────────────────────────

const S = {
  view:      'dashboard',
  role:      'manager',
  fieldEmp:  '',
  supEmp:    '',
  calView:   'regular',
  calClient: '',
  adhocView: 'calendar',
  invView:   'company',
  calMonth:  new Date(NOW.getFullYear(), NOW.getMonth(), 1),
  payMonth:  new Date(NOW.getFullYear(), NOW.getMonth(), 1),
  invMonth:  new Date(NOW.getFullYear(), NOW.getMonth(), 1),
  weekOff:   0,
  jobsShown: 50,
  modal:     null,
  filters:   {q:'', status:'', site:'', emp:''},
};

// ─── 6. LOOKUPS ───────────────────────────────────────────────────────────────

const getClient   = id => db.clients.find(x=>x.id===id);
const getSite     = id => db.sites.find(x=>x.id===id);
const getEmployee = id => db.employees.find(x=>x.id===id);
const getShift    = id => db.shifts.find(x=>x.id===id);
const getJob      = id => db.jobs.find(x=>x.id===id) || drafts[id];
const clientOf    = siteId => { const s=getSite(siteId); return s?getClient(s.clientId):null; };

function shiftsForSite(siteId){ return db.shifts.filter(s=>s.siteId===siteId); }
function shiftsForEmp(empId)  { return db.shifts.filter(s=>s.assignedTo===empId); }

function calEventsForDate(date, calView='all'){
  const ds = toDateStr(date);
  return db.shifts
    .filter(s=>s.status==='active' && worksOn(s,date))
    // the type and company filters belong to the calendar only
    .filter(s=> calView==='all' || (s.type==='oneoff')===(calView==='adhoc') && (!S.calClient || getSite(s.siteId)?.clientId===S.calClient))
    .filter(s=> S.role!=='supervisor' || getSite(s.siteId)?.supervisor===S.supEmp)
    .map(s=>{
      const job = db.jobs.find(j=>j.shiftId===s.id && j.date===ds);
      // a job can be given to someone else for one day
      return {shift:s, job, date, ds, workerId:job?job.assignedTo:s.assignedTo};
    });
}

function getOrDraftJob(shiftId, ds){
  let j = db.jobs.find(x=>x.shiftId===shiftId && x.date===ds);
  if(!j){
    const sh = getShift(shiftId);
    j = {
      id: uid(),
      shiftId,
      siteId: sh.siteId,
      date: ds,
      assignedTo: sh.assignedTo,
      status: 'scheduled',
      startedAt: null,
      completedAt: null,
      scope: (sh.scope||[]).map(t=>({id:uid(),text:t,done:false})),
      photos: [],
      receipts: [],
      feedback: null,
      cover: null,
      notes: '',
      numPeople: '',
      inductionDone: false,
      clockIn: '',
      breakStart: '',
      breakEnd: '',
      clockOut: '',
    };
    Object.keys(drafts).forEach(k=>delete drafts[k]); // always start from the shift as it is now
    drafts[j.id] = j;
  }
  return j;
}

function jobDispStatus(job, shift, emp, ds=job?.date){
  return shift ? statusOf(job, shift, getSite(shift.siteId), emp, parseDate(ds), NOW) : job?.status||'scheduled';
}

// Planned revenue and cost for a month. Every page uses this, so the figures agree.
function planFor(shiftList, d){
  const jobs = new Map(db.jobs.map(j=>[j.shiftId+j.date,j])), jobOn=(id,ds)=>jobs.get(id+ds);
  const lines = shiftList.filter(s=>s.status==='active').map(shift=>{
    const site=getSite(shift.siteId);
    return {shift, site, ...planShift(shift,site,getEmployee(shift.assignedTo),d.getFullYear(),d.getMonth(),jobOn)};
  }).filter(l=>l.visits);
  const sum=k=>lines.reduce((t,l)=>t+l[k],0);
  return {lines, revenue:sum('revenue'), cost:sum('cost')};
}
const planForClient = (id, d) => planFor(db.shifts.filter(s=>getSite(s.siteId)?.clientId===id), d);
const dayNames = sh => sh.type==='oneoff' ? sh.date : (sh.days||[]).map(d=>DAYS[d]).join(', ');
const statusBadge = e => e.status==='sick' ? '<span class="badge b-purple"><span class="dot"></span>Sick leave</span>'
  : e.status==='inactive' ? '<span class="badge b-slate"><span class="dot"></span>Inactive</span>' : '<span class="badge b-green"><span class="dot"></span>Active</span>';
const payRateLabel = e => `$${e.payRate}${e.payRateType==='job'?'/job':'/h'}`;
const PERIOD_LABEL = `${PAY_PERIOD.from}–${PAY_PERIOD.to}`;

// ─── 7. RENDER ENGINE ────────────────────────────────────────────────────────

// How to find the same control again after the page is redrawn
let shownModal=null, lastFocus=null, openedFrom=null, formEdited=false;
const focusKey = n => n.id ? '#'+CSS.escape(n.id) : n.getAttribute('onclick') ? `[onclick="${CSS.escape(n.getAttribute('onclick'))}"]` : null;
const refocus = key => { if(key) document.querySelector(key)?.focus({preventScroll:true}); };

function render(){
  NOW = melbourneNow();
  if(!auth){
    el('loginScreen').style.display='flex';
    el('appShell').style.display='none';
    return;
  }
  el('loginScreen').style.display='none';
  el('appShell').style.display='flex';

  // workers and supervisors only have their own screen
  if(auth.role!=='manager'){ S.role=auth.role; S.view=auth.role==='field'?'field':'calendar'; }
  paintSidebar(auth);
  const views = {
    dashboard, calendar, jobs, clients, sites, shifts, employees, payroll, invoices, report, field,
  };
  el('root').innerHTML = `<div class="wrap">${(views[S.view]||dashboard)()}</div>`;
  const before=el('modalRoot').querySelector('.modal'), scrolled=before?.scrollTop, sameWindow=before && shownModal===S.modal;
  el('modalRoot').innerHTML = S.modal ? S.modal() : '';
  shownModal = S.modal;
  if(!sameWindow) formEdited=false;
  bindAll();
  setInert();
  const win=el('modalRoot').querySelector('.modal');
  if(win){
    if(!before) openedFrom=lastFocus;
    if(sameWindow){ win.scrollTop=scrolled; refocus(lastFocus); }
    if(!win.contains(document.activeElement)) win.focus({preventScroll:true});
  } else if(before) refocus(openedFrom);
  else if(document.activeElement===document.body) refocus(lastFocus);
}

// Who a manager can preview. Supervisors look after a site; everyone else is a worker, and so is a supervisor who also has shifts.
function previewPeople(role){
  const supervises=e=>db.sites.some(s=>s.supervisor===e.id);
  const hasShifts=e=>db.shifts.some(s=>s.assignedTo===e.id) || db.jobs.some(j=>j.assignedTo===e.id);
  return db.employees.filter(e=> role==='supervisor' ? supervises(e) : !supervises(e)||hasShifts(e));
}

function paintSidebar(auth){
  // role seg
  // Only managers can see the role toggle
  const roleSeg = el('roleSeg');
  if(roleSeg) roleSeg.style.display = auth?.role==='manager' ? '' : 'none';
  document.querySelectorAll('#roleSeg button').forEach(b=>b.classList.toggle('on',b.dataset.role===S.role));
  // field user picker
  const up=el('userPick');
  if(auth.role!=='manager'){
    S.fieldEmp=S.supEmp=auth.employeeId;
    up.style.display='none';
  } else if(S.role==='field' || S.role==='supervisor'){
    const field=S.role==='field', key=field?'fieldEmp':'supEmp', list=previewPeople(S.role);
    if(!list.some(e=>e.id===S[key])) S[key]=list[0]?.id||'';
    up.style.display='block';
    up.innerHTML = list.length ? `<label for="viewingAs">Viewing as</label>
      <select id="viewingAs" onchange="app.${field?'setFieldEmp':'setSupEmp'}(this.value)">
        ${list.map(e=>`<option value="${e.id}" ${e.id===S[key]?'selected':''}>${esc(e.name)}${e.status==='sick'?' (sick)':''}</option>`).join('')}
      </select>` : `<div class="s">${field?'No workers yet.':'No site has a supervisor yet.'}</div>`;
  } else { up.style.display='none'; }
  // nav items (sidebar)
  const NAV_ICONS = {
    dashboard:`<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="1" width="6" height="6" rx="1.5"/><rect x="9" y="1" width="6" height="6" rx="1.5"/><rect x="1" y="9" width="6" height="6" rx="1.5"/><rect x="9" y="9" width="6" height="6" rx="1.5"/></svg>`,
    calendar:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.5" y="2.5" width="13" height="12" rx="2"/><path d="M1.5 6.5h13M5 1.5v2M11 1.5v2" stroke-linecap="round"/><circle cx="5.5" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="8" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="10.5" cy="10" r="1" fill="currentColor" stroke="none"/></svg>`,
    jobs:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2a4 4 0 0 0-4 4c0 .4.1.8.2 1.1L2.6 10.7A1.5 1.5 0 1 0 4.8 13l3.6-3.6c.3.1.7.2 1.1.2a4 4 0 1 0 .5-7.6z"/></svg>`,
    clients:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.5" y="4" width="13" height="10.5" rx="1.5"/><path d="M5 4V2.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5V4" stroke-linecap="round"/><path d="M1.5 9h13M6 9v5.5M10 9v5.5" stroke-linecap="round"/></svg>`,
    sites:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 1.5a4.5 4.5 0 0 1 4.5 4.5c0 3.5-4.5 8.5-4.5 8.5S3.5 9.5 3.5 6A4.5 4.5 0 0 1 8 1.5z" stroke-linejoin="round"/><circle cx="8" cy="6" r="1.5" fill="currentColor" stroke="none"/></svg>`,
    shifts:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5V8l2.5 2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    employees:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="5" r="3"/><path d="M2 14.5c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke-linecap="round"/></svg>`,
    payroll:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="6.5"/><path d="M8 4v8M6 5.5h3a1.5 1.5 0 0 1 0 3H7a1.5 1.5 0 0 0 0 3h3.5" stroke-linecap="round"/></svg>`,
    invoices:`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="1.5" width="11" height="13" rx="1.5"/><path d="M5 5.5h6M5 8.5h6M5 11.5h4" stroke-linecap="round"/></svg>`,
    report:`<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="9" width="3.5" height="6" rx="1"/><rect x="6.25" y="5.5" width="3.5" height="9.5" rx="1"/><rect x="11.5" y="2" width="3.5" height="13" rx="1"/></svg>`,
  };
  const nav=el('mnav');
  if(S.role==='manager'){
    nav.style.display='flex';
    const items=[
      ['dashboard','Dashboard'],['calendar','Calendar'],['jobs','Jobs'],
      ['clients','Clients'],['sites','Sites'],['shifts','Shifts'],
      ['employees','Employees'],['payroll','Payroll'],['invoices','Invoices'],['report','Report'],
    ];
    nav.innerHTML=items.map(([k,l])=>`<button class="${S.view===k?'on':''}" ${S.view===k?'aria-current="page"':''} onclick="app.go('${k}')">
      <span class="nav-icon">${NAV_ICONS[k]}</span>${l}
    </button>`).join('');
  } else { nav.style.display='none'; }
  // logged-in user chip
  const sbUser=el('sbUser');
  if(auth && sbUser){
    sbUser.innerHTML=`${av(auth.name, null,'av-sm')}
      <div><div class="sb-name">${esc(auth.name)}</div><div class="sb-role">${{manager:'Manager',supervisor:'Supervisor',field:'Field Worker'}[auth.role]}</div></div>`;
  }
}

// Names and keyboard use for controls that are written as plain markup
function describe(){
  document.querySelectorAll('[onclick]:not(button,a,input,select,label,.overlay)').forEach(n=>{
    if(!n.hasAttribute('tabindex')) n.tabIndex=0;
    if(n.tagName!=='TR' && !n.hasAttribute('role') && !n.querySelector('button,a,input,select')) n.setAttribute('role','button');
  });
  document.querySelectorAll('.field').forEach((f,i)=>{
    const label=f.querySelector('label:not([for]):not(.uploader)'), c=f.querySelector('input,select,textarea');
    if(label && c && !label.contains(c) && !c.closest('label')){ c.id ||= 'fld_'+i; label.htmlFor=c.id; }
  });
  document.querySelectorAll('input,select,textarea').forEach(c=>{
    if(!c.labels?.length && !c.hasAttribute('aria-label') && c.placeholder) c.setAttribute('aria-label',c.placeholder);
  });
  document.querySelectorAll('button').forEach(b=>{
    const name={'‹':'Previous','›':'Next','×':'Close'}[b.textContent.trim()];
    if(name && !b.hasAttribute('aria-label')) b.setAttribute('aria-label',name);
  });
  document.querySelectorAll('.day-btn,.seg button').forEach(b=>b.setAttribute('aria-pressed',b.classList.contains('on')));
  const win=el('modalRoot').querySelector('.modal'), title=win?.querySelector('h1,h2,h3,.mhd b,.mhd div div div');
  if(win) win.setAttribute('aria-label',title?.textContent.trim()||'Details');
}

function bindAll(){
  describe();
  // column titles for the card layout that tables use on phones
  document.querySelectorAll('.tbl-wrap table').forEach(t=>{
    const titles=[...t.querySelectorAll('thead th')].map(h=>h.textContent.trim());
    t.querySelectorAll('tbody tr,tfoot tr').forEach(tr=>{
      let col=0;
      [...tr.cells].forEach(td=>{ if(td.colSpan===1 && titles[col]) td.dataset.l=titles[col]; col+=td.colSpan; });
    });
  });
  document.querySelectorAll('img[data-path]').forEach(img=>{
    fileUrl(img.dataset.path).then(u=>{ img.src=u; }).catch(()=>{ img.alt='Photo unavailable'; });
  });
  // day-btn toggles inside forms (modal)
  document.querySelectorAll('.day-btn').forEach(b=>{
    b.onclick=()=>{ b.setAttribute('aria-pressed',b.classList.toggle('on')); calcShiftProfit(); };
  });
}

// ─── 8. VIEWS ────────────────────────────────────────────────────────────────

/* ── Dashboard ── */
function dashboard(){
  const todayEvt = calEventsForDate(NOW);
  const {revenue:rev, cost} = planFor(db.shifts, NOW);
  // shifts in the next week whose worker is sick
  const cover = [];
  for(let i=0;i<7;i++) calEventsForDate(addDays(NOW,i)).forEach(ev=>{
    const emp=getEmployee(ev.workerId);
    if(emp?.status==='sick' && !['completed','rdo','public_holiday'].includes(jobDispStatus(ev.job,ev.shift,emp,ev.ds))) cover.push({...ev,emp});
  });
  const sick= db.employees.filter(e=>e.status==='sick').length;
  const activeShifts = db.shifts.filter(s=>s.status==='active').length;

  const todayRows = todayEvt.map(({shift,job,workerId,ds})=>{
    const emp  = getEmployee(workerId);
    const site = getSite(shift.siteId);
    if(!site) return '';
    const st = jobDispStatus(job, shift, emp, ds);
    return `<div class="row clk" onclick="app.openEvent('${shift.id}','${toDateStr(NOW)}')">
      ${emp ? av(emp.name, emp.color, 'av-sm') : av('Unassigned', '#94a3b8', 'av-sm')}
      <div class="grow">
        <div class="t truncate">${esc(shift.name)} <span class="muted">· ${esc(site.name)}</span></div>
        <div class="s">${fmtT(shift.startTime)}–${fmtT(shift.endTime)} · ${emp?esc(emp.name):'Unassigned'}</div>
      </div>
      <div class="right">${sbadge(st)}</div>
    </div>`;
  }).join('');

  const recentJobs = db.jobs.filter(j=>j.status==='completed')
    .sort((a,b)=>new Date(b.completedAt)-new Date(a.completedAt)).slice(0,5);

  const recentRows = recentJobs.map(j=>{
    const sh = getShift(j.shiftId), site = getSite(j.siteId), emp = getEmployee(j.assignedTo);
    if(!sh||!site) return '';
    return `<div class="row clk" onclick="app.openJob('${j.id}')">
      ${emp ? av(emp.name,emp.color,'av-sm') : av('Unassigned','#94a3b8','av-sm')}
      <div class="grow">
        <div class="t truncate">${esc(sh.name)}</div>
        <div class="s">${esc(site.name)} · ${j.date}</div>
      </div>
      <div class="right">${sbadge('completed')}</div>
    </div>`;
  }).join('') || '<div class="empty">No completed jobs yet.</div>';

  return `
  <h1 class="page-title">Operations dashboard</h1>
  <p class="page-sub">${fmtD(NOW)} · ${todayEvt.length} shifts scheduled today</p>
  ${cover.length?`<div class="card" style="border-color:var(--red)"><div class="hd" style="color:var(--red)">Needs cover: ${cover.length} shift${cover.length>1?'s':''} in the next 7 days</div><div class="bd">
    ${cover.map(({shift,date,emp})=>`<div class="row"><div class="grow"><div class="t">${fmtD(date)} · ${esc(shift.name)}</div><div class="s">${esc(getSite(shift.siteId)?.name||'')} · ${fmtT(shift.startTime)}–${fmtT(shift.endTime)} · ${esc(emp.name)} is sick</div></div>
      <button class="btn sm primary" onclick="app.openDay(${date.getFullYear()},${date.getMonth()},${date.getDate()},'all')">Arrange cover</button></div>`).join('')}
  </div></div>`:''}
  <div class="grid kpis" style="margin-bottom:14px">
    <div class="kpi"><div class="lbl">Planned revenue</div><div class="val">${money0(rev)}</div><div class="sub">ex-GST · ${monthName(NOW)}</div></div>
    <div class="kpi"><div class="lbl">Planned cost</div><div class="val">${money0(cost)}</div><div class="sub">wages and super</div></div>
    <div class="kpi"><div class="lbl">Planned profit</div><div class="val">${money0(rev-cost)}</div><div class="sub">${rev?Math.round((rev-cost)/rev*100):0}% margin</div></div>
    <div class="kpi"><div class="lbl">Active shifts</div><div class="val">${activeShifts}</div><div class="sub">across ${db.sites.length} sites</div></div>
    <div class="kpi ${sick?'attn':''}"><div class="lbl">On sick leave</div><div class="val" ${sick?'style="color:var(--red)"':''}>${sick}</div><div class="sub">${db.employees.filter(e=>e.status==='active').length} active workers</div></div>
    <div class="kpi"><div class="lbl">Clients</div><div class="val">${db.clients.length}</div><div class="sub">${db.sites.length} sites total</div></div>
  </div>
  <div class="grid cards-2">
    <div class="card">
      <div class="hd">Today's shifts <span class="muted" style="font-weight:400;font-size:13px">${todayEvt.length} jobs</span>
        <button class="btn sm" onclick="app.go('calendar')">Calendar →</button>
      </div>
      <div class="bd">${todayRows||'<div class="empty">No shifts scheduled today.</div>'}</div>
    </div>
    <div class="card">
      <div class="hd">Recent completed jobs</div>
      <div class="bd">${recentRows}</div>
    </div>
  </div>
  <div class="grid cards-2">
    <div class="card">
      <div class="hd">Clients <button class="btn sm primary" onclick="app.newClient()">+ New client</button></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Name</th><th>Sites</th><th>Status</th></tr></thead>
        <tbody>${db.clients.map(c=>`<tr class="clk" onclick="app.openClient('${c.id}')">
          <td><b>${esc(c.name)}</b><div class="s">${esc(c.contact)}</div></td>
          <td class="num">${db.sites.filter(s=>s.clientId===c.id).length}</td>
          <td>${statusBadge(c)}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>
    <div class="card">
      <div class="hd">Subcontractors</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;padding:0 14px 10px">
        ${['Sole trader','Company','Partnership'].map(cat=>{
          const n=db.employees.filter(e=>(e.entity||'Sole trader')===cat).length;
          return `<span class="badge b-slate">${cat} (ABN/ACN): ${n}</span>`;
        }).join('')}
      </div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Name</th><th>Rate</th><th>Status</th></tr></thead>
        <tbody>${db.employees.map(e=>`<tr class="clk" onclick="app.openEmployee('${e.id}')">
          <td><div style="display:flex;align-items:center;gap:8px">${av(e.name,e.color,'av-sm')}<div><b>${esc(e.name)}</b><div class="s">${esc(e.position)}</div></div></div></td>
          <td class="num">${payRateLabel(e)}</td>
          <td>${statusBadge(e)}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>
  </div>`;
}

/* ── Calendar ── */
function calendar(){
  const m  = S.calMonth;
  const first = new Date(m.getFullYear(), m.getMonth(), 1);
  const grid  = startOfWeekMon(first);
  const dows  = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

  let cells='';
  for(let i=0;i<42;i++){
    const cd   = addDays(grid,i);
    const other= cd.getMonth()!==m.getMonth();
    const isToday = sameDay(cd,NOW);
    const ph = publicHolidayName(cd);
    const evts = calEventsForDate(cd, S.calView);
    const chips= evts.slice(0,3).map(({shift,job,workerId,ds})=>{
      const emp=getEmployee(workerId);
      const st=jobDispStatus(job,shift,emp,ds);
      const dotColor = st==='completed'?'var(--green)':st==='overdue'?'var(--red)':st==='in_progress'?'var(--amber)':st==='sick'?'var(--purple)':st==='rdo'?'var(--blue)':st==='public_holiday'?'var(--red)':(emp?emp.color:'#94a3b8');
      return `<div class="cal-chip" title="${esc(shift.name)} · ${emp?esc(emp.name):'Unassigned'}"><span class="cd" style="background:${dotColor}"></span><span style="overflow:hidden;text-overflow:ellipsis">${esc(getSite(shift.siteId)?.name||'')} ${fmtT(shift.startTime)}</span></div>`;
    }).join('');
    const more = evts.length>3?`<div class="cal-more">+${evts.length-3} more</div>`:'';
    const dateNumHtml = isToday?`<span class="today-num">${cd.getDate()}</span>`:`<span>${cd.getDate()}</span>`;
    cells+=`<div class="cal-cell ${other?'other':''} ${isToday?'today':''} ${ph?'holiday':''} ${(!other&&evts.length)?'has':''}" ${(!other&&evts.length)?`onclick="app.openDay(${cd.getFullYear()},${cd.getMonth()},${cd.getDate()})"`:''} ${ph?`title="${esc(ph)}"`:''}>
      <div class="cal-date">${other?'':`<span class="sr">${fmtD(cd)}, ${evts.length} shift${evts.length===1?'':'s'}. </span>`}${dateNumHtml}${evts.length&&!other?`<span class="cnt">${evts.length}</span>`:''}</div>
      ${ph&&!other?`<div class="holiday-flag">🎌 ${esc(ph)}</div>`:''}
      ${chips}${more}
    </div>`;
  }

  const legend = db.employees.map(e=>`<span class="cal-chip" style="width:auto;display:inline-flex"><span class="cd" style="background:${e.color}"></span>${esc(e.name.split(' ')[0])}</span>`).join('');

  const calViewLabel = S.calView==='regular'
    ? 'Regular Calendar – Recurring Ongoing'
    : 'Ad Hoc Calendar – One-off Jobs';
  const calSubtitle = S.calView==='regular'
    ? 'Showing recurring shifts · click any day to open'
    : 'Showing one-off jobs · click any day to open';

  const clientFilter = `
      <select class="cal-view-sel" aria-label="Company" onchange="app.setCalClient(this.value)">
        <option value="">All companies</option>
        ${db.clients.map(c=>`<option value="${c.id}" ${S.calClient===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}
      </select>`;

  const showTable = S.calView==='adhoc' && S.adhocView==='table';

  return `
  <div class="calhead no-print">
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <h1 class="page-title" style="margin:0">${calViewLabel}</h1>
      <select class="cal-view-sel" aria-label="Calendar type" onchange="app.setCalView(this.value)">
        <option value="regular" ${S.calView==='regular'?'selected':''}>Regular – Recurring Ongoing</option>
        <option value="adhoc"   ${S.calView==='adhoc'  ?'selected':''}>Ad Hoc – One-off Jobs</option>
      </select>
      ${clientFilter}
      ${S.calView==='adhoc' ? `
      <div class="seg no-print">
        <button class="${S.adhocView==='calendar'?'on':''}" onclick="app.setAdhocView('calendar')">Calendar</button>
        <button class="${S.adhocView==='table'?'on':''}" onclick="app.setAdhocView('table')">Spreadsheet</button>
      </div>` : ''}
    </div>
    <div class="spacer"></div>
    <div class="seg no-print">
      <button onclick="app.calNav(-1)">‹</button>
      <button class="on" style="cursor:default;min-width:130px">${monthName(m)}</button>
      <button onclick="app.calNav(1)">›</button>
    </div>
    <button class="btn no-print" onclick="app.calToday()">Today</button>
    ${S.role==='manager'?'<button class="btn primary no-print" onclick="app.newShift()">+ Shift</button>':''}
  </div>
  <p class="page-sub">${calSubtitle}</p>
  ${showTable ? adHocSpreadsheet(m) : `
  <div class="card">
    <div class="bd" style="padding:0">
      <div class="cal">
        ${dows.map(d=>`<div class="dow">${d}</div>`).join('')}
        ${cells}
      </div>
      <div style="padding:0 14px 12px"><div class="legend">${legend}</div></div>
    </div>
  </div>`}`;
}

/* ── Ad Hoc spreadsheet view ── */
function adHocSpreadsheet(m){
  const rows = db.shifts
    .filter(s=>s.type==='oneoff' && s.status==='active')
    .filter(s=> S.role!=='supervisor' || getSite(s.siteId)?.supervisor===S.supEmp)
    .filter(s=> !S.calClient || getSite(s.siteId)?.clientId===S.calClient)
    .filter(s=> s.date && s.date.slice(0,7)===`${m.getFullYear()}-${pad(m.getMonth()+1)}`)
    .sort((a,b)=>(a.date||'').localeCompare(b.date||''));

  const mgr = S.role==='manager';
  return `
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr>
        <th>Date</th><th>Job address</th>${mgr?'<th>Budget</th>':''}<th>Job description</th>
        <th>Staff</th><th>In / Out</th>${mgr?'<th>Rate</th>':''}<th>Category</th><th>Worker</th>
      </tr></thead>
      <tbody>${rows.length ? rows.map(s=>{
        const site=getSite(s.siteId), emp=getEmployee(s.assignedTo);
        const desc=(s.scope||[]).join('; ');
        return `<tr class="clk" onclick="${mgr?`app.editShift('${s.id}')`:`app.openEvent('${s.id}','${s.date}')`}">
          <td>${esc(s.date||'—')}</td>
          <td>${esc(site?.address||'—')}</td>
          ${mgr?`<td class="num">${site?money(site.budget):'—'}</td>`:''}
          <td class="muted">${esc(desc||'—')}</td>
          <td class="num">${esc(s.staffCount||1)}</td>
          <td>${fmtT(s.startTime)}–${fmtT(s.endTime)}</td>
          ${mgr?`<td class="num">$${s.chargeRate}${rateUnitLabel(s.chargeRateType)}</td>`:''}
          <td>${esc(s.staffCategory||'—')}</td>
          <td>${emp?esc(emp.name):'—'}</td>
        </tr>`;
      }).join('') : '<tr><td colspan="9" class="empty">No one-off jobs this month.</td></tr>'}</tbody>
    </table></div>
  </div>`;
}

/* ── Jobs ── */
function jobs(){
  const f=S.filters;
  let list=[...db.jobs].sort((a,b)=>b.date.localeCompare(a.date));
  if(f.status) list=list.filter(j=>jobDispStatus(j,getShift(j.shiftId),getEmployee(j.assignedTo))===f.status);
  if(f.site)   list=list.filter(j=>j.siteId===f.site);
  if(f.emp)    list=list.filter(j=>j.assignedTo===f.emp);
  if(f.q){ const q=f.q.toLowerCase(); list=list.filter(j=>{
    const sh=getShift(j.shiftId),site=getSite(j.siteId),emp=getEmployee(j.assignedTo);
    return [sh?.name,site?.name,emp?.name].some(s=>s?.toLowerCase().includes(q));
  });}

  return `
  <h1 class="page-title">Jobs / work orders</h1>
  <p class="page-sub">${list.length} of ${db.jobs.length} stored jobs · recurring shifts show on the calendar</p>
  <div class="filters">
    <input aria-label="Search jobs" placeholder="🔍 Search…" id="jobs_search" value="${esc(f.q)}" oninput="app.filterQ(this.value)">
    <select id="jobs_status" aria-label="Status" onchange="app.filter('status',this.value)">
      <option value="">All statuses</option>
      ${['scheduled','in_progress','completed','overdue','sick','rdo','public_holiday'].map(s=>`<option value="${s}" ${f.status===s?'selected':''}>${s.replace('_',' ')}</option>`).join('')}
    </select>
    <select id="jobs_site" aria-label="Site" onchange="app.filter('site',this.value)">
      <option value="">All sites</option>
      ${db.sites.map(s=>`<option value="${s.id}" ${f.site===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}
    </select>
    <select id="jobs_emp" aria-label="Worker" onchange="app.filter('emp',this.value)">
      <option value="">All workers</option>
      ${db.employees.map(e=>`<option value="${e.id}" ${f.emp===e.id?'selected':''}>${esc(e.name)}</option>`).join('')}
    </select>
  </div>
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr><th>Shift</th><th>Site</th><th>Worker</th><th>Date</th><th>Scope</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${list.length ? list.slice(0,S.jobsShown).map(j=>{
        const sh=getShift(j.shiftId),site=getSite(j.siteId),emp=getEmployee(j.assignedTo);
        if(!sh||!site) return '';
        const st=jobDispStatus(j,sh,emp);
        const done=j.scope.filter(s=>s.done).length;
        return `<tr class="clk" onclick="app.openJob('${j.id}')">
          <td><b>${esc(sh.name)}</b></td>
          <td>${esc(site.name)}</td>
          <td>${emp?`<div style="display:flex;align-items:center;gap:7px">${av(emp.name,emp.color,'av-sm')}<span>${esc(emp.name.split(' ')[0])}</span></div>`:'<span class="muted">Unassigned</span>'}</td>
          <td>${j.date}</td>
          <td><div style="display:flex;align-items:center;gap:7px"><div class="prog" style="width:70px"><i style="width:${j.scope.length?Math.round(done/j.scope.length*100):0}%"></i></div><span class="s">${done}/${j.scope.length}</span></div></td>
          <td>${sbadge(st)}</td>
          <td><button class="btn sm" onclick="event.stopPropagation();app.openJob('${j.id}')">Open</button></td>
        </tr>`;
      }).join('') : `<tr><td colspan="7" class="empty">${db.jobs.length?'No jobs match these filters.':'No jobs recorded yet. Start a job from the calendar.'}</td></tr>`}</tbody>
    </table></div>
    ${list.length>S.jobsShown?`<div class="bd"><button class="btn block" onclick="app.moreJobs()">Show 50 more (${list.length-S.jobsShown} left)</button></div>`:''}
  </div>`;
}

/* ── Clients ── */
function clients(){
  return `
  <div class="calhead">
    <h1 class="page-title" style="margin:0">Clients</h1>
    <div class="spacer"></div>
    <button class="btn primary" onclick="app.newClient()">+ New client</button>
  </div>
  <p class="page-sub">${db.clients.length} clients · ${db.sites.length} sites</p>
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr><th>Client</th><th>Contact</th><th>Phone</th><th>Sites</th><th>Planned rev.</th><th>Actions</th></tr></thead>
      <tbody>${db.clients.map(c=>{
        const sitesC=db.sites.filter(s=>s.clientId===c.id);
        const rev=planForClient(c.id,NOW).revenue;
        return `<tr class="clk" onclick="app.openClient('${c.id}')">
          <td><b>${esc(c.name)}</b><div class="s muted">${esc(c.legal||'')}</div></td>
          <td>${esc(c.contact)}</td><td>${esc(c.phone)}</td>
          <td class="num">${sitesC.length}</td>
          <td class="num"><b>${money(rev)}</b></td>
          <td><button class="btn sm" onclick="event.stopPropagation();app.editClient('${c.id}')">Edit</button>
              <button class="btn sm danger" onclick="event.stopPropagation();app.deleteItem('clients','${c.id}')">Delete</button></td>
        </tr>`;}).join('')}
      </tbody>
    </table></div>
  </div>`;
}

/* ── Sites ── */
function sites(){
  return `
  <div class="calhead">
    <h1 class="page-title" style="margin:0">Sites</h1>
    <div class="spacer"></div>
    <button class="btn primary" onclick="app.newSite()">+ New site</button>
  </div>
  <p class="page-sub">${db.sites.length} sites across ${db.clients.length} clients</p>
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr><th>Site</th><th>Client</th><th>Address</th><th>Billing</th><th>Budget/mo</th><th>Shifts</th><th>Actions</th></tr></thead>
      <tbody>${db.sites.map(s=>{
        const c=getClient(s.clientId),sup=getEmployee(s.supervisor);
        return `<tr class="clk" onclick="app.openSite('${s.id}')">
          <td><b>${esc(s.name)}</b><div class="s muted">Supervisor: ${esc(sup?.name||'—')}</div></td>
          <td>${esc(c?.name||'—')}</td>
          <td class="muted">${esc(s.address)}</td>
          <td>${esc(s.billing)}</td>
          <td class="num">${money(s.budget)}</td>
          <td class="num">${shiftsForSite(s.id).length}</td>
          <td><button class="btn sm" onclick="event.stopPropagation();app.editSite('${s.id}')">Edit</button>
              <button class="btn sm danger" onclick="event.stopPropagation();app.deleteItem('sites','${s.id}')">Delete</button></td>
        </tr>`;}).join('')}
      </tbody>
    </table></div>
  </div>`;
}

/* ── Shifts ── */
function shifts(){
  return `
  <div class="calhead">
    <h1 class="page-title" style="margin:0">Shifts</h1>
    <div class="spacer"></div>
    <button class="btn primary" onclick="app.newShift()">+ New shift</button>
  </div>
  <p class="page-sub">${db.shifts.filter(s=>s.status==='active').length} active shifts · click calendar to see schedule</p>
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr><th>Shift name</th><th>Site</th><th>Days</th><th>Time</th><th>Worker</th><th>Charge rate</th><th>Pay rate</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${db.shifts.map(sh=>{
        const site=getSite(sh.siteId),emp=getEmployee(sh.assignedTo);
        const hrs=timeDiffHrs(sh.startTime,sh.endTime);
        return `<tr>
          <td><b>${esc(sh.name)}</b></td>
          <td>${esc(site?.name||'—')}</td>
          <td class="muted" style="font-size:12px">${dayNames(sh)}</td>
          <td>${fmtT(sh.startTime)}–${fmtT(sh.endTime)} <span class="muted s">${fmtHrs(hrs)}h</span></td>
          <td>${emp?`<div style="display:flex;align-items:center;gap:6px">${av(emp.name,emp.color,'av-sm')}<span>${esc(emp.name.split(' ')[0])}</span></div>`:'—'}</td>
          <td class="num">$${sh.chargeRate}${rateUnitLabel(sh.chargeRateType)}</td>
          <td class="num">$${sh.payRate}${rateUnitLabel(sh.payRateType)}</td>
          <td><span class="badge ${sh.status==='active'?'b-green':'b-slate'}">${sh.status}</span></td>
          <td><button class="btn sm" onclick="app.editShift('${sh.id}')">Edit</button>
              <button class="btn sm danger" onclick="app.deleteItem('shifts','${sh.id}')">Delete</button></td>
        </tr>`;}).join('')}
      </tbody>
    </table></div>
  </div>`;
}

/* ── Employees ── */
function employees(){
  return `
  <div class="calhead">
    <h1 class="page-title" style="margin:0">Subcontractors</h1>
    <div class="spacer"></div>
    <button class="btn primary" onclick="app.newEmployee()">+ Add subcontractor</button>
  </div>
  <p class="page-sub">${db.employees.filter(e=>e.status==='active').length} active · ${db.employees.filter(e=>e.status==='sick').length} on sick leave</p>
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr><th>Name</th><th>Position</th><th>ABN/ACN</th><th>Pay rate</th><th>Skills</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${db.employees.map(e=>`<tr class="clk" onclick="app.openEmployee('${e.id}')">
        <td><div style="display:flex;align-items:center;gap:10px">${av(e.name,e.color)}<div><b>${esc(e.name)}</b><div class="s">${esc(e.entity)} · ${esc(e.phone)}</div></div></div></td>
        <td>${esc(e.position)}</td>
        <td class="muted" style="font-family:monospace;font-size:12.5px">${esc(e.abn)}</td>
        <td class="num">${payRateLabel(e)}</td>
        <td class="muted">${esc(e.skills)}</td>
        <td>${statusBadge(e)}</td>
        <td><button class="btn sm" onclick="event.stopPropagation();app.editEmployee('${e.id}')">Edit</button>
            <button class="btn sm danger" onclick="event.stopPropagation();app.deleteItem('employees','${e.id}')">Del</button></td>
      </tr>`).join('')}</tbody>
    </table></div>
  </div>`;
}

/* ── Payroll helpers ── */
function saveEmpInvoice(empId, month, patch){
  const inv = db.empinvoices.find(i=>i.empId===empId && i.month===month);
  return inv ? Store.update('empinvoices',inv.id,patch) : Store.add('empinvoices',{id:uid(), empId, month, ...patch});
}
const invStatusOf = (empId, month) => db.empinvoices.find(i=>i.empId===empId && i.month===month)?.status || 'pending';
// An approved or paid month keeps the figures stored when it was approved.
function payrollCalc(e, yr, mo){
  const monthStr = `${yr}-${pad(mo+1)}`;
  const inv = db.empinvoices.find(i=>i.empId===e.id && i.month===monthStr) || {status:'pending',invoiceFile:'',invoiceAmount:''};
  const locked = LOCKED.includes(inv.status) && inv.snapshot, live = payFor(e,monthStr,db.jobs,getShift,getSite);
  // work added or corrected after approval must not go unnoticed
  const later = locked && live.total!==locked.total ? live.total : null;
  return {...(locked || live), outside:live.outside, locked:!!locked, later, inv, monthStr};
}
const LOCKED = ['approved','paid'];
const invBadge = st => `<span class="badge ${{submitted:'b-blue',approved:'b-amber',paid:'b-green'}[st]||'b-slate'}">${st.charAt(0).toUpperCase()+st.slice(1)}</span>`;
// Work done on days that no pay period covers
function outsideNotice(calcs){
  const jobs=calcs.reduce((t,c)=>t+c.outside.jobs,0), hours=calcs.reduce((t,c)=>t+c.outside.hours,0);
  return jobs ? `<div class="note" style="margin-bottom:14px"><b>Not in any pay period:</b> ${jobs} completed job${jobs>1?'s':''} (${fmtHrs(hours)}h) after the ${PAY_PERIOD.to}th. This work is not included in the totals.</div>` : '';
}

/* ── Payroll summary list ── */
function payroll(){
  const d = S.payMonth;
  const yr = d.getFullYear(), mo = d.getMonth();
  const list = db.employees.map(e=>({e, c:payrollCalc(e, yr, mo)}));
  const rows = list.map(({e,c})=>`
    <tr class="clk" onclick="app.openEmpInvoice('${e.id}','${yr}','${mo}')">
      <td><div style="display:flex;align-items:center;gap:10px">${av(e.name,e.color,'av-sm')}<div><b>${esc(e.name)}</b>${e.preferred?` <span style="color:var(--muted-c);font-weight:400">(${esc(e.preferred)})</span>`:''}<div class="s">${esc(e.empType||'Contractor')} · ${payRateLabel(e)}</div></div></div></td>
      <td class="num">${fmtHrs(c.hours)}h</td>
      <td class="num">${money(c.total)}</td>
      <td>${invBadge(c.inv.status||'pending')}${c.flags.length&&!c.locked?` <span class="badge b-amber">${c.flags.length} to check</span>`:''}${c.later!==null?' <span class="badge b-red">Changed since approval</span>':''}</td>
      <td><button class="btn sm primary" onclick="event.stopPropagation();app.openEmpInvoice('${e.id}','${yr}','${mo}')">Open Invoice</button></td>
    </tr>`).join('');

  return `
  <div class="calhead">
    <h1 class="page-title" style="margin:0">Payroll &amp; Invoices</h1>
    <div class="spacer"></div>
    <div class="seg no-print">
      <button aria-label="Previous month" onclick="app.payNav(-1)">‹</button>
      <button class="on" style="cursor:default;min-width:140px">${monthName(d)}</button>
      <button aria-label="Next month" onclick="app.payNav(1)">›</button>
    </div>
  </div>
  <p class="page-sub">Billing period: ${PERIOD_LABEL} ${monthName(d)} · Super rate: 12% · Total payable: <b>${money(list.reduce((t,{c})=>t+c.total,0))}</b></p>
  ${outsideNotice(list.map(x=>x.c))}
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr><th>Employee</th><th>Hours</th><th>Total payable</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </div>`;
}

/* ── Employee invoice modal ── */
function empInvoiceModal(empId, yr, mo){
  const e = getEmployee(empId);
  if(!e) return;
  const d = new Date(yr, mo, 1);

  S.modal = ()=>{
    const c = payrollCalc(getEmployee(empId)||e, yr, mo), {inv, monthStr, total} = c;
    const submitted = parseFloat(inv.invoiceAmount)||0;
    const diff = submitted ? Math.abs(total - submitted) : null;
    const match = diff!==null && diff<0.5;
    const perJob = c.rateType==='job', status = inv.status||'pending';

    const siteRows = c.rows.map(l=>`
      <tr>
        <td><div style="font-weight:600">${esc(l.site)}</div><div class="s">${esc(l.address)}</div></td>
        <td>${esc(l.shift)}</td>
        <td class="num">${fmtT(l.start)} – ${fmtT(l.end)}</td>
        <td class="num">${l.jobs}</td>
        <td class="num">${fmtHrs(l.scheduled)}h</td>
        <td class="num">${fmtHrs(l.hours)}h</td>
        <td class="num">${money(l.amount)}</td>
      </tr>`).join('');

    const inner = `
    <div class="mhd">
      <div>
        <div style="display:flex;align-items:center;gap:10px">${av(e.name,e.color,'av-sm')}
          <div>
            <div style="font-size:16px;font-weight:700">${esc(e.name)}${e.preferred?' ('+esc(e.preferred)+')':''}</div>
            <div class="s">Billing period: ${PERIOD_LABEL} ${monthName(d)} · ${esc(e.empType||'Contractor')} · $${c.rate}${perJob?'/job':'/h'}</div>
          </div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px">
        ${invBadge(status)}
        <button class="x" onclick="app.dismiss()">×</button>
      </div>
    </div>
    <div class="mbd">

      ${c.locked?`<div class="note" style="margin-bottom:14px">🔒 These figures were stored when the month was approved. Later changes to shifts or pay rates do not affect them.${c.later!==null?` <b>The same month calculated today would be ${money(c.later)}.</b> To use the new figure, set the status back to pending and approve again.`:''}</div>`:''}
      ${outsideNotice([c])}
      ${c.missing?`<div class="note" style="margin-bottom:14px">${c.missing} completed job${c.missing>1?'s have':' has'} no shift or site and cannot be calculated.</div>`:''}
      ${c.flags.length?`<div class="sec">Hours to check before approving (${c.flags.length})</div>
      ${c.flags.map(f=>`<div class="row"><div class="grow"><div class="t">${esc(f.date)} · ${esc(f.shift)}</div><div class="s">${esc(f.note)}</div></div>${getJob(f.jobId)?`<button class="btn sm" onclick="app.openJob('${f.jobId}')">Open job</button>`:''}</div>`).join('')}`:''}

      <div class="sec">Completed work</div>
      ${c.rows.length ? `
      <div class="tbl-wrap" style="margin-bottom:18px"><table>
        <thead><tr><th>Site</th><th>Shift</th><th>Times</th><th>Jobs</th><th>Scheduled</th><th>Paid hours</th><th>Amount</th></tr></thead>
        <tbody>${siteRows}</tbody>
        <tfoot><tr>
          <td colspan="3" style="text-align:right;font-weight:600">Totals</td>
          <td class="num"><b>${c.jobs}</b></td>
          <td class="num"><b>${fmtHrs(c.scheduled)}h</b></td>
          <td class="num"><b>${fmtHrs(c.hours)}h</b></td>
          <td class="num"><b>${money(c.gross)}</b></td>
        </tr></tfoot>
      </table></div>` : `<p class="muted" style="font-size:13px;margin-bottom:16px">No completed jobs in this period.</p>`}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:20px">
        <div class="kpi"><div class="lbl">${perJob?'Paid jobs':'Paid hours'}</div><div class="val">${perJob?c.jobs:fmtHrs(c.hours)+'h'}</div></div>
        <div class="kpi"><div class="lbl">Pay rate</div><div class="val">$${c.rate}${perJob?'/job':'/h'}</div></div>
        <div class="kpi"><div class="lbl">Gross pay</div><div class="val">${money(c.gross)}</div></div>
        <div class="kpi"><div class="lbl">Super (12% of base)</div><div class="val">${c.superEligible ? money(c.superAmt) : '<span style="color:var(--muted-c);font-size:13px">Not eligible</span>'}</div></div>
        <div class="kpi" style="grid-column:span 2;border-color:var(--brand)"><div class="lbl">System total payable</div><div class="val" style="color:var(--brand);font-size:26px">${money(total)}</div></div>
        ${(parseFloat(inv.cashAdvance)||0)>0?`<div class="kpi" style="grid-column:span 2"><div class="lbl">Total payable after cash advance</div><div class="val">${money(total-(parseFloat(inv.cashAdvance)||0))}</div></div>`:''}
      </div>

      <div class="sec">Invoice Cross-Check</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:14px">
        <div class="field" style="flex:1;min-width:180px">
          <label>Employee submitted amount ($)</label>
          <input class="input" type="number" id="inv_amt_${e.id}" placeholder="0.00" value="${inv.invoiceAmount||''}">
        </div>
        <button class="btn sm primary" onclick="app.saveInvAmount('${e.id}','${monthStr}')">Save</button>
        ${submitted ? `<span class="badge ${match?'b-green':'b-red'}" style="align-self:center">${match?'✓ Matches system total':'✗ Differs by '+money(diff)}</span>` : ''}
      </div>

      <div class="sec">Cash advance</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:14px">
        <div class="field" style="min-width:140px"><label>Amount ($)</label><input class="input" type="number" id="inv_adv_amt_${e.id}" placeholder="0.00" value="${inv.cashAdvance||''}"></div>
        <div class="field" style="min-width:160px"><label>Date given</label><input class="input" type="date" id="inv_adv_date_${e.id}" value="${inv.cashAdvanceDate||''}"></div>
        <button class="btn sm primary" onclick="app.saveCashAdvance('${e.id}','${monthStr}')">Save</button>
      </div>

      <div class="sec">Employee Invoice File</div>
      ${inv.invoiceFile ? `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;padding:10px 14px;background:#f0fdf4;border:1px solid #22c55e;border-radius:8px">
        <span style="color:#16a34a;font-size:15px">✓</span>
        <span style="flex:1;font-size:13px;font-weight:600">${esc(inv.invoiceFile)}</span>
        <button class="btn sm primary" onclick="app.downloadEmpInvoice('${e.id}','${monthStr}')">Download</button>
      </div>` : ''}
      <label class="uploader dropzone" style="margin-bottom:16px"
        ondragover="event.preventDefault();this.classList.add('over')"
        ondragleave="this.classList.remove('over')"
        ondrop="app.dropEmpInvoice(event,'${e.id}','${monthStr}')">
        ${inv.invoiceFile ? 'Replace file (or drag & drop)' : '＋ Upload invoice (PDF or image) — or drag & drop here'}
        <input type="file" accept=".pdf,image/*" onchange="app.uploadEmpInvoice(event,'${e.id}','${monthStr}')">
      </label>

      <div class="sec">Status</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        ${['pending','submitted','approved','paid'].map(s=>`<button class="btn sm ${status===s?'primary':''}" ${s==='paid'&&!LOCKED.includes(status)?'disabled title="Approve the month first"':''} onclick="app.setInvStatus('${e.id}','${monthStr}','${s}')">${s.charAt(0).toUpperCase()+s.slice(1)}</button>`).join('')}
      </div>
      <p class="s" style="margin-bottom:10px">Approving stores the hours, rate and total. A month can be marked paid only after it is approved.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:8px">
        <div class="field" style="min-width:160px"><label>Invoice pay date</label><input class="input" type="date" id="inv_paydate_${e.id}" value="${inv.payDate||''}"></div>
        <button class="btn sm" onclick="app.saveInvPayDate('${e.id}','${monthStr}')">Save</button>
      </div>

    </div>
    <div class="mbd" style="border-top:1px solid var(--border);padding-top:14px">
      <button class="btn" onclick="app.dismiss()">Close</button>
    </div>`;
    return ovl(inner, true);
  };
  render();
}

/* ── Invoices ── */
function invoices(){
  const d   = S.invMonth;
  const yr  = d.getFullYear(), mo = d.getMonth();
  const monthStr    = `${yr}-${pad(mo+1)}`;
  const isCompany   = S.invView === 'company';

  /* ── Company view ── */
  function companyView(){
    const rows = db.clients.map(c=>{
      const plan = planForClient(c.id, d), subtotal = plan.revenue, gst = cents(subtotal*GST);
      return {c, sites:db.sites.filter(s=>s.clientId===c.id).length, subtotal, gst, total:subtotal+gst};
    });
    const grandTotal=rows.reduce((s,r)=>s+r.total,0);
    return `
    <p class="page-sub">Estimated client invoices · planned recurring and one-off work + 10% GST · Grand total: <b>${money(grandTotal)}</b></p>
    <div class="card">
      <div class="tbl-wrap"><table>
        <thead><tr><th>Client</th><th>Sites</th><th>Subtotal</th><th>GST 10%</th><th>Total</th><th>Actions</th></tr></thead>
        <tbody>${rows.map(({c,sites:n,subtotal,gst,total})=>`<tr>
          <td><b>${esc(c.name)}</b></td>
          <td class="num">${n}</td>
          <td class="num">${money(subtotal)}</td>
          <td class="num">${money(gst)}</td>
          <td class="num"><b>${money(total)}</b></td>
          <td><button class="btn sm" onclick="app.printClient('${c.id}')">Print</button></td>
        </tr>`).join('')}
        <tr><td colspan="4" style="text-align:right;font-weight:700">Grand total (incl. GST)</td><td class="num"><b>${money(grandTotal)}</b></td><td></td></tr>
        </tbody>
      </table></div>
    </div>`;
  }

  /* ── Employee view ── */
  function employeeView(){
    const list = db.employees.map(e=>({e, c:payrollCalc(e, yr, mo)}));
    const grandTotal = list.reduce((t,{c})=>t+c.total,0);
    const rows = list.map(({e,c:{total,hours,inv}})=>{
      const hasFile = !!inv.invoiceFile;
      return `
      <tr>
        <td><div style="display:flex;align-items:center;gap:10px">${av(e.name,e.color,'av-sm')}<div><b>${esc(e.name)}</b>${e.preferred?` <span style="color:var(--muted-c)">(${esc(e.preferred)})</span>`:''}<div class="s">${esc(e.empType||'Contractor')}</div></div></div></td>
        <td class="num">${fmtHrs(hours)}h</td>
        <td class="num">${money(total)}</td>
        <td>${hasFile
          ? `<span style="color:var(--green);font-size:13px">✓ ${esc(inv.invoiceFile)}</span>`
          : `<span class="muted" style="font-size:13px">Not uploaded</span>`}</td>
        <td>${invBadge(inv.status||'pending')}</td>
        <td>
          <button class="btn sm primary" onclick="app.openEmpInvoice('${e.id}','${yr}','${mo}')">Open</button>
          ${hasFile ? `<button class="btn sm" onclick="app.downloadEmpInvoice('${e.id}','${monthStr}')">Download</button>` : ''}
        </td>
      </tr>`;
    }).join('');

    return `
    <p class="page-sub">Employee invoices · billing period ${PERIOD_LABEL} ${monthName(d)} · Total payable: <b>${money(grandTotal)}</b></p>
    ${outsideNotice(list.map(x=>x.c))}
    <div class="card">
      <div class="tbl-wrap"><table>
        <thead><tr><th>Employee</th><th>Hours</th><th>Total payable</th><th>Invoice file</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>`;
  }

  return `
  <div class="calhead">
    <h1 class="page-title" style="margin:0">Invoicing</h1>
    <div class="spacer"></div>
    <select class="cal-view-sel" aria-label="Invoice type" onchange="app.setInvView(this.value)">
      <option value="company"  ${isCompany?'selected':''}>Company Invoices — Clients</option>
      <option value="employee" ${!isCompany?'selected':''}>Employee Invoices — Staff</option>
    </select>
    <div class="seg no-print">
      <button onclick="app.invNav(-1)">‹</button>
      <button class="on" style="cursor:default;min-width:130px">${monthName(d)}</button>
      <button onclick="app.invNav(1)">›</button>
    </div>
    <button class="btn no-print" onclick="window.print()">Print</button>
  </div>
  ${isCompany ? companyView() : employeeView()}`;
}

/* ── Weekly Report ── */
function report(){
  const ws=addDays(startOfWeekMon(NOW),S.weekOff*7);
  const we=addDays(ws,6);
  const rows=db.employees.map(e=>{
    let total=0,completed=0,hrs=0;
    for(let i=0;i<7;i++){
      calEventsForDate(addDays(ws,i)).filter(ev=>ev.workerId===e.id).forEach(({shift,job})=>{
        total++;
        if(job?.status==='completed'){ completed++; hrs+=jobHours(job,shift).paid; }
      });
    }
    return {e,total,completed,hrs,pay:e.payRateType==='job'?completed*e.payRate:hrs*e.payRate};
  });
  return `
  <div class="calhead">
    <h1 class="page-title" style="margin:0">Weekly report</h1>
    <div class="spacer"></div>
    <div class="seg no-print">
      <button onclick="app.week(-1)">‹ Prev</button>
      <button class="on" style="cursor:default">${fmtDShort(ws)} – ${fmtDShort(we)} ${we.getFullYear()}</button>
      <button onclick="app.week(1)">Next ›</button>
    </div>
    <button class="btn no-print" onclick="window.print()">🖨 Print</button>
  </div>
  <p class="page-sub">Shift summary by subcontractor for the selected week</p>
  <div class="card">
    <div class="tbl-wrap"><table>
      <thead><tr><th>Subcontractor</th><th>Shifts assigned</th><th>Completed</th><th>Hours</th><th>Est. pay</th><th>Status</th></tr></thead>
      <tbody>${rows.map(({e,total,completed,hrs,pay})=>`<tr>
        <td><div style="display:flex;align-items:center;gap:10px">${av(e.name,e.color,'av-sm')}<b>${esc(e.name)}</b></div></td>
        <td class="num">${total}</td>
        <td class="num">${completed}</td>
        <td class="num">${fmtHrs(hrs)}h</td>
        <td class="num">${money(pay)}</td>
        <td>${statusBadge(e)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
  </div>`;
}

/* ── Field view ── */
function field(){
  const emp=getEmployee(S.fieldEmp);
  if(!emp) return '<div class="wrap"><div class="empty">Select a worker above.</div></div>';
  const todayEvt=calEventsForDate(NOW).filter(ev=>ev.workerId===emp.id);
  const weekStart=startOfWeekMon(NOW);
  let wkTotal=0,wkDone=0;
  for(let i=0;i<7;i++){
    const d=addDays(weekStart,i);
    calEventsForDate(d).filter(ev=>ev.workerId===emp.id).forEach(({shift,job})=>{
      wkTotal++; if(job?.status==='completed') wkDone++;
    });
  }
  let visits=0,hours=0;
  for(let d=new Date(NOW.getFullYear(),NOW.getMonth(),1); d.getMonth()===NOW.getMonth(); d=addDays(d,1)){
    calEventsForDate(d).forEach(({shift,job,workerId})=>{
      if(workerId!==emp.id || dayOff(shift,getSite(shift.siteId),d,job)) return;
      visits++; hours+=job?.status==='completed'?jobHours(job,shift).paid:timeDiffHrs(shift.startTime,shift.endTime);
    });
  }
  const monthPay=(emp.payRateType==='job'?visits:hours)*emp.payRate;

  // upcoming 7 days
  const upcomingGroups={};
  for(let i=0;i<7;i++){
    const d=addDays(NOW,i);
    const evts=calEventsForDate(d).filter(ev=>ev.workerId===emp.id);
    if(evts.length) upcomingGroups[toDateStr(d)]=evts;
  }

  return `<div class="phone">
    <div class="ptop">
      <div class="hi">Good ${NOW.getHours()<12?'morning':NOW.getHours()<18?'afternoon':'evening'},</div>
      <div class="nm">${esc(emp.name.split(' ')[0])} 👋</div>
      <div class="pstat">
        <div class="b"><div class="v">${todayEvt.length}</div><div class="l">today</div></div>
        <div class="b"><div class="v">${wkDone}/${wkTotal}</div><div class="l">this week</div></div>
        <div class="b"><div class="v">${money0(monthPay)}</div><div class="l">est. pay this month</div></div>
      </div>
    </div>
    <div class="pbody">
      ${emp.status==='sick'
        ?`<div class="sick-banner">🤒 You're on sick leave. <button class="btn sm" style="margin-left:auto" onclick="app.clearSick('${emp.id}')">I'm back</button></div>`
        :`<button class="btn block danger" onclick="app.markSick('${emp.id}')">🤒 Report sick</button>`}
      ${Object.entries(upcomingGroups).map(([ds,evts])=>{
        const dt=parseDate(ds);
        const lbl=sameDay(dt,NOW)?'Today — '+fmtD(dt):fmtD(dt);
        return `<div class="daygroup">${lbl}</div>`
          +evts.map(({shift,job})=>{
            const site=getSite(shift.siteId);
            const st=jobDispStatus(job,shift,emp,ds);
            const isToday=sameDay(dt,NOW);
            const done=job?job.scope.filter(s=>s.done).length:0;
            const tot=shift.scope?.length||0;
            return `<div class="jobcard ${isToday?'today':''}" onclick="app.openEvent('${shift.id}','${ds}')">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:start">
                <div><div class="jt">${esc(shift.name)}</div><div class="jl">📍 ${esc(site?.name||'')}</div></div>
                ${sbadge(st)}
              </div>
              <div class="jl" style="margin-top:8px">🕐 ${fmtT(shift.startTime)}–${fmtT(shift.endTime)}</div>
              ${tot?`<div class="prog" style="margin-top:9px;width:100%"><i style="width:${Math.round(done/tot*100)}%"></i></div>`:''}
            </div>`;
          }).join('');
      }).join('') || '<div class="empty">No upcoming shifts.</div>'}
    </div>
  </div>`;
}

// ─── 9. MODALS ────────────────────────────────────────────────────────────────

function ovl(inner, wide=false){
  return `<div class="overlay" onclick="if(event.target===this)app.dismiss()">
    <div class="modal ${wide?'wide':''}" role="dialog" aria-modal="true" tabindex="-1">${inner}</div>
  </div>`;
}

function passwordModal(fromEmail){
  const box=(id,label,auto)=>`<div class="field"><label for="${id}">${label}</label><input class="input" type="password" id="${id}" autocomplete="${auto}"></div>`;
  return ovl(`<div class="mhd"><h2 style="margin:0">Change password</h2><button class="x" onclick="app.dismiss()">×</button></div>
    <div class="mbd" style="display:grid;gap:12px">
      ${fromEmail?'':box('pw_now','Current password','current-password')}
      ${box('pw_new','New password (10 characters or more)','new-password')}
      ${box('pw_again','New password again','new-password')}
      <button class="btn primary" onclick="app.savePassword(${fromEmail})">Save password</button>
    </div>`);
}

/* ── Job / event modal ── */
function jobModalFor(jobId){
  const j=getJob(jobId);
  if(!j) return ()=>'';
  const view=()=>{
    const sh=getShift(j.shiftId),site=getSite(j.siteId),emp=getEmployee(j.assignedTo);
    if(!sh||!site) return '';
    const st=jobDispStatus(j,sh,emp);
    const done=j.scope.filter(s=>s.done).length;
    return ovl(`
      <div class="mhd">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
            ${sbadge(st)}
            <span class="badge ${sh.type==='oneoff'?'b-purple':'b-blue'}">${sh.type==='oneoff'?'One-off':'Recurring'}</span>
          </div>
          <h2 style="margin:0 0 2px;font-size:19px">${esc(sh.name)}</h2>
          <div class="muted" style="font-size:13px">📍 ${esc(site.name)} · ${j.date}</div>
        </div>
        <button class="x" onclick="app.dismiss()">×</button>
      </div>
      <div class="mbd">

        <div class="sec" style="margin-top:0">Job details</div>
        <dl class="kv">
          <dt>Company</dt><dd><b>${esc(clientOf(site.id)?.name||'—')}</b></dd>
          <dt>Address</dt><dd>${esc(site.address||'—')}</dd>
          <dt>Scheduled</dt><dd>${fmtT(sh.startTime)} – ${fmtT(sh.endTime)} · ${fmtHrs(timeDiffHrs(sh.startTime,sh.endTime))}h</dd>
          <dt>Worker</dt><dd>${emp?esc(emp.name):'<span class="muted">Unassigned</span>'}</dd>
          ${S.role==='manager'?`<dt>Pricing</dt><dd>$${sh.chargeRate}${rateUnitLabel(sh.chargeRateType)} charge · $${sh.payRate}${rateUnitLabel(sh.payRateType)} cost</dd>`:''}
        </dl>

        <div class="sec">Number of people on site</div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
          <input class="input" type="number" min="1" id="jf_people" placeholder="e.g. 2" value="${esc(j.numPeople||'')}" style="max-width:120px">
          <button class="btn sm" onclick="app.saveJobField('${j.id}','numPeople',el('jf_people').value)">Save</button>
        </div>

        <div class="sec">Induction</div>
        <label class="chk-row" style="margin-bottom:14px">
          <input type="checkbox" ${j.inductionDone?'checked':''} onchange="app.saveJobField('${j.id}','inductionDone',this.checked)">
          <span>Site induction completed</span>
        </label>

        <div class="sec">Time &amp; breaks</div>
        <div class="form-grid" style="margin-bottom:8px">
          <div class="field"><label>Clock in</label><input class="input" type="time" id="jf_clockin" value="${j.clockIn||''}" onchange="app.saveJobField('${j.id}','clockIn',this.value)"></div>
          <div class="field"><label>Clock out</label><input class="input" type="time" id="jf_clockout" value="${j.clockOut||''}" onchange="app.saveJobField('${j.id}','clockOut',this.value)"></div>
        </div>
        <div class="form-grid" style="margin-bottom:14px">
          <div class="field"><label>Break start</label><input class="input" type="time" id="jf_bstart" value="${j.breakStart||''}" onchange="app.saveJobField('${j.id}','breakStart',this.value)"></div>
          <div class="field"><label>Break end</label><input class="input" type="time" id="jf_bend" value="${j.breakEnd||''}" onchange="app.saveJobField('${j.id}','breakEnd',this.value)"></div>
        </div>

        <div class="sec">Job description / scope — ${done}/${j.scope.length}</div>
        ${j.scope.map(sc=>`
          <div class="scope-item ${sc.done?'done':''}">
            <div class="chk ${sc.done?'on':''}" role="checkbox" aria-checked="${!!sc.done}" aria-label="${esc(sc.text)}" onclick="app.toggleScope('${j.id}','${sc.id}')">${sc.done?'✓':''}</div>
            <span class="txt">${esc(sc.text)}</span>
          </div>`).join('')}
        ${j.notes?`<div class="note" style="margin-top:10px">📝 ${esc(j.notes)}</div>`:''}

        <div class="sec">Photos${!j.photos.some(p=>p.type==='after')&&st==='completed'?' <span class="badge b-amber">missing after photo</span>':''}</div>
        <div class="photos">${j.photos.length===0?'<div class="muted" style="font-size:13px;margin-bottom:8px">No photos yet.</div>':''}
          ${j.photos.map(p=>`<div class="photo"><img data-path="${esc(p.path)}" alt=""><div class="cap"><span class="${p.type==='before'?'ph-before':'ph-after'}">${p.type==='before'?'Before':'After'}</span><span>${esc(whenText(p.ts))}</span></div></div>`).join('')}
        </div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <label class="uploader" style="flex:1">＋ Before photo<input type="file" accept="image/*" onchange="app.onPhoto(event,'before','${j.id}')"></label>
          <label class="uploader" style="flex:1">＋ After photo<input type="file" accept="image/*" onchange="app.onPhoto(event,'after','${j.id}')"></label>
        </div>

        <div class="sec">Consumer goods receipts</div>
        <div style="margin-bottom:8px">
          ${(j.receipts||[]).length===0?'<div class="muted" style="font-size:13px;margin-bottom:8px">No receipts uploaded yet.</div>':''}
          ${(j.receipts||[]).map((r,i)=>`<div class="row"><span class="badge b-blue">🧾</span><div class="grow"><div class="t">${esc(r.name)}</div><div class="s">${esc(whenText(r.ts))}</div></div><button class="btn sm" onclick="app.openReceipt('${j.id}',${i})">Open</button></div>`).join('')}
        </div>
        <label class="uploader">＋ Upload receipt<input type="file" accept="image/*,.pdf" onchange="app.onReceipt(event,'${j.id}')"></label>

        ${j.feedback?`
          <div class="sec">Client feedback</div>
          <div class="card" style="margin-bottom:0"><div class="bd">
            ${stars(j.feedback.rating)} <b>${j.feedback.rating}.0</b>
            ${j.feedback.comment?`<div style="margin-top:6px">"${esc(j.feedback.comment)}"</div>`:''}
          </div></div>` : (st==='completed'&&S.role==='manager'?`
          <div class="sec">Client feedback</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
            <div class="field"><label>Rating</label>
              <select class="input" id="fbRating"><option value="5">★★★★★ 5</option><option value="4">★★★★ 4</option><option value="3">★★★ 3</option><option value="2">★★ 2</option><option value="1">★ 1</option></select>
            </div>
            <div class="field" style="flex:1"><label>Comment</label><input class="input" id="fbComment" placeholder="e.g. Very thorough, thank you."></div>
            <button class="btn primary" onclick="app.addFeedback('${j.id}')">Submit</button>
          </div>`:'') }

        <div class="sec">Actions</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${st==='scheduled'?`<button class="btn primary" onclick="app.startJob('${j.id}')">▶ Start job</button>`:''}
          ${st==='in_progress'?`<button class="btn primary" onclick="app.completeJob('${j.id}')">✓ Mark complete</button>`:''}
          ${st==='overdue'?`<button class="btn danger" onclick="app.completeJob('${j.id}')">Mark completed</button>`:''}
        </div>
      </div>`, true);
  };
  view.jobId=jobId;
  return view;
}

/* ── Day modal ── */
function dayModal(y,mo,d,view=S.calView){
  return ()=>{
    const date=new Date(y,mo,d);
    const ds=toDateStr(date);
    const ph=publicHolidayName(date);
    const evts=calEventsForDate(date, view).sort((a,b)=>a.shift.startTime.localeCompare(b.shift.startTime));
    return ovl(`
      <div class="mhd"><div>
        <h2 style="margin:0;font-size:19px">${fmtD(date)}</h2>
        <div class="muted" style="font-size:13px">${evts.length} shift${evts.length!==1?'s':''}</div>
      </div><button class="x" onclick="app.dismiss()">×</button></div>
      <div class="mbd">
      ${ph?`<div class="note" style="border-color:var(--red);color:var(--red);margin-bottom:10px">🎌 Public holiday — ${esc(ph)}</div>`:''}
      ${evts.length ? evts.map(({shift,job,workerId})=>{
        const emp=getEmployee(workerId), site=getSite(shift.siteId);
        if(!site) return '';
        const st=jobDispStatus(job,shift,emp,ds);
        const done=job?job.scope.filter(s=>s.done).length:0;
        const canReassign = S.role!=='field' && ds>=toDateStr(NOW) && (!job || job.status==='scheduled');
        return `<div class="row clk" onclick="app.openEvent('${shift.id}','${ds}')">
          ${emp?av(emp.name,emp.color,'av-sm'):av('Unassigned','#94a3b8','av-sm')}
          <div class="grow">
            <div class="t">${esc(shift.name)} <span class="muted">· ${esc(site.name)}</span></div>
            <div class="s">🕐 ${fmtT(shift.startTime)}–${fmtT(shift.endTime)} · ${emp?esc(emp.name):'Unassigned'}</div>
            ${job?`<div class="prog" style="margin-top:5px;width:120px"><i style="width:${job.scope.length?Math.round(done/job.scope.length*100):0}%"></i></div>`:''}
          </div>
          <div class="right">
            ${sbadge(st)}
            <span class="badge ${shift.type==='oneoff'?'b-purple':'b-blue'}" style="font-size:11px">${shift.type==='oneoff'?'One-off':'Recurring'}</span>
          </div>
        </div>
        ${S.role==='manager'?`<div style="display:flex;gap:6px;flex-wrap:wrap;margin:-4px 0 10px 40px">
          <button class="btn sm" onclick="event.stopPropagation();app.setLeaveType('${shift.id}','${ds}','public_holiday')">Mark public holiday</button>
          <button class="btn sm" onclick="event.stopPropagation();app.setLeaveType('${shift.id}','${ds}','rdo')">Mark RDO</button>
          ${job?.leaveType?`<button class="btn sm" onclick="event.stopPropagation();app.setLeaveType('${shift.id}','${ds}','')">Clear leave</button>`:''}
        </div>`:''}
        ${canReassign?`<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:-4px 0 10px 40px">
          <select class="input" aria-label="Worker" style="max-width:220px" id="reassign_${shift.id}_${ds}">
            ${db.employees.filter(e=>e.status==='active').map(e2=>`<option value="${e2.id}" ${workerId===e2.id?'selected':''}>${esc(e2.name)}</option>`).join('')}
          </select>
          <button class="btn sm primary" onclick="app.coverShift('${shift.id}','${ds}',el('reassign_${shift.id}_${ds}').value)">This day only</button>
          ${shift.type==='recurring'?`<button class="btn sm" onclick="app.reassignShift('${shift.id}',el('reassign_${shift.id}_${ds}').value)">Every week</button>`:''}
        </div>`:''}`;
      }).join('') : '<div class="empty">No shifts.</div>'}</div>`, false);
  };
}

/* ── Client detail modal ── */
function clientDetailModal(cid){
  return ()=>{
    const c=getClient(cid);
    if(!c) return '';
    const sitesC=db.sites.filter(s=>s.clientId===cid);
    const budget=sitesC.reduce((s,x)=>s+x.budget,0);
    return ovl(`
      <div class="mhd"><div>
        <h2 style="margin:0;font-size:19px">${esc(c.name)}</h2>
        <div class="muted" style="font-size:13px">${esc(c.legal||'')} · since ${esc(c.since||'')}</div>
      </div>
      <button class="btn sm" onclick="app.editClient('${cid}')">Edit</button>
      <button class="x" onclick="app.dismiss()">×</button></div>
      <div class="mbd">
        <dl class="kv">
          <dt>Address</dt><dd>${esc(c.address||'—')}</dd>
          <dt>Monthly budget</dt><dd><b>${money(budget)}</b></dd>
          <dt>Planned this month</dt><dd><b>${money(planForClient(cid,NOW).revenue)}</b></dd>
        </dl>
        <div class="sec">Primary contact</div>
        <dl class="kv">
          <dt>Name</dt><dd>${esc(c.c1name||c.contact||'—')}</dd>
          <dt>Mobile</dt><dd><a href="tel:${esc(c.c1phone||c.phone)}">${esc(c.c1phone||c.phone||'—')}</a></dd>
          <dt>Email</dt><dd><a href="mailto:${esc(c.c1email||c.email)}">${esc(c.c1email||c.email||'—')}</a></dd>
        </dl>
        <div class="sec">Secondary contact</div>
        <dl class="kv">
          <dt>Name</dt><dd>${esc(c.c2name||'—')}</dd>
          <dt>Mobile</dt><dd>${c.c2phone?`<a href="tel:${esc(c.c2phone)}">${esc(c.c2phone)}</a>`:'—'}</dd>
          <dt>Email</dt><dd>${c.c2email?`<a href="mailto:${esc(c.c2email)}">${esc(c.c2email)}</a>`:'—'}</dd>
        </dl>
        <div class="sec">Sites (${sitesC.length})</div>
        ${sitesC.map(s=>`<div class="row clk" onclick="app.openSite('${s.id}')">
          <div class="grow"><div class="t">${esc(s.name)}</div><div class="s">${esc(s.address)}</div></div>
          <div class="right">${money(s.budget)}/mo</div>
        </div>`).join('')||'<div class="empty">No sites yet.</div>'}
        <div style="margin-top:12px"><button class="btn primary" onclick="app.newSiteForClient('${cid}')">+ Add site</button></div>
      </div>`);
  };
}

/* ── Site detail modal ── */
function siteDetailModal(sid){
  return ()=>{
    const s=getSite(sid);
    if(!s) return '';
    const c=getClient(s.clientId), sup=getEmployee(s.supervisor);
    const sh=shiftsForSite(sid);
    return ovl(`
      <div class="mhd"><div>
        <h2 style="margin:0;font-size:19px">${esc(s.name)}</h2>
        <div class="muted" style="font-size:13px">${esc(c?.name||'')} · ${esc(s.billing)}</div>
      </div>
      <button class="btn sm" onclick="app.editSite('${sid}')">Edit</button>
      <button class="x" onclick="app.dismiss()">×</button></div>
      <div class="mbd">
        <dl class="kv">
          <dt>Address</dt><dd>${esc(s.address)}</dd>
          <dt>Supervisor</dt><dd>${esc(sup?.name||'—')}</dd>
          <dt>Billing</dt><dd>${esc(s.billing)}${siteUnit(s.billing)}</dd>
          <dt>Budget</dt><dd>${money(s.budget)}/mo</dd>
          <dt>Charge rate</dt><dd>$${s.chargeRate}${siteUnit(s.billing)}</dd>
          <dt>Days worked / week</dt><dd>${s.daysPerWeek||'—'}</dd>
          <dt>Public holiday work</dt><dd>${s.workPublicHolidays?'Yes':'No'}</dd>
          <dt>Contract start</dt><dd>${s.contractStart?`${esc(s.contractStart)} (${DAYS[parseDate(s.contractStart).getDay()].slice(0,3)})`:'—'}</dd>
        </dl>
        <div class="sec">Shifts (${sh.length})</div>
        ${sh.map(x=>`<div class="row">
          <div class="grow"><div class="t">${esc(x.name)}</div><div class="s">${dayNames(x)} · ${fmtT(x.startTime)}–${fmtT(x.endTime)}</div></div>
          <span class="badge ${x.status==='active'?'b-green':'b-slate'}">${x.status}</span>
        </div>`).join('')||'<div class="empty">No shifts yet.</div>'}
        <div style="margin-top:12px"><button class="btn primary" onclick="app.newShiftForSite('${sid}')">+ Add shift</button></div>
      </div>`);
  };
}

/* ── Employee detail modal ── */
function employeeDetailModal(eid){
  return ()=>{
    const e=getEmployee(eid);
    if(!e) return '';
    const myShifts=shiftsForEmp(eid);
    const docsSoon=e.docs?.filter(dc=>{if(!dc.expiry)return false;return new Date(dc.expiry)<=addDays(NOW,60);})||[];
    return ovl(`
      <div class="mhd">
        ${av(e.name,e.color)}
        <div><h2 style="margin:0;font-size:19px">${esc(e.name)}${e.preferred?` <span style="font-weight:400;color:var(--muted-c)">(${esc(e.preferred)})</span>`:''}</h2>
          <div class="muted" style="font-size:13px">${esc(e.empType||'Contractor')} · ${esc(e.entity||'Sole trader')} · ${abnAcnLabel(e.entity)} ${esc(e.abn||'—')}</div>
        </div>
        <button class="btn sm" onclick="app.editEmployee('${eid}')">Edit</button>
        <button class="x" onclick="app.dismiss()">×</button>
      </div>
      <div class="mbd">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          ${statusBadge(e)}
          <span class="badge b-slate">$${e.payRate}${e.payRateType==='job'?'/job':'/h'}${e.superEligible!==false?' · +12% super':''}</span>
        </div>
        <dl class="kv">
          <dt>Phone</dt><dd>${e.phone?`<a href="tel:${esc(e.phone)}">${esc(e.phone)}</a>`:'—'}</dd>
          <dt>Email</dt><dd>${e.email?`<a href="mailto:${esc(e.email)}">${esc(e.email)}</a>`:'—'}</dd>
          <dt>Address</dt><dd>${esc(e.address||'—')}</dd>
          <dt>Skills</dt><dd>${esc(e.skills||'—')}</dd>
          <dt>Since</dt><dd>${esc(e.since||'—')}</dd>
          ${e.passport?`<dt>Passport</dt><dd>${esc(e.passport)}${e.passportFile?` · <button class="btn sm" onclick="app.openPassport('${eid}')">Open scan</button>`:''}</dd>`:''}
        </dl>
        <div class="sec">Emergency contact</div>
        <dl class="kv">
          <dt>Name</dt><dd>${esc(e.ecName||'—')}</dd>
          <dt>Relationship</dt><dd>${esc(e.ecRel||'—')}</dd>
          <dt>Mobile</dt><dd>${e.ecPhone?`<a href="tel:${esc(e.ecPhone)}">${esc(e.ecPhone)}</a>`:'—'}</dd>
        </dl>
        <div class="sec">Compliance</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:4px">
          <span class="badge ${e.pli?'b-green':'b-red'}">Public liability ${e.pli?'✓':'✗'}</span>
          <span class="badge ${e.policeCheck?'b-green':'b-red'}">Police check ${e.policeCheck?'✓':'✗'}</span>
          <span class="badge ${e.whiteCard?'b-green':'b-red'}">White card ${e.whiteCard?'✓':'✗'}</span>
          <span class="badge ${e.wwcCheck?'b-green':'b-red'}">WWC check ${e.wwcCheck?'✓':'✗'}</span>
          <span class="badge ${e.workCover?'b-green':'b-red'}">Work cover ${e.workCover?'✓':'✗'}</span>
          <span class="badge ${e.labourHireLicence?'b-green':'b-red'}">Labour hire licence ${e.labourHireLicence?'✓':'✗'}</span>
          <span class="badge ${e.forkliftLicence?'b-green':'b-red'}">Forklift licence ${e.forkliftLicence?'✓':'✗'}</span>
        </div>
        ${e.notes?`<div class="note" style="margin-top:10px">📝 ${esc(e.notes)}</div>`:''}
        ${(e.attachments||[]).length?`
        <div class="sec">Attachments (${e.attachments.length})</div>
        ${e.attachments.map((f,i)=>`<div class="row"><span class="badge b-blue">📄</span><div class="grow"><div class="t">${esc(f.name)}</div></div><button class="btn sm" onclick="app.openAttachment('${eid}',${i})">Open</button></div>`).join('')}`:''}
        <div class="sec">Assigned shifts (${myShifts.length})</div>
        ${myShifts.map(sh=>{const site=getSite(sh.siteId);return `<div class="row">
          <div class="grow"><div class="t">${esc(sh.name)}</div><div class="s">${esc(site?.name||'')} · ${dayNames(sh)}</div></div>
          <span class="badge ${sh.status==='active'?'b-green':'b-slate'}">${sh.status}</span>
        </div>`;}).join('')||'<div class="empty">No shifts assigned.</div>'}
      </div>`);
  };
}

/* ── Create/Edit Client ── */
function clientFormModal(existingId){
  const c = existingId ? getClient(existingId) : null;
  const title = c ? 'Edit client' : 'New client';
  return ()=>ovl(`
    <div class="mhd"><div><h2 style="margin:0">${title}</h2></div><button class="x" onclick="app.dismiss()">×</button></div>
    <div class="mbd">
      <div class="form-grid single"><div class="field"><label>Company name *</label><input class="input" id="cf_name" value="${esc(c?.name||'')}"></div></div>
      <div class="form-grid single"><div class="field"><label>Legal name</label><input class="input" id="cf_legal" value="${esc(c?.legal||'')}"></div></div>
      <div class="form-grid single"><div class="field"><label>Address</label><textarea class="input" id="cf_address">${esc(c?.address||'')}</textarea></div></div>

      <div class="sec" style="margin-top:16px">Primary contact *</div>
      <div class="form-grid">
        <div class="field"><label>Full name *</label><input class="input" id="cf_c1name" placeholder="e.g. Jane Smith" value="${esc(c?.c1name||'')}"></div>
        <div class="field"><label>Mobile *</label><input class="input" type="tel" id="cf_c1phone" placeholder="e.g. 0412 345 678" value="${esc(c?.c1phone||c?.phone||'')}"></div>
      </div>
      <div class="form-grid single"><div class="field"><label>Email *</label><input class="input" type="email" id="cf_c1email" placeholder="e.g. jane@company.com" value="${esc(c?.c1email||c?.email||'')}"></div></div>

      <div class="sec" style="margin-top:16px">Secondary contact (optional)</div>
      <div class="form-grid">
        <div class="field"><label>Full name *</label><input class="input" id="cf_c2name" placeholder="e.g. John Lee" value="${esc(c?.c2name||'')}"></div>
        <div class="field"><label>Mobile *</label><input class="input" type="tel" id="cf_c2phone" placeholder="e.g. 0498 765 432" value="${esc(c?.c2phone||'')}"></div>
      </div>
      <div class="form-grid single"><div class="field"><label>Email *</label><input class="input" type="email" id="cf_c2email" placeholder="e.g. john@company.com" value="${esc(c?.c2email||'')}"></div></div>

      <div class="form-actions">
        <button class="btn" onclick="app.dismiss()">Cancel</button>
        <button class="btn primary" onclick="app.saveClient('${existingId||''}')">Save client</button>
      </div>
    </div>`);
}

/* ── Create/Edit Site ── */
function siteFormModal(existingId, prefillClientId){
  const s = existingId ? getSite(existingId) : null;
  const title = s ? 'Edit site' : 'New site';
  return ()=>ovl(`
    <div class="mhd"><div><h2 style="margin:0">${title}</h2></div><button class="x" onclick="app.dismiss()">×</button></div>
    <div class="mbd">
      <div class="form-grid">
        <div class="field"><label>Site name *</label><input class="input" id="sf_name" value="${esc(s?.name||'')}"></div>
        <div class="field"><label>Client *</label>
          <select class="input" id="sf_client">
            ${db.clients.map(c=>`<option value="${c.id}" ${(s?.clientId||prefillClientId)===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-grid single"><div class="field"><label>Address *</label><input class="input" id="sf_address" value="${esc(s?.address||'')}"></div></div>
      <div class="form-grid">
        <div class="field"><label>Billing type</label>
          <select class="input" id="sf_billing" onchange="app.updateSiteRateLabels()">
            <option ${s?.billing==='Fixed monthly'?'selected':''}>Fixed monthly</option>
            <option ${s?.billing==='Hourly'?'selected':''}>Hourly</option>
            <option ${s?.billing==='Daily'?'selected':''}>Daily</option>
          </select>
        </div>
        <div class="field"><label>Monthly budget ($)</label><input class="input" type="number" id="sf_budget" value="${s?.budget||''}"></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Charge rate ($<span id="sf_charge_unit">${siteUnit(s?.billing||'Fixed monthly')}</span>)</label><input class="input" type="number" id="sf_charge" value="${s?.chargeRate||''}"></div>
        <div class="field"><label>Default pay rate ($<span id="sf_pay_unit">${siteUnit(s?.billing||'Fixed monthly')}</span>)</label><input class="input" type="number" id="sf_pay" value="${s?.payRate||''}"></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Days worked / week</label><input class="input" type="number" min="1" max="7" id="sf_daysweek" placeholder="e.g. 5" value="${s?.daysPerWeek||''}"></div>
        <div class="field"><label>Work on public holidays?</label>
          <select class="input" id="sf_pubhol">
            <option value="no"  ${s?.workPublicHolidays===false||s?.workPublicHolidays===undefined?'selected':''}>No</option>
            <option value="yes" ${s?.workPublicHolidays===true?'selected':''}>Yes</option>
          </select>
        </div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Supervisor</label>
          <select class="input" id="sf_sup">
            <option value="">— none —</option>
            ${db.employees.map(e=>`<option value="${e.id}" ${s?.supervisor===e.id?'selected':''}>${esc(e.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Contract start</label><input class="input" type="date" id="sf_start" value="${s?.contractStart||''}"></div>
      </div>
      <div class="form-actions">
        <button class="btn" onclick="app.dismiss()">Cancel</button>
        <button class="btn primary" onclick="app.saveSite('${existingId||''}')">Save site</button>
      </div>
    </div>`, true);
}

/* ── Create/Edit Shift ── */
function shiftFormModal(existingId, prefillSiteId){
  const sh = existingId ? getShift(existingId) : null;
  const title = sh ? 'Edit shift' : 'New shift';
  const selDays = sh?.days || [1,2,3,4,5];
  const rateTypeOpts = (selId, current) => `
    <select class="input" id="${selId}" onchange="calcShiftProfit()">
      ${[['hourly','Hourly'],['daily','Daily'],['fixed','Fixed per visit'],['weekly','Weekly'],['monthly','Monthly']]
        .map(([v,l])=>`<option value="${v}" ${(current||'hourly')===v?'selected':''}>${l}</option>`).join('')}
    </select>`;
  const worker = sh?.assignedTo ? getEmployee(sh.assignedTo) : null;
  return ()=>ovl(`
    <div class="mhd"><div><h2 style="margin:0">${title}</h2></div><button class="x" onclick="app.dismiss()">×</button></div>
    <div class="mbd">
      <div class="form-grid">
        <div class="field"><label>Shift name *</label><input class="input" id="shf_name" value="${esc(sh?.name||'')}"></div>
        <div class="field"><label>Site *</label>
          ${db.sites.length ? `
          <select class="input" id="shf_site">
            ${db.sites.map(s=>`<option value="${s.id}" ${(sh?.siteId||prefillSiteId)===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}
          </select>` : `
          <select class="input" id="shf_site" disabled><option value="">No sites yet</option></select>
          <div style="font-size:12px;margin-top:4px;color:var(--red)">No sites exist yet — <a href="#" onclick="app.close();app.newSite();return false">add a site first</a>.</div>`}
        </div>
      </div>
      <div class="form-grid triple">
        <div class="field"><label>Start time</label><input class="input" type="time" id="shf_start" value="${sh?.startTime||'06:00'}" oninput="calcShiftProfit()"></div>
        <div class="field"><label>End time</label><input class="input" type="time" id="shf_end" value="${sh?.endTime||'09:00'}" oninput="calcShiftProfit()"></div>
        <div class="field"><label>Type</label>
          <select class="input" id="shf_type" onchange="app.toggleShiftType()">
            <option value="recurring" ${sh?.type!=='oneoff'?'selected':''}>Recurring</option>
            <option value="oneoff" ${sh?.type==='oneoff'?'selected':''}>One-off</option>
          </select>
        </div>
      </div>
      <div class="s muted" id="shf_hours_summary" style="margin:-8px 0 14px">Start–end hours shown here once times are set.</div>
      <div id="shf_days_row" style="display:${sh?.type==='oneoff'?'none':'block'}">
        <div class="field" style="margin-bottom:14px"><label>Days of week</label>
          <div class="day-picker">
            ${[1,2,3,4,5,6,0].map((d,i)=>`<button type="button" class="day-btn ${selDays.includes(d)?'on':''}" data-day="${d}">${DAY_LABELS[i].slice(0,1)}</button>`).join('')}
          </div>
        </div>
      </div>
      <div id="shf_date_row" style="display:${sh?.type==='oneoff'?'block':'none'}">
        <div class="field" style="margin-bottom:14px"><label>Job date *</label>
          <input class="input" type="date" id="shf_date" value="${sh?.date||toDateStr(NOW)}">
        </div>
      </div>
      <div id="shf_staff_row" style="display:${sh?.type==='oneoff'?'block':'none'}">
        <div class="form-grid">
          <div class="field"><label>Staff needed (headcount)</label><input class="input" type="number" min="1" oninput="calcShiftProfit()" id="shf_staffcount" value="${sh?.staffCount||1}"></div>
          <div class="field"><label>Staff category</label>
            <select class="input" id="shf_staffcategory">
              <option value="Internal" ${(sh?.staffCategory||'Internal')==='Internal'?'selected':''}>Internal</option>
              <option value="Subcontractor" ${sh?.staffCategory==='Subcontractor'?'selected':''}>Subcontractor</option>
            </select>
          </div>
        </div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Charge rate ($) *</label><input class="input" type="number" id="shf_charge" value="${sh?.chargeRate||''}" oninput="calcShiftProfit()"></div>
        <div class="field"><label>Charge rate type</label>${rateTypeOpts('shf_chargetype', sh?.chargeRateType)}</div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Pay rate ($) *</label><input class="input" type="number" id="shf_pay" value="${sh?.payRate||''}" oninput="calcShiftProfit()"></div>
        <div class="field"><label>Pay rate type</label>${rateTypeOpts('shf_paytype', sh?.payRateType)}</div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Assigned worker</label>
          <select class="input" id="shf_emp" onchange="app.updateShiftWorkerInfo()">
            <option value="">— unassigned —</option>
            ${db.employees.map(e=>`<option value="${e.id}" ${sh?.assignedTo===e.id?'selected':''}>${esc(e.name)}</option>`).join('')}
          </select>
          <div class="s muted" id="shf_worker_info" style="margin-top:4px">${worker?`${esc(worker.entity||'Sole trader')} · ${abnAcnLabel(worker.entity)} ${esc(worker.abn||'—')}`:''}</div>
        </div>
        <div class="field"><label>Status</label>
          <select class="input" id="shf_status">
            <option value="active" ${sh?.status!=='inactive'?'selected':''}>Active</option>
            <option value="inactive" ${sh?.status==='inactive'?'selected':''}>Inactive</option>
          </select>
        </div>
      </div>
      <div class="form-grid single"><div class="field"><label>Scope of work (one task per line)</label>
        <textarea class="input" id="shf_scope" style="min-height:90px">${esc((sh?.scope||[]).join('\n'))}</textarea>
      </div></div>
      <div class="profit-bar" id="profitBar">Fill in times and rates to see profit estimate.</div>
      <div class="form-actions">
        <button class="btn" onclick="app.dismiss()">Cancel</button>
        <button class="btn primary" onclick="app.saveShift('${existingId||''}')">Save shift</button>
      </div>
    </div>`, true);
}

function attachmentList(e){
  const list=e?.attachments||[];
  return list.length ? list.map((f,i)=>`<div style="display:flex;align-items:center;gap:8px;font-size:13px;margin-top:6px">
      <span style="color:var(--green)">✓</span><span style="flex:1;overflow-wrap:anywhere">${esc(f.name)}</span>
      <button type="button" class="btn sm" onclick="app.openAttachment('${e.id}',${i})">Open</button>
      <button type="button" class="btn sm danger" onclick="app.removeAttachment('${e.id}',${i})">Remove</button>
    </div>`).join('') : '<div class="muted" style="font-size:12px;margin-top:6px">No attachments yet.</div>';
}

/* ── Create/Edit Employee ── */
function employeeFormModal(existingId){
  const e = existingId ? getEmployee(existingId) : null;
  const title = e ? 'Edit subcontractor' : 'New subcontractor';
  const chk = (id, label, checked) =>
    `<label class="chk-row"><input type="checkbox" id="${id}" ${checked?'checked':''}><span>${label}</span></label>`;
  return ()=>ovl(`
    <div class="mhd"><div><h2 style="margin:0">${title}</h2></div><button class="x" onclick="app.dismiss()">×</button></div>
    <div class="mbd">

      <div class="sec" style="margin-top:0">Personal details</div>
      <div class="form-grid">
        <div class="field"><label>Full name *</label><input class="input" id="ef_name" value="${esc(e?.name||'')}"></div>
        <div class="field"><label>Preferred name</label><input class="input" id="ef_preferred" placeholder="e.g. nickname" value="${esc(e?.preferred||'')}"></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Phone</label><input class="input" type="tel" id="ef_phone" value="${esc(e?.phone||'')}"></div>
        <div class="field"><label>Email</label><input class="input" type="email" id="ef_email" value="${esc(e?.email||'')}"></div>
      </div>
      <div class="form-grid single"><div class="field"><label>Address</label><input class="input" id="ef_address" placeholder="e.g. 10 Example St, Dandenong VIC 3175" value="${esc(e?.address||'')}"></div></div>
      <div class="form-grid">
        <div class="field"><label>Employee type *</label>
          <select class="input" id="ef_emptype">
            ${['Full time','Part time','Casual','Contractor'].map(t=>`<option ${(e?.empType||'Casual')===t?'selected':''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Position</label><input class="input" id="ef_position" placeholder="e.g. Cleaner, Supervisor" value="${esc(e?.position||'')}"></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Pay rate ${e?.payRateType==='job'?'($/job)':'($/h)'} *</label><input class="input" type="number" id="ef_pay" value="${e?.payRate||''}"></div>
        <div class="field"><label>Pay rate type</label>
          <select class="input" id="ef_payratetype">
            <option value="hourly" ${(e?.payRateType||'hourly')==='hourly'?'selected':''}>Hourly</option>
            <option value="job" ${e?.payRateType==='job'?'selected':''}>Job-based (fixed per job)</option>
          </select>
        </div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Super eligible</label>
          <select class="input" id="ef_supereligible">
            <option value="yes" ${(e?.superEligible!==false)?'selected':''}>Yes — 12% super on top</option>
            <option value="no" ${e?.superEligible===false?'selected':''}>No — pay rate only</option>
          </select>
        </div>
        <div class="field"><label>Entity type</label>
          <select class="input" id="ef_entity" onchange="app.onEntityChange()">
            <option value="Sole trader" ${(e?.entity||'Sole trader')==='Sole trader'?'selected':''}>Sole trader (ABN)</option>
            <option value="Company" ${e?.entity==='Company'?'selected':''}>Company (ACN)</option>
            <option value="Partnership" ${e?.entity==='Partnership'?'selected':''}>Partnership (ABN)</option>
          </select>
        </div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label id="ef_abn_label">${abnAcnLabel(e?.entity||'Sole trader')}</label>
          <input class="input" id="ef_abn" placeholder="${isCompanyEntity(e?.entity)?'e.g. 123 456 789':'e.g. 12 345 678 901'}" value="${esc(e?.abn||'')}" oninput="app.fmtAbnAcn(this)" maxlength="${isCompanyEntity(e?.entity)?11:14}">
          <div id="ef_abn_status" style="font-size:12px;margin-top:4px;color:var(--muted-c)">${abnAcnStatusHtml(e?.entity||'Sole trader', e?.abn||'')}</div>
        </div>
        <div class="field"><label>Started</label><input class="input" type="month" id="ef_since" value="${esc(e?.since||'')}"></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Skills / site types</label>
          <select class="input" id="ef_skills">
            <option value="">Select skill type</option>
            ${['Cleaner','Supervisor','Leading Hand','Forklift Driver'].map(s=>`<option value="${s}" ${e?.skills===s?'selected':''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Status</label>
          <select class="input" id="ef_status">
            <option value="active" ${e?.status==='active'||!e?'selected':''}>Active</option>
            <option value="sick" ${e?.status==='sick'?'selected':''}>Sick leave</option>
            <option value="inactive" ${e?.status==='inactive'?'selected':''}>Inactive</option>
          </select>
        </div>
      </div>

      <div class="sec">Passport</div>
      <div class="form-grid single">
        <div class="field"><label>Passport number</label><input class="input" id="ef_passport" placeholder="e.g. PA1234567" value="${esc(e?.passport||'')}"></div>
      </div>
      <div class="field" style="margin-bottom:14px">
        <label>Passport document</label>
        <label class="uploader" style="margin-top:4px">
          ${e?.passportFile?`<span style="color:var(--green)">✓ ${esc(e.passportFile)}</span> · replace`:'＋ Upload passport scan'}
          <input type="file" accept="image/*,.pdf" onchange="app.uploadPassport(event,'${existingId||''}')">
        </label>
      </div>

      <div class="sec">Emergency contact</div>
      <div class="form-grid">
        <div class="field"><label>Contact name</label><input class="input" id="ef_ecname" placeholder="e.g. Sarah Smith" value="${esc(e?.ecName||'')}"></div>
        <div class="field"><label>Relationship</label><input class="input" id="ef_ecrel" placeholder="e.g. Spouse, Parent" value="${esc(e?.ecRel||'')}"></div>
      </div>
      <div class="form-grid single">
        <div class="field"><label>Emergency mobile</label><input class="input" type="tel" id="ef_ecphone" placeholder="e.g. 0412 345 678" value="${esc(e?.ecPhone||'')}"></div>
      </div>

      <div class="sec">Compliance checks</div>
      <div style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:6px;min-width:220px"><input type="checkbox" id="ef_pli" ${e?.pli?'checked':''}> Public liability insurance</label>
          <input class="input" id="ef_pli_ref" placeholder="Policy / reference number" value="${esc(e?.pliRef||'')}" style="flex:1;min-width:160px">
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:6px;min-width:220px"><input type="checkbox" id="ef_police" ${e?.policeCheck?'checked':''}> Police check</label>
          <input class="input" id="ef_police_ref" placeholder="Reference number" value="${esc(e?.policeRef||'')}" style="flex:1;min-width:160px">
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:6px;min-width:220px"><input type="checkbox" id="ef_wcard" ${e?.whiteCard?'checked':''}> White card</label>
          <input class="input" id="ef_wcard_ref" placeholder="Card / licence number" value="${esc(e?.whiteCardRef||'')}" style="flex:1;min-width:160px">
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:6px;min-width:220px"><input type="checkbox" id="ef_wwc" ${e?.wwcCheck?'checked':''}> Working With Children (WWC) check</label>
          <input class="input" id="ef_wwc_ref" placeholder="WWC number" value="${esc(e?.wwcRef||'')}" style="flex:1;min-width:160px">
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:6px;min-width:220px"><input type="checkbox" id="ef_workcover" ${e?.workCover?'checked':''}> Work cover</label>
          <input class="input" id="ef_workcover_ref" placeholder="Policy / reference number" value="${esc(e?.workCoverRef||'')}" style="flex:1;min-width:160px">
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:6px;min-width:220px"><input type="checkbox" id="ef_lhl" ${e?.labourHireLicence?'checked':''}> Labour hire licence</label>
          <input class="input" id="ef_lhl_ref" placeholder="Licence number" value="${esc(e?.labourHireLicenceRef||'')}" style="flex:1;min-width:160px">
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:6px;min-width:220px"><input type="checkbox" id="ef_forklift" ${e?.forkliftLicence?'checked':''}> Forklift licence</label>
          <input class="input" id="ef_forklift_ref" placeholder="Licence number" value="${esc(e?.forkliftLicenceRef||'')}" style="flex:1;min-width:160px">
        </div>
      </div>

      <div class="sec">Other attachments</div>
      <div class="field" style="margin-bottom:14px">
        <label>Upload documents (certifications, ID, etc.)</label>
        <label class="uploader" style="margin-top:4px">
          ＋ Add attachment(s)
          <input type="file" multiple accept="image/*,.pdf,.doc,.docx" onchange="app.uploadAttachments(event,'${existingId||''}')">
        </label>
        <div id="ef_attachments">${attachmentList(e)}</div>
      </div>

      <div class="sec">Account Details</div>
      <div class="form-grid">
        <div class="field"><label>Bank name</label><input class="input" id="ef_bankname" placeholder="e.g. Commonwealth Bank" value="${esc(e?.bankName||'')}"></div>
        <div class="field"><label>Name on account</label><input class="input" id="ef_bankacctname" placeholder="Full name as on account" value="${esc(e?.bankAcctName||'')}"></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>BSB</label><input class="input" id="ef_bsb" placeholder="e.g. 062-000" maxlength="7" value="${esc(e?.bsb||'')}"></div>
        <div class="field"><label>Account number</label><input class="input" id="ef_acctno" placeholder="e.g. 12345678" value="${esc(e?.acctNo||'')}"></div>
      </div>

      <div class="sec">Special notes</div>
      <div class="form-grid single">
        <div class="field"><textarea class="input" id="ef_notes" placeholder="Any additional notes…" style="min-height:80px">${esc(e?.notes||'')}</textarea></div>
      </div>

      <div class="form-actions">
        <button class="btn" onclick="app.dismiss()">Cancel</button>
        <button class="btn primary" onclick="app.saveEmployee('${existingId||''}')">Save</button>
      </div>
    </div>`, true);
}

// ─── 10. APP ACTIONS ─────────────────────────────────────────────────────────

function calcShiftProfit(){
  const t1=el('shf_start')?.value, t2=el('shf_end')?.value;
  const cr=parseFloat(el('shf_charge')?.value)||0, pr=parseFloat(el('shf_pay')?.value)||0;
  const crType=el('shf_chargetype')?.value||'hourly', prType=el('shf_paytype')?.value||'hourly';
  const hoursEl=el('shf_hours_summary');
  const hrs = (t1&&t2) ? timeDiffHrs(t1,t2) : 0;
  if(hoursEl) hoursEl.textContent = (t1&&t2) ? `Start ${fmtT(t1)} – End ${fmtT(t2)} · ${fmtHrs(hrs)}h per shift` : 'Start–end hours shown here once times are set.';
  const bar=el('profitBar'); if(!bar) return;
  if(!t1||!t2||!cr) { bar.textContent='Fill in times and rates to see profit estimate.'; return; }
  const type=el('shf_type')?.value||'recurring', days=document.querySelectorAll('.day-btn.on').length;
  const x=estimateShift({type, hours:hrs, days, staff:parseInt(el('shf_staffcount')?.value)||1, chargeType:crType, charge:cr, payType:prType, pay:pr});
  bar.textContent=`${type==='oneoff'?'This job':'Weekly'}: ${fmtHrs(x.hours)}h · Revenue ${money(x.revenue)} · Cost ${money(x.wages)} + ${money(x.superAmt)} super · Profit ${money(x.profit)}`;
}

function toast(msg, bad){
  const t=document.createElement('div');
  t.textContent=msg;
  t.setAttribute('role',bad?'alert':'status');
  t.style.cssText='position:fixed;bottom:22px;right:22px;max-width:calc(100vw - 44px);background:'+(bad?'#b91c1c':'var(--brand)')+';color:#fff;padding:11px 18px;border-radius:8px;font-size:14px;font-weight:500;z-index:999;box-shadow:0 4px 14px rgba(0,0,0,.2)';
  document.body.appendChild(t);
  setTimeout(()=>t.remove(),bad?6000:2400);
}

const app = {
  async login(){
    const errEl=el('loginErr'), btn=el('loginBtn');
    const show=m=>{ errEl.textContent=m; errEl.style.display=m?'block':'none'; };
    show(''); btn.disabled=true; btn.textContent='Signing in…';
    try{
      const {error}=await _sb.auth.signInWithPassword({email:el('loginUser').value.trim(), password:el('loginPass').value});
      if(error) throw /invalid login/i.test(error.message) ? new Error('Incorrect email or password.') : new Error(errorText(error).replace(' Your change was not saved.',''));
      el('loginPass').value='';
      await openSession();
    }catch(e){ show(e.message); }
    btn.disabled=false; btn.textContent='Sign in';
  },
  async forgotPassword(){
    const email=el('loginUser').value.trim(), show=m=>{ el('loginErr').textContent=m; el('loginErr').style.display='block'; };
    if(!email || badEmail(email)){ show('Type your email above, then choose "Forgot password?" again.'); el('loginUser').focus(); return; }
    const {error}=await _sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
    if(error) console.error('password reset',error);
    show('If this email has an account, a reset link is on its way. If nothing arrives, ask your manager.');
  },
  changePassword(fromEmail=false){ S.modal=()=>passwordModal(fromEmail); render(); },
  async savePassword(fromEmail){
    const now=el('pw_now')?.value, next=el('pw_new').value;
    if(app.invalid([['pw_now',!fromEmail && !now,'Enter your current password.'],['pw_new',next.length<10,'Use at least 10 characters.'],
      ['pw_new',next===now,'Choose a password that is different from the current one.'],['pw_again',next!==el('pw_again').value,'The two new passwords do not match.']])) return;
    const ok=await attempt(async()=>{
      if(!fromEmail){
        const {data:{user}}=await _sb.auth.getUser(), {error}=await _sb.auth.signInWithPassword({email:user.email, password:now});
        if(error) throw /invalid login/i.test(error.message) ? new Error('The current password is not right.') : error;
      }
      const {error}=await _sb.auth.updateUser({password:next});
      if(error) throw error;
      await _sb.auth.signOut({scope:'others'}); // other devices must sign in again
    },'Password changed. Other devices were signed out.');
    if(ok) app.close();
  },
  async logout(){
    await _sb.auth.signOut({scope:'local'});
    closeSession();
  },

  toggleMenu(open=!el('appShell').classList.contains('menu-open')){
    el('appShell').classList.toggle('menu-open',open);
    el('menuBtn').setAttribute('aria-expanded',open);
  },
  go(v){ S.view=v; app.toggleMenu(false); render(); el('appMain').scrollTop=0; },
  close(){ S.modal=null; render(); },
  // closing by hand: do not lose a half-filled form without asking
  dismiss(){ if(!formEdited || confirm('Close without saving your changes?')) app.close(); },
  setRole(r){
    if(auth?.role!=='manager') return;
    app.toggleMenu(false);
    S.role=r;
    if(r==='field'){ S.view='field'; }
    else if(r==='supervisor'){ S.view='calendar'; }
    else { S.view='dashboard'; }
    render();
  },
  setFieldEmp(id){ S.fieldEmp=id; app.toggleMenu(false); render(); },
  setCalView(v){ S.calView=v; render(); },
  setCalClient(v){ S.calClient=v; render(); },
  setAdhocView(v){ S.adhocView=v; render(); },
  updateSiteRateLabels(){
    const b=el('sf_billing')?.value;
    const unit = siteUnit(b);
    if(el('sf_charge_unit')) el('sf_charge_unit').textContent=unit;
    if(el('sf_pay_unit'))    el('sf_pay_unit').textContent=unit;
  },
  toggleShiftType(){
    const isOneOff = el('shf_type')?.value==='oneoff';
    const dr=el('shf_days_row'), dtr=el('shf_date_row'), sr=el('shf_staff_row');
    if(dr)  dr.style.display  = isOneOff ? 'none'  : 'block';
    if(dtr) dtr.style.display = isOneOff ? 'block' : 'none';
    if(sr)  sr.style.display  = isOneOff ? 'block' : 'none';
    calcShiftProfit();
  },
  updateShiftWorkerInfo(){
    const info=el('shf_worker_info'); if(!info) return;
    const emp=getEmployee(el('shf_emp')?.value);
    info.textContent = emp ? `${emp.entity||'Sole trader'} · ${abnAcnLabel(emp.entity)} ${emp.abn||'—'}` : '';
  },
  calNav(d){ S.calMonth=new Date(S.calMonth.getFullYear(), S.calMonth.getMonth()+d, 1); render(); },
  calToday(){ S.calMonth=new Date(NOW.getFullYear(),NOW.getMonth(),1); render(); },
  payNav(d){ S.payMonth=new Date(S.payMonth.getFullYear(), S.payMonth.getMonth()+d, 1); render(); },
  // Prints one client's month on its own, with nothing about other clients
  printClient(id){
    const c=getClient(id), {lines,revenue}=planForClient(id,S.invMonth), gst=cents(revenue*GST);
    el('printRoot').innerHTML=`<h1>${esc(c.name)}</h1><p>${esc(c.legal||'')}<br>${esc(c.address||'')}</p>
      <p><b>CleanCops · Planned cleaning for ${monthName(S.invMonth)}</b></p>
      <table><thead><tr><th>Site</th><th>Service</th><th>Visits</th><th>Hours</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>${lines.map(l=>`<tr><td>${esc(l.site?.name||'')}</td><td>${esc(l.shift.name)}</td><td class="num">${l.visits}</td><td class="num">${fmtHrs(l.hours)}</td><td class="num">$${l.shift.chargeRate}${rateUnitLabel(l.shift.chargeRateType)}</td><td class="num">${money(l.revenue)}</td></tr>`).join('')||'<tr><td colspan="6">No planned work this month.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="5" class="num">Subtotal</td><td class="num">${money(revenue)}</td></tr><tr><td colspan="5" class="num">GST 10%</td><td class="num">${money(gst)}</td></tr><tr><td colspan="5" class="num"><b>Total</b></td><td class="num"><b>${money(revenue+gst)}</b></td></tr></tfoot></table>
      <p>Estimate from the schedule. This is not a tax invoice.</p>`;
    document.body.classList.add('print-one');
    // phones return from print() before the page is copied, so tidy up only when printing has ended
    window.addEventListener('afterprint',()=>{ document.body.classList.remove('print-one'); el('printRoot').innerHTML=''; },{once:true});
    window.print();
  },
  invNav(d){ S.invMonth=new Date(S.invMonth.getFullYear(), S.invMonth.getMonth()+d, 1); render(); },
  setInvView(v){ S.invView=v; render(); },

  downloadEmpInvoice(empId, monthStr){ openFile(db.empinvoices.find(i=>i.empId===empId && i.month===monthStr)?.invoicePath); },
  openReceipt(jobId, i){ openFile(getJob(jobId)?.receipts?.[i]?.path); },
  openAttachment(empId, i){ openFile(getEmployee(empId)?.attachments?.[i]?.path); },
  openPassport(empId){ openFile(getEmployee(empId)?.passportPath); },

  openEmpInvoice(empId, yr, mo){ empInvoiceModal(empId, parseInt(yr), parseInt(mo)); },

  async saveInvAmount(empId, monthStr){
    const val = el('inv_amt_'+empId)?.value || '';
    const patch = {invoiceAmount:val};
    if(val && invStatusOf(empId,monthStr)==='pending') patch.status='submitted';
    if(await attempt(()=>saveEmpInvoice(empId,monthStr,patch),'Amount saved.')) render();
  },

  async saveCashAdvance(empId, monthStr){
    const patch = {cashAdvance:el('inv_adv_amt_'+empId)?.value||'', cashAdvanceDate:el('inv_adv_date_'+empId)?.value||''};
    if(await attempt(()=>saveEmpInvoice(empId,monthStr,patch),'Cash advance saved.')) render();
  },

  async saveInvPayDate(empId, monthStr){
    const patch = {payDate:el('inv_paydate_'+empId)?.value||''};
    if(await attempt(()=>saveEmpInvoice(empId,monthStr,patch),'Invoice pay date saved.')) render();
  },

  async uploadEmpInvoice(event, empId, monthStr){
    const file = event.target.files[0]; if(!file) return;
    app._uploadEmpInvoiceFile(file, empId, monthStr);
  },

  dropEmpInvoice(event, empId, monthStr){
    event.preventDefault();
    event.currentTarget.classList.remove('over');
    const file = event.dataTransfer?.files?.[0]; if(!file) return;
    app._uploadEmpInvoiceFile(file, empId, monthStr);
  },

  async _uploadEmpInvoiceFile(file, empId, monthStr){
    toast('Uploading invoice...');
    const old = db.empinvoices.find(i=>i.empId===empId && i.month===monthStr)?.invoicePath;
    const ok = await attempt(async()=>{
      const patch = {invoicePath:await sbUpload(`invoices/${empId}/${monthStr}`,file), invoiceFile:file.name, uploadedAt:new Date().toISOString()};
      if(invStatusOf(empId,monthStr)==='pending') patch.status='submitted';
      await saveEmpInvoice(empId,monthStr,patch);
      await deleteFiles([old]);
    },'Invoice uploaded: '+file.name);
    if(ok) render();
  },

  async setInvStatus(empId, monthStr, status){
    const [y,m]=monthStr.split('-').map(Number), c=payrollCalc(getEmployee(empId),y,m-1), was=c.inv.status||'pending';
    if(status===was && (status!=='approved' || c.locked)) return;
    const patch = {status};
    if(status==='approved' && !c.locked){
      if(c.flags.length && !confirm(`${c.flags.length} job(s) have hours to check. Approve them as shown?`)) return;
      const {inv,locked,later,monthStr:_,...figures}=c;
      patch.snapshot = {...figures, approvedAt:new Date().toISOString(), approvedBy:auth.name};
    }
    if(status==='paid'){
      if(!c.locked){ toast('Approve the month first.', true); return; }
      if(!c.inv.payDate) patch.payDate = toDateStr(NOW);
    }
    if(LOCKED.includes(was) && !LOCKED.includes(status)){
      if(!confirm('Reopen this month? The stored figures will be replaced by new calculations.')) return;
      patch.snapshot = null;
    }
    if(await attempt(()=>saveEmpInvoice(empId,monthStr,patch),'Status saved.')) render();
  },
  week(d){ S.weekOff+=d; render(); },
  moreJobs(){ S.jobsShown+=50; render(); },
  filter(k,v){ S.filters[k]=v; S.jobsShown=50; render(); },
  filterQ(v){
    S.filters.q=v;
    // re-render only the jobs list, preserving search input focus
    const root=document.getElementById('root');
    if(root && S.view==='jobs'){
      const focused=document.activeElement?.id;
      const pos=document.activeElement?.selectionStart;
      render();
      const el2=document.getElementById(focused);
      if(el2){ el2.focus(); try{ el2.setSelectionRange(pos,pos); }catch{} }
    }
  },

  // ABN/ACN helpers — format + validate live as the user types, no button needed
  fmtAbnAcn(input){
    const entity=el('ef_entity')?.value||'Sole trader';
    input.value=fmtAbnAcnValue(input.value.replace(/\D/g,''), entity);
    app.refreshAbnStatus();
  },
  refreshAbnStatus(){
    const entity=el('ef_entity')?.value||'Sole trader';
    const status=el('ef_abn_status');
    if(status) status.innerHTML=abnAcnStatusHtml(entity, el('ef_abn')?.value||'');
  },
  onEntityChange(){
    const entity=el('ef_entity')?.value||'Sole trader';
    const label=el('ef_abn_label'); if(label) label.textContent=abnAcnLabel(entity);
    const input=el('ef_abn');
    if(input){
      input.value=fmtAbnAcnValue(input.value.replace(/\D/g,''), entity);
      input.placeholder=isCompanyEntity(entity)?'e.g. 123 456 789':'e.g. 12 345 678 901';
      input.maxLength=isCompanyEntity(entity)?11:14;
    }
    app.refreshAbnStatus();
  },

  openDay(y,m,d,view){ S.modal=dayModal(y,m,d,view); render(); },

  openEvent(shiftId, ds){
    const j = getOrDraftJob(shiftId, ds);
    S.modal = jobModalFor(j.id);
    render();
  },

  openJob(id){ S.modal=jobModalFor(id); render(); },

  openClient(id){ S.modal=clientDetailModal(id); render(); },
  openSite(id){ S.modal=siteDetailModal(id); render(); },
  openEmployee(id){ S.modal=employeeDetailModal(id); render(); },

  // ── Form checks: shows the first problem and moves to that field ──
  invalid(checks){
    const bad=checks.find(([,failed])=>failed);
    if(!bad) return false;
    toast(bad[2], true); el(bad[0])?.focus();
    return true;
  },
  // ── Client CRUD ──
  newClient(){ S.modal=clientFormModal(null); render(); },
  editClient(id){ S.modal=clientFormModal(id); render(); },
  async saveClient(id){
    const name=el('cf_name')?.value.trim();
    const c1name=el('cf_c1name')?.value.trim();
    const c1phone=el('cf_c1phone')?.value.trim();
    const c1email=el('cf_c1email')?.value.trim();
    const c2name=el('cf_c2name')?.value.trim();
    const c2phone=el('cf_c2phone')?.value.trim();
    const c2email=el('cf_c2email')?.value.trim();
    if(!name)    { toast('Company name is required.'); return; }
    if(!c1name)  { toast('Primary contact name is required.'); return; }
    if(!c1phone) { toast('Primary contact mobile is required.'); return; }
    if(!c1email) { toast('Primary contact email is required.'); return; }
    if(app.invalid([['cf_c1email',badEmail(c1email),'The primary email is not valid.'],['cf_c2email',badEmail(c2email),'The secondary email is not valid.']])) return;
    // secondary contact is optional
    const data={
      name, legal:el('cf_legal')?.value.trim()||'',
      address:el('cf_address')?.value.trim()||'',
      c1name, c1phone, c1email,
      c2name, c2phone, c2email,
      contact:c1name, phone:c1phone, email:c1email,
    };
    if(!await attempt(()=>id ? Store.update('clients',id,data) : Store.add('clients',{...data, id:uid(), since:toDateStr(new Date()).slice(0,7)}), id?'Client updated.':'Client created!')) return;
    S.modal=null; render();
  },

  // ── Site CRUD ──
  newSite(){ S.modal=siteFormModal(null,null); render(); },
  newSiteForClient(cid){ S.modal=siteFormModal(null,cid); render(); },
  editSite(id){ S.modal=siteFormModal(id,null); render(); },
  async saveSite(id){
    const name=el('sf_name')?.value.trim();
    if(!name){ toast('Site name is required.'); return; }
    if(!el('sf_client')?.value){ toast('Add a client before creating a site.'); return; }
    if(app.invalid([['sf_address',!el('sf_address')?.value.trim(),'Site address is required.'],
      ...['sf_budget','sf_charge','sf_pay'].map(k=>[k,Number(el(k)?.value)<0,'Amounts cannot be negative.']),
      ['sf_daysweek',!!el('sf_daysweek')?.value && !(el('sf_daysweek').value>=1 && el('sf_daysweek').value<=7),'Days per week must be 1 to 7.']])) return;
    const data={
      name, clientId:el('sf_client')?.value||'',
      address:el('sf_address')?.value.trim()||'',
      billing:el('sf_billing')?.value||'Fixed monthly',
      budget:parseFloat(el('sf_budget')?.value)||0,
      chargeRate:parseFloat(el('sf_charge')?.value)||0,
      payRate:parseFloat(el('sf_pay')?.value)||0,
      daysPerWeek:parseInt(el('sf_daysweek')?.value)||null,
      workPublicHolidays: el('sf_pubhol')?.value==='yes',
      supervisor:el('sf_sup')?.value||'',
      contractStart:el('sf_start')?.value||'',
    };
    if(!await attempt(()=>id ? Store.update('sites',id,data) : Store.add('sites',{...data, id:uid(), hue:Math.floor(Math.random()*360)}), id?'Site updated.':'Site created!')) return;
    S.modal=null; render();
  },

  // ── Shift CRUD ──
  newShift(){ S.modal=shiftFormModal(null,null); render(); },
  newShiftForSite(sid){ S.modal=shiftFormModal(null,sid); render(); },
  editShift(id){ S.modal=shiftFormModal(id,null); render(); },
  async saveShift(id){
    const name=el('shf_name')?.value.trim();
    if(!name){ toast('Shift name is required.'); return; }
    const siteId=el('shf_site')?.value||'';
    if(!siteId){ toast('Add a site before creating a shift.'); return; }
    const days=[...document.querySelectorAll('.day-btn.on')].map(b=>parseInt(b.dataset.day));
    const scopeRaw=el('shf_scope')?.value||'';
    const scope=scopeRaw.split('\n').map(s=>s.trim()).filter(Boolean);
    const type=el('shf_type')?.value||'recurring';
    if(type==='recurring' && !days.length){ toast('Choose at least one day of the week.'); return; }
    if(app.invalid([['shf_charge',badRate('shf_charge'),'Enter a charge rate of 0 or more.'],['shf_pay',badRate('shf_pay'),'Enter a pay rate of 0 or more.']])) return;
    if(el('shf_start')?.value===el('shf_end')?.value){ toast('Start and end time cannot be the same.'); return; }
    const data={
      name, siteId,
      type,
      days: type==='oneoff' ? [] : days,
      date: type==='oneoff' ? (el('shf_date')?.value||toDateStr(NOW)) : null,
      startTime:el('shf_start')?.value||'06:00',
      endTime:el('shf_end')?.value||'09:00',
      chargeRate:parseFloat(el('shf_charge')?.value)||0,
      chargeRateType:el('shf_chargetype')?.value||'hourly',
      payRate:parseFloat(el('shf_pay')?.value)||0,
      payRateType:el('shf_paytype')?.value||'hourly',
      staffCount: type==='oneoff' ? (parseInt(el('shf_staffcount')?.value)||1) : null,
      staffCategory: type==='oneoff' ? (el('shf_staffcategory')?.value||'Internal') : null,
      assignedTo:el('shf_emp')?.value||'',
      status:el('shf_status')?.value||'active',
      scope,
    };
    if(!await attempt(()=>id ? Store.update('shifts',id,data) : Store.add('shifts',{...data, id:uid()}), id?'Shift updated.':'Shift created!')) return;
    S.modal=null; render();
  },

  // ── Employee CRUD ──
  newEmployee(){ S.modal=employeeFormModal(null); render(); },
  editEmployee(id){ S.modal=employeeFormModal(id); render(); },
  async saveEmployee(id){
    const name=el('ef_name')?.value.trim();
    if(!name){ toast('Full name is required.'); return; }
    const abn=(el('ef_abn')?.value||'').replace(/\D/g,''), entity=el('ef_entity')?.value||'Sole trader';
    if(app.invalid([['ef_email',badEmail(el('ef_email')?.value.trim()),'The email is not valid.'],['ef_pay',badRate('ef_pay'),'Enter a pay rate of 0 or more.'],
      ['ef_abn',!!abn && !validateAbnAcn(entity,abn),`The ${abnAcnLabel(entity)} is not valid. Correct it or leave it empty.`]])) return;
    const data={
      name,
      preferred:el('ef_preferred')?.value.trim()||'',
      phone:el('ef_phone')?.value.trim()||'',
      email:el('ef_email')?.value.trim()||'',
      address:el('ef_address')?.value.trim()||'',
      empType:el('ef_emptype')?.value||'Casual',
      position:el('ef_position')?.value.trim()||'',
      entity:el('ef_entity')?.value||'Sole trader',
      abn:el('ef_abn')?.value.trim()||'',
      abnVerified: validateAbnAcn(el('ef_entity')?.value||'Sole trader', (el('ef_abn')?.value||'').replace(/\D/g,'')),
      payRate:parseFloat(el('ef_pay')?.value)||0,
      payRateType:el('ef_payratetype')?.value||'hourly',
      superEligible: el('ef_supereligible')?.value !== 'no',
      skills:el('ef_skills')?.value||'',
      status:el('ef_status')?.value||'active',
      since:el('ef_since')?.value.trim()||'',
      passport:el('ef_passport')?.value.trim()||'',
      ecName:el('ef_ecname')?.value.trim()||'',
      ecRel:el('ef_ecrel')?.value.trim()||'',
      ecPhone:el('ef_ecphone')?.value.trim()||'',
      pli:el('ef_pli')?.checked||false,       pliRef:el('ef_pli_ref')?.value.trim()||'',
      policeCheck:el('ef_police')?.checked||false, policeRef:el('ef_police_ref')?.value.trim()||'',
      whiteCard:el('ef_wcard')?.checked||false,    whiteCardRef:el('ef_wcard_ref')?.value.trim()||'',
      wwcCheck:el('ef_wwc')?.checked||false,       wwcRef:el('ef_wwc_ref')?.value.trim()||'',
      workCover:el('ef_workcover')?.checked||false, workCoverRef:el('ef_workcover_ref')?.value.trim()||'',
      labourHireLicence:el('ef_lhl')?.checked||false, labourHireLicenceRef:el('ef_lhl_ref')?.value.trim()||'',
      forkliftLicence:el('ef_forklift')?.checked||false, forkliftLicenceRef:el('ef_forklift_ref')?.value.trim()||'',
      bankName:el('ef_bankname')?.value.trim()||'',
      bankAcctName:el('ef_bankacctname')?.value.trim()||'',
      bsb:el('ef_bsb')?.value.trim()||'',
      acctNo:el('ef_acctno')?.value.trim()||'',
      notes:el('ef_notes')?.value.trim()||'',
    };
    if(!await attempt(()=>id ? Store.update('employees',id,data) : Store.add('employees',{...data, id:uid(), color:colorFor(name)}), id?'Subcontractor updated.':'Subcontractor created!')) return;
    S.modal=null; render();
  },
  async uploadPassport(event, empId){
    const file=event.target.files[0]; if(!file) return;
    if(!empId){ toast('Save the employee first.'); return; }
    toast('Uploading passport...');
    await attempt(async()=>{
      const old=getEmployee(empId)?.passportPath;
      await Store.update('employees',empId,{passportPath:await sbUpload(`employees/${empId}/passport`,file), passportFile:file.name});
      await deleteFiles([old]);
    },'Passport uploaded.');
  },
  async uploadAttachments(event, empId){
    if(!empId){ toast('Save the subcontractor first, then add attachments.'); return; }
    const files=[...event.target.files]; if(!files.length) return;
    toast(`Uploading ${files.length} file(s)...`);
    await attempt(async()=>{
      const added=await Promise.all(files.map(async f=>({name:f.name, path:await sbUpload(`employees/${empId}/attachments`,f)})));
      return Store.update('employees',empId,{attachments:[...(getEmployee(empId)?.attachments||[]),...added]});
    },`${files.length} attachment(s) uploaded.`);
    app.redrawAttachments(empId);
  },
  async removeAttachment(empId, idx){
    const all=getEmployee(empId)?.attachments||[];
    if(!all[idx] || !confirm(`Remove ${all[idx].name}? The file will be deleted.`)) return;
    await attempt(async()=>{
      await Store.update('employees',empId,{attachments:all.filter((_,i)=>i!==idx)});
      await deleteFiles([all[idx].path]);
    },'Attachment removed.');
    app.redrawAttachments(empId);
  },
  // only the list changes, so the rest of the form keeps what was typed
  redrawAttachments(empId){ if(el('ef_attachments')) el('ef_attachments').innerHTML=attachmentList(getEmployee(empId)); },

  // ── Delete ──
  async deleteItem(key, id){
    if(!confirm('Delete this item? This cannot be undone.')) return;
    const e=key==='employees'?getEmployee(id):null, files=e?[e.passportPath,...(e.attachments||[]).map(f=>f.path)]:[];
    if(await attempt(async()=>{ await Store.remove(key,id); await deleteFiles(files); },'Deleted.')) render();
  },

  // ── Job actions ──
  async changeJob(id, patch, msg){
    await attempt(()=>Store.saveJob(id,patch), msg);
    app.redrawJob(id); // after a refused change this puts the stored values back
  },
  redrawJob(id){
    if(S.modal?.jobId!==id){ if(!S.modal) render(); return; }
    const typed=['jf_people','fbRating','fbComment'].map(k=>[k,el(k)?.value]); // not saved yet
    S.modal=jobModalFor(id); render();
    typed.forEach(([k,v])=>{ if(v!==undefined && el(k)) el(k).value=v; });
  },
  startJob(id){ return app.changeJob(id,{status:'in_progress'},'Job started!'); },
  completeJob(id){
    const j=getJob(id), left=j.scope.filter(s=>!s.done).length, patch={status:'completed'};
    const gaps=[left&&`${left} task${left>1?'s are':' is'} not ticked`, !j.photos.some(p=>p.type==='after')&&'there is no after photo', !(j.clockIn&&j.clockOut)&&'clock in and out times are missing'].filter(Boolean);
    if(gaps.length){
      const why=prompt(`Before you finish: ${gaps.join(', ')}.\nTo complete the job anyway, type a short reason.`);
      if(why===null) return;
      if(!why.trim()){ toast('A reason is needed to complete this job.', true); return; }
      patch.notes=[j.notes,`Completed with gaps (${gaps.join(', ')}). Reason: ${why.trim()}`].filter(Boolean).join('\n');
    }
    return app.changeJob(id,patch,'Job marked complete!');
  },
  toggleScope(id, scopeId){ return app.changeJob(id,{scope:getJob(id).scope.map(s=>s.id===scopeId?{...s,done:!s.done}:s)}); },
  addFeedback(id){
    return app.changeJob(id,{feedback:{rating:parseInt(el('fbRating')?.value)||5, comment:el('fbComment')?.value.trim()||'', ts:new Date().toISOString()}},'Feedback saved!');
  },
  saveJobField(id, field, value){ return app.changeJob(id,{[field]:value}); },
  async addJobFile(event, id, list, folder, extra, msg){
    const file=event.target.files[0]; if(!file) return;
    toast('Uploading...');
    await attempt(async()=>{
      if(drafts[id]) await Store.saveJob(id,{}); // files can only be added to a stored job
      const item={...extra, name:file.name, path:await sbUpload(`jobs/${id}/${folder}`,file), ts:new Date().toISOString()};
      return Store.saveJob(id,{[list]:[...(getJob(id)[list]||[]),item]});
    },msg);
    app.redrawJob(id);
  },
  onPhoto(event, type, id){ return app.addJobFile(event,id,'photos','photos',{type},`${type==='before'?'Before':'After'} photo uploaded!`); },
  onReceipt(event, id){ return app.addJobFile(event,id,'receipts','receipts',{},'Receipt uploaded.'); },

  // ── Sick leave ──
  async markSick(id){
    if(!confirm('Report sick? Your manager will see it in the app. Please also call them.')) return;
    if(await attempt(()=>Store.update('employees',id,{status:'sick'}),'Reported sick. Please also call your manager.')) render();
  },
  async clearSick(id){
    if(await attempt(()=>Store.update('employees',id,{status:'active'}),'Welcome back! Status set to active.')) render();
  },

  // ── Public holiday / RDO leave on a shift instance ──
  async setLeaveType(shiftId, ds, type){
    const j = getOrDraftJob(shiftId, ds);
    await attempt(()=>Store.saveJob(j.id,{leaveType:type||''}), type ? (type==='rdo'?'Marked as RDO.':'Marked as public holiday.') : 'Leave cleared.');
    render();
  },

  // ── Give one day of a shift to someone else ──
  async coverShift(shiftId, ds, empId){
    if(!empId) return;
    const j=getOrDraftJob(shiftId, ds);
    await attempt(async()=>{
      if(drafts[j.id]) await Store.saveJob(j.id,{}); // stored first, because the database gives a new job to the shift's own worker
      await Store.update('jobs',j.id,{assignedTo:empId});
    },`${getEmployee(empId)?.name} will do this shift on ${fmtD(parseDate(ds))}.`);
    render();
  },
  // ── Change a shift's worker from now on ──
  async reassignShift(shiftId, newEmpId){
    if(!newEmpId) return;
    await attempt(async()=>{
      await Store.update('shifts',shiftId,{assignedTo:newEmpId});
      await loadTable('jobs'); // the database moves unstarted jobs to the new worker
    },'Shift reassigned.');
    render();
  },
  setSupEmp(id){ S.supEmp=id; app.toggleMenu(false); render(); },
};

// expose calcShiftProfit globally (called from oninput)
window.calcShiftProfit = calcShiftProfit;
// expose app globally so inline onclick handlers can always reach it
window.app = app;

// ─── 11. INIT ────────────────────────────────────────────────────────────────

let channel=null;

// Loads the person's role and data. The role always comes from the database, never from the browser.
async function openSession(){
  const {data:{session}}=await _sb.auth.getSession();
  if(!session){ closeSession(); return; }
  try{
    const {data:p,error}=await _sb.from('profiles').select('role,employeeId,active').eq('id',session.user.id).maybeSingle();
    if(error) throw error;
    if(!p?.active){
      await _sb.auth.signOut({scope:'local'});
      throw new Error('This account has no access yet. Please ask your manager.');
    }
    await Promise.all(TABLES.map(loadTable));
    loadDB();
    auth={id:session.user.id, role:p.role, employeeId:p.employeeId||'', name:getEmployee(p.employeeId)?.name||session.user.email};
  }catch(e){
    console.error(e); closeSession();
    throw e.code||/fetch|network/i.test(e.message) ? new Error('Could not load your data. Check your connection and try again.') : e;
  }
  S.role=auth.role; S.view='dashboard'; S.modal=null;
  render();
  listen();
}
function closeSession(){
  auth=null; S.modal=null;
  app.toggleMenu(false);
  if(channel){ _sb.removeChannel(channel); channel=null; }
  [db,drafts,signed].forEach(o=>Object.keys(o).forEach(k=>delete o[k]));
  loadDB();
  el('root').innerHTML=''; el('modalRoot').innerHTML='';
  render();
}

// Live updates. An open form is never redrawn, so typing is not lost; the page catches up on closing.
function redrawQuietly(){
  if(!auth || S.modal || saving) return; // an open window is redrawn when it closes
  const f=document.activeElement, id=f?.id, pos=f?.selectionStart;
  render();
  if(id && el(id)!==f){ el(id)?.focus(); try{ el(id)?.setSelectionRange(pos,pos); }catch{ /* not a text box */ } }
}
function listen(){
  const waiting={}, timers={};
  let joined=false;
  if(channel) _sb.removeChannel(channel);
  channel=_sb.channel('live');
  TABLES.forEach(t=>channel.on('postgres_changes',{event:'*',schema:'public',table:t},ev=>{
    const id=ev.new?.id||ev.old?.id;
    if(id) (waiting[t]||=new Set()).add(id);
    clearTimeout(timers[t]);
    timers[t]=setTimeout(async()=>{
      const ids=[...(waiting[t]||[])];
      delete waiting[t];
      if(!auth) return;
      try{ await (ids.length && ids.length<=50 ? loadRows(t,ids) : loadTable(t)); }
      catch(e){ console.error('live update',t,e); return; }
      redrawQuietly();
    },400);
  }));
  channel.subscribe(async status=>{
    if(status!=='SUBSCRIBED') return;
    // after a lost connection, fetch whatever was missed
    if(joined && auth){
      try{ await Promise.all(TABLES.map(loadTable)); redrawQuietly(); }catch(e){ console.error('reload after reconnect',e); }
    }
    joined=true;
  });
}
async function initApp(){
  loadDB();
  document.addEventListener('focusin',e=>{ lastFocus=focusKey(e.target)||lastFocus; });
  el('modalRoot').addEventListener('input',e=>{ if(/^(cf|sf|shf|ef)_/.test(e.target.id)) formEdited=true; });
  document.addEventListener('keydown',e=>{
    const t=e.target;
    if(e.key==='Escape'){ if(S.modal && !saving) app.dismiss(); else app.toggleMenu(false); }
    // rows, calendar days, cards and tick boxes work like buttons
    else if((e.key==='Enter'||e.key===' ') && t.matches?.('[onclick]:not(button,a,input,select,label)')){ e.preventDefault(); t.click(); }
    else if(e.key==='Tab' && S.modal){
      const stops=[...el('modalRoot').querySelectorAll('a[href],button,input,select,textarea,[tabindex="0"]')].filter(n=>!n.disabled && n.offsetParent);
      const edge=e.shiftKey?stops[0]:stops.at(-1);
      if(stops.length && (t===edge || !el('modalRoot').contains(t) || e.shiftKey && t.classList.contains('modal'))){ e.preventDefault(); (e.shiftKey?stops.at(-1):stops[0]).focus(); }
    }
  });
  // keeps "today" and overdue shifts right on a screen that stays open
  setInterval(()=>{ if(!document.activeElement?.matches('input,select,textarea')) redrawQuietly(); },5*60*1000);
  document.querySelectorAll('#roleSeg button').forEach(b=>b.addEventListener('click',()=>app.setRole(b.dataset.role)));
  let recovering=false;
  _sb.auth.onAuthStateChange(ev=>{
    // arrived from a password reset email
    if(ev==='PASSWORD_RECOVERY'){ recovering=true; if(auth) app.changePassword(true); }
    // also fires when another tab signs out, so check that this tab really has no session
    if(ev==='SIGNED_OUT') setTimeout(async()=>{
      const {data}=await _sb.auth.getSession();
      if(!data.session && auth) closeSession();
    });
  });
  el('loginScreen').style.display='none';
  el('loadingScreen').style.display='flex';
  try{ await openSession(); if(recovering && auth) app.changePassword(true); }
  catch(e){ el('loginErr').textContent=e.message; el('loginErr').style.display='block'; }
  el('loadingScreen').style.display='none';
}

document.addEventListener('DOMContentLoaded', initApp);
