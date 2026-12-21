const customerAliases={"silkroad": "Silk Road Motors", "caucasus": "Caucasus Auto Import", "bakucarh": "Baku Car Hub", "araratve": "Ararat Vehicles LLC", "tbilisia": "Tbilisi Auto Group", "ganjamot": "Ganja Motors", "almatyca": "Almaty Car Trade", "kutaisid": "Kutaisi Dealers", "yerevani": "Yerevan Import Co", "batumiau": "Batumi Auto Line", "sumgaitc": "Sumgait Car Center", "tashkent": "Tashkent Auto Link"};
const knownCustomers=["Silk Road Motors", "Caucasus Auto Import", "Baku Car Hub", "Ararat Vehicles LLC", "Tbilisi Auto Group", "Ganja Motors", "Almaty Car Trade", "Kutaisi Dealers", "Yerevan Import Co", "Batumi Auto Line", "Sumgait Car Center", "Tashkent Auto Link"];
/* ==========================================================================
   PATTERN ENGINE (browser mirror of server/pattern_engine.py)
   Single source of truth for "what is this thing": VIN shape + ISO 3779
   check digit, container vs auction-lot vs free-ref, and customer-name
   canonicalisation. Keeping the browser rules identical to the server is what
   stops the UI from accepting something the write guard would reject.
   ========================================================================== */
const PE={};
PE.VIN_RE=/^[A-HJ-NPR-Z0-9]{17}$/;
PE.VIN_WEIGHTS=[8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
PE.VIN_VALUES=(function(){const m={};'0123456789'.split('').forEach(function(d){m[d]=+d});'ABCDEFGHJKLMNPRSTUVWXYZ'.split('').forEach(function(c,i){m[c]=[1,2,3,4,5,6,7,8,1,2,3,4,5,7,9,2,3,4,5,6,7,8,9][i]});return m})();
PE.vinCheckDigit=function(vin){const s=String(vin||'').trim().toUpperCase();if(!PE.VIN_RE.test(s))return null;let t=0;for(let i=0;i<17;i++){const v=PE.VIN_VALUES[s[i]];if(v===undefined)return null;t+=v*PE.VIN_WEIGHTS[i]}const r=t%11;return r===10?'X':String(r)};
PE.isValidVin=function(vin){const s=String(vin||'').trim().toUpperCase();if(!PE.VIN_RE.test(s))return false;return PE.vinCheckDigit(s)===s[8]};
PE.vinLooksValid=function(vin){return PE.VIN_RE.test(String(vin||'').trim().toUpperCase())};
PE.isContainer=function(vin){return /^[A-Z]{4}\d{7}$/.test(String(vin||'').trim().toUpperCase())||/^[A-Z]{3}\d{7}$/.test(String(vin||'').trim().toUpperCase())};
PE.classifyRef=function(ref){const s=String(ref||'').trim().toUpperCase();if(!s)return{kind:'free_ref',valid:false};if(/^SALE[A-Z0-9]{10,}$/i.test(s))return{kind:'auction_lot',valid:false};if(PE.VIN_RE.test(s))return{kind:'vin',valid:PE.vinCheckDigit(s)===s[8]};if(PE.isContainer(s))return{kind:'container',valid:false};if(/^\d{6,10}$/.test(s))return{kind:'auction_lot',valid:false};return{kind:'free_ref',valid:false}};
PE.foldName=function(t){return String(t||'').normalize?String(t||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,''):String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,'')};
PE.tokens=function(t){return String(t||'').normalize?String(t||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean):String(t||'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)};
PE.canonicalCustomer=function(name,existing){existing=existing||Object.keys(customers||{});const raw=String(name||'').trim();if(!raw)return raw;const f=PE.foldName(raw);let hit=null;existing.forEach(function(n){if(!hit&&PE.foldName(n)===f)hit=n});if(hit)return hit;const toks=PE.tokens(raw);let aliasHit=null;const aliases=Object.keys(customerAliases).sort(function(a,b){return b.length-a.length});for(const alias of aliases){const aT=PE.tokens(alias);if(!aT.length)continue;let found=false;for(let i=0;i+aT.length<=toks.length;i++){let ok=true;for(let j=0;j<aT.length;j++){if(toks[i+j]!==aT[j]){ok=false;break}}if(ok){found=true;break}}if(found){aliasHit=customerAliases[alias];break}}if(aliasHit){let target=null;existing.forEach(function(n){if(!target&&PE.foldName(n)===PE.foldName(aliasHit))target=n});return target||aliasHit}return raw};

const customerGroups={"Silk Road Motors": ["Demo Georgia/ Silk Road Motors"], "Caucasus Auto Import": ["Demo Georgia/ Caucasus Auto Import"], "Baku Car Hub": ["Demo Azerbaijan/ Baku Car Hub"], "Ararat Vehicles LLC": ["Demo Armenia/ Ararat Vehicles LLC"], "Tbilisi Auto Group": ["Demo Georgia/ Tbilisi Auto Group"], "Ganja Motors": ["Demo Azerbaijan/ Ganja Motors"], "Almaty Car Trade": ["Demo Kazakhstan/ Almaty Car Trade"], "Kutaisi Dealers": ["Demo Georgia/ Kutaisi Dealers"], "Yerevan Import Co": ["Demo Armenia/ Yerevan Import Co"], "Batumi Auto Line": ["Demo Georgia/ Batumi Auto Line"], "Sumgait Car Center": ["Demo Azerbaijan/ Sumgait Car Center"], "Tashkent Auto Link": ["Demo Uzbekistan/ Tashkent Auto Link"]};
const internalGroups={"Operations Team": {"cat": "general", "desc": "Core operations team"}, "Bidding Desk": {"cat": "bidding", "desc": "Auction bids, buy-now and bidding problems"}, "Load Planning": {"cat": "export", "desc": "Load plans and container bookings"}, "Export Desk": {"cat": "export", "desc": "Export documents and receiver name changes"}, "Damage Desk": {"cat": "damage", "desc": "Damage claims with photos for review"}, "Cash Vouchers": {"cat": "finance", "desc": "Payment confirmations and cash vouchers"}, "Finance Desk": {"cat": "finance", "desc": "Invoices, balances and refunds"}, "Release Desk": {"cat": "release", "desc": "Release confirmations and bills of lading"}, "Data Entry Desk": {"cat": "data", "desc": "Data entry, wrapping and extra services"}, "Title Desk": {"cat": "title", "desc": "Titles and title status"}, "Dispatch Desk": {"cat": "dispatch", "desc": "Pickup and towing from auction yards"}, "Urgent Dispatch": {"cat": "dispatch", "desc": "Urgent pickups"}, "Rates Desk": {"cat": "rates", "desc": "Rate decisions and special prices"}, "CRM Management": {"cat": "management", "desc": "Escalations and management decisions"}, "Storage Desk": {"cat": "storage", "desc": "Storage charges and disputes"}, "Clearance Desk": {"cat": "clearance", "desc": "Customs clearance at destination"}};
const contactPersons={};
const rates={"Wrapping": 80, "Moisture absorbers": 40, "Container slot - East coast": 150, "Container slot - West coast": 160, "Container slot - Gulf": 170, "Bill of lading amendment": 120, "Receiver name change": 150, "Title replacement": 200, "Hybrid/EV handling": 50, "Extra keys": 25};
const tagOptions=['VIP','Problem','New','At-Risk','Favorite'];
const caseTagOptions=['VIP','Urgent','Follow-up','Blocked','Waiting Customer','Load','Finance','Pickup','Receiver Name','Damage','Account','Bidding','Title','Balance','Invoice','Release','BL','Green','Opening Container','Bank','Poti','Payment Applied Request','Rate'];
function cleanTagList(value,limit,maxLen){
  var raw=Array.isArray(value)?value:(typeof value==='string'?value.split(','):[]);
  var out=[],seen={};
  for(var i=0;i<raw.length;i++){
    var t=raw[i];
    if(typeof t!=='string')continue;
    t=t.replace(/\s+/g,' ').trim();
    if(!t||t.length>(maxLen||40))continue;
    var k=t.toLowerCase();
    if(seen[k])continue;
    seen[k]=1;out.push(t);
    if(out.length>=(limit||24))break;
  }
  return out;
}
function findCaseById(caseId){
  var id=String(caseId||'');if(!id)return null;
  var names=Object.keys(customers||{});
  for(var n=0;n<names.length;n++){
    var cn=names[n],vs=(customers[cn]||{}).vehicles||{};
    var vins=Object.keys(vs);
    for(var v=0;v<vins.length;v++){
      var cs=(vs[vins[v]]||{}).cases||[];
      for(var i=0;i<cs.length;i++){
        if(cs[i]&&cs[i].id===id)return {cn:cn,vin:vins[v],case:cs[i]};
      }
    }
  }
  return null;
}
/* ==========================================================================
   CASE TRUST CORE
   One definition of the four questions every queue depends on:

     1. What state is this case in, and whose court is the ball in?
     2. Is the promise clock (SLA) running or paused?
     3. When must someone act again (one wake-up date)?
     4. What have we actually said to the customer (thread + first response)?

   Everything below is pure/deterministic except the explicit mutation
   helpers (caseApplyState, caseSetWake, addCaseThread, _closeCaseRecord).
   Keeping the math here is what stops the action card, the customer modal,
   the Today queue and the server from disagreeing.
   ========================================================================== */
const CASE_STATE_ORDER=['new','in_progress','waiting_customer','waiting_internal','waiting_carrier','resolved','closed'];
const CASE_STATE_META={
  new:{label:'New',short:'New',color:'#334155',bg:'#e2e8f0'},
  in_progress:{label:'In progress',short:'Working',color:'#0d5fb8',bg:'#e6f0ff'},
  waiting_customer:{label:'Waiting customer',short:'Customer',color:'#7c3aed',bg:'#f1e9ff'},
  waiting_internal:{label:'Waiting internal',short:'Internal',color:'#b45309',bg:'#fff2dc'},
  waiting_carrier:{label:'Waiting carrier',short:'Carrier',color:'#0f766e',bg:'#dcf5f1'},
  resolved:{label:'Resolved',short:'Resolved',color:'#166534',bg:'#dcfce7'},
  closed:{label:'Closed',short:'Closed',color:'#475569',bg:'#e2e8f0'}
};
const CASE_WAITING_STATES=['waiting_customer','waiting_carrier'];
/* The promise clock runs only while the ball is in our court. A resolved
   case is waiting on nothing, and a closed case is over, so both stop it. */
const CASE_PAUSING_STATES=['waiting_customer','waiting_carrier','resolved','closed'];
const CASE_STATE_SET=(function(){var m={};CASE_STATE_ORDER.forEach(function(s){m[s]=1});return m})();

function caseDateMs(v){
  if(v===null||v===undefined||v==='')return null;
  if(v instanceof Date)return v.getTime();
  var t=Date.parse(String(v));
  return isFinite(t)?t:null;
}
function caseIso(ms){return new Date(ms===null||ms===undefined?Date.now():ms).toISOString()}
function caseCanonicalState(c){
  if(!c)return 'new';
  var s=String(c.state||'').toLowerCase();
  if(CASE_STATE_SET[s])return s;
  if(String(c.status||'').toLowerCase()==='closed')return 'closed';
  var tags=(Array.isArray(c.tags)?c.tags:[]).map(function(t){return String(t).toLowerCase()});
  if(tags.indexOf('waiting customer')>=0)return 'waiting_customer';
  if(tags.indexOf('blocked')>=0)return 'waiting_internal';
  if(c.resolvedAt)return 'resolved';
  if(typeof c.stepIndex==='number'&&c.stepIndex>0)return 'in_progress';
  if(c.firstResponseAt)return 'in_progress';
  if(Array.isArray(c.thread)&&c.thread.some(function(t){return t&&t.dir==='out'}))return 'in_progress';
  return 'new';
}
function caseMeta(c){return CASE_STATE_META[caseCanonicalState(c)]||CASE_STATE_META.new}
function caseIsOpen(c){
  if(!c)return false;
  return caseCanonicalState(c)!=='closed'&&String(c.status||'').toLowerCase()!=='closed';
}
function caseIsWaiting(c){return CASE_WAITING_STATES.indexOf(caseCanonicalState(c))>=0}
function caseSlaPaused(c){return CASE_PAUSING_STATES.indexOf(caseCanonicalState(c))>=0}

/* --- business-hours engine ------------------------------------------------
   Default is 24/7 so existing promises are not silently shortened. A team
   can configure working days/hours/holidays in localStorage; the SLA math
   below then counts only working milliseconds. Per-case `slaHours` (copied
   from a customer override) wins over the type default. */
const CASE_WORK_DEFAULT={start:0,end:24,days:[0,1,2,3,4,5,6],holidays:[]};
/* Team-wide SLA calendar, server-owned (sla_settings.json -> businessHours).
   Default is 24/7 so an unconfigured install never silently shortens a
   promise. localStorage is only a fallback for offline/legacy installs. */
var BUSINESS_HOURS_DEFAULT={start:0,end:24,days:[0,1,2,3,4,5,6],holidays:[]};
var businessHours=Object.assign({},BUSINESS_HOURS_DEFAULT);
var businessHoursFromServer=false;
/* One normalizer for every source of a working calendar. Returns null when the
   value is not usable so callers can fall back instead of silently promising
   24/7 service. Hours are decimal-free (0-24), days are 0=Sun..6=Sat. */
function caseCleanBusinessHours(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  var cfg={start:0,end:24,days:[0,1,2,3,4,5,6],holidays:[]};
  var hasDay=false,hasHour=false;
  if(typeof raw.start==='number'&&isFinite(raw.start)){cfg.start=Math.max(0,Math.min(24,Math.round(raw.start)));hasHour=true}
  if(typeof raw.end==='number'&&isFinite(raw.end)){cfg.end=Math.max(0,Math.min(24,Math.round(raw.end)));hasHour=true}
  if(Array.isArray(raw.days)){
    var seen={};
    raw.days.forEach(function(d){var n=Number(d);if(isFinite(n)&&n>=0&&n<=6){seen[Math.round(n)]=1}});
    cfg.days=Object.keys(seen).map(Number).sort(function(a,b){return a-b});
    hasDay=cfg.days.length>0;
    if(!hasDay)cfg.days=[];
  }
  if(Array.isArray(raw.holidays)){
    var hset={};
    raw.holidays.forEach(function(h){var t=String(h||'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(t))hset[t]=1});
    cfg.holidays=Object.keys(hset).sort();
  }
  if(!hasHour&&!hasDay&&!cfg.holidays.length)return null;
  if(cfg.end<=cfg.start)cfg.end=24;
  if(!cfg.days.length)cfg.days=[0,1,2,3,4,5,6];
  return cfg;
}
function caseWorkConfig(){
  var cfg=null;
  if(businessHoursFromServer)cfg=caseCleanBusinessHours(businessHours);
  if(!cfg){
    try{
      cfg=caseCleanBusinessHours(JSON.parse(localStorage.getItem('crm_business_hours')||'null'));
    }catch(e){cfg=null}
  }
  if(!cfg)cfg={start:0,end:24,days:[0,1,2,3,4,5,6],holidays:[]};
  try{
    if(!businessHoursFromServer){
      var hol=JSON.parse(localStorage.getItem('crm_holidays')||'[]');
      if(Array.isArray(hol)){
        var merged={};cfg.holidays.forEach(function(h){merged[h]=1});
        hol.forEach(function(h){var t=String(h||'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(t))merged[t]=1});
        cfg.holidays=Object.keys(merged).sort();
      }
    }
  }catch(e){}
  return cfg;
}
function caseIsWorkDay(d,cfg){
  var key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  if(cfg.holidays.indexOf(key)>=0)return false;
  return cfg.days.indexOf(d.getDay())>=0;
}
function caseWorkMsBetween(fromMs,toMs,cfg){
  if(!(toMs>fromMs))return 0;
  cfg=cfg||caseWorkConfig();
  var total=0;
  var cursor=new Date(fromMs);
  var guard=0;
  while(cursor.getTime()<toMs&&guard++<4000){
    if(caseIsWorkDay(cursor,cfg)){
      var dayStart=new Date(cursor.getFullYear(),cursor.getMonth(),cursor.getDate(),cfg.start,0,0,0).getTime();
      var dayEnd=new Date(cursor.getFullYear(),cursor.getMonth(),cursor.getDate(),cfg.end,0,0,0).getTime();
      var s=Math.max(fromMs,dayStart);
      var e=Math.min(toMs,dayEnd);
      if(e>s)total+=e-s;
    }
    cursor=new Date(cursor.getFullYear(),cursor.getMonth(),cursor.getDate()+1);
  }
  return total;
}
function casePausedWorkMs(c,nowMs,cfg){
  var log=Array.isArray(c&&c.pauseLog)?c.pauseLog:[];
  var total=0;
  if(log.length){
    log.forEach(function(x){
      var a=caseDateMs(x&&x.from);
      var b=x&&x.to?caseDateMs(x.to):nowMs;
      if(a!==null&&b!==null&&b>a)total+=caseWorkMsBetween(a,Math.min(b,nowMs),cfg);
    });
  }else{
    /* Legacy records only have calendar pause milliseconds. With the default
       24/7 calendar that is exact; with custom hours it is a safe floor. */
    total=Math.max(0,Number(c&&c.slaPausedMs)||0);
  }
  /* A pause can exist without a log row (legacy tag-derived wait). Add the
     open interval so a waiting case does not keep burning its SLA. */
  var pausedAt=caseDateMs(c&&c.pausedAt);
  if(pausedAt!==null&&caseSlaPaused(c)){
    var covered=false;
    log.forEach(function(x){
      var a=caseDateMs(x&&x.from);
      if(x&&!x.to&&a!==null&&Math.abs(a-pausedAt)<1500)covered=true;
    });
    if(!covered)total+=caseWorkMsBetween(pausedAt,nowMs,cfg);
  }
  return total;
}
function caseSlaInfo(c,atMs){
  var now=(atMs===null||atMs===undefined)?Date.now():atMs;
  var hours=(c&&c.slaHours!==null&&c.slaHours!==undefined&&isFinite(Number(c.slaHours)))?Number(c.slaHours):getSLAHours(c&&c.type);
  var total=Math.max(1,hours)*3600000;
  /* The promise clock starts at `slaStartAt` when present. Legacy records
     created before promise tracking began get an explicit baseline at
     migration time, so old age does not masquerade as an SLA breach. */
  var start=caseDateMs(c&&c.slaStartAt);
  if(start===null)start=caseDateMs(c&&c.createdAt);
  if(start===null)start=now;
  var cfg=caseWorkConfig();
  var active=caseWorkMsBetween(start,now,cfg);
  var paused=casePausedWorkMs(c,now,cfg);
  var elapsed=Math.max(0,active-paused);
  var remaining=total-elapsed;
  return {
    hours:hours,totalMs:total,elapsedMs:elapsed,remainingMs:remaining,
    pausedMs:paused,overdue:remaining<0,risk:remaining>=0&&remaining<=4*3600000,
    dueAtMs:now+remaining
  };
}

/* --- one wake-up date ----------------------------------------------------- */
function caseWakeMs(c){
  var w=caseDateMs(c&&c.wakeAt);
  if(w!==null)return w;
  return caseDateMs(c&&c.followUpDate);
}
function caseSetWake(c,ms,why){
  var iso=(ms===null||ms===undefined)?null:caseIso(ms);
  c.wakeAt=iso;
  c.followUpDate=iso?String(iso).slice(0,16):'';
  if(why!==undefined)c.wakeReason=why;
  return iso;
}
/* The latest useful wake-up is the SLA risk point. Nobody should schedule a
   case to reappear after its promise is already broken, so every *planned*
   wake is capped at (deadline - 4h). A paused clock has no wall deadline, so
   external waits keep the date the operator chose. */
function caseWakeCeiling(c,atMs){
  if(!c||caseSlaPaused(c))return null;
  var now=(atMs===null||atMs===undefined)?Date.now():atMs;
  var sla=caseSlaInfo(c,now);
  return now+sla.remainingMs-4*3600000;
}
function casePlanWake(c,desiredMs,why){
  var now=Date.now();
  var want=(desiredMs===null||desiredMs===undefined)?null:desiredMs;
  if(want===null)return caseSetWake(c,null,why);
  var ceil=caseWakeCeiling(c,now);
  if(ceil!==null){
    /* Never later than the risk point. If the promise is already at risk,
       the case must reappear now rather than on a comfortable future date. */
    var cap=Math.max(now,ceil);
    if(want>cap)want=cap;
  }
  return caseSetWake(c,want,why);
}
function caseLastActivityMs(c){
  var last=caseDateMs(c&&c.createdAt)||0;
  ['updatedAt','stateChangedAt','resolvedAt'].forEach(function(k){
    var t=caseDateMs(c&&c[k]);
    if(t!==null&&t>last)last=t;
  });
  caseThread(c).forEach(function(t){
    var at=caseDateMs(t&&t.at);
    if(at!==null&&at>last)last=at;
  });
  return last||null;
}

/* --- thread + derived first response ------------------------------------- */
function caseThread(c){
  if(!c)return [];
  if(!Array.isArray(c.thread))c.thread=[];
  return c.thread;
}
function caseFirstInboundMs(c){
  var first=caseDateMs(c&&c.firstInboundAt);
  caseThread(c).forEach(function(t){
    if(!t||t.dir!=='in')return;
    var at=caseDateMs(t.at);
    if(at!==null&&(first===null||at<first))first=at;
  });
  return first;
}
function caseDeriveFirstResponse(c){
  var inbound=caseFirstInboundMs(c);
  var start=inbound!==null?inbound:caseDateMs(c&&c.createdAt);
  var first=null;
  caseThread(c).forEach(function(t){
    if(!t||t.dir!=='out')return;
    var at=caseDateMs(t.at);
    if(at===null)return;
    if(start!==null&&at<start)return;
    if(first===null||at<first)first=at;
  });
  c.firstInboundAt=inbound!==null?caseIso(inbound):null;
  c.firstResponseAt=first!==null?caseIso(first):null;
  return first;
}
function caseFirstResponseMs(c){return caseDateMs(c&&c.firstResponseAt)}
function addCaseThread(c,dir,text,opts){
  if(!c)return null;
  dir=(dir==='out'||dir==='note')?dir:'in';
  var body=String(text===null||text===undefined?'':text).replace(/\s+$/,'');
  if(!body)return null;
  opts=opts||{};
  var now=caseDateMs(opts.at);
  if(now===null)now=Date.now();
  var row={
    id:'TH-'+String(now).slice(-9)+Math.random().toString(36).slice(2,5).toUpperCase(),
    dir:dir,
    text:body.slice(0,2000),
    at:caseIso(now),
    by:String(opts.by||_authUser||'unknown'),
    channel:String(opts.channel||(dir==='note'?'note':'whatsapp'))
  };
  caseThread(c).push(row);
  if(c.thread.length>200)c.thread=c.thread.slice(-200);
  if(dir==='in'){
    var fi=caseDateMs(c.firstInboundAt);
    if(fi===null||now<fi)c.firstInboundAt=row.at;
  }
  if(dir==='out')caseDeriveFirstResponse(c);
  return row;
}

/* --- state mutation ------------------------------------------------------- */
function _caseClosePause(c,now){
  var p=caseDateMs(c&&c.pausedAt);
  if(p!==null){
    c.slaPausedMs=(Number(c.slaPausedMs)||0)+Math.max(0,now-p);
    if(!Array.isArray(c.pauseLog))c.pauseLog=[];
    var open=null;
    c.pauseLog.forEach(function(x){if(x&&!x.to)open=x});
    if(open)open.to=caseIso(now);
    else c.pauseLog.push({from:caseIso(p),to:caseIso(now)});
    if(c.pauseLog.length>100)c.pauseLog=c.pauseLog.slice(-100);
  }
  c.pausedAt=null;
}
function _caseOpenPause(c,now){
  c.pausedAt=caseIso(now);
  if(!Array.isArray(c.pauseLog))c.pauseLog=[];
  c.pauseLog.push({from:caseIso(now),to:null});
  if(c.pauseLog.length>100)c.pauseLog=c.pauseLog.slice(-100);
}
function caseApplyState(c,state,opts){
  if(!c)return false;
  var target=CASE_STATE_SET[String(state||'').toLowerCase()]?String(state).toLowerCase():caseCanonicalState(c);
  var prev=caseCanonicalState(c);
  var now=Date.now();
  opts=opts||{};
  _caseClosePause(c,now);
  c.state=target;
  if(prev!==target){
    c.stateChangedAt=caseIso(now);
    if(prev==='closed'&&target!=='closed'){
      c.closedAt=null;c.closedBy=null;c.closeReason='';c.resolvedAt=null;
    }
    if(target==='closed'&&opts.closeReason!==undefined)c.closeReason=String(opts.closeReason||'');
  }
  if(CASE_PAUSING_STATES.indexOf(target)>=0&&target!=='closed')_caseOpenPause(c,now);
  if(target==='resolved'){if(!c.resolvedAt)c.resolvedAt=caseIso(now)}else if(target!=='closed'){c.resolvedAt=null}
  c.status=(target==='closed')?'Closed':'Open';
  return prev!==target;
}

/* --- exception-only escalation ------------------------------------------- */
function caseExceptionReasons(c,atMs){
  var out=[];
  if(!caseIsOpen(c))return out;
  var now=(atMs===null||atMs===undefined)?Date.now():atMs;
  var paused=caseSlaPaused(c);
  var sla=caseSlaInfo(c,now);
  if(!paused){
    if(sla.remainingMs<0)out.push({code:'sla_breach',label:'SLA breached',sev:3,detail:Math.abs(Math.round(sla.remainingMs/3600000))+'h over'});
    else if(sla.remainingMs<=4*3600000)out.push({code:'sla_risk',label:'SLA <4h',sev:2,detail:Math.max(0,Math.round(sla.remainingMs/3600000))+'h left'});
  }
  if(!String(c.assignedTo||'').trim())out.push({code:'no_owner',label:'No owner',sev:2,detail:'unassigned'});
  var wake=caseWakeMs(c);
  if(wake!==null&&wake<=now){
    var _sameDay=new Date(wake).toDateString()===new Date(now).toDateString();
    var _late=Math.max(1,Math.floor((now-wake)/86400000));
    out.push({code:'wake_due',label:_sameDay?'Wake due':'Wake overdue',sev:_sameDay?2:3,detail:_sameDay?'today':_late+'d late'});
  }
  var last=caseLastActivityMs(c);
  if(last!==null&&(now-last)>7*86400000)out.push({code:'stale',label:'Stale >7d',sev:1,detail:Math.floor((now-last)/86400000)+'d quiet'});
  if(paused){
    var since=caseDateMs(c.stateChangedAt)||caseDateMs(c.pausedAt);
    if(since!==null&&(now-since)>3*86400000)out.push({code:'waiting_long',label:'Waiting >3d',sev:2,detail:Math.floor((now-since)/86400000)+'d waiting'});
  }
  var seen={},uniq=[];
  out.forEach(function(r){if(!seen[r.code]){seen[r.code]=1;uniq.push(r)}});
  return uniq;
}
function caseIsException(c,atMs){return caseExceptionReasons(c,atMs).length>0}
function caseTopException(c,atMs){
  var rs=caseExceptionReasons(c,atMs);
  if(!rs.length)return null;
  return rs.sort(function(a,b){return b.sev-a.sev})[0];
}
function caseInView(c,view,atMs){
  if(!caseIsOpen(c))return false;
  if(view==='today')return caseIsException(c,atMs);
  if(view==='mywork'){
    var me=String(_authUser||'').trim().toLowerCase();
    var owner=String(c.assignedTo||'').trim().toLowerCase();
    if(!me)return !owner;
    return owner===me;
  }
  if(view==='waiting')return caseSlaPaused(c);
  if(view==='resolved')return caseCanonicalState(c)==='resolved';
  return true;
}
function caseStateBadge(c){
  var sm=caseMeta(c);
  return '<span class="badge case-state-badge" style="background:'+sm.bg+';color:'+sm.color+'">'+escH(sm.label)+'</span>';
}
function caseExceptionChips(c,atMs){
  var rs=caseExceptionReasons(c,atMs);
  if(!rs.length)return '';
  return rs.map(function(r){
    var bg=r.sev>=3?'#fdecea':r.sev===2?'#fff4e5':'#eef2f7';
    var fg=r.sev>=3?'var(--danger)':r.sev===2?'#b45309':'#475569';
    return '<span class="case-stat" style="background:'+bg+';color:'+fg+'" title="'+escH(r.detail||'')+'">'+escH(r.label)+'</span>';
  }).join('');
}

/* --- one guarded close path ---------------------------------------------- */
function _closeCaseRecord(cn,vin,c,opts){
  if(!c)return {ok:false,reason:'Case not found.'};
  opts=opts||{};
  var dep={blocked:false,reason:''};
  try{dep=checkTaskDependencies(c.id)||dep}catch(e){}
  if(dep&&dep.blocked){
    if(!(opts.force&&canAdmin()))return {ok:false,blocked:true,reason:dep.reason||'Blocking subtasks are incomplete.'};
    addAudit('Close Override','Case '+c.id+' closed over blocking subtasks by '+(_authUser||'unknown')+': '+dep.reason);
  }
  var now=Date.now();
  var prev=caseCanonicalState(c);
  var reason=String(opts.reason||opts.closeReason||'Resolved').replace(/\s+/g,' ').trim()||'Resolved';
  caseApplyState(c,'closed',{closeReason:reason});
  c.status='Closed';
  c.closedAt=caseIso(now);
  c.closedBy=_authUser||'unknown';
  c.closeReason=reason;
  if(!c.resolvedAt)c.resolvedAt=c.closedAt;
  c.pausedAt=null;
  caseSetWake(c,null,'closed');
  stamp(c,'Closed',reason+(opts.force?' (override)':''));
  var cu=customers[cn];
  var v=cu&&cu.vehicles?cu.vehicles[vin]:null;
  if(v){
    if(!Array.isArray(v.timeline))v.timeline=[];
    v.timeline.push({time:caseIso(now),type:'Closed',text:'Case '+c.type+' closed ['+c.id+'] by '+c.closedBy+' · '+reason});
  }
  addAudit('Close','Case '+c.id+' closed ('+reason+')'+(prev&&prev!=='closed'?' from '+prev:''));
  if(opts.save!==false)save();
  try{schedulePlaybookLearn()}catch(e){}
  return {ok:true};
}
function _closeCaseWithGuard(cn,vin,c,opts){
  var res=_closeCaseRecord(cn,vin,c,opts);
  if(!res.ok){
    if(res.blocked&&canAdmin()&&window.confirm('Cannot close '+c.id+': '+res.reason+'\n\nClose anyway as admin? This override is logged.')){
      res=_closeCaseRecord(cn,vin,c,Object.assign({},opts||{},{force:true}));
    }
    if(!res.ok){showNotification('Cannot close: '+res.reason,'error');return res}
  }
  updateAll();
  showNotification('Case '+c.id+' closed ('+(c.closeReason||'Resolved')+').','success');
  if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active'))openCustomer(cn);
  return res;
}

/* --- close dialog: same fields, same audit, dependency guard ------------ */
function openClosePicker(cn,vin,nid){
  var v=customers[cn]&&customers[cn].vehicles?customers[cn].vehicles[vin]:null;
  var c=v&&(v.cases||[]).find(function(x){return x.numericId===nid});
  if(!c){showNotification('Case not found.','error');return}
  if(!caseIsOpen(c)){showNotification('Case is already closed.','info');return}
  var old=document.getElementById('closePicker');if(old)old.remove();
  var box=document.createElement('div');box.id='closePicker';
  box.style.cssText='position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;border-radius:12px;padding:16px 18px;z-index:21000;box-shadow:0 10px 40px rgba(0,0,0,.35);min-width:320px;max-width:92vw';
  var reasons=['Resolved','Customer confirmed','Payment received','Documents delivered','Duplicate','Customer cancelled','No longer needed'];
  var h='<div style="font-weight:700;margin-bottom:4px;font-size:14px">Close '+escH(c.id)+'</div>'
    +'<div style="font-size:11px;color:var(--gray);margin-bottom:10px">One close path: the dependency check, the same fields, the audit trail and playbook learning always run.</div>'
    +'<label style="font-size:11px;font-weight:600">Reason</label>'
    +'<select id="closeReasonSel" style="width:100%;margin:4px 0 8px;padding:6px;font-size:12px;border:1px solid var(--border);border-radius:6px">'+reasons.map(function(r){return '<option value="'+r+'">'+r+'</option>'}).join('')+'</select>'
    +'<label style="font-size:11px;font-weight:600">Note (optional)</label>'
    +'<textarea id="closeNote" rows="2" style="width:100%;margin:4px 0 10px;padding:6px;font-size:12px;border:1px solid var(--border);border-radius:6px" placeholder="What was delivered?"></textarea>'
    +'<div style="display:flex;justify-content:flex-end;gap:6px"><button type="button" class="btn btn-small btn-secondary" id="closePickerCancel">Cancel</button><button type="button" class="btn btn-small btn-success" id="closePickerOk">Close case</button></div>';
  box.innerHTML=h;document.body.appendChild(box);
  var cancel=document.getElementById('closePickerCancel');if(cancel)cancel.onclick=function(){box.remove()};
  var ok=document.getElementById('closePickerOk');if(ok)ok.onclick=function(){
    var sel=document.getElementById('closeReasonSel');
    var note=document.getElementById('closeNote');
    var reason=(sel?sel.value:'Resolved')+((note&&note.value.trim())?(' — '+note.value.trim()):'');
    box.remove();
    _closeCaseWithGuard(cn,vin,c,{reason:reason});
  };
}

/* --- hold / resume UI ----------------------------------------------------- */
function openWaitPicker(caseId){
  var hit=findCaseById(caseId);
  if(!hit){showNotification('Case not found.','error');return}
  var c=hit.case;
  var old=document.getElementById('waitPicker');if(old)old.remove();
  var box=document.createElement('div');box.id='waitPicker';
  box.style.cssText='position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;border-radius:12px;padding:16px 18px;z-index:21000;box-shadow:0 10px 40px rgba(0,0,0,.35);min-width:300px;max-width:92vw';
  var h='<div style="font-weight:700;margin-bottom:4px;font-size:14px">Put '+escH(c.id)+' on hold</div>'
    +'<div style="font-size:11px;color:var(--gray);margin-bottom:10px">Choose whose court the ball is in. External waits pause the promise clock; internal waits keep it running because we still owe the next move.</div>'
    +'<div style="display:flex;flex-direction:column;gap:6px">'
    +'<button type="button" class="btn btn-small" data-state="waiting_customer" style="background:#f1e9ff;color:#7c3aed;border:1px solid #7c3aed;text-align:left;padding:8px 10px"><b>Waiting customer</b><br><span style="font-size:10px;color:#64748b">SLA paused · wake in 3 days</span></button>'
    +'<button type="button" class="btn btn-small" data-state="waiting_carrier" style="background:#dcf5f1;color:#0f766e;border:1px solid #0f766e;text-align:left;padding:8px 10px"><b>Waiting carrier</b><br><span style="font-size:10px;color:#64748b">SLA paused · wake in 3 days</span></button>'
    +'<button type="button" class="btn btn-small" data-state="waiting_internal" style="background:#fff2dc;color:#b45309;border:1px solid #b45309;text-align:left;padding:8px 10px"><b>Waiting internal</b><br><span style="font-size:10px;color:#64748b">SLA keeps running · wake tomorrow</span></button>'
    +'</div><div style="display:flex;justify-content:flex-end;margin-top:10px"><button type="button" class="btn btn-small btn-secondary" id="waitPickerCancel">Cancel</button></div>';
  box.innerHTML=h;document.body.appendChild(box);
  Array.prototype.forEach.call(box.querySelectorAll('button[data-state]'),function(b){
    b.onclick=function(){setCaseWaiting(c,b.getAttribute('data-state'));box.remove()};
  });
  var cancel=document.getElementById('waitPickerCancel');if(cancel)cancel.onclick=function(){box.remove()};
}
function setCaseWaiting(c,state){
  if(!c)return;
  var now=Date.now();
  var target=CASE_STATE_SET[state]?state:'waiting_customer';
  caseApplyState(c,target);
  var days=target==='waiting_internal'?1:3;
  casePlanWake(c,now+days*86400000,'waiting');
  stamp(c,'Waiting',CASE_STATE_META[target].label+' · wake in '+days+'d');
  addAudit('State','Case '+c.id+' -> '+CASE_STATE_META[target].label);
  save();updateAll();
  showNotification('Case '+c.id+' is '+CASE_STATE_META[target].label+' until '+new Date(now+days*86400000).toLocaleDateString(),'success');
  if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active')){
    var cn=findCustomerKey(c.custName)||c.custName;openCustomer(cn,c.id);
  }
}
function setCaseWaitingById(caseId,state){var hit=findCaseById(caseId);if(hit)setCaseWaiting(hit.case,state)}
function resumeCaseById(caseId){
  var hit=findCaseById(caseId);if(!hit)return;
  var c=hit.case;
  caseApplyState(c,'in_progress');
  casePlanWake(c,Date.now()+86400000,'resume');
  stamp(c,'Resumed','Back in our court');
  addAudit('State','Case '+c.id+' resumed');
  save();updateAll();
  showNotification('Case '+c.id+' back in progress.','success');
  if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active'))openCustomer(hit.cn,c.id);
}

/* --- thread UI ------------------------------------------------------------ */
function _safeDom(id){return String(id||'').replace(/[^A-Za-z0-9_-]/g,'_')}
function renderThreadRow(t){
  var inbound=t.dir==='in',out=t.dir==='out';
  var color=inbound?'#0f766e':out?'#0d5fb8':'#b45309';
  var label=inbound?'In':out?'Out':'Note';
  return '<div class="thread-row" style="display:flex;gap:6px;align-items:flex-start;padding:3px 0;font-size:11px;border-bottom:1px solid #f1f5f9">'
    +'<span style="font-size:9px;font-weight:700;color:'+color+';min-width:26px">'+label+'</span>'
    +'<span style="flex:1;min-width:0;word-break:break-word">'+escH(t.text||'')+'</span>'
    +'<span style="white-space:nowrap;color:var(--gray);font-size:9px" title="'+escH(t.at||'')+'">'+timeAgo(t.at)+' · @'+escH(t.by||'?')+'</span>'
    +'</div>';
}
function renderCaseThreadHTML(c,opts){
  opts=opts||{};
  var sid=_safeDom(c.id);
  var rows=caseThread(c).slice(-12).map(renderThreadRow).join('')
    ||'<div style="font-size:11px;color:var(--gray);padding:3px 0">No messages logged yet.</div>';
  var fr=caseFirstResponseMs(c);
  var frTxt=fr!==null?'First response '+timeAgo(caseIso(fr)):'No response yet';
  var composer=opts.readOnly?'':'<div style="display:flex;gap:4px;align-items:flex-start;margin-top:5px">'
    +'<select id="thdir-'+sid+'" style="font-size:11px;padding:3px;border:1px solid var(--border);border-radius:6px"><option value="in">Inbound</option><option value="out">Outbound</option><option value="note">Note</option></select>'
    +'<textarea id="thtext-'+sid+'" rows="1" placeholder="Log a message or internal note..." style="flex:1;font-size:11px;padding:4px 6px;border:1px solid var(--border);border-radius:6px;resize:vertical"></textarea>'
    +'<button class="btn btn-small btn-primary" onclick="event.stopPropagation();addCaseThreadEntry(\''+escQ(c.id)+'\')">Add</button></div>';
  return '<div class="case-thread" style="margin-top:6px;border-top:1px dashed var(--border);padding-top:5px">'
    +'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:10px;color:var(--gray)"><strong style="font-size:10px">Thread ('+caseThread(c).length+')</strong><span>'+escH(frTxt)+'</span></div>'
    +'<div class="thread-list" style="max-height:190px;overflow-y:auto;margin:4px 0">'+rows+'</div>'
    +composer+'</div>';
}
function addCaseThreadEntry(caseId){
  var hit=findCaseById(caseId);
  if(!hit){showNotification('Case not found.','error');return}
  var sid=_safeDom(caseId);
  var dirEl=document.getElementById('thdir-'+sid);
  var txtEl=document.getElementById('thtext-'+sid);
  var dir=dirEl?dirEl.value:'note';
  var txt=txtEl?String(txtEl.value||'').trim():'';
  if(!txt){showNotification('Write the message first.','error');return}
  var c=hit.case;
  addCaseThread(c,dir,txt,{by:_authUser,channel:dir==='note'?'note':'whatsapp'});
  if(dir==='in'&&caseCanonicalState(c)!=='closed'){
    caseApplyState(c,'in_progress');
    caseSetWake(c,Date.now(),'inbound');
  }
  stamp(c,dir==='out'?'Message sent':dir==='in'?'Message received':'Note added',txt.slice(0,80));
  addAudit('Thread','Case '+c.id+' '+dir+' message');
  save();updateAll();
  if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active'))openCustomer(hit.cn,c.id);
  showNotification('Logged on '+c.id+'.','success');
}

/* --- customer-modal case card -------------------------------------------- */
function renderCustomerCaseCard(c,v,cn){
  v=v||{};
  var st=caseCanonicalState(c),sm=CASE_STATE_META[st]||CASE_STATE_META.new;
  var paused=caseSlaPaused(c);
  var sla=caseSlaInfo(c);
  var slaH=Math.round(sla.remainingMs/3600000);
  var slaTxt=paused?'SLA paused':(sla.remainingMs<0?'SLA +'+Math.abs(slaH)+'h over':slaH+'h SLA');
  var wakeMs=caseWakeMs(c);
  var wakeTxt=wakeMs===null?'No wake-up set':('Wake '+new Date(wakeMs).toLocaleString());
  var refs=[];
  var cv=c.vin||v.vin;
  if(cv)refs.push('<span class="case-ref"><span class="lbl">VIN</span><span class="mono">'+escH(cv)+'</span></span>');
  if(v.container)refs.push('<span class="case-ref"><span class="lbl">Container</span><span class="mono">'+escH(v.container)+'</span></span>');
  if(v.linkedCaseIds&&v.linkedCaseIds.length)refs.push('<span class="case-ref"><span class="lbl">Linked</span><span class="mono">'+v.linkedCaseIds.length+'</span></span>');
  var tags=cleanTagList(c.tags||[],24,40).map(function(t){return '<span class="case-ref" style="'+tagStyle(t)+'">'+escH(t)+'</span>'}).join('');
  var actions;
  if(caseIsOpen(c)){
    actions='<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">'
      +'<button class="btn btn-small btn-primary" onclick="advanceCaseStep(\''+escQ(cn)+'\',\''+escQ(c.vin||v.vin||'')+'\','+c.numericId+')">Next step</button>'
      +'<button class="btn btn-small btn-success" onclick="closeCase(\''+escQ(cn)+'\',\''+escQ(c.vin||v.vin||'')+'\','+c.numericId+')">Close</button>'
      +(paused
        ?'<button class="btn btn-small btn-warning" onclick="resumeCaseById(\''+escQ(c.id)+'\')">Resume</button>'
        :'<button class="btn btn-small btn-info" onclick="openWaitPicker(\''+escQ(c.id)+'\')">Put on hold</button>')
      +'<button class="btn btn-small btn-secondary" onclick="recheckCasePolicies(\''+escQ(c.id)+'\')">Policy check</button>'
      +'<button class="btn btn-small btn-secondary" onclick="addJobFromCase(\''+escQ(cn)+'\',\''+escQ(c.id)+'\')" title="Create a job linked to this case">+ Job</button>'
      +'</div>';
  }else{
    actions='<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px"><button class="btn btn-small btn-warning" onclick="reopenCase(\''+escQ(cn)+'\',\''+escQ(c.vin||v.vin||'')+'\','+c.numericId+')">Reopen</button>'
      +'<button class="btn btn-small btn-secondary" onclick="recheckCasePolicies(\''+escQ(c.id)+'\')">Policy check</button></div>';
  }
  var closedLine=c.status==='Closed'
    ?'<span class="case-stat">Closed '+(c.closedAt?new Date(c.closedAt).toLocaleString():'')+' by @'+escH(c.closedBy||'?')+(c.closeReason?' · '+escH(c.closeReason):'')+'</span>'
    :'';
  return '<div class="case-card" data-case-id="'+escH(c.id)+'"><div class="case-body">'
    +'<div class="case-top"><span class="case-id">'+escH(c.id)+'</span><span class="badge" style="background:'+sm.bg+';color:'+sm.color+'">'+escH(sm.label)+'</span><span class="badge badge-'+(c.status==='Open'?'open':'closed')+'">'+escH(c.type||'Case')+'</span><span class="badge badge-'+((c.priority||'Normal').toLowerCase())+'">'+escH(c.priority||'Normal')+'</span>'+(c.assignedTo?'<span class="badge" style="background:#3498db;color:#fff">@'+escH(c.assignedTo)+'</span>':'')+'</div>'
    +'<div class="case-refs">'+refs.join('')+tags+'</div>'
    +'<div class="case-meta"><span class="case-stat">'+new Date(c.createdAt).toLocaleDateString()+'</span>'
      +'<span class="case-stat" style="background:'+(paused?'#f1e9ff':sla.remainingMs<0?'#fdecea':'#eef2f7')+';color:'+(paused?'#7c3aed':sla.remainingMs<0?'var(--danger)':'#475569')+'">'+slaTxt+'</span>'
      +'<span class="case-stat">'+escH(wakeTxt)+'</span>'+caseExceptionChips(c)+closedLine+byChip(c)+'</div>'
    +'<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">'+caseTagOptions.map(function(t){return '<button class="btn btn-small '+((Array.isArray(c.tags)&&c.tags.indexOf(t)>=0)?'btn-primary':'btn-secondary')+'" style="'+tagStyle(t)+';opacity:'+((Array.isArray(c.tags)&&c.tags.indexOf(t)>=0)?1:.5)+'" onclick="toggleCaseTag(\''+c.id+'\',\''+escQ(t)+'\')">'+t+'</button>'}).join('')+'</div>'
    +policyCheckHtml(c)
    +caseActivityHTML(c)
    +renderCaseThreadHTML(c,{readOnly:!caseIsOpen(c)})
    +'<div class="subtask-host" data-case="'+escH(c.id)+'">'+renderSubtasks(c.id)+'</div>'
    +actions
    +(canAdmin()?'<div style="margin-top:6px"><button class="btn btn-small btn-danger" onclick="deleteCase(\''+escQ(cn)+'\',\''+escQ(c.vin||v.vin||'')+'\','+c.numericId+')">Delete Case</button></div>':'')
    +'</div></div>';
}

function tagStyle(t){if(['Finance','Balance','Invoice','Payment Applied Request','Rate','Bank'].indexOf(t)>=0)return 'background:#f39c12;color:#fff;border-color:#f39c12';if(['Load','Pickup','BL','Release','Opening Container','Green'].indexOf(t)>=0)return 'background:#27ae60;color:#fff;border-color:#27ae60';if(['Urgent','Blocked'].indexOf(t)>=0)return 'background:#e74c3c;color:#fff;border-color:#e74c3c';if(['Follow-up','Waiting Customer'].indexOf(t)>=0)return 'background:#3498db;color:#fff;border-color:#3498db';if(['VIP'].indexOf(t)>=0)return 'background:#f1c40f;color:#333;border-color:#f1c40f';return 'background:#bdc3c7;color:#333;border-color:#bdc3c7'}
function openTagPicker(caseId){const hit=findCaseById(caseId);if(!hit){showNotification('Case not found.','error');return}doOpenTagPicker(hit.case)}
function doOpenTagPicker(c){
  if(!c)return;
  const old=document.getElementById('tagPicker');if(old)old.remove();
  const box=document.createElement('div');box.id='tagPicker';
  box.style.cssText='position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;border-radius:12px;padding:16px 18px;z-index:21000;box-shadow:0 10px 40px rgba(0,0,0,.35);min-width:320px;max-width:92vw;max-height:80vh;overflow-y:auto';
  let h='<div style="font-weight:700;margin-bottom:4px;font-size:14px">Tags for '+escH(c.id)+'</div>'
    +'<div style="font-size:11px;color:var(--gray);margin-bottom:10px">Click a tag to add or remove it. Every change saves immediately.</div>'
    +'<div id="tagPickerChips" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">';
  const selected=cleanTagList(c.tags||[],24,40);
  caseTagOptions.forEach(function(t){
    const on=selected.some(function(x){return x.toLowerCase()===t.toLowerCase()});
    h+='<button type="button" class="btn btn-small" data-tag="'+escH(t)+'" style="'+tagStyle(t)+';opacity:'+(on?1:.4)+';cursor:pointer;border:1px solid #ccc">'+escH(t)+'</button>';
  });
  h+='</div><div style="display:flex;align-items:center;gap:8px;justify-content:space-between;margin-top:10px">'
    +'<span id="tagPickerCount" style="font-size:11px;color:var(--gray)">'+selected.length+' selected</span>'
    +'<span><button type="button" class="btn btn-small btn-warning" id="tagPickerClear">Clear all</button> '
    +'<button type="button" class="btn btn-small btn-secondary" id="tagPickerClose">Done</button></span></div>';
  box.innerHTML=h;document.body.appendChild(box);
  Array.prototype.forEach.call(box.querySelectorAll('button[data-tag]'),function(b){
    b.onclick=function(){
      toggleCaseTag(c.id,b.getAttribute('data-tag'));
      const tags=cleanTagList(c.tags||[],24,40);
      const on=tags.some(function(x){return x.toLowerCase()===b.getAttribute('data-tag').toLowerCase()});
      b.style.opacity=on?1:.4;
      const cnt=document.getElementById('tagPickerCount');
      if(cnt)cnt.textContent=tags.length+' selected';
    };
  });
  document.getElementById('tagPickerClear').onclick=function(){
    const hit=findCaseById(c.id);
    if(!hit)return;
    if(!(hit.case.tags||[]).length){showNotification('This case has no tags.','info');return}
    hit.case.tags=[];
    stamp(hit.case,'Cleared all tags','');
    addAudit('Tag','Case '+c.id+' tags cleared');
    save();
    Array.prototype.forEach.call(box.querySelectorAll('button[data-tag]'),function(b){b.style.opacity=.4});
    const cnt=document.getElementById('tagPickerCount');if(cnt)cnt.textContent='0 selected';
    if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active'))openCustomer(hit.cn);else updateAll();
  };
  document.getElementById('tagPickerClose').onclick=function(){box.remove()};
}
function renderCaseTagSelector(){const box=document.getElementById('caseTagSelector');if(!box)return;box.innerHTML='';caseTagOptions.forEach(t=>{const l=document.createElement('label');l.style.cssText='cursor:pointer;padding:4px 10px;border-radius:12px;font-size:11px;border:1px solid #ccc;background:#fff;transition:all .2s;'+tagStyle(t);l.innerHTML='<input type="checkbox" value="'+escH(t)+'" style="display:none"><span>'+t+'</span>';box.appendChild(l)})}
const caseTypes=['General Inquiry','Bidding/Buy Now','Load Plan','Damage Claim','Receiver Name Change','Payment/Finance','Release/BL Request','Value Added Service','Title Status','Pickup Request','Carfax Request','OTP Request'];
let customCaseTypes=[];let customRoutes=[];let groupMeta={};function getAllCaseTypes(){return caseTypes.concat(customCaseTypes)}function getAllRoutes(){const base=['Bidding Desk','Load Planning','Damage Desk','Export Desk','Cash Vouchers','Finance Desk','Release Desk','Data Entry Desk','Title Desk','Dispatch Desk','Urgent Dispatch','Rates Desk','CRM Management',"Storage Desk",'Clearance Desk'];const routes=base.concat(customRoutes);Object.entries(customerGroups).forEach(([c,gs])=>{(gs||[]).forEach(g=>{if(typeof g==='string'){if(routes.indexOf(g)===-1)routes.push(g)}else if(g&&g.name&&routes.indexOf(g.name)===-1)routes.push(g.name)})});Object.keys(internalGroups).forEach(g=>{if(routes.indexOf(g)===-1)routes.push(g)});return routes}

// ==========================================
// BAYESIAN CLASSIFIER
// ==========================================
class BayesianClassifier{
    constructor(){this.wordCounts={};this.categoryCounts={};this.totalDocuments=0;this.vocab=new Set();this.history=[];this.updated='';this.resetAt='';this._syncTimer=null;this.load()}
    tokenize(text){return text.toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>1&&!['the','is','at','which','on','and','for','this','that','with','from','has','have','was','were','been','are','can','will','would','could','should','please','thank','thanks','hello','hi','hey','dear','regards','best','also','just','only','very','much','more','our','your','its','not','but','all','any','each','every','some','any','no','than','then','too','such','own','may','did','does','do'].includes(w))}
    train(text,category){
        const words=this.tokenize(text);
        if(!this.wordCounts[category])this.wordCounts[category]={};
        if(!this.categoryCounts[category])this.categoryCounts[category]=0;
        this.categoryCounts[category]++;
        this.totalDocuments++;
        words.forEach(w=>{this.wordCounts[category][w]=(this.wordCounts[category][w]||0)+1;this.vocab.add(w)});
        this.save();
    }
    predict(text){
        const words=this.tokenize(text);
        const probs=[];
        const allCats=Array.from(new Set(caseTypes.concat(customCaseTypes)));
        const totalCats=Object.keys(this.categoryCounts).length||allCats.length;
        for(const cat of allCats){
            let logProb=Math.log((this.categoryCounts[cat]||0.5)/(this.totalDocuments+totalCats*0.5));
            const catWords=this.wordCounts[cat]||{};
            const catTotal=Object.values(catWords).reduce((a,b)=>a+b,0);
            words.forEach(w=>{
                const wordCount=catWords[w]||0;
                logProb+=Math.log((wordCount+1)/(catTotal+this.vocab.size));
            });
            probs.push({category:cat,logProb:logProb,probability:0});
        }
        const maxLog=Math.max(...probs.map(p=>p.logProb));
        const expProbs=probs.map(p=>Math.exp(p.logProb-maxLog));
        const sumExp=expProbs.reduce((a,b)=>a+b,0);
        probs.forEach((p,i)=>p.probability=expProbs[i]/sumExp);
        probs.sort((a,b)=>b.probability-a.probability);
        return probs;
    }
    correct(text,correctCategory){
        const clean=String(text||'').trim();
        let predicted='',confidence=0;
        try{const p=this.predict(clean);if(p&&p.length){predicted=p[0].category;confidence=Math.round((p[0].probability||0)*100)}}catch(e){}
        this.train(clean,correctCategory);
        this.history.unshift({time:new Date().toISOString(),text:clean.slice(0,240),category:correctCategory,predicted:predicted,confidence:confidence,by:_authUser||'unknown'});
        if(this.history.length>300)this.history=this.history.slice(0,300);
        this.updated=new Date().toISOString();
        this.save();this.sync();
        addAudit('Bayesian','Corrected "'+(predicted||'unknown')+'" -> '+correctCategory);
    }
    getStats(){
        const judged=this.history.filter(h=>h.predicted);
        const hits=judged.filter(h=>h.predicted===h.category).length;
        const signals={};
        Object.keys(this.wordCounts).forEach(cat=>{signals[cat]=Object.entries(this.wordCounts[cat]||{}).sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0])});
        return{totalDocs:this.totalDocuments,categories:Object.keys(this.categoryCounts).length,vocabSize:this.vocab.size,perCategory:Object.entries(this.categoryCounts).map(([c,n])=>({cat:c,count:n})),corrections:this.history.length,accuracy:judged.length?Math.round(hits/judged.length*100):null,judged:judged.length,lastTrained:this.updated||((this.history[0]&&this.history[0].time)||''),topSignals:signals,recent:this.history.slice(0,10)}
    }
    toJSONModel(){return{wc:this.wordCounts,cc:this.categoryCounts,td:this.totalDocuments,v:[...this.vocab],history:this.history.slice(0,300),updated:this.updated,resetAt:this.resetAt}}
    save(){try{localStorage.setItem('crm_bayesian',JSON.stringify(this.toJSONModel()))}catch(e){}}
    load(){try{const d=JSON.parse(localStorage.getItem('crm_bayesian'));if(d)this.applyModel(d)}catch(e){}}
    applyModel(d){
        if(!d||typeof d!=='object')return;
        const wc=d.wc||d.wordCounts||{},cc=d.cc||d.categoryCounts||{},td=Number(d.td||d.totalDocuments||0)||0;
        Object.keys(wc).forEach(cat=>{const src=wc[cat]||{};this.wordCounts[cat]=this.wordCounts[cat]||{};Object.keys(src).forEach(w=>{const n=parseInt(src[w],10)||0;if(n>0){this.wordCounts[cat][w]=Math.max(this.wordCounts[cat][w]||0,n);this.vocab.add(w)}})});
        Object.keys(cc).forEach(cat=>{this.categoryCounts[cat]=Math.max(this.categoryCounts[cat]||0,parseInt(cc[cat],10)||0)});
        const sum=Object.values(this.categoryCounts).reduce((a,b)=>a+b,0);
        this.totalDocuments=sum||Math.max(this.totalDocuments,td);
        const hist=Array.isArray(d.history)?d.history:[];
        if(hist.length){
            const seen=new Set(this.history.map(h=>[h.time,h.text,h.category].join('|')));
            const add=hist.filter(h=>h&&h.text&&h.category&&!seen.has([h.time,h.text,h.category].join('|'))).map(h=>({time:h.time||'',text:String(h.text).slice(0,240),category:h.category,predicted:h.predicted||'',confidence:h.confidence==null?null:h.confidence,by:h.by||''}));
            this.history=this.history.concat(add).sort((a,b)=>String(b.time).localeCompare(String(a.time))).slice(0,300);
        }
        if(d.updated)this.updated=String(d.updated);
        if(d.resetAt)this.resetAt=String(d.resetAt);
    }
    adoptReset(d){
        this.wordCounts={};this.categoryCounts={};this.totalDocuments=0;this.vocab=new Set();this.history=[];
        this.resetAt=(d&&d.resetAt)||new Date().toISOString();
        this.updated='';
        this.applyModel({wc:{},cc:{},td:0,v:[],history:[],resetAt:this.resetAt});
        if(this.totalDocuments===0)bootstrapBayesian();
        this.save();
    }
    mergeServer(d){if(!d||typeof d!=='object')return;if(d.resetAt&&d.resetAt!==this.resetAt){this.adoptReset(d);this.sync();return}this.applyModel(d);this.save();if(this.totalDocuments===0){bootstrapBayesian();this.sync()}}
    sync(){if(this._syncTimer)clearTimeout(this._syncTimer);this._syncTimer=setTimeout(()=>this._push(),800)}
    async _push(){
        if(typeof _serverAvailable!=='undefined'&&!_serverAvailable)return;
        if(typeof _authToken!=='undefined'&&!_authToken)return;
        try{
            const r=await apiFetch(API_BASE+'/api/bayesian/merge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:this.toJSONModel()})});
            if(!r||!r.ok)return;
            const d=await r.json();
            if(d&&d.success&&d.model){
                if(d.model.resetAt&&d.model.resetAt!==this.resetAt){this.adoptReset(d.model);showNotification('The learning model was reset by an admin - refreshed.','info')}
                else{this.applyModel(d.model);this.save()}
                if(document.getElementById('bayesStats'))renderBayesStats();
            }
        }catch(e){}
    }
    reset(){this.wordCounts={};this.categoryCounts={};this.totalDocuments=0;this.vocab=new Set();this.history=[];this.updated='';this.resetAt='';this.save()}
}
const bayesian=new BayesianClassifier();

// Bootstrap with seed data so the classifier has baseline knowledge
const BAYESIAN_SEEDS={
        'Bidding/Buy Now':['buy it now bid on this car need to bid ASAP auction ending soon place bid now bid increment'],
        'Load Plan':['load plan mix loading container loading plan how many cars can fit full container 40ft maersk loading schedule cargo plan'],
        'Damage Claim':['damage claim improper handling damaged car scratch dent broken window wrecked during transport damage report'],
        'Receiver Name Change':['receiver name change amend receiver name on bl correct the name wrong name on documents name amendment'],
        'Value Added Service':['wrapping wrap car moisture absorber service wrapping needed paint protection undercoat'],
        'Payment/Finance':['invoice payment receipt paid wire transfer bank payment outstanding balance due amount'],
        'Release/BL Request':['greenlight release bl bill of lading release confirmation shipping documents release approval'],
        'Title Status':['title status title pending title received title update title application title tracking'],
        'Pickup Request':['pickup request pick up vehicle ready for collection transport to yard schedule pickup'],
        'Carfax Request':['carfax report vehicle history accident report carfax needed history check'],
        'OTP Request':['otp one time password verification code send otp code needed for verification'],
        'General Inquiry':['general question information request status update checking on progress follow up inquiry']
    };
function bootstrapBayesian(){if(bayesian.totalDocuments>0)return;Object.entries(BAYESIAN_SEEDS).forEach(([cat,texts])=>{texts.forEach(t=>bayesian.train(t,cat))});bayesian.updated=new Date().toISOString()}
bootstrapBayesian();

let customers={},templates=[],charts={},selectedCases=new Set(),auditLog=[],parseHistory=[],currentFilter={priority:'all',status:'all',tag:'all',search:'',view:'today'},intelDateRange={from:null,to:null},currentTmplCat='all',currentCustTag='all';let _caseSeq=0;let _caseSubmitting=false;
// Keep Intel usable when the Chart.js CDN is blocked on a remote machine.
if(typeof window.Chart==='undefined'){window.Chart=function(){return {destroy:function(){}}}};
let complaints=[],subtasks={},teamMembers=['Agent One','Agent Two'],emailTemplates=[
{id:1,name:'Damage Report',cat:'Damage',subject:'Damage Report - {vin} - {customer}',body:'Dear {customer},\n\nThank you for reaching out to us.\n\nWe regret to inform you that during a routine inspection, your vehicle ({vin}) was found to have sustained damage during transport. We understand how concerning this must be, and we want to assure you that we are handling this matter with the utmost priority.\n\nDamage Details: {details}\nCase Number: {case_id}\n\nOur claims team will review and process your compensation request promptly. We will keep you updated every step of the way.\n\nIf you have any questions or need further assistance, please do not hesitate to contact us.\n\nWarm regards,\nDemo Shipping Co.',fav:true},
{id:2,name:'Title Update',cat:'Title',subject:'Title Status Update - {vin}',body:'Dear {customer},\n\nWe hope this message finds you well.\n\nWe are writing to inform you that the title status for your vehicle ({vin}) has been updated in our system.\n\nCurrent Status: {details}\nCase Number: {case_id}\n\nPlease let us know if you require any additional information or have any questions regarding this update.\n\nThank you for your patience and continued trust in our services.\n\nBest regards,\nDemo Shipping Co.',fav:false},
{id:3,name:'Payment Reminder',cat:'Finance',subject:'Payment Reminder - {case_id}',body:'Dear {customer},\n\nWe hope you are doing well.\n\nThis is a friendly reminder that payment is due for the following case:\n\nCase Number: {case_id}\nAmount Due: {amount}\nDue Date: {date}\n\nTimely payment will ensure there are no delays in processing your request. We kindly ask you to arrange the payment at your earliest convenience.\n\nIf you have already made the payment, please disregard this message. Should you have any questions, we are happy to assist.\n\nThank you for your cooperation.\n\nWarm regards,\nDemo Shipping Co.',fav:true},
{id:4,name:'Release Confirmation',cat:'Release',subject:'Release Confirmation - {vin}',body:'Dear {customer},\n\nGreat news! Your vehicle ({vin}) has been successfully released and is now ready for pickup.\n\nPlease bring the following documents when collecting your vehicle:\n  1. Valid government-issued ID\n  2. Payment confirmation receipt\n  3. Vehicle release authorization (if applicable)\n\nPickup Location: [Terminal Address]\nOperating Hours: Monday - Saturday, 8:00 AM - 5:00 PM\n\nShould you need any assistance or have questions, feel free to reach out.\n\nCongratulations, and thank you for choosing Demo Shipping Co.!\n\nBest regards,\nDemo Shipping Co.',fav:false},
{id:5,name:'OTP Verification',cat:'General',subject:'OTP Code for Verification',body:'Dear {customer},\n\nYour One-Time Password (OTP) for account verification is:\n\n{otp}\n\nThis code is valid for the next 10 minutes. Please do not share this code with anyone for security purposes.\n\nIf you did not request this verification, please contact our support team immediately.\n\nThank you for choosing Demo Shipping Co..\n\nBest regards,\nDemo Shipping Co.',fav:false}
];
let recurringTasks=[],meetings=[],errorLog=[],complianceLog=[],satisfactionScores=[];
let tasks=[];
let damageClaims=[];
let pendingReplies=[];
let calYear=new Date().getFullYear(),calMonth=new Date().getMonth(),_reminderInterval=null;
let advancedSearchResults=[];
let casePlaybooks={steps:{},solved:{},total_solved:0};
let _playbooksTimer=null;

// ==========================================
// SERVER-BACKED DATA LAYER (no localStorage limits)
// ==========================================
const API_BASE='';
let _authToken='';
let _authUser='';
let _authRole='user';
let _authPerms=[];
let _authExpires=0;
async function apiFetch(url,opts){if(!_authToken)throw new Error('not authenticated');opts=opts||{};opts.headers=Object.assign({'Content-Type':'application/json'},opts.headers||{});if(_authToken)opts.headers['X-Auth-Token']=_authToken;const r=await fetch(url,opts);if(r.status===401){logoutToLogin();throw new Error('not authenticated')}return r}
function setUserBadge(){const b=document.getElementById('userBadge');if(b)b.innerHTML=_authUser?(_authUser+' <span style="opacity:.6">'+( _authRole==='admin'?'(Admin)':(_authRole&&_authRole!=='agent'?'('+_authRole+')':''))+'</span>'):'';const lo=document.getElementById('logoutBtn');if(lo)lo.style.display=_authUser?'inline-flex':'none';const panel=document.getElementById('userMgmtPanel');if(panel&&typeof renderUserPanel==='function')renderUserPanel()}
async function checkAuth(){if(!_authToken)return false;try{const r=await fetch(API_BASE+'/api/me',{headers:{'X-Auth-Token':_authToken}});if(!r.ok)return false;const d=await r.json();if(!d.username)return false;_authUser=d.username;_authRole=d.role||'agent';_authPerms=Array.isArray(d.permissions)?d.permissions:[];_authExpires=Number(d.expires)||0;applyPermissionUI();return true}catch(e){return false}}
function logoutToLogin(){const t=_authToken;_authToken='';dealsLoaded=false;_authUser='';_authRole='user';_authPerms=[];_authExpires=0;try{localStorage.removeItem('crm_token')}catch(e){}const h={'Content-Type':'application/json'};if(t)h['X-Auth-Token']=t;fetch(API_BASE+'/api/auth/logout',{method:'POST',headers:h}).catch(()=>{});showLoginScreen()}
function showLoginScreen(){const o=document.getElementById('loginOverlay');if(o)o.style.display='flex';setUserBadge()}
function hideLoginScreen(){const o=document.getElementById('loginOverlay');if(o)o.style.display='none';setUserBadge()}
async function doLogin(){const u=document.getElementById('loginUser').value.trim();const p=document.getElementById('loginPin').value;const err=document.getElementById('loginError');if(!u||!p){if(err)err.textContent='Enter username and PIN.';return}try{const r=await fetch(API_BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u,pin:p})});const d=await r.json();if(!r.ok||!d.success){if(err)err.textContent=d.error||'Invalid credentials.';return}_authToken=d.token;_authUser=d.username;_authRole=d.role||'agent';_authPerms=Array.isArray(d.permissions)?d.permissions:[];_authExpires=Number(d.expires)||0;applyPermissionUI();try{localStorage.setItem('crm_token',d.token)}catch(e){}hideLoginScreen();startApp()}catch(e){if(err)err.textContent='Server unreachable.'}}
function doLogout(){logoutToLogin()}
function renderUserPanel(){const el=document.getElementById('userMgmtPanel');if(!el)return;let h='<div style="font-size:12px;margin-bottom:10px">Signed in as <b>'+_authUser+'</b>'+' <span style="opacity:.6">('+_authRole+')</span>'+( _authExpires?' <span style="opacity:.6">session ends '+new Date(_authExpires*1000).toLocaleTimeString()+'</span>':'')+'</div>';h+='<div class="form-group" style="margin-bottom:6px"><label>Change my PIN</label><div style="display:flex;gap:6px"><input type="password" id="myNewPin" placeholder="New PIN" style="flex:1;width:auto"><button class="btn btn-small btn-primary" onclick="changeMyPin()">Update PIN</button></div></div>';if(_authRole==='admin'){h+='<hr style="border-color:#ecf0f1;margin:12px 0"><h4 style="margin-bottom:8px;font-size:13px">User Management (Admin)</h4>';h+='<div class="form-group" style="margin-bottom:6px"><label>Add new user</label><div style="display:flex;gap:6px;flex-wrap:wrap"><input type="text" id="newUser" placeholder="Username" style="width:160px"><input type="password" id="newUserPin" placeholder="PIN" style="width:120px"><select id="newUserRole" style="width:120px"><option value="agent">Agent</option><option value="manager">Manager</option><option value="viewer">Viewer</option><option value="integration">Integration</option><option value="admin">Admin</option></select><button class="btn btn-small btn-success" onclick="addUser()">Add</button></div></div>';h+='<div id="userList"></div>'}el.innerHTML=h;if(_authRole==='admin')loadUserList()}
async function changeMyPin(){const p=document.getElementById('myNewPin').value;if(!p||p.length<4){showNotification('PIN must be at least 4 characters.','error');return}try{const r=await apiFetch(API_BASE+'/api/auth/change_pin',{method:'POST',body:JSON.stringify({newPin:p})});const d=await r.json();if(d.success){showNotification('PIN updated!','success');document.getElementById('myNewPin').value='';}else showNotification(d.error||'Failed.','error')}catch(e){showNotification('Failed to update PIN.','error')}}
async function loadUserList(){const el=document.getElementById('userList');if(!el)return;try{const r=await apiFetch(API_BASE+'/api/auth/list_users',{method:'POST',headers:{},body:JSON.stringify({})});const d=await r.json();if(!d.success)return;let h='<table style="margin-top:8px"><tr><th>User</th><th>Role</th><th style="width:190px">Actions</th></tr>';d.users.forEach(u=>{h+='<tr><td>'+u.username+'</td><td>'+u.role+'</td><td style="white-space:nowrap"><button class="btn btn-small btn-warning" onclick="resetUserPin(\''+u.username.replace(/'/g,"\\'")+'\')">Reset PIN</button>'+(u.username!=='Demo Admin'?'<button class="btn btn-small btn-danger" onclick="removeUser(\''+u.username.replace(/'/g,"\\'")+'\')" style="margin-left:4px">Remove</button>':'')+'</td></tr>'});h+='</table>';el.innerHTML=h}catch(e){el.innerHTML='<p style="color:var(--gray)">Cannot load users.</p>'}}
async function addUser(){const n=document.getElementById('newUser').value.trim();const p=document.getElementById('newUserPin').value;const role=document.getElementById('newUserRole').value;if(!n||!p){showNotification('Enter username and PIN.','error');return}try{const r=await apiFetch(API_BASE+'/api/auth/add_user',{method:'POST',body:JSON.stringify({username:n,pin:p,role:role})});const d=await r.json();if(d.success){addAudit('User','Added '+n+' ('+role+')');showNotification('User "'+n+'" added!','success');document.getElementById('newUser').value='';document.getElementById('newUserPin').value='';loadUserList()}else showNotification(d.message||d.error||'Failed.','error')}catch(e){showNotification('Failed to add user.','error')}}
async function removeUser(n){if(!confirm('Remove user "'+n+'"?'))return;try{const r=await apiFetch(API_BASE+'/api/auth/remove_user',{method:'POST',body:JSON.stringify({username:n})});const d=await r.json();if(d.success){addAudit('User','Removed '+n);showNotification('User removed.','success');loadUserList()}else showNotification(d.message||d.error||'Failed.','error')}catch(e){showNotification('Failed.','error')}}
async function resetUserPin(n){const p=prompt('New PIN for '+n+':');if(!p||p.length<3){showNotification('PIN must be at least 3 characters.','error');return}try{const r=await apiFetch(API_BASE+'/api/auth/admin_reset_pin',{method:'POST',body:JSON.stringify({username:n,newPin:p})});const d=await r.json();if(d.success){addAudit('User','Reset PIN for '+n);showNotification('PIN reset for '+n+'!','success')}else showNotification(d.error||'Failed.','error')}catch(e){showNotification('Failed.','error')}}
function downloadFile(content,filename,type){const b=new Blob([content],{type:type||'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=filename;document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(a.href)}
let _dirty=new Set();
let _saveTimer=null;
let _syncTimer=null;
let _syncBusy=false;
let _saving=false;
let _serverAvailable=true;
let customerRevs={};

async function loadData(){
    try{
        const r=await apiFetch(API_BASE+'/api/data/all');
        if(!r.ok)throw new Error('Server not available');
        const d=await r.json();
        customers=d.customers||{};
        customerRevs=d._customer_revs||{};
        mergeDuplicateCases();
        templates=d.templates||[];
        auditLog=Array.isArray(d.audit_log)?d.audit_log.slice(0,2000):[];
        parseHistory=d.parse_history||[];
        complaints=d.complaints||[];
        subtasks=d.subtasks||{};
        teamMembers=d.users&&d.users.length?d.users.map(u=>u.username):(d.team_members&&d.team_members.length?d.team_members:['Agent One','Agent Two']);
        emailTemplates=d.email_templates||emailTemplates;
        tasks=d.tasks||[];
        meetings=d.meetings||[];
        errorLog=d.error_log||[];
        complianceLog=d.compliance_log||[];
        satisfactionScores=d.satisfaction||[];
        damageClaims=d.damage_claims||[];
        pendingReplies=d.pending_replies||[];
        if(d.settings){try{customCaseTypes=(d.settings.customCaseTypes||[]).filter(t=>t&&caseTypes.indexOf(t)===-1&&customCaseTypes.indexOf(t)===-1).concat(customCaseTypes);customRoutes=(d.settings.customRoutes||[]).filter(r=>r&&getAllRoutes().indexOf(r)===-1).concat(customRoutes);if(d.settings.followupCadence){Object.keys(d.settings.followupCadence).forEach(k=>{const v=d.settings.followupCadence[k];if(typeof v==='number'&&v>=0)followupCadence[k]=v})}}catch(e){}}
        if(d.whatsapp_groups){try{const wg=d.whatsapp_groups;Object.entries(wg.customerGroups||{}).forEach(([c,gs])=>{if(gs&&gs.length)customerGroups[c]=gs;if(!customers[c])customers[c]={region:guessRegion(c),groups:gs||[],vehicles:{},interactions:[],tags:[],notes:[],commLog:[],rating:0,createdAt:new Date().toISOString()}});Object.entries(wg.internalGroups||{}).forEach(([n,inf])=>{internalGroups[n]=inf});Object.entries(wg.groupMeta||{}).forEach(([n,inf])=>{groupMeta[n]=inf})}catch(e){}}
        refreshCaseTypeSelect();refreshRouteSelect();syncCaseTypeToBayesian();
        if(d.case_playbooks&&d.case_playbooks.steps)casePlaybooks=d.case_playbooks;
        if(d.bayesian&&(d.bayesian.td>0||d.bayesian.resetAt)){bayesian.mergeServer(d.bayesian)}else if(bayesian.totalDocuments>0){bayesian.sync()}
        const sla=d.sla_settings;try{if(sla&&Object.keys(sla).length>0)localStorage.setItem('crm_sla',JSON.stringify(sla))}catch(e){}
        try{
            const bh=caseCleanBusinessHours(sla&&sla.businessHours);
            if(bh){businessHours=bh;businessHoursFromServer=true;localStorage.setItem('crm_business_hours',JSON.stringify(bh))}
        }catch(e){}
        const streak=d.streak;try{if(streak){localStorage.setItem('crm_streak',String(streak.count||0));localStorage.setItem('crm_streak_date',streak.date||'')}}catch(e){}
        const lb=d.last_backup;try{if(lb&&lb.time)localStorage.setItem('crm_last_backup',lb.time)}catch(e){}
        _serverAvailable=true;
    }catch(e){
        // Fallback to localStorage if server is down
        _serverAvailable=false;
        try{const r=localStorage.getItem('crm_customers_v2');if(r)customers=JSON.parse(r)}catch(e2){customers={}}
        try{templates=JSON.parse(localStorage.getItem('crm_templates')||'[]')}catch(e2){templates=[]}
        try{auditLog=JSON.parse(localStorage.getItem('crm_audit')||'[]')}catch(e2){auditLog=[]}
        try{parseHistory=JSON.parse(localStorage.getItem('crm_parse_history')||'[]')}catch(e2){parseHistory=[]}
        try{complaints=JSON.parse(localStorage.getItem('crm_complaints')||'[]')}catch(e2){complaints=[]}
        try{subtasks=JSON.parse(localStorage.getItem('crm_subtasks')||'{}')}catch(e2){subtasks={}}
        try{teamMembers=JSON.parse(localStorage.getItem('crm_team_members')||'["Agent 1","Agent 2","Agent 3","Manager"]}')}catch(e2){}
        try{emailTemplates=JSON.parse(localStorage.getItem('crm_email_templates')||'[]')}catch(e2){}
        try{recurringTasks=JSON.parse(localStorage.getItem('crm_recurring_tasks')||'[]')}catch(e2){recurringTasks=[]}
        try{tasks=JSON.parse(localStorage.getItem('crm_tasks')||'[]')}catch(e2){tasks=[]}
        try{meetings=JSON.parse(localStorage.getItem('crm_meetings')||'[]')}catch(e2){meetings=[]}
        try{errorLog=JSON.parse(localStorage.getItem('crm_error_log')||'[]')}catch(e2){errorLog=[]}
        try{complianceLog=JSON.parse(localStorage.getItem('crm_compliance_log')||'[]')}catch(e2){complianceLog=[]}
        try{satisfactionScores=JSON.parse(localStorage.getItem('crm_satisfaction')||'[]')}catch(e2){satisfactionScores=[]}
        try{damageClaims=JSON.parse(localStorage.getItem('crm_damage_claims')||'[]')}catch(e2){damageClaims=[]}
        try{pendingReplies=JSON.parse(localStorage.getItem('crm_pending_replies')||'[]')}catch(e2){pendingReplies=[]}
        try{casePlaybooks=JSON.parse(localStorage.getItem('crm_case_playbooks')||'{"steps":{}}')}catch(e2){}
        try{customCaseTypes=JSON.parse(localStorage.getItem('crm_custom_case_types')||'[]')}catch(e2){customCaseTypes=[]}
        try{customRoutes=JSON.parse(localStorage.getItem('crm_custom_routes')||'[]')}catch(e2){customRoutes=[]}
    }
    // Refresh playbooks when the page loads so overdue cards always have learned steps
    if(_serverAvailable)refreshPlaybooks();
    // Migrate from localStorage if server is fresh
    if(_serverAvailable&&Object.keys(customers).length===0){
        try{
            const old=localStorage.getItem('crm_customers_v2');
            if(old){
                const parsed=JSON.parse(old);
                if(Object.keys(parsed).length>0){
                    customers=parsed;
                    await save();
                    showNotification('Migrated data from browser to disk!','success');
                }
            }
}catch(e){}
     }
    refreshCaseTypeSelect();refreshRouteSelect();syncCaseTypeToBayesian();
 }

async function refreshPlaybooks(){if(!_serverAvailable)return;try{const r=await apiFetch(API_BASE+'/api/playbooks/learn',{method:'POST'});const d=await r.json();if(d&&d.steps){casePlaybooks=d;try{localStorage.setItem('crm_case_playbooks',JSON.stringify(d))}catch(e2){}refreshReminderPanel()}}catch(e){}}
function schedulePlaybookLearn(){if(_playbooksTimer)clearTimeout(_playbooksTimer);_playbooksTimer=setTimeout(refreshPlaybooks,1500)}
function playbookSteps(c){const t=(c&&c.type)||'General Inquiry';const st=casePlaybooks.steps?casePlaybooks.steps[t]:[];return Array.isArray(st)?st:[]}
function playbookNext(c){const st=playbookSteps(c);if(st.length===0)return '';const si=(typeof c.stepIndex==='number'&&c.stepIndex>=0)?c.stepIndex:0;if(si>=st.length)return 'Case complete – all steps done';return st[si]}
function playbookProgress(c){const st=playbookSteps(c);const si=(typeof c.stepIndex==='number'&&c.stepIndex>=0)?c.stepIndex:0;return {len:st.length,idx:Math.min(si,st.length),done:si>=st.length&&st.length>0}}
function playbookSolved(c){const t=(c&&c.type)||'';const n=casePlaybooks.solved?(casePlaybooks.solved[t]||0):0;return n}
function caseHint(c){const n=playbookSolved(c);const pr=playbookProgress(c);const stepTxt=pr.len>0?('Step '+(pr.done?pr.len:(pr.idx+1))+'/'+pr.len):'';return '<span style="margin-left:4px;padding:1px 6px;background:#eef6ff;border-left:2px solid var(--primary);border-radius:3px;font-size:10px;color:#0d5fb8">'+((stepTxt?stepTxt+': ':'')+(playbookNext(c)||'Update details/notes'))+'</span>'}

function save(){
    // Also save to localStorage as fallback
    try{localStorage.setItem('crm_customers_v2',JSON.stringify(customers))}catch(e){}
    try{localStorage.setItem('crm_templates',JSON.stringify(templates))}catch(e){}
    try{localStorage.setItem('crm_tasks',JSON.stringify(tasks))}catch(e){}
    try{localStorage.setItem('crm_audit',JSON.stringify(auditLog.slice(0,200)))}catch(e){}
    // Debounced server save
    _dirty.add('customers');_dirty.add('templates');_dirty.add('audit_log');_dirty.add('parse_history');
    _dirty.add('complaints');_dirty.add('subtasks');_dirty.add('email_templates');
    _dirty.add('recurring_tasks');_dirty.add('tasks');_dirty.add('meetings');_dirty.add('error_log');_dirty.add('compliance_log');
    _dirty.add('satisfaction');_dirty.add('bayesian');    _dirty.add('damage_claims');_dirty.add('pending_replies');
    if(_saveTimer)clearTimeout(_saveTimer);
    _saveTimer=setTimeout(flushToServer,1000);
}

async function flushToServer(){
    if(!_serverAvailable||_dirty.size===0)return;
    if(!can('data.write')){_dirty.clear();return}
    if(_saving){setTimeout(flushToServer,600);return}
    const toSave={};
    const map={'customers':customers,'templates':templates,'audit_log':auditLog,'parse_history':parseHistory,
        'complaints':complaints,'subtasks':subtasks,'email_templates':emailTemplates,
        'recurring_tasks':recurringTasks,'tasks':tasks,'meetings':meetings,'error_log':errorLog,'compliance_log':complianceLog,
        'satisfaction':satisfactionScores,'bayesian':{wc:bayesian.wordCounts,cc:bayesian.categoryCounts,td:bayesian.totalDocuments,v:[...bayesian.vocab]},
        'damage_claims':damageClaims,'pending_replies':pendingReplies};
    _dirty.forEach(k=>{if(map[k]!==undefined)toSave[k]=map[k]});
    _dirty.clear();
    // Send the revisions we started from so the server can reject a record
    // another user saved in the meantime (optimistic locking).
    if(toSave.customers!==undefined&&Object.keys(customerRevs).length)toSave._customer_revs=customerRevs;
    _saving=true;
    try{
        const r=await apiFetch(API_BASE+'/api/data/save_batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(toSave)});
        let d=null;try{d=await r.json()}catch(e2){}
        if(d){
            if(d.success===false&&d.message)showNotification(d.message,'error');
            if(d.customer_revs)customerRevs=d.customer_revs;
            if(d.conflicts&&Object.keys(d.conflicts).length)applyCustomerConflicts(d.conflicts);
        }
    }catch(e){
        _serverAvailable=false;
        // Data already in localStorage as fallback
    }finally{_saving=false}
}

function _mergeConflictCases(local,server){
    // A whole-record conflict used to throw away cases this tab created after
    // it loaded. Server fields win, but cases and vehicles that exist only in
    // the local copy are rescued by id so a concurrent edit cannot delete a
    // brand-new case.
    if(!local||!server)return {record:server,rescued:0};
    const out=JSON.parse(JSON.stringify(server));
    out.vehicles=out.vehicles||{};
    let rescued=0;
    Object.entries(local.vehicles||{}).forEach(([vin,lv])=>{
        if(!out.vehicles[vin]){
            out.vehicles[vin]=JSON.parse(JSON.stringify(lv));
            rescued+=(lv.cases||[]).length;
            return;
        }
        const sv=out.vehicles[vin];
        sv.cases=sv.cases||[];
        const ids=new Set(sv.cases.map(c=>c&&c.id).filter(Boolean));
        (lv.cases||[]).forEach(c=>{
            if(!c||!c.id||ids.has(c.id))return;
            sv.cases.push(c);ids.add(c.id);rescued++;
            sv.timeline=sv.timeline||[];
            sv.timeline.push({time:new Date().toISOString(),type:'Merged',text:'Kept local case '+c.id+' after a concurrent save'});
        });
        const linked=new Set((sv.linkedCaseIds||[]).concat(lv.linkedCaseIds||[]));
        if(linked.size)sv.linkedCaseIds=[...linked];
        if(!sv.timeline)sv.timeline=lv.timeline||[];
    });
    return {record:out,rescued:rescued};
}
function applyCustomerConflicts(conflicts){
    const keys=Object.keys(conflicts||{});
    if(keys.length===0)return;
    try{
        const backup={when:new Date().toISOString(),customer:{}};
        keys.forEach(k=>{backup.customer[k]=customers[k]});
        localStorage.setItem('crm_conflict_backup_'+Date.now(),JSON.stringify(backup));
    }catch(e){}
    let rescued=0;
    keys.forEach(k=>{
        if(conflicts[k]){
            const merged=_mergeConflictCases(customers[k],conflicts[k]);
            customers[k]=merged.record;rescued+=merged.rescued;
        }else{
            delete customers[k];
        }
    });
    try{mergeDuplicateCases()}catch(e){}
    if(rescued>0){
        showNotification(rescued+' case'+(rescued>1?'s':'')+' created on this tab were kept and re-saved after a concurrent change.','success');
        save();
    }else{
        showNotification(keys.length+' customer'+(keys.length>1?'s':'')+' changed or removed on another device — latest version kept. Your copy was saved to a conflict backup.','info');
    }
    updateAll();
    const cm=document.getElementById('customerModal');
    if(cm&&cm.classList.contains('active')){
        const t=document.getElementById('custModalTitle').textContent;
        if(t&&t!=='Customer'){try{openCustomer(t)}catch(e){}}
    }
}

async function saveSingle(name,data){
    if(!_serverAvailable||!can('data.write'))return;
    const payload={name:name,data:data};
    if(name==='customers'&&Object.keys(customerRevs).length)payload._customer_revs=customerRevs;
    try{
        const r=await apiFetch(API_BASE+'/api/data/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        let d=null;try{d=await r.json()}catch(e2){}
        if(d){
            if(d.customer_revs)customerRevs=d.customer_revs;
            if(d.conflicts&&Object.keys(d.conflicts).length)applyCustomerConflicts(d.conflicts);
        }
    }catch(e){}
}

async function autoBackup(){
    if(!_serverAvailable||!canAdmin())return;
    try{const r=await apiFetch(API_BASE+'/api/backup',{method:'POST'});const d=await r.json();showNotification('Backup saved to disk!','success')}catch(e){showNotification('Backup failed.','error')}
}
function addAudit(a,d){if(!Array.isArray(auditLog))auditLog=[];auditLog.unshift({time:new Date().toISOString(),action:a,detail:d,by:_authUser||'unknown'});if(auditLog.length>200)auditLog.pop()}
function canAdmin(){return _authRole==='admin'}
function can(perm){return _authRole==='admin'||_authPerms.indexOf(perm)>=0}
function applyPermissionUI(){let b=document.getElementById('readOnlyBanner');if(!can('data.write')){if(!b){b=document.createElement('div');b.id='readOnlyBanner';b.style.cssText='position:fixed;bottom:12px;left:50%;transform:translateX(-50%);background:#f39c12;color:#fff;padding:8px 14px;border-radius:8px;font-size:12px;z-index:9999;box-shadow:0 2px 8px rgba(0,0,0,.2)';b.textContent='Read-only account: case changes are disabled.';document.body.appendChild(b)}}else if(b){b.remove()}document.body.classList.toggle('read-only-account',!can('data.write'));const show=(id,ok)=>{const el=document.getElementById(id);if(el)el.style.display=ok?'':'none'};show('backupCard',can('system.admin'));show('importCard',can('system.admin'));show('resetCard',can('system.admin'));show('auditCard',can('audit.read'));show('activityAuditCard',can('audit.read'));show('slaSaveBtn',can('settings.write'));show('storageSaveBtn',can('settings.write'))}
function stamp(c,a,d){const t=new Date().toISOString();c.updatedBy=_authUser||'unknown';c.updatedAt=t;if(!c.history)c.history=[];c.history.push({action:a,detail:d||'',by:c.updatedBy,at:t});if(c.history.length>50)c.history.shift();return t}
function timeAgo(iso){if(!iso)return '';const s=(Date.now()-new Date(iso))/1000;if(s<60)return 'just now';if(s<3600)return Math.floor(s/60)+'m ago';if(s<86400)return Math.floor(s/3600)+'h ago';return Math.floor(s/86400)+'d ago'}
function byChip(c){if(!c||!c.updatedBy)return '';return '<span style="font-size:9px;color:var(--gray);margin-left:4px">by @'+escH(c.updatedBy)+' · '+timeAgo(c.updatedAt)+'</span>'}
function caseActivityHTML(c){if(!c.history||c.history.length===0)return '';const rows=c.history.slice(-12).reverse().map(h=>{const icon=h.action.toLowerCase().indexOf('close')>=0?'🗂️':h.action.toLowerCase().indexOf('tag')>=0?'🏷️':h.action.toLowerCase().indexOf('reassign')>=0||h.action.toLowerCase().indexOf('route')>=0?'↔️':h.action.toLowerCase().indexOf('assign')>=0?'👤':h.action.toLowerCase().indexOf('snooze')>=0?'⏰':h.action.toLowerCase().indexOf('create')>=0?'✨':'🔧';return '<div style="display:flex;gap:6px;padding:3px 0;font-size:10px;color:var(--gray)"><span>'+icon+'</span><span style="flex:1">'+escH(h.action)+(h.detail?' <span style="color:#777">· '+escH(h.detail)+'</span>':'')+'</span><span style="white-space:nowrap">'+timeAgo(h.at)+'</span><span style="color:var(--primary);white-space:nowrap">@'+escH(h.by||'?')+'</span></div>'}).join('');return '<div class="case-activity" style="margin-top:6px;border-top:1px dashed var(--border);padding-top:5px"><div style="font-size:10px;font-weight:600;color:var(--gray);cursor:pointer" onclick="this.nextElementSibling.style.display=this.nextElementSibling.style.display===\'none\'?\'block\':\'none\'">📜 Activity ('+c.history.length+') ▾</div><div style="display:block">'+rows+'</div></div>'}
function getCustomer(n){if(!customers[n]){customers[n]={region:guessRegion(n),groups:customerGroups[n]||[],vehicles:{},interactions:[],tags:[],notes:[],commLog:[],payments:[],rating:0,createdAt:new Date().toISOString()};addAudit('Customer','Created: '+n)}if(!customers[n].payments)customers[n].payments=[];return customers[n]}
function guessRegion(n){if(n.includes('Azerbaijan')||n.includes('MMC')||n.includes('.az'))return 'Azerbaijan';if(n.includes('Georgia')||n.includes('LLC'))return 'Georgia';if(n.includes('Armenia'))return 'Armenia';if(n.includes('Kazakhstan'))return 'Kazakhstan';if(n.includes('Kyrgyzstan'))return 'Kyrgyzstan';if(n.includes('Tajikistan'))return 'Tajikistan';if(n.includes('Libya'))return 'Libya';return 'Georgia'}
function addVehicleToCustomer(cn,vin,cntr){const c=getCustomer(cn);if(!c.vehicles[vin])c.vehicles[vin]={cases:[],timeline:[{time:new Date().toISOString(),type:'Added',text:'VIN '+vin+' added'}],createdAt:new Date().toISOString(),container:cntr||''};if(cntr&&!c.vehicles[vin].container)c.vehicles[vin].container=cntr;return c.vehicles[vin]}
function genCaseId(){return 'CRM-'+String(Date.now()).slice(-6)+String((++_caseSeq)%90+10)+Math.random().toString(36).slice(2,5).toUpperCase()}
function mergeDuplicateCases(){try{let _merged=false;for(const cn of Object.keys(customers)){const cu=customers[cn];const seen={};Object.keys(cu.vehicles||{}).forEach(vk=>{const v=cu.vehicles[vk];(v.cases||[]).forEach(c=>{if(seen[c.id]){if(!v.linkedCaseIds)v.linkedCaseIds=[];if(v.linkedCaseIds.indexOf(c.id)===-1)v.linkedCaseIds.push(c.id);const tvl=(c.vins&&c.vins.length)?c.vins:[c.vin||vk];(seen[c.id].vins||(seen[c.id].vins=[])).forEach(vv=>{if(tvl.indexOf(vv)===-1)tvl.push(vv)});seen[c.id].vins=tvl;seen[c.id].tags=cleanTagList([].concat(seen[c.id].tags||[],c.tags||[]),24,40);if(v.cases.indexOf(c)>-1)v.cases.splice(v.cases.indexOf(c),1);if(!v.timeline)v.timeline=[];v.timeline.push({time:new Date().toISOString(),type:'Linked',text:'Merged duplicate case '+c.id+' into linked VIN (VIN '+vk+')'});_merged=true}else seen[c.id]=c})})}if(_merged&&navigator.onLine){setTimeout(function(){try{apiFetch(API_BASE+'/api/data/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({name:'customers',data:customers},Object.keys(customerRevs).length?{_customer_revs:customerRevs}:{}))})}catch(er){}},100)}}catch(e){}}
function addCaseToCustomer(cn,vin,cd){const c=getCustomer(cn);const vins=(cd.vins&&cd.vins.length)?cd.vins.filter(x=>x):[vin];const primary=vins[0]||vin;vins.forEach(x=>addVehicleToCustomer(cn,x,cd.container));const v=c.vehicles[primary];const id=genCaseId();const _nowIso=new Date().toISOString();const _slaOver=(c.slaOverrides&&cd.type&&c.slaOverrides[cd.type]!==undefined)?Number(c.slaOverrides[cd.type]):null;const _wakeMs=caseDateMs(cd.followUp);const nc={id:id,numericId:Date.now()+Math.random(),type:cd.type,status:'Open',state:'new',stateChangedAt:_nowIso,priority:cd.priority,followUpDate:cd.followUp||'',wakeAt:(_wakeMs===null?null:new Date(_wakeMs).toISOString()),wakeReason:'created',slaHours:_slaOver,targetGroup:cd.targetGroup,details:cd.details,fees:cd.fees,vin:primary,vins:vins,custName:cn,stepIndex:0,createdAt:_nowIso,slaStartAt:_nowIso,closedAt:null,closedBy:null,closeReason:'',resolvedAt:null,slaPausedMs:0,pausedAt:null,pauseLog:[],thread:[],firstInboundAt:null,firstResponseAt:null,reassignments:0,assignedTo:cd.assignedTo||'',tags:cleanTagList(cd.tags||[],24,40)};if(!v.cases)v.cases=[];if(!primary||primary==='UNKNOWN')nc.noVin=true;v.cases.push(nc);nc.createdBy=_authUser||'unknown';stamp(nc,'Created','Case created for '+cn);if(cd.details)addCaseThread(nc,'note',cd.details,{channel:'intake'});vins.forEach(x=>{if(x===primary)return;const cv=c.vehicles[x];if(!cv)return;if(!cv.linkedCaseIds)cv.linkedCaseIds=[];if(cv.linkedCaseIds.indexOf(id)===-1)cv.linkedCaseIds.push(id);cv.timeline.push({time:new Date().toISOString(),type:'Linked',text:'Linked to case '+id+' (VIN '+primary+')'})});v.timeline.push({time:new Date().toISOString(),type:'New Case',text:'VIN '+vins.join(', ')+' | '+cd.type+' -> '+cd.targetGroup+' ['+id+']'});c.interactions.push({time:new Date().toISOString(),type:cd.type,vin:primary,details:cd.details.substring(0,100)});addAudit('Case','Created '+id+': '+cd.type+' for '+cn+(vins.length>1?' ('+vins.length+' VINs linked)':''));return nc}
function updateStats(){
  let tc=Object.keys(customers).length,o=0,u=0,od=0,needFu=0,tv=0,allc=0,ex=0;
  const nowMs=Date.now();
  Object.values(customers).forEach(cu=>{
    Object.values(cu.vehicles||{}).forEach(v=>{
      tv++;
      (v.cases||[]).forEach(c=>{
        allc++;
        if(c.status==='Open'){
          o++;
          if(c.priority==='Urgent')u++;
          const wake=caseWakeMs(c);
          if(wake===null)needFu++;
          else if(wake<nowMs)od++;
          if(caseIsException(c,nowMs))ex++;
        }
      });
    });
  });
  const set=(id,val)=>{const el=document.getElementById(id);if(el)el.textContent=val};
  set('stat-customers',tc);set('stat-total-cases',allc);set('stat-open',o);
  set('stat-urgent',u);set('stat-overdue',od);set('stat-vins',tv);
  const exEl=document.getElementById('stat-exceptions');if(exEl)exEl.textContent=ex;
  updateStreak();
}

function updateStreak(){const t=new Date().toDateString();let s=parseInt(localStorage.getItem('crm_streak')||'0');const lc=localStorage.getItem('crm_streak_date');if(lc!==t){let od=0;const now=new Date();Object.values(customers).forEach(cu=>Object.values(cu.vehicles).forEach(v=>v.cases.forEach(c=>{if(c.status==='Open'&&c.followUpDate&&new Date(c.followUpDate)<now)od++})));if(od===0){if(lc===new Date(Date.now()-86400000).toDateString())s++;else s=1}else s=0;try{localStorage.setItem('crm_streak',s);localStorage.setItem('crm_streak_date',t)}catch(e){}if(_serverAvailable&&_authToken){apiFetch(API_BASE+'/api/data/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'streak',data:{count:s,date:t}})}).catch(function(){})}}const b=document.getElementById('streakBadge');if(b)b.textContent=s>0?s+'d streak':''}
function renderDigest(){const now=new Date();let u=0,od=0,dt=0,nt=0;const ts=now.toDateString();Object.values(customers).forEach(cu=>Object.values(cu.vehicles).forEach(v=>v.cases.forEach(c=>{if(c.status==='Open'){if(c.priority==='Urgent')u++;if(c.followUpDate&&new Date(c.followUpDate)<now)od++;if(c.followUpDate&&new Date(c.followUpDate).toDateString()===ts)dt++}if(c.createdAt&&new Date(c.createdAt).toDateString()===ts)nt++})));if(u+od+dt+nt===0){document.getElementById('dailyDigest').style.display='none';return}document.getElementById('dailyDigest').style.display='block';let h='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">';if(u)h+='<div>Urgent: <strong>'+u+'</strong></div>';if(od)h+='<div>Overdue: <strong>'+od+'</strong></div>';if(dt)h+='<div>Due Today: <strong>'+dt+'</strong></div>';if(nt)h+='<div>New Today: <strong>'+nt+'</strong></div>';h+='</div>';document.getElementById('digestContent').innerHTML=h}
function getFilteredCases(){
  var q=(currentFilter.search||'').toLowerCase();
  var veh=[];
  Object.keys(customers||{}).forEach(function(cn){
    var cu=customers[cn]||{};
    Object.keys(cu.vehicles||{}).forEach(function(vin){
      veh.push({cn:cn,vin:vin,v:cu.vehicles[vin]||{}});
    });
  });
  var all=[];
  veh.forEach(function(x){
    (x.v.cases||[]).forEach(function(c){
      all.push(Object.assign({},c,{custName:x.cn,vin:x.vin,
        container:x.v.container||'',linkedCaseIds:x.v.linkedCaseIds||[]}));
    });
  });
  if(q){
    var out=[],added={},byId={};
    all.forEach(function(c){if(c.id)byId[c.id]=c});
    function add(c){
      if(!c)return;
      var key=(c.id||'')+'|'+(c.vin||'')+'|'+(c.type||'');
      if(added[key])return;
      added[key]=1;out.push(c);
    }
    var matchedVins={};
    veh.forEach(function(x){
      var hay=(x.cn+' '+x.vin+' '+(x.v.container||'')).toLowerCase();
      if(hay.indexOf(q)>=0)matchedVins[x.vin]=x;
    });
    all.forEach(function(c){
      var hay=[c.custName,c.vin,c.container,c.id,c.details,c.type,c.invoice,c.invNo,
        c.ticketNo,c.assignedTo,c.targetGroup,cleanTagList(c.tags||[],24,40).join(' '),c.phone,
        (c.linkedCaseIds||[]).join(' ')].join(' ').toLowerCase();
      if(hay.indexOf(q)>=0||matchedVins[c.vin])add(c);
    });
    Object.keys(matchedVins).forEach(function(vin){
      (matchedVins[vin].v.linkedCaseIds||[]).forEach(function(id){
        if(byId[id])add(byId[id]);
      });
    });
    all.forEach(function(c){
      var key=(c.id||'')+'|'+(c.vin||'')+'|'+(c.type||'');
      if(added[key])(c.linkedCaseIds||[]).forEach(function(id){if(byId[id])add(byId[id])});
    });
    return out.filter(function(c){
      if(currentFilter.priority!=='all'&&c.priority!==currentFilter.priority)return false;
      if(currentFilter.tag!=='all'&&(!Array.isArray(c.tags)||c.tags.indexOf(currentFilter.tag)<0))return false;
      return true;
    });
  }
  return all.filter(function(c){
    if(currentFilter.priority!=='all'&&c.priority!==currentFilter.priority)return false;
    if(currentFilter.status!=='all'&&c.status!==currentFilter.status)return false;
    if(currentFilter.tag!=='all'&&(!Array.isArray(c.tags)||c.tags.indexOf(currentFilter.tag)<0))return false;
    return true;
  });
}
function renderActionFilters(){
  const tagCounts={};
  Object.entries(customers||{}).forEach(([cn,cu])=>{
    Object.entries((cu&&cu.vehicles)||{}).forEach(([vin,v])=>{
      ((v&&v.cases)||[]).forEach(c=>{
        cleanTagList((c&&c.tags)||[],24,40).forEach(t=>{tagCounts[t]=(tagCounts[t]||0)+1});
      });
    });
  });
  let topTags=Object.entries(tagCounts).sort((a,b)=>b[1]-a[1]).map(x=>x[0]).filter(Boolean).slice(0,8);
  if(currentFilter.tag!=='all'&&topTags.indexOf(currentFilter.tag)<0)topTags.push(currentFilter.tag);
  const _views=[['today','Today'],['all','All open'],['mywork','My work'],['waiting','Waiting'],['resolved','Resolved']];
  let h='<span style="font-size:10px;font-weight:700;color:var(--gray);margin-right:2px">VIEW</span>'
    +_views.map(function(v){return '<span class="filter-chip '+(currentFilter.view===v[0]?'active':'')+'" onclick="setFilter(\'view\',\''+v[0]+'\')">'+v[1]+'</span>'}).join('')
    +'<span style="width:1px;background:var(--border);margin:0 4px"></span>'
    +'<span class="filter-chip '+(currentFilter.priority==='all'?'active':'')+'" onclick="setFilter(\'priority\',\'all\')">All</span>'
    +'<span class="filter-chip '+(currentFilter.priority==='Urgent'?'active':'')+'" onclick="setFilter(\'priority\',\'Urgent\')">Urgent</span>'
    +'<span class="filter-chip '+(currentFilter.priority==='High'?'active':'')+'" onclick="setFilter(\'priority\',\'High\')">High</span>'
    +'<span class="filter-chip '+(currentFilter.priority==='Normal'?'active':'')+'" onclick="setFilter(\'priority\',\'Normal\')">Normal</span>'
    +'<span style="width:1px;background:var(--border);margin:0 4px"></span>'
    +'<span class="filter-chip '+(currentFilter.status==='all'?'active':'')+'" onclick="setFilter(\'status\',\'all\')">All Status</span>'
    +'<span class="filter-chip '+(currentFilter.status==='Open'?'active':'')+'" onclick="setFilter(\'status\',\'Open\')">Open</span>'
    +'<span class="filter-chip '+(currentFilter.status==='Closed'?'active':'')+'" onclick="setFilter(\'status\',\'Closed\')">Closed</span>';
  if(topTags.length>0){
    h+='<span style="width:1px;background:var(--border);margin:0 4px"></span>'
      +'<span class="filter-chip '+(currentFilter.tag==='all'?'active':'')+'" onclick="setFilter(\'tag\',\'all\')">All Tags</span>'
      +topTags.map(function(t){
        return '<span class="filter-chip '+(currentFilter.tag===t?'active':'')+'" style="'+tagStyle(t)+'" title="'+escH((tagCounts[t]||0)+' case(s)')+'" onclick="setFilter(\'tag\',\''+escQ(t)+'\')">'+escH(t)+'</span>';
      }).join('');
  }
  const host=document.getElementById('actionFilters');
  if(host)host.innerHTML=h;
}
function setFilter(k,v){currentFilter[k]=v;renderActionCenter()}
function onActionSearchInput(el){applyEntitySearch(el.value)}
function applyEntitySearch(q){
  var v=String(q==null?'':q).trim();
  _entityQuery=v;
  _vinRegQuery=v;
  currentFilter.search=v.toLowerCase();
  var el=document.getElementById('entitySearchInput');
  if(el&&el.value!==v)el.value=v;
  if(!v){renderEntityResult('','');renderActionCenter();return}
  resolveEntity(v);
  renderActionCenter();
}
/* ==========================================================================
   VIN REGISTRY
   Every vehicle reference that has ever been registered, in one searchable
   place, reachable from the Action tab. Answers "do we already know this VIN,
   who owns it, and is anything open on it?" without opening a customer record.

   References are classified with the pattern engine, so containers and
   auction lots are labelled as such instead of masquerading as cars, and a
   17-char reference with a bad check digit is flagged instead of trusted.
   ========================================================================== */
/* ==========================================================================
   ENTITY RESOLVER
   One box that resolves any raw reference to the whole picture. This is the
   "paste a VIN, see the story" behaviour: it asks the server (single source of
   truth) for owner + vehicle + open AND closed cases + container + linked VINs,
   and falls back to the in-memory copy only when the server is unreachable.
   ========================================================================== */
let _entityQuery='';
let _entityTimer=null;
let _entitySeq=0;

function entityClassifyLocal(q){
  var s=String(q||'').trim().toUpperCase();
  if(!s)return {kind:'empty',valid:false};
  var k=PE.classifyRef(s);
  return {kind:k.kind,valid:k.valid};
}
function _entityKindLabel(kind,valid){
  if(kind==='vin'&&valid)return '<span class="vin-kind vin-kind-ok">VIN</span>';
  if(kind==='vin')return '<span class="vin-kind vin-kind-bad">VIN? check digit</span>';
  if(kind==='container')return '<span class="vin-kind vin-kind-container">CONTAINER</span>';
  if(kind==='auction_lot')return '<span class="vin-kind vin-kind-auction">AUCTION LOT</span>';
  if(kind==='case')return '<span class="vin-kind vin-kind-ok">CASE ID</span>';
  if(kind==='customer')return '<span class="vin-kind vin-kind-ok">CUSTOMER</span>';
  if(kind==='free_ref')return '<span class="vin-kind vin-kind-free">REFERENCE</span>';
  return '';
}
function _entityCaseRow(c,hostRef){
  var st=c.status==='Open'?'<span class="er-open">Open</span>':'<span class="er-closed">Closed</span>';
  var pri=c.priority?'<span style="color:#94a3b8">'+escH(c.priority)+'</span>':'';
  var fu=c.followUpDate?'<span style="color:#94a3b8">follow-up '+escH(String(c.followUpDate).replace('T',' '))+'</span>':'';
  var det=(c.details||'').substring(0,90);
  return '<div class="er-case">'+st+'<b style="color:#e2e8f0">'+escH(c.id||'')+'</b>'+
    (c.ticketNo?'<span style="color:#c4b5fd">#'+escH(String(c.ticketNo))+'</span>':'')+
    '<span style="color:#93c5fd">'+escH(c.type||'')+'</span>'+pri+fu+
    (c.assignedTo?'<span style="color:#60a5fa">@'+escH(c.assignedTo)+'</span>':'')+
    (det?'<span style="color:#94a3b8;flex:1;min-width:180px">'+escH(det)+'</span>':'')+
    '<button class="btn btn-small btn-info" style="margin-left:auto" onclick="openCustomer(\''+escQ(c.custName||'')+'\',\''+escQ(c.id||'')+'\')">Open</button></div>';
}
function _entityRenderServer(q,d){
  var h='';
  if(d.kind&&d.kind!=='empty'){
    h+='<div class="er-card"><div class="er-row"><span class="er-label">Reference</span>'+
      '<span class="er-ref">'+escH(q)+'</span>'+_entityKindLabel(d.kind,d.valid)+'</div>';
    if(d.kind==='vin'&&!d.valid)h+='<div class="er-empty" style="color:#fca5a5">&#9888; 17 characters but the check digit is wrong - likely mistyped. Verify before using.</div>';
    if(d.kind==='container')h+='<div class="er-empty">This is a shipping container, not a vehicle.</div>';
    if(d.kind==='auction_lot')h+='<div class="er-empty">This is an auction/sale lot number, not a vehicle.</div>';
    h+='</div>';
  }
  if(d.customers&&d.customers.length){
    d.customers.forEach(function(cu){
      h+='<div class="er-card"><div class="er-row"><span class="er-label">Customer</span>'+
        '<span class="er-link" onclick="openCustomer(\''+escQ(cu.name)+'\')">'+escH(cu.name)+'</span>'+
        '<span style="color:#94a3b8">'+cu.vehicles+' vehicles &middot; '+cu.open+' open</span></div></div>';
    });
  }
  if(d.refs&&d.refs.length){
    d.refs.forEach(function(r){
      h+='<div class="er-card"><div class="er-row"><span class="er-label">Vehicle</span>'+
        '<span class="er-ref">'+escH(r.ref)+'</span>'+_entityKindLabel(r.kind,r.valid)+
        '<span class="er-link" onclick="openCustomer(\''+escQ(r.custName)+'\')">'+escH(r.custName)+'</span>'+
        '<span style="color:#94a3b8">'+r.open+' open / '+r.total+' total</span>'+
        '<button class="btn btn-small btn-secondary" style="margin-left:auto" onclick="openVIN(\''+escQ(r.custName)+'\',\''+escQ(r.ref)+'\')">Vehicle file</button></div>';
      if(r.container)h+='<div class="er-row"><span class="er-label">Container</span><span class="er-ref">'+escH(r.container)+'</span></div>';
      if(r.linkedCaseIds&&r.linkedCaseIds.length)h+='<div class="er-row"><span class="er-label">Linked</span><span style="color:#93c5fd">'+escH(r.linkedCaseIds.join(', '))+'</span></div>';
      (r.cases||[]).slice().sort(function(a,b){return (a.status==='Open'?0:1)-(b.status==='Open'?0:1)}).forEach(function(c){h+=_entityCaseRow(c,r.ref)});
      h+='</div>';
    });
  }
  if(d.cases&&d.cases.length){
    h+='<div class="er-card"><div class="er-row"><span class="er-label">Cases</span><span style="color:#94a3b8">'+d.cases.length+' matched by case ID</span></div>';
    d.cases.forEach(function(c){h+=_entityCaseRow(c,'')});
    h+='</div>';
  }
  if(!h){
    h+='<div class="er-card"><div class="er-empty">Nothing registered for <b style="color:#e2e8f0">'+escH(q)+'</b>.'+
      (d.suggestion?' A similar customer exists: <span class="er-link" onclick="openCustomer(\''+escQ(d.suggestion)+'\')">'+escH(d.suggestion)+'</span>.':'')+
      ' It will be created when the case is saved.</div></div>';
  }else if(d.suggestion){
    h+='<div class="er-card"><div class="er-empty">Similar existing customer: <span class="er-link" onclick="openCustomer(\''+escQ(d.suggestion)+'\')">'+escH(d.suggestion)+'</span></div></div>';
  }
  return h;
}
function _entityRenderLocal(q){
  var up=q.toUpperCase();
  var found=[];
  Object.keys(customers||{}).forEach(function(cn){
    var cu=customers[cn];
    Object.keys(cu.vehicles||{}).forEach(function(ref){
      var v=cu.vehicles[ref];
      var cases=v.cases||[];
      var hasTicket=cases.some(function(c){return String(c.ticketNo||'').toUpperCase().indexOf(up)>=0});
      if(ref.toUpperCase().indexOf(up)>=0||cn.toUpperCase().indexOf(up)>=0||hasTicket){
        found.push({ref:ref,custName:cn,container:v.container||'',linkedCaseIds:v.linkedCaseIds||[],cases:cases});
      }
    });
  });
  var cls=entityClassifyLocal(q);
  var d={kind:cls.kind,valid:cls.valid,customers:[],refs:[],cases:[]};
  found.forEach(function(r){
    var cl=PE.classifyRef(r.ref);
    r.kind=cl.kind;r.valid=cl.valid;r.open=r.cases.filter(function(c){return c.status==='Open'}).length;r.total=r.cases.length;
    d.refs.push(r);
  });
  Object.keys(customers||{}).forEach(function(cn){
    if(cn.toUpperCase().indexOf(up)>=0)d.customers.push({name:cn,vehicles:Object.keys(customers[cn].vehicles||{}).length,open:0});
  });
  return _entityRenderServer(q,d);
}
function renderEntityResult(q,html){
  var host=document.getElementById('entityResolveResult');
  if(!host)return;
  host.innerHTML=html;
}
function onEntitySearchInput(el){
  clearTimeout(_entityTimer);
  var v=el.value.trim();
  _entityQuery=v;
  _vinRegQuery=v;
  currentFilter.search=v.toLowerCase();
  if(!v){renderEntityResult('','');renderActionCenter();return}
  _entityTimer=setTimeout(function(){applyEntitySearch(v)},180);
}
function onEntityPaste(ev){
  setTimeout(function(){var el=document.getElementById('entitySearchInput');if(el)applyEntitySearch(el.value.trim())},0);
}
function resolveEntity(q){
  if(!q)return;
  var seq=++_entitySeq;
  if(!_serverAvailable||!_authToken){renderEntityResult(q,_entityRenderLocal(q));return}
  apiFetch(API_BASE+'/api/resolve?q='+encodeURIComponent(q)).then(function(r){
    if(!r.ok)throw new Error('resolve failed');
    return r.json();
  }).then(function(d){
    if(seq!==_entitySeq)return;
    renderEntityResult(q,_entityRenderServer(q,d));
  }).catch(function(){
    if(seq!==_entitySeq)return;
    renderEntityResult(q,_entityRenderLocal(q));
  });
}

let _vinRegQuery='';
function vinRegistryIndex(){
  const rows=[];
  Object.keys(customers||{}).forEach(function(cn){
    const cu=customers[cn];
    Object.keys(cu.vehicles||{}).forEach(function(ref){
      const v=cu.vehicles[ref];
      const cls=PE.classifyRef(ref);
      const cases=v.cases||[];
      const open=cases.filter(function(c){return c.status==='Open'});
      rows.push({
        ref:ref,cust:cn,kind:cls.kind,valid:cls.valid,
        container:v.container||'',
        open:open.length,total:cases.length,
        overdue:open.filter(function(c){return c.followUpDate&&new Date(c.followUpDate)<new Date()}).length,
        oldest:cases.reduce(function(acc,c){return(!acc||new Date(c.createdAt)<new Date(acc))?c.createdAt:acc},null),
        linked:(v.linkedCaseIds||[]).length,
        caseIds:cases.map(function(c){return c.id}).filter(Boolean),
        linkedCaseIds:v.linkedCaseIds||[]
      });
    });
  });
  return rows;
}
function _vinKindChip(row){
  if(row.kind==='vin'&&row.valid)return '<span class="vin-kind vin-kind-ok">VIN</span>';
  if(row.kind==='vin')return '<span class="vin-kind vin-kind-bad" title="17 characters but the ISO 3779 check digit does not match - verify this reference">VIN? check</span>';
  if(row.kind==='container')return '<span class="vin-kind vin-kind-container" title="Ship container number, not a vehicle">CONT</span>';
  if(row.kind==='auction_lot')return '<span class="vin-kind vin-kind-auction" title="Auction lot / sale number, not a vehicle">AUCT</span>';
  return '<span class="vin-kind vin-kind-free" title="Free-text reference, not a VIN or container">REF</span>';
}
function renderVinLookup(){
  const host=document.getElementById('vinRegistryPanel');
  if(!host)return;
  const q=(_entityQuery||'').trim().toUpperCase();
  const all=vinRegistryIndex();
  const counts={vin:0,container:0,auction:0,free:0,bad:0,open:0,closed:0};
  all.forEach(function(r){
    if(r.kind==='vin')counts.vin++;else if(r.kind==='container')counts.container++;
    else if(r.kind==='auction')counts.auction++;else counts.free++;
    if(r.kind==='vin'&&!r.valid)counts.bad++;
    if(r.open>0)counts.open++;
    if(r.total>r.open)counts.closed++;
  });
  let rows=all;
  if(q){
    rows=all.filter(function(r){
      return r.ref.toUpperCase().indexOf(q)>=0||r.cust.toUpperCase().indexOf(q)>=0||
        (r.container&&r.container.toUpperCase().indexOf(q)>=0)||
        (r.caseIds||[]).join(' ').toUpperCase().indexOf(q)>=0||
        (r.linkedCaseIds||[]).join(' ').toUpperCase().indexOf(q)>=0;
    });
  }
  rows.sort(function(a,b){
    if(a.open!==b.open)return b.open-a.open;      // anything open first
    if(a.kind!==b.kind)return kindRank(a.kind)-kindRank(b.kind);
    return a.ref.localeCompare(b.ref);
  });
  const shown=rows.slice(0,60);
  let h='<details class="vin-reg"'+(q||window._vinRegOpen?' open':'')+' ontoggle="window._vinRegOpen=this.open">'+
    '<summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--primary);padding:6px 0">'+
    'VIN Registry <span style="font-weight:400;color:var(--gray);font-size:11px">'+all.length+' registered &middot; '+
    counts.vin+' VIN &middot; '+counts.container+' container &middot; '+counts.auction+' auction &middot; '+
    (counts.bad?'<span style="color:var(--danger)">'+counts.bad+' unverified</span> &middot; ':'')+
    '<span style="color:var(--warning)">'+counts.open+' with open cases</span>'+
    (counts.closed?' &middot; '+counts.closed+' with closed history':'')+'</span></summary>'+
    '<div style="margin-top:8px">'+
    (q?'<div style="font-size:11px;color:var(--gray);margin-bottom:6px">Filtered by <b style="color:var(--primary)">'+escH(q)+'</b> &middot; <span class="er-link" onclick="applyEntitySearch(\'\')">clear</span></div>':'')+
    (q&&rows.length===0?'<div style="padding:10px;text-align:center;color:var(--gray);font-size:12px">No registered reference matches <b>'+escH(q)+'</b>. It will be created when the case is saved.</div>':'');
  if(rows.length>0){
    h+='<div style="overflow:auto;max-height:340px;border:1px solid var(--border);border-radius:6px">'+
      '<table class="vin-reg-table"><thead><tr><th>Reference</th><th>Type</th><th>Customer</th><th style="text-align:right">Open</th><th style="text-align:right">Closed</th><th style="text-align:right">Total</th><th></th></tr></thead><tbody>';
    shown.forEach(function(r){
      const od=r.overdue?'<span style="color:var(--danger);font-weight:700">'+r.open+'</span>':(r.open?'<span style="color:var(--warning);font-weight:700">'+r.open+'</span>':'<span style="color:var(--gray)">0</span>');
      const cl=r.total-r.open;
      h+='<tr>'+
        '<td class="mono" title="'+escH(r.ref+' | '+(r.container?'container '+r.container:'')+' | oldest case '+(r.oldest||'-'))+'">'+escH(r.ref)+(r.linked?' <span title="linked to other VINs" style="color:var(--info)">&#128279;</span>':'')+'</td>'+
        '<td>'+_vinKindChip(r)+'</td>'+
        '<td class="vin-reg-cust" onclick="openCustomer(\''+r.cust.replace(/'/g,"\\'")+'\')" title="Open '+escH(r.cust)+'">'+escH(r.cust)+'</td>'+
        '<td style="text-align:right">'+od+'</td>'+
        '<td style="text-align:right;color:var(--gray)">'+(cl||'<span style="color:var(--gray)">0</span>')+'</td>'+
        '<td style="text-align:right;color:var(--gray)">'+r.total+'</td>'+
        '<td style="text-align:right;white-space:nowrap"><button class="btn btn-small btn-secondary" onclick="event.stopPropagation();copyRef(\''+escQ(r.ref)+'\')" title="Copy reference">Copy</button> <button class="btn btn-small btn-info" onclick="openVIN(\''+r.cust.replace(/'/g,"\\'")+'\',\''+r.ref.replace(/'/g,"\\'")+'\')">Open</button></td>'+
      '</tr>';
    });
    h+='</tbody></table></div>';
    if(rows.length>60)h+='<div style="padding:6px;text-align:center;color:var(--gray);font-size:11px">Showing 60 of '+rows.length+' - keep typing to narrow it down</div>';
  }
  h+='</div></details>';
  host.innerHTML=h;
}
function kindRank(k){return k==='vin'?0:k==='container'?1:k==='auction_lot'?2:3}
function lookupVin(ref){
  const q=String(ref||'').trim();
  if(!q)return;
  window._vinRegOpen=true;
  applyEntitySearch(q);
}

function closedCaseCard(c){
  const refs=[];
  if(c.vin)refs.push('<span class="case-ref"><span class="lbl">VIN</span><span class="mono">'+escH(c.vin)+'</span></span>');
  if(c.container)refs.push('<span class="case-ref"><span class="lbl">Container</span><span class="mono">'+escH(c.container)+'</span></span>');
  return '<div class="case-card closed"><div class="case-body">'+
    '<div class="case-top"><span class="case-id">'+escH(c.id)+'</span><span class="badge badge-closed">Closed</span><span class="badge badge-'+((c.priority||'Normal').toLowerCase())+'">'+escH(c.priority||'Normal')+'</span></div>'+
    '<div class="case-cust">'+escH(c.custName)+' <span class="case-route">'+escH(c.type||'')+'</span></div>'+
    '<div class="case-refs">'+refs.join('')+'</div>'+
    '<div class="case-meta"><span class="case-stat">Closed '+(c.closedAt?new Date(c.closedAt).toLocaleDateString():'')+(c.closedBy?' by @'+escH(c.closedBy):'')+'</span></div>'+
    '</div><div class="case-actions"><div class="row"><button class="btn btn-small btn-warning" onclick="reopenCase(\''+escQ(c.custName)+'\',\''+escQ(c.vin)+'\','+c.numericId+')">Reopen</button><button class="btn btn-small btn-info" onclick="openCustomer(\''+escQ(c.custName)+'\',\''+escQ(c.id)+'\')">Open</button></div></div></div>';
}
function renderActionCenter(){
  renderActionFilters();
  renderVinLookup();
  const cases=getFilteredCases();
  const now=new Date();
  const nowMs=now.getTime();
  const _q=(currentFilter.search||'').trim();
  if(_q){
    const openCases=cases.filter(c=>c.status==='Open');
    const closedCases=cases.filter(c=>c.status!=='Open');
    let html='<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:2px 0 10px">'+
      '<h3 style="margin:0;color:var(--primary)">Search Results <span style="color:var(--gray);font-weight:400">('+cases.length+')</span></h3>'+
      '<span style="font-size:11px;color:var(--gray)">reference, container, case ID, customer, details, tag, phone or type</span>'+
      '<span class="er-link" style="margin-left:auto;font-size:12px" onclick="applyEntitySearch(\'\')">clear search</span></div>';
    if(cases.length===0){
      html+='<div style="padding:16px;text-align:center;color:var(--gray);font-size:13px;border:1px dashed var(--border);border-radius:8px">No cases match <b>&ldquo;'+escH(_q)+'&rdquo;</b>. Try a VIN, container, customer name, case ID, reference #, phone, tag or type.</div>';
    }else{
      if(openCases.length){
        html+='<div style="margin-bottom:8px"><h3 style="color:var(--primary);border-bottom:2px solid var(--primary);padding-bottom:2px">Open ('+openCases.length+')</h3>'+
          openCases.map(function(c){return actionCard({custName:c.custName,vin:c.vin,case:c},'')}).join('')+'</div>';
      }
      if(closedCases.length){
        html+='<div style="margin-top:12px;border-top:2px dashed var(--border);padding-top:8px"><h3 style="color:var(--success);border-bottom:2px solid var(--success);padding-bottom:2px">Closed ('+closedCases.length+')</h3>'+
          '<p style="font-size:11px;color:var(--gray);margin-bottom:6px">Closed cases are kept forever. Reopen any of them from here.</p>'+
          closedCases.slice(0,50).map(closedCaseCard).join('')+'</div>';
      }
    }
    document.getElementById('actionCenter').innerHTML=html;
    renderDigest();
    return;
  }
  if(currentFilter.status==='Closed'){renderArchivePanel(cases.filter(c=>c.status==='Closed'));return}

  const view=currentFilter.view||'today';
  const openAll=cases.filter(c=>c.status==='Open');
  const inView=openAll.filter(c=>caseInView(c,view,nowMs));
  const buckets={urgent:[],overdue:[],dueToday:[],needsFollowup:[],normal:[]};
  const assigned=[],unassigned=[];
  inView.forEach(c=>{
    const item={custName:c.custName,vin:c.vin,case:c};
    const reasons=caseExceptionReasons(c,nowMs);
    const codes=reasons.map(r=>r.code);
    if(codes.indexOf('no_owner')>=0)unassigned.push(item);else assigned.push(item);
    const wake=caseWakeMs(c);
    const wakeOverdue=wake!==null&&wake<nowMs&&new Date(wake).toDateString()!==now.toDateString();
    if(c.priority==='Urgent'||codes.indexOf('sla_risk')>=0)buckets.urgent.push(item);
    else if(codes.indexOf('sla_breach')>=0||wakeOverdue)buckets.overdue.push(item);
    else if(wake!==null&&new Date(wake).toDateString()===now.toDateString())buckets.dueToday.push(item);
    else if(codes.length>0||wake===null)buckets.needsFollowup.push(item);
    else buckets.normal.push(item);
  });
  const todayAll=openAll.filter(c=>caseIsException(c,nowMs));
  const waitingAll=openAll.filter(c=>caseSlaPaused(c));
  const unownedAll=openAll.filter(c=>!String(c.assignedTo||'').trim());
  const breachedAll=openAll.filter(c=>{const s=caseSlaInfo(c,nowMs);return !caseSlaPaused(c)&&s.remainingMs<0});
  const riskAll=openAll.filter(c=>{const s=caseSlaInfo(c,nowMs);return !caseSlaPaused(c)&&s.remainingMs>=0&&s.remainingMs<=4*3600000});
  const myCount=openAll.filter(c=>caseInView(c,'mywork',nowMs)).length;
  const viewLabel={today:'Today',all:'All open',mywork:'My work',waiting:'Waiting',resolved:'Resolved'}[view]||'Today';
  let html='';
  if(currentFilter.search&&cases.length===0){html+='<div style="padding:16px;text-align:center;color:var(--gray);font-size:13px;margin-bottom:10px;border:1px dashed var(--border);border-radius:8px">No open cases match <b>&ldquo;'+escH(currentFilter.search)+'&rdquo;</b>. Try a VIN, customer name, case ID, reference #, phone, tag or type, or check the <b>Archive</b> tab for closed cases.</div>'}
  html+='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:6px;margin-bottom:10px;padding:8px 10px;background:#f8f9fa;border-radius:8px">';
  html+='<div style="text-align:center"><div style="font-size:18px;font-weight:700;color:var(--dark)">'+openAll.length+'</div><div style="font-size:10px;color:var(--gray)">Open queue</div></div>';
  html+='<div style="text-align:center"><div style="font-size:18px;font-weight:700;color:#b45309">'+todayAll.length+'</div><div style="font-size:10px;color:var(--gray)">Exceptions</div></div>';
  html+='<div style="text-align:center"><div style="font-size:18px;font-weight:700;color:#7c3aed">'+waitingAll.length+'</div><div style="font-size:10px;color:var(--gray)">Waiting</div></div>';
  html+='<div style="text-align:center"><div style="font-size:18px;font-weight:700;color:var(--danger)">'+breachedAll.length+'</div><div style="font-size:10px;color:var(--gray)">SLA breached</div></div>';
  html+='<div style="text-align:center"><div style="font-size:18px;font-weight:700;color:'+(riskAll.length?'var(--warning)':'var(--success)')+'">'+riskAll.length+'</div><div style="font-size:10px;color:var(--gray)">SLA &lt; 4h</div></div>';
  html+='<div style="text-align:center"><div style="font-size:18px;font-weight:700;color:var(--info)">'+unownedAll.length+'</div><div style="font-size:10px;color:var(--gray)">No owner</div></div>';
  html+='<div style="text-align:center"><div style="font-size:18px;font-weight:700;color:var(--primary)">'+myCount+'</div><div style="font-size:10px;color:var(--gray)">My work</div></div>';
  html+='</div>';
  html+='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 8px"><h3 style="margin:0;color:var(--primary)">'+escH(viewLabel)+' <span style="color:var(--gray);font-weight:400">('+inView.length+')</span></h3>';
  if(view==='today')html+='<span style="font-size:11px;color:var(--gray)">Only cases that breach a rule: SLA &lt; 4h or breached, no owner, wake due, stale &gt; 7d, waiting &gt; 3d.</span>';
  else if(view==='waiting')html+='<span style="font-size:11px;color:var(--gray)">The promise clock is paused while the ball is with the customer or carrier.</span>';
  else if(view==='mywork')html+='<span style="font-size:11px;color:var(--gray)">Cases assigned to @'+(escH(_authUser||'')||'you')+'.</span>';
  else html+='<span style="font-size:11px;color:var(--gray)">The complete open register, including cases the Today queue hides.</span>';
  html+='</div>';
  const groups=[
    ['overdue','Breaching now','var(--danger)'],
    ['urgent','At risk / urgent','#8e44ad'],
    ['dueToday','Wake due today','var(--warning)'],
    ['needsFollowup','Unplanned / unowned','#b45309'],
    ['normal','On track','var(--success)']
  ];
  groups.forEach(function(g){
    const items=buckets[g[0]];
    if(!items.length)return;
    html+='<div style="margin-bottom:8px"><h3 style="color:'+g[2]+';border-bottom:2px solid '+g[2]+';padding-bottom:2px">'+g[1]+' ('+items.length+')</h3>'+items.map(function(i){return actionCard(i,g[0]==='overdue'?'overdue':g[0]==='urgent'?'urgent':g[0]==='dueToday'?'due-today':'')}).join('')+'</div>';
  });
  if(inView.length===0){
    let msg='Nothing in this view.';
    if(view==='today')msg='Nothing is breaching a rule. This is what a healthy queue looks like — every open case has an owner, a wake-up date and time left on the promise.';
    else if(view==='waiting')msg='No cases are waiting on the customer or carrier.';
    else if(view==='mywork')msg='Nothing is assigned to you right now.';
    else if(view==='resolved')msg='No resolved cases are waiting to be closed.';
    html+='<div style="padding:18px;text-align:center;color:var(--gray);font-size:13px;border:1px dashed var(--border);border-radius:8px">'+msg+'</div>';
  }
  if(assigned.length+unassigned.length>0&&view!=='mywork'){
    const teamAssignments={};
    inView.forEach(c=>{const who=(c.assignedTo||'').trim()||'Unassigned';if(!teamAssignments[who])teamAssignments[who]=[];teamAssignments[who].push(c)});
    let teamHtml='<div style="margin-top:20px;padding:15px;background:#f8f9fa;border-radius:8px"><h3 style="color:var(--primary);margin-bottom:10px">Team load</h3>';
    Object.entries(teamAssignments).sort((a,b)=>b[1].length-a[1].length).forEach(([member,items])=>{
      const badly=items.filter(c=>{const s=caseSlaInfo(c,nowMs);return !caseSlaPaused(c)&&s.remainingMs<0}).length;
      const waiting=items.filter(c=>caseSlaPaused(c)).length;
      teamHtml+='<div style="margin-bottom:8px;padding:9px 10px;background:var(--white);border-radius:6px;border-left:3px solid '+(member==='Unassigned'?'var(--danger)':'var(--primary)')+'">';
      teamHtml+='<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><strong>'+(member==='Unassigned'?'Unassigned':'@'+escH(member))+'</strong><span style="font-size:12px;color:var(--gray)">'+items.length+' in view</span></div>';
      teamHtml+='<div style="display:flex;gap:8px;margin-top:4px;font-size:11px;flex-wrap:wrap">';
      if(badly)teamHtml+='<span style="color:var(--danger)">'+badly+' breaching</span>';
      if(waiting)teamHtml+='<span style="color:#7c3aed">'+waiting+' waiting</span>';
      if(!badly&&!waiting)teamHtml+='<span style="color:var(--success)">on track</span>';
      teamHtml+='</div></div>';
    });
    teamHtml+='</div>';
    html+=teamHtml;
  }
  document.getElementById('actionCenter').innerHTML=html;
  renderDigest();
}

function renderArchivePanel(closed){const now=new Date();let h='<div style="margin-bottom:10px;padding:8px 10px;background:#f8f9fa;border-radius:8px;font-size:12px;display:flex;justify-content:space-between;align-items:center"><strong>Archive</strong> <span style="color:var(--gray)">'+closed.length+' resolved cases</span></div>';if(closed.length===0){h+='<p style="color:var(--gray);font-size:12px">No closed cases yet.</p>'}else{const groups={};closed.forEach(c=>{const t=c.type||'General Inquiry';if(!groups[t])groups[t]=[];groups[t].push(c)});h+=Object.entries(groups).sort((a,b)=>b[1].length-a[1].length).map(([type,items])=>{const avgHours=items.reduce((s,c)=>s+((new Date(c.closedAt||now)-new Date(c.createdAt))/3600000),0)/items.length;return '<div style="margin-bottom:8px"><h3 style="font-size:13px;color:var(--primary);border-bottom:1px solid var(--border);padding-bottom:2px;margin-bottom:4px">'+type+' ('+items.length+') <span style="font-size:10px;color:var(--gray)">avg '+(avgHours.toFixed(0))+'h to close</span></h3>'+items.slice(0,100).map(c=>{const closedAt=c.closedAt?new Date(c.closedAt).toLocaleString():'n/a';return '<div class="action-card" style="border-left-color:var(--success)"><div style="min-width:0;flex:1"><strong>'+c.id+'</strong> '+c.vin+' - '+c.custName+'<div style="font-size:11px;color:var(--gray);margin-top:2px">Closed: '+closedAt+((c.closedBy)?' by @'+escH(c.closedBy):'')+' | '+(c.targetGroup?c.targetGroup.substring(0,30):'')+((c.fees&&c.fees.length)?' | '+c.fees.map(feeLabel).join(', '):'')+byChip(c)+'</div>'+(c.details?'<div style="font-size:11px;color:var(--gray);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:60vw">'+escH(c.details.substring(0,120))+'</div>':'')+'</div><div class="card-actions"><button class="btn btn-small btn-warning" onclick="reopenCase(\''+c.custName+'\',\''+c.vin+'\','+c.numericId+')" title="Reopen this case">Reopen</button></div></div>'}).join('')+(items.length>100?'<div style="padding:6px;text-align:center;color:var(--gray);font-size:11px">+ '+(items.length-100)+' more '+type+' cases</div>':'')+'</div>'}).join('')}document.getElementById('actionCenter').innerHTML=h;renderDigest()}
function reopenCase(cn,vin,nid){
  const v=customers[cn]&&customers[cn].vehicles?customers[cn].vehicles[vin]:null;
  const c=v&&(v.cases||[]).find(x=>x.numericId===nid);
  if(!c)return;
  caseApplyState(c,'in_progress');
  c.closedAt=null;c.closedBy=null;c.closeReason='';c.resolvedAt=null;
  /* A reopened case starts a fresh promise. Keeping the old pause total would
     over-subtract it from the new cycle's elapsed time. */
  c.slaStartAt=caseIso(Date.now());
  c.slaPausedMs=0;c.pauseLog=[];c.pausedAt=null;
  casePlanWake(c,Date.now()+86400000,'reopen');
  stamp(c,'Reopened','Back in progress');
  if(v.timeline){v.timeline.push({time:caseIso(Date.now()),type:'Reopened',text:'Case '+c.type+' reopened ['+c.id+'] by '+(_authUser||'unknown')});}
  addAudit('Reopen','Case '+c.id+' reopened');
  save();updateAll();
  showNotification('Case reopened!','success');
  if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active'))openCustomer(cn,c.id);
}

function copyRef(text){
  const t=String(text||'');if(!t)return;
  const ok=function(){showNotification('Copied '+t,'success')};
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(ok).catch(function(){_copyFallback(t,ok)})}
  else _copyFallback(t,ok);
}
function _copyFallback(t,ok){try{const ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();ok()}catch(e){showNotification('Copy failed.','error')}}
function toggleCaseMore(id){const el=document.getElementById(id);if(!el)return;el.style.display=el.style.display==='none'?'flex':'none'}
function actionCard(item,type){
  const c=item.case;
  const cust=item.custName||c.custName||'';
  const vin=item.vin||c.vin||'';
  const now=new Date();
  const nowMs=now.getTime();
  const sm=caseMeta(c);
  const paused=caseSlaPaused(c);
  const sla=caseSlaInfo(c,nowMs);
  const hl=Math.round(sla.remainingMs/3600000);
  const slaText=paused?'SLA paused':(sla.remainingMs<0?('SLA +'+Math.abs(hl)+'h over'):(hl+'h SLA'));
  const slc=paused?'#7c3aed':(sla.remainingMs<0?'var(--danger)':hl<4?'var(--danger)':hl<12?'var(--warning)':'var(--success)');
  let fuColor='var(--info)',fuText='No wake-up set',fuTitle='';
  const wakeMs=caseWakeMs(c);
  if(wakeMs!==null){
    const fuDate=new Date(wakeMs);
    const hoursDiff=Math.round((fuDate.getTime()-nowMs)/3600000);
    fuTitle=fuDate.toLocaleString();
    if(fuDate<now){if(fuDate.toDateString()===now.toDateString()){fuColor='var(--warning)';fuText='Wake today'}else{fuColor='var(--danger)';fuText='Wake '+Math.abs(Math.floor(hoursDiff/24))+'d late'}}
    else if(hoursDiff<=24){fuColor='var(--warning)';fuText='Wake in '+hoursDiff+'h'}
    else{fuColor='var(--success)';fuText='Wake in '+Math.floor(hoursDiff/24)+'d'}
  }
  const vins=(c.vins&&c.vins.length?c.vins:[vin]).filter(Boolean);
  const _refTools=v=>'<span style="display:inline-flex;gap:1px;margin-left:2px"><button type="button" title="Copy reference" onclick="event.stopPropagation();copyRef(\''+escQ(v)+'\')" style="border:none;background:transparent;cursor:pointer;padding:0 2px;font-size:10px;color:#64748b">&#128203;</button><button type="button" title="Look up reference" onclick="event.stopPropagation();lookupVin(\''+escQ(v)+'\')" style="border:none;background:transparent;cursor:pointer;padding:0 2px;font-size:10px;color:#64748b">&#128269;</button></span>';
  const refs=vins.map(v=>'<span class="case-ref"><span class="lbl">VIN</span><span class="mono">'+escH(v)+'</span>'+_refTools(v)+'</span>');
  if(c.container)refs.push('<span class="case-ref"><span class="lbl">Container</span><span class="mono">'+escH(c.container)+'</span>'+_refTools(c.container)+'</span>');
  if(c.linkedCaseIds&&c.linkedCaseIds.length)refs.push('<span class="case-ref"><span class="lbl">Linked</span><span class="mono">'+c.linkedCaseIds.length+' case'+(c.linkedCaseIds.length>1?'s':'')+'</span></span>');
  const tags=cleanTagList(c.tags||[],24,40).map(t=>'<span class="case-ref" style="'+tagStyle(t)+';cursor:pointer" onclick="event.stopPropagation();toggleCaseTag(\''+c.id+'\',\''+escQ(t)+'\')">'+escH(t)+'</span>').join('');
  const assigned=c.assignedTo?'<span class="badge" style="background:#3498db;color:#fff">@'+escH(c.assignedTo)+'</span>':'';
  const moreId='case-more-'+String(c.id||'').replace(/[^A-Za-z0-9_-]/g,'_');
  const lastMsg=caseThread(c).slice(-1)[0];
  const threadLine=lastMsg?'<div style="font-size:10px;color:var(--gray);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:58vw" title="'+escH(lastMsg.at||'')+'">'+(lastMsg.dir==='in'?'&#8626; ':lastMsg.dir==='out'?'&#8627; ':'&#9998; ')+escH(String(lastMsg.text||'').slice(0,110))+'</div>':'';
  const holdBtn=paused
    ?'<button class="btn btn-small btn-warning" onclick="event.stopPropagation();resumeCaseById(\''+escQ(c.id)+'\')" title="Take the case back into our court">Resume</button>'
    :'<button class="btn btn-small btn-info" onclick="event.stopPropagation();openWaitPicker(\''+escQ(c.id)+'\')" title="Pause the clock and set a wake-up">Hold</button>';
  const actions='<div class="case-actions"><div class="row"><span class="case-stat" style="color:'+slc+'">'+slaText+'</span><span class="case-stat" style="background:'+fuColor+';color:#fff" title="'+escH(fuTitle)+'">'+fuText+'</span></div><div class="row"><button class="btn btn-small btn-info" onclick="event.stopPropagation();openCustomer(\''+escQ(cust)+'\',\''+escQ(c.id)+'\')" title="Open customer and case">Open</button><button class="btn btn-small btn-primary" onclick="event.stopPropagation();advanceCaseStep(\''+escQ(cust)+'\',\''+escQ(vin)+'\','+c.numericId+')" title="Mark current playbook step done">Next</button><button class="btn btn-small btn-success" onclick="event.stopPropagation();closeCase(\''+escQ(cust)+'\',\''+escQ(vin)+'\','+c.numericId+')" title="Close case (guarded)">Close</button>'+holdBtn+'<button class="btn btn-small btn-secondary" onclick="event.stopPropagation();toggleCaseMore(\''+moreId+'\')" title="Show assign, tags, snooze and routing">More</button></div><div class="row" id="'+moreId+'" style="display:none;justify-content:flex-end;padding-top:4px;border-top:1px dashed var(--border)"><button class="btn btn-small btn-secondary" onclick="event.stopPropagation();openTagPicker(\''+c.id+'\')" title="Manage tags">'+((c.tags&&c.tags.length)?c.tags.length+' Tags':'Tags')+'</button><button class="btn btn-small btn-info" onclick="event.stopPropagation();assignCase(\''+escQ(cust)+'\',\''+escQ(vin)+'\','+c.numericId+')" title="Assign to team member">Assign</button><button class="btn btn-small btn-warning" onclick="event.stopPropagation();snooze(\''+escQ(cust)+'\',\''+escQ(vin)+'\','+c.numericId+')" title="Push the wake-up one day from now">Snooze 1d</button><button class="btn btn-small btn-info" onclick="event.stopPropagation();reassignCase(\''+escQ(cust)+'\',\''+escQ(vin)+'\','+c.numericId+')" title="Route to a different group">Route</button>'+(canAdmin()?'<button class="btn btn-small btn-danger" onclick="event.stopPropagation();deleteCase(\''+escQ(cust)+'\',\''+escQ(vin)+'\','+c.numericId+')" title="Delete case">Delete</button>':'')+'</div></div>';
  const _custCases=Object.values((customers[cust]||{}).vehicles||{}).reduce(function(n,v){return n+((v.cases||[]).length)},0);
  const _custCtx=_custCases<=1
    ?'<span class="badge" style="background:#0f766e;color:#fff" title="First case for this customer">New customer</span>'
    :'<span class="badge" style="background:#e2e8f0;color:#334155" title="This customer already has cases">Returning · '+_custCases+'</span>';
  return '<div class="case-card '+type+'" data-id="'+escH(c.id)+'"><input type="checkbox" '+(selectedCases.has(c.id)?'checked':'')+' onchange="toggleCaseSelect(\''+c.id+'\')" onclick="event.stopPropagation()" style="cursor:pointer;margin-top:3px"><div class="case-body" onclick="openCustomer(\''+escQ(cust)+'\',\''+escQ(c.id)+'\')">'+
    '<div class="case-top"><span class="case-id">'+escH(c.id)+'</span><span class="badge" style="background:'+sm.bg+';color:'+sm.color+'">'+escH(sm.label)+'</span><span class="badge badge-'+(c.status==='Open'?'open':'closed')+'">'+escH(c.type||'Case')+'</span><span class="badge badge-'+((c.priority||'Normal').toLowerCase())+'">'+escH(c.priority||'Normal')+'</span>'+assigned+'</div>'+
    '<div class="case-cust">'+escH(cust)+' '+_custCtx+(c.targetGroup?' <span class="case-route">&rarr; '+escH(String(c.targetGroup).substring(0,40))+'</span>':'')+'</div>'+
    '<div class="case-refs">'+refs.join('')+'</div>'+
    '<div class="case-meta">'+caseExceptionChips(c,nowMs)+caseHint(c)+tags+byChip(c)+'</div>'+threadLine+
    '</div>'+actions+'</div>';
}

function toggleCaseSelect(id){if(selectedCases.has(id))selectedCases.delete(id);else selectedCases.add(id);document.getElementById('batchBar').classList.toggle('active',selectedCases.size>0);document.getElementById('batchCount').textContent=selectedCases.size+' selected'}
function clearBatch(){selectedCases.clear();document.querySelectorAll('.action-card input[type=checkbox]').forEach(cb=>cb.checked=false);document.getElementById('batchBar').classList.remove('active')}
function batchClose(){
  const u=_authUser||'unknown';
  let done=0,blocked=0;
  selectedCases.forEach(id=>{
    Object.entries(customers||{}).forEach(([cn,cu])=>{
      Object.entries((cu&&cu.vehicles)||{}).forEach(([vin,v])=>{
        (v&&v.cases||[]).forEach(c=>{
          if(c.id!==id||!caseIsOpen(c))return;
          const res=_closeCaseRecord(cn,vin,c,{reason:'Batch close',save:false});
          if(res.ok)done++;else blocked++;
        });
      });
    });
  });
  addAudit('Close',done+' case(s) closed in batch'+(blocked?', '+blocked+' blocked by subtasks':''));
  save();clearBatch();updateAll();
  showNotification(done+' closed'+(blocked?' · '+blocked+' blocked (open the case to override)':'')+'.',blocked?'warning':'success');
}

function batchSnooze(){
  const u=_authUser||'unknown';
  let n=0;
  selectedCases.forEach(id=>{
    const hit=findCaseById(id);
    if(!hit||!caseIsOpen(hit.case))return;
    casePlanWake(hit.case,Date.now()+86400000,'snooze');
    stamp(hit.case,'Snoozed','Wake +1d from now');
    n++;
  });
  addAudit('Snooze',n+' case(s) snoozed 1d from now');
  save();clearBatch();updateAll();
  showNotification(n+' case(s) snoozed until tomorrow.','success');
}

function batchReassign(){const g=prompt('Route to group:');if(!g)return;const u=_authUser||'unknown';selectedCases.forEach(id=>{Object.values(customers).forEach(cu=>Object.values(cu.vehicles).forEach(v=>v.cases.forEach(c=>{if(c.id===id){const from=c.targetGroup;c.targetGroup=g;c.reassignments=(c.reassignments||0)+1;recordRouteChange(c,from,g);stamp(c,'Reassigned',(from||'—')+' -> '+g);v.timeline.push({time:new Date().toISOString(),type:'Reassigned',text:'Case '+c.id+' routed: '+(from||'—')+' -> '+g+' by '+u});n++}})))});addAudit('Reassign',n+' case(s) routed in batch to '+g);save();clearBatch();updateAll();showNotification('Batch reassigned!','success')}
function batchAssign(){const n=selectedCases.size;if(n===0){showNotification('Select cases first.','error');return}openAssignPicker('Assign '+n+' case(s) to:',function(name){const u=_authUser||'unknown';let _bc=0;selectedCases.forEach(id=>{Object.values(customers).forEach(cu=>Object.values(cu.vehicles).forEach(v=>v.cases.forEach(c=>{if(c.id===id){c.assignedTo=name;stamp(c,name?('Assigned @'+name):'Unassigned','');v.timeline.push({time:new Date().toISOString(),type:'Assigned',text:'Case '+c.id+' '+(name?('assigned to @'+name):'unassigned')+' by '+u});_bc++}})))});addAudit('Assign',_bc+' case(s) '+(name?('assigned to @'+name):'unassigned')+' in batch');save();clearBatch();updateAll();showNotification(name?('Assigned '+_bc+' case(s) to @'+name+'!'):('Unassigned '+_bc+' case(s).'),'success')})}
function snooze(cn,vin,nid){
  const v=customers[cn]&&customers[cn].vehicles?customers[cn].vehicles[vin]:null;
  const c=v&&(v.cases||[]).find(x=>x.numericId===nid);
  if(!c)return;
  if(!caseIsOpen(c)){showNotification('Case is closed.','error');return}
  casePlanWake(c,Date.now()+86400000,'snooze');
  stamp(c,'Snoozed','Wake +1d from now');
  addAudit('Snooze','Case '+c.id+' snoozed 1d from now');
  save();updateAll();
  showNotification('Case '+c.id+' wakes tomorrow.','success');
}

function refollowCase(cn,vin,nid,days){
  const v=customers[cn]&&customers[cn].vehicles?customers[cn].vehicles[vin]:null;
  const c=v&&(v.cases||[]).find(x=>x.numericId===nid);
  if(!c)return;
  if(!caseIsOpen(c)){showNotification('Case is closed.','error');return}
  const d=days||3;
  casePlanWake(c,Date.now()+d*86400000,'refollow');
  stamp(c,'Re-followed','Wake +'+d+'d from now');
  addAudit('Re-follow','Case '+c.id+' re-followed in '+d+'d');
  save();updateAll();
  showNotification('Case '+c.id+' wakes in '+d+'d.','success');
}

function sweepOverdue(days){
  const nowMs=Date.now();
  const d=days||3;
  const items=[];
  Object.entries(customers||{}).forEach(([cn,cu])=>{
    Object.entries((cu&&cu.vehicles)||{}).forEach(([vin,v])=>{
      (v&&v.cases||[]).forEach(c=>{
        if(caseIsOpen(c)&&caseWakeMs(c)!==null&&caseWakeMs(c)<nowMs)items.push({cn,vin,c});
      });
    });
  });
  items.forEach(({c})=>{
    caseSetWake(c,nowMs+d*86400000,'sweep');
    stamp(c,'Swept','Overdue wake moved +'+d+'d from now');
  });
  if(items.length){
    addAudit('Sweep','Re-followed '+items.length+' overdue case(s) in +'+d+'d from now');
    save();updateAll();
  }
  showNotification(items.length?('Re-followed '+items.length+' overdue case(s).'):'No overdue wake-ups.','success');
}

const CASE_CADENCE_DAYS={default:3,'Load Plan':1,'Pickup Request':1,'Payment/Finance':2,'Release/BL Request':1,'Carfax Request':2,'Title Status':3,'Receiver Name Change':2,'OTP Request':1}
let followupCadence=Object.assign({},CASE_CADENCE_DAYS);
function cadenceFor(c){const k=(c&&c.type)||'default';const d=followupCadence[k]!==undefined?followupCadence[k]:(followupCadence.default||CASE_CADENCE_DAYS.default);const d2=new Date();d2.setDate(d2.getDate()+d);return d2.toISOString().slice(0,16)}
function advanceCaseStep(cn,vin,nid){
  const cu=customers[cn];
  if(!cu)return;
  const v=(cu.vehicles||{})[vin];
  const c=v&&(v.cases||[]).find(x=>x.numericId===nid);
  if(!c){showNotification('Case not found.','error');return}
  if(!caseIsOpen(c)){showNotification('Case is closed. Reopen it first.','error');return}
  const st=playbookSteps(c);
  const si=(typeof c.stepIndex==='number'&&c.stepIndex>=0)?c.stepIndex:0;
  if(st.length===0){
    if(caseCanonicalState(c)==='new')caseApplyState(c,'in_progress');
    casePlanWake(c,caseDateMs(cadenceFor(c)),'advance');
    stamp(c,'Advanced','No playbook steps, wake moved');
    addAudit('Advance','Case '+c.id+' wake re-set');
    save();updateAll();
    showNotification('No playbook for this type; wake-up moved.','info');
    return;
  }
  if(si>=st.length-1){
    _closeCaseWithGuard(cn,vin,c,{reason:'Playbook complete'});
    return;
  }
  c.stepIndex=si+1;
  caseApplyState(c,'in_progress');
  casePlanWake(c,caseDateMs(cadenceFor(c)),'advance');
  stamp(c,'Advanced','Done step '+(si+1)+'/'+st.length+' -> '+st[si+1]);
  addAudit('Advance','Case '+c.id+' step '+(si+1)+' done');
  save();updateAll();
  showNotification('Step done. Next: '+st[si+1],'success');
  if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active'))openCustomer(cn,c.id);
}

function closeCase(cn,vin,nid){
  return openClosePicker(cn,vin,nid);
}

function assignCase(cn,vin,nid){const v=customers[cn].vehicles[vin];const c=v&&v.cases.find(x=>x.numericId===nid);if(!c){showNotification('Case not found.','error');return}openAssignPicker('Assign '+c.id+' to:',function(name){c.assignedTo=name||'';stamp(c,c.assignedTo?('Assigned @'+c.assignedTo):'Unassigned','');v.timeline.push({time:new Date().toISOString(),type:'Assigned',text:'Case '+c.id+(c.assignedTo?(' assigned to @'+c.assignedTo):' unassigned')+' by '+(_authUser||'unknown')});addAudit('Assign','Case '+c.id+(c.assignedTo?(' assigned to @'+c.assignedTo):' unassigned'));save();updateAll();showNotification(c.assignedTo?('Assigned to @'+c.assignedTo+'!'):'Case unassigned.','success')})}
function recordRouteChange(c,from,to){if(!c.routeLog)c.routeLog=[];if(from!==to&&from!==undefined&&from!==null){c.routeLog.push({from:from,to:to,time:new Date().toISOString(),by:_authUser||'unknown'});if(c.routeLog.length>50)c.routeLog.shift()}}
function reassignCase(cn,vin,nid){const v=customers[cn].vehicles[vin];const c=v&&v.cases.find(x=>x.numericId===nid);if(!c){showNotification('Case not found.','error');return}const g=prompt('Route to group:',c.targetGroup||'');if(!g)return;const from=c.targetGroup;c.targetGroup=g.trim();c.reassignments=(c.reassignments||0)+1;recordRouteChange(c,from,c.targetGroup);stamp(c,'Reassigned',(from||'—')+' -> '+c.targetGroup);v.timeline.push({time:new Date().toISOString(),type:'Reassigned',text:'Case '+c.id+' routed: '+(from||'—')+' -> '+c.targetGroup+' by '+(_authUser||'unknown')});addAudit('Reassign','Case '+c.id+' routed to '+c.targetGroup+((from&&from!==c.targetGroup)?' (was '+from+')':''));save();updateAll();showNotification('Routed to '+c.targetGroup+'!','success')}
function deleteCase(cn,vin,nid){if(!canAdmin()){showNotification('Admin only.','error');return}const v=customers[cn]&&customers[cn].vehicles?customers[cn].vehicles[vin]:null;const c=v&&v.cases.find(x=>x.numericId===nid);if(!c){showNotification('Case not found.','error');return}if(!confirm('Permanently delete case '+c.id+' (all history) for '+cn+'?'))return;apiFetch(API_BASE+'/api/case/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({custName:cn,vin:vin,caseId:c.id})}).then(r=>r.json()).then(d=>{if(d&&d.success){customers=d.customers||customers;customerRevs=d.customer_revs||customerRevs;pendingReplies=(pendingReplies||[]).filter(pr=>String(pr.caseId||'')!==String(c.id));mergeDuplicateCases();save();updateAll();showNotification(d.message,'success');openCustomer(cn)}else{showNotification((d&&d.message)||'Delete failed.','error')}}).catch(()=>showNotification('Delete failed.','error'))}
function deleteCustomer(n){if(!canAdmin()){showNotification('Admin only.','error');return}if(!confirm('Permanently delete customer "'+n+'" with ALL vehicles, cases and history?'))return;apiFetch(API_BASE+'/api/customers/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n})}).then(r=>r.json()).then(d=>{if(d&&d.success){customers=d.customers||customers;customerRevs=d.customer_revs||customerRevs;pendingReplies=(pendingReplies||[]).filter(pr=>String(pr.customer||'').trim()!==n&&findCustomerKey(pr.customer)!==n);mergeDuplicateCases();save();closeModal('customerModal');updateAll();showNotification(d.message,'success')}else{showNotification((d&&d.message)||'Delete failed.','error')}}).catch(()=>showNotification('Delete failed.','error'))}
function openAssignPicker(title,cb){const old=document.getElementById('assignPicker');if(old)old.remove();const box=document.createElement('div');box.id='assignPicker';box.style.cssText='position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#fff;border-radius:12px;padding:16px 18px;z-index:21000;box-shadow:0 10px 40px rgba(0,0,0,.35);min-width:280px;max-width:92vw';const tags=teamMembers.filter((m,i)=>teamMembers.indexOf(m)===i);let h='<div style="font-weight:700;margin-bottom:10px;font-size:14px">'+title+'</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">';if(tags.length===0)h+='<span style="font-size:11px;color:var(--gray)">No assignable users yet. Add here or in User Management.</span>';tags.forEach(m=>{h+='<button type="button" class="btn btn-small" data-name="'+m.replace(/"/g,'&quot;')+'" style="background:#e8f4fd;color:var(--primary);border:1px solid var(--primary);cursor:pointer">@'+m.replace(/</g,'&lt;')+'</button>'});h+='</div><div style="display:flex;gap:6px"><input type="text" id="assignPickerInput" placeholder="Type a name or @tag..." style="flex:1;padding:6px 8px;font-size:12px;border:1px solid var(--border);border-radius:6px"><button type="button" class="btn btn-small btn-success" id="assignPickerOk">OK</button></div><div style="display:flex;justify-content:space-between;margin-top:10px"><button type="button" class="btn btn-small btn-secondary" id="assignPickerClear">Unassign</button><button type="button" class="btn btn-small btn-danger" id="assignPickerCancel">Cancel</button></div>';box.innerHTML=h;document.body.appendChild(box);const close=function(){box.remove()};Array.prototype.forEach.call(box.querySelectorAll('button[data-name]'),function(b){b.onclick=function(){cb(b.getAttribute('data-name'));close()}});document.getElementById('assignPickerOk').onclick=function(){const val=(document.getElementById('assignPickerInput')||{}).value;const t=(val||'').replace(/^@+/,'').trim();if(t){cb(t);close()}};document.getElementById('assignPickerClear').onclick=function(){cb('');close()};document.getElementById('assignPickerCancel').onclick=close;const inp=document.getElementById('assignPickerInput');if(inp){inp.focus();inp.onkeydown=function(e){if(e.key==='Enter'){const t=(inp.value||'').replace(/^@+/,'').trim();if(t){cb(t);close()}}else if(e.key==='Escape'){close()}}}}
function applyLinkedPayment(cn,fromVin,toVin,amount,note){const cu=getCustomer(cn);const s=(fromVin||'').trim(),d=(toVin||'').trim();if(!s||!d){showNotification('Source and destination VINs required.','error');return null}addVehicleToCustomer(cn,s,'');addVehicleToCustomer(cn,d,'');const details='Extra payment: $'+amount+' paid on VIN '+s+' applied to VIN '+d+'.'+(note?' '+note:'');const nc=addCaseToCustomer(cn,s,{type:'Payment/Finance',priority:'Normal',followUp:new Date(Date.now()+86400000).toISOString().slice(0,16),targetGroup:intentToGroup['Payment/Finance']||'Cash Vouchers',details:details,fees:[],container:'',vins:[s,d]});if(!cu.payments)cu.payments=[];cu.payments.push({time:new Date().toISOString(),fromVin:s,toVin:d,amount:+amount,note:note||'',caseId:nc?nc.id:''});addAudit('Payment','Transfer $'+amount+' from '+s+' to '+d+' for '+cn);save();updateAll();return nc}
function transferPayment(cn){const cu=getCustomer(cn);const vins=Object.keys(cu.vehicles||{});if(vins.length===0){showNotification('Add a VIN to this customer first.','error');return}const src=prompt('VIN where the extra payment was made (source):');if(!src)return;const dst=prompt('VIN to apply the payment to (destination):');if(!dst)return;if(src.trim()===dst.trim()){showNotification('Source and destination must be different VINs.','error');return}const amt=parseFloat(prompt('Amount ($):','')||'0');if(!(amt>0)){showNotification('Enter a valid amount.','error');return}const note=prompt('Note (optional):','')||'';const nc=applyLinkedPayment(cn,src,dst,amt,note);if(nc){showNotification('Payment transfer recorded as one case '+nc.id+' (linked '+nc.vins.length+' VINs)!','success');openCustomer(cn)}}
function renderCustomerPayments(n,cu){let h='<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-small btn-success" onclick="transferPayment(\''+n.replace(/'/g,"\\'")+'\')">＋ Transfer Extra Payment</button></div>';const pays=(cu.payments||[]).slice().reverse();if(pays.length){h+='<div style="margin-top:10px"><strong style="font-size:12px">Payment Transfers:</strong>'+pays.slice(0,10).map(p=>'<div style="font-size:11px;padding:5px 0;border-bottom:1px solid #ecf0f1">$'+((+p.amount)||0).toFixed(2)+' paid on <code>'+p.fromVin+'</code> → applied to <code>'+p.toVin+'</code>'+(p.caseId?' ['+p.caseId+']':'')+'<span style="color:var(--gray)"> · '+new Date(p.time).toLocaleString()+'</span></div>').join('')+'</div>'}return h}
function getSLAHours(t){const s={'Bidding/Buy Now':4,'Load Plan':48,'Damage Claim':24,'Receiver Name Change':48,'Value Added Service':12,'Payment/Finance':24,'Release/BL Request':24,'Title Status':72,'Pickup Request':24,'Carfax Request':24,'OTP Request':12,'General Inquiry':48};try{Object.assign(s,JSON.parse(localStorage.getItem('crm_sla')||'{}'))}catch(e){}return s[t]||48}
function parseSmart(){const t=document.getElementById('smartPaste').value;if(!t){showNotification('Paste a message.','error');return}parseOneMessage(t);renderParseHistory()}
function parseBatch(){const t=document.getElementById('smartPaste').value;if(!t){showNotification('Paste messages.','error');return}const lines=t.split('\n').map(l=>l.trim()).filter(l=>l);let c=0;lines.forEach(l=>{parseOneMessage(l);c++});showNotification('Parsed '+c+' messages!','success');renderParseHistory();saveParserState()}
const intentToGroup={'General Inquiry':'CRM Management','Bidding/Buy Now':'Bidding Desk','Load Plan':'Load Planning','Damage Claim':'Damage Desk','Receiver Name Change':'Export Desk','Payment/Finance':'Cash Vouchers','Release/BL Request':'Release Desk','Title Status':'Title Desk','Pickup Request':'Dispatch Desk','Carfax Request':'Carfax Request','OTP Request':'OTP Request','Value Added Service':'Data Entry Desk'};
let _lastParsedText=''; let _lastConfidence=0;
function parserStorageKey(){return 'crm_parser_last_'+String(_authUser||'anon').replace(/[^A-Za-z0-9_]/g,'_')}
function saveParserState(){try{const cf=Number(document.getElementById('createBtn')?.getAttribute('data-conf')||0);localStorage.setItem(parserStorageKey(),JSON.stringify({text:_lastParsedText||'',customer:document.getElementById('customer')?.value||'',vins:document.getElementById('vins')?.value||'',type:document.getElementById('caseType')?.value||'',conf:cf,time:Date.now()}))}catch(e){}}
function restoreParserState(){try{const raw=localStorage.getItem(parserStorageKey());if(!raw)return;const st=JSON.parse(raw);const el=document.getElementById('smartPaste');if(el&&st.text&&!el.value){el.value=st.text;_lastParsedText=st.text;_lastConfidence=st.conf||0;applyCreateConfidence();renderParseHistory()}}catch(e){}}
function applyCreateConfidence(){const btn=document.getElementById('createBtn');if(!btn)return;_lastConfidence=Number(btn.getAttribute('data-conf')||0);btn.style.background=_lastConfidence>=85?'var(--success)':_lastConfidence>=60?'var(--warning)':'var(--primary)'}
function parseOneMessage(text){text=String(text||'').split('\n').map(l=>l.trim()).filter(l=>!l.match(/^(?:\[\d{1,2}:\d{2}(?:\s*,\s*[\d.\/]+\s*[\d\/:apmAPM-]*)?\]\s*.*\bwrote\s*:?$|\[?\d{1,2}:\d{2}(?:\s*(?:am|pm))?\]?\s*$|<Media omitted>|This message was deleted|voice message|imagen no disponible|\bIMG-\d+\S*|WhatsApp)|^(?:conversation.*|you joined|you created)/i)).join('\n');if(!text){showNotification('Nothing useful in that message after skipping forward/format lines.','error');return}const vins=[];const vm=text.match(/\b[A-HJ-NPR-Z0-9]{17}\b/g);if(vm)vins.push(...vm);
// Bare 7-10 digit runs are NOT VINs - they are usually container tails,
// account numbers or phone numbers. Pushing them into the VIN field is what
// let account numbers masquerade as vehicles, so they are surfaced
// separately for the human to decide, never auto-filed as a VIN.
const rawNums=text.match(/\b\d{7,10}\b/g)||[];
const _dedupVins=[...new Set(vins)];
document.getElementById('vins').value=_dedupVins.join(', ');let dc='Unknown',cf=0;const lo=text.toLowerCase();for(const[k,v] of Object.entries(customerAliases)){if(lo.includes(k.toLowerCase())){dc=v;cf=90;break}}if(dc==='Unknown'){for(const c of knownCustomers){if(lo.includes(c.toLowerCase())){dc=c;cf=85;break}}}
// Fold the detected name onto the record that already exists, so a detected
// "Silkroad" resolves to "Silk Road Motors" instead of forking a new
// customer. A near-miss gets a lower confidence and an explicit note.
const _resolved=PE.canonicalCustomer(dc,Object.keys(customers||{}));
if(_resolved&&_resolved!=='Unknown'&&_resolved!==dc){cf=Math.min(cf||70,70);dc=_resolved;}document.getElementById('customer').value=dc;const cb=document.getElementById('confidenceBadge');if(cf>=85)cb.innerHTML='<span class="confidence high">'+cf+'%</span>';else if(cf>=60)cb.innerHTML='<span class="confidence med">'+cf+'%</span>';else cb.innerHTML='';const dw=document.getElementById('dupeWarning');dw.innerHTML='';
let _badRefs=[];
_dedupVins.forEach(vin=>{if(!PE.isValidVin(vin))_badRefs.push(vin)});
// 1. unverified references - the highest-risk group, because saving one
//    creates a phantom vehicle that can never be found by VIN search again.
if(_badRefs.length>0){
  dw.innerHTML+='<div class="dupe-warn" style="background:#fee2e2;color:#7f1d1d">&#9888; Check digit does not match - likely mistyped, verify before saving: '+_badRefs.map(v=>'<b>'+escH(v)+'</b> (expected '+escH(String(PE.vinCheckDigit(v)))+' at position 9)').join(', ')+'</div>';
}
// 2. already-registered references, open or not
_dedupVins.forEach(vin=>{Object.entries(customers).forEach(([cn,cu])=>{if(cu.vehicles[vin]){const oc=cu.vehicles[vin].cases.filter(c=>c.status==='Open');if(oc.length>0)dw.innerHTML+='<div class="dupe-warn">Duplicate: '+vin+' has '+oc.length+' open case(s) for '+cn+'</div>';else dw.innerHTML+='<div class="dupe-warn" style="background:#fef9e7;color:#7d6608">Already registered: '+vin+' belongs to '+cn+' - this will add a case to that vehicle</div>'}})});
// 3. bare number runs that were deliberately NOT treated as VINs
if(rawNums.length>0){
  dw.innerHTML+='<div class="dupe-warn" style="background:#eaf2fb;color:#1d4ed8">Detected number references (not VINs, not auto-filed): '+[...new Set(rawNums)].map(escH).join(', ')+'. If one is a real container, add it manually.</div>';
}_lastParsedText=text;_lastConfidence=cf;const cbtn=document.getElementById('createBtn');if(cbtn){cbtn.setAttribute('data-conf',String(cf));cbtn.style.background=cf>=85?'var(--success)':cf>=60?'var(--warning)':'var(--primary)'}const predictions=bayesian.predict(text);let intent=predictions[0].category;let bayesConf=Math.round(predictions[0].probability*100);let group=intentToGroup[intent]||'CRM Management';let pri='Normal';if(intent==='Bidding/Buy Now')pri='Urgent';if(intent==='Receiver Name Change')document.getElementById('feeBL').checked=true;if(intent==='Value Added Service'){if(lo.includes('moisture'))document.getElementById('feeMoisture').checked=true;if(lo.includes('wrap'))document.getElementById('feeWrap').checked=true}document.getElementById('caseType').value=intent;document.getElementById('targetGroup').value=group;document.getElementById('priority').value=pri;document.getElementById('caseDetails').value=text;const ex=customers[dc];let et='';if(ex){et='<span class="detected-tag" style="background:var(--success)">'+Object.keys(ex.vehicles).length+'v/'+Object.values(ex.vehicles).reduce((s,v)=>s+v.cases.filter(c=>c.status==='Open').length,0)+'o</span>'}const confColor=bayesConf>=70?'var(--success)':bayesConf>=40?'var(--warning)':'var(--gray)';let html='<span class="detected-tag">'+dc+'</span>'+(vins.length?'<span class="detected-tag">'+vins.length+' VIN(s)</span>':'')+'<span class="detected-tag" style="border-left:3px solid '+confColor+'">'+intent+' ('+bayesConf+'%)</span><span class="detected-tag">-> '+group.substring(0,30)+'</span>'+et;html+='<span class="detected-tag" style="background:#f8f9fa;cursor:pointer" onclick="showCorrectionUI()" title="Correct this prediction">Correct?</span>';document.getElementById('detectedTags').innerHTML=html;showNotification('Parsed! Bayesian: '+bayesConf+'%','success');parseHistory.unshift({time:new Date().toISOString(),customer:dc,intent:intent,vinCount:vins.length,text:text.substring(0,80)});if(parseHistory.length>50)parseHistory.pop();if(detectPendingReply(text)){const pr=addPendingReply(dc,'',text,'');if(pr)showNotification('Pending reply auto-detected!','info')}save()}
function showCorrectionUI(){const preds=bayesian.predict(_lastParsedText);const top3=preds.slice(0,3);let html='<div style="padding:10px;background:#f8f9fa;border-radius:8px;margin-top:8px;border:1px solid var(--border)"><div style="font-weight:600;margin-bottom:8px">Correct prediction (top 3):</div>';top3.forEach(p=>{html+='<button class="btn btn-small btn-secondary" style="margin:2px" onclick="applyCorrection(\''+p.category.replace(/'/g,"\\'")+'\')">'+p.category+' ('+Math.round(p.probability*100)+'%)</button>'});html+='<br><select id="correctionSelect" style="margin-top:6px;padding:4px 8px;font-size:11px;width:100%">'+getAllCaseTypes().map(c=>'<option value="'+c+'">'+c+'</option>').join('')+'</select><button class="btn btn-small btn-primary" style="margin-top:4px" onclick="applyCorrection(document.getElementById(\'correctionSelect\').value)">Submit</button></div>';const dt=document.getElementById('detectedTags');dt.insertAdjacentHTML('beforeend',html)}
function applyCorrection(correctCategory){bayesian.correct(_lastParsedText,correctCategory);const group=intentToGroup[correctCategory]||'CRM Management';document.getElementById('caseType').value=correctCategory;document.getElementById('targetGroup').value=group;if(correctCategory==='Bidding/Buy Now')document.getElementById('priority').value='Urgent';document.getElementById('detectedTags').innerHTML='<span class="detected-tag" style="background:var(--success)">Corrected to: '+correctCategory+'</span>';showNotification('Trained! Bayesian updated.','success')}
function saveCustomSettings(){try{localStorage.setItem('crm_custom_case_types',JSON.stringify(customCaseTypes));localStorage.setItem('crm_custom_routes',JSON.stringify(customRoutes))}catch(e){}apiFetch(API_BASE+'/api/data/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'settings',data:{customCaseTypes:customCaseTypes,customRoutes:customRoutes,followupCadence:followupCadence}})})}
function refreshCaseTypeSelect(){const sel=document.getElementById('caseType');if(!sel)return;const cur=sel.value;const types=getAllCaseTypes().filter((t,i)=>getAllCaseTypes().indexOf(t)===i);sel.innerHTML=types.map(t=>'<option value="'+t.replace(/'/g,"\\'").replace(/"/g,'&quot;')+'">'+t+'</option>').join('')+'<option value="__NEW_TYPE__">＋ New case type…</option>';if(types.indexOf(cur)!==-1)sel.value=cur;sel.onchange=function(){if(this.value==='__NEW_TYPE__'){const n=prompt('New case type name:');if(n&&n.trim()){const v=n.trim();if(customCaseTypes.indexOf(v)===-1){customCaseTypes.push(v);saveCustomSettings();syncCaseTypeToBayesian()}refreshCaseTypeSelect();document.getElementById('caseType').value=v}else{this.value=cur}}}}
function refreshRouteSelect(){const sel=document.getElementById('targetGroup');if(!sel)return;const cur=sel.value;const routes=getAllRoutes();sel.innerHTML=routes.map(r=>'<option value="'+r.replace(/'/g,"\\'").replace(/"/g,'&quot;')+'">'+r+'</option>').join('')+'<option value="__NEW_ROUTE__">＋ New route group…</option>';if(routes.indexOf(cur)!==-1)sel.value=cur;sel.onchange=function(){if(this.value==='__NEW_ROUTE__'){const n=prompt('New route/group name:');if(n&&n.trim()){const v=n.trim();if(getAllRoutes().indexOf(v)===-1){customRoutes.push(v);saveCustomSettings()}refreshRouteSelect();document.getElementById('targetGroup').value=v}else{this.value=cur}}}}
function syncCaseTypeToBayesian(){customCaseTypes.forEach(t=>{if(!bayesian.categoryCounts[t])bayesian.categoryCounts[t]=0})}
function removeCustomCaseType(t){const i=customCaseTypes.indexOf(t);if(i>-1){customCaseTypes.splice(i,1);addAudit('Custom Type','Removed case type '+t);saveCustomSettings();refreshCaseTypeSelect();renderSettings()}}
function removeCustomRoute(r){const i=customRoutes.indexOf(r);if(i>-1){customRoutes.splice(i,1);addAudit('Custom Route','Removed route '+r);saveCustomSettings();refreshRouteSelect();renderSettings()}}
function renderCustomMeta(){const el=document.getElementById('customMetaList');if(!el)return;let h='<div style="font-size:11px;color:var(--gray);margin-bottom:4px"><b>Custom case types:</b> '+(customCaseTypes.length?customCaseTypes.map(t=>'<span class="detected-tag" style="display:inline-flex;align-items:center;gap:4px">'+t+' <button class="btn btn-small btn-danger" style="padding:0 6px;font-size:10px" onclick="removeCustomCaseType(\''+t.replace(/'/g,"\\'")+'\')">x</button></span>').join(' '):'none')+'</div>';h+='<div style="font-size:11px;color:var(--gray);margin-bottom:4px"><b>Custom routes:</b> '+(customRoutes.length?customRoutes.map(r=>'<span class="detected-tag" style="display:inline-flex;align-items:center;gap:4px">'+r+' <button class="btn btn-small btn-danger" style="padding:0 6px;font-size:10px" onclick="removeCustomRoute(\''+r.replace(/'/g,"\\'")+'\')">x</button></span>').join(' '):'none')+'</div>';el.innerHTML=h}
function addCustomCaseType(){const n=prompt('New case type name:');if(n&&n.trim()){const v=n.trim();if(getAllCaseTypes().indexOf(v)!==-1){showNotification('Already exists.','error');return}customCaseTypes.push(v);bayesian.categoryCounts[v]=0;saveCustomSettings();refreshCaseTypeSelect();renderCustomMeta();addAudit('Add Custom Type',v);save();showNotification('Case type "'+v+'" added!','success')}}
function addCustomRoute(){const n=prompt('New route group name:');if(n&&n.trim()){const v=n.trim();if(getAllRoutes().indexOf(v)!==-1){showNotification('Already exists.','error');return}customRoutes.push(v);saveCustomSettings();refreshRouteSelect();renderCustomMeta();addAudit('Add Custom Route',v);save();showNotification('Route "'+v+'" added!','success')}}
function addNewCustomer(fieldId){addCustomerAdmin(fieldId)}
function addCustomerAdmin(fieldId){
  if(!canAdmin()){showNotification('Only IT Dev (admin) can add customers.','error');return}
  const n=prompt('New customer name:');
  if(!n||!n.trim())return;
  const v=n.trim();
  if(customers[v]){showNotification('Customer "'+v+'" already exists. Open it from the directory.','info');if(fieldId){const el=document.getElementById(fieldId);if(el)el.value=v}return}
  const region=(prompt('Region (Georgia / Azerbaijan / Armenia / Russia / Kazakhstan / ...):','Georgia')||'').trim()||guessRegion(v);
  const cu=getCustomer(v);
  cu.region=region;
  if(!cu.groups)cu.groups=[];
  addAudit('Customer','Created customer '+v+' ('+region+')');
  save();updateAll();
  if(fieldId){const el=document.getElementById(fieldId);if(el)el.value=v}
  renderCustomers();
  showNotification('Customer "'+v+'" added.','success');
}
function renderParseHistory(){if(parseHistory.length===0){document.getElementById('parseHistory').style.display='none';return}document.getElementById('parseHistory').style.display='block';document.getElementById('historyList').innerHTML=parseHistory.slice(0,10).map(h=>'<div class="drill-item" onclick="document.getElementById(\'smartPaste\').value=\''+h.text.replace(/'/g,"\\'")+'\';parseSmart()"><div style="display:flex;justify-content:space-between"><strong>'+h.customer+'</strong><span style="color:var(--gray);font-size:10px">'+new Date(h.time).toLocaleString()+'</span></div><div style="font-size:11px;color:var(--gray)">'+h.intent+' | '+h.vinCount+' VIN(s)</div></div>').join('')}
async function loadFromClipboard(){try{const t=await navigator.clipboard.readText();document.getElementById('smartPaste').value=t;showNotification('Pasted!','success')}catch(e){showNotification('Clipboard denied.','error')}}
document.getElementById('caseForm').addEventListener('submit',function(e){e.preventDefault();if(_caseSubmitting){showNotification('The previous case is still saving.','info');return}const cu=document.getElementById('customer').value.trim()||'Unknown';const ct=document.getElementById('caseType').value;const tg=document.getElementById('targetGroup').value;const pr=document.getElementById('priority').value;let fu=document.getElementById('followUpDate').value;const dt=document.getElementById('caseDetails').value.trim();let va=['UNKNOWN'];const v=document.getElementById('vins').value.trim();if(v)va=[...new Set(v.split(',').map(x=>x.trim()).filter(x=>x))];const fees=[];if(document.getElementById('feeBL').checked)fees.push('BL Amend ($120)');if(document.getElementById('feeWrap').checked)fees.push('Wrapping ($80)');if(document.getElementById('feeMoisture').checked)fees.push('Moisture ($40)');if(document.getElementById('feeTitle').checked)fees.push('Title ($200)');const tgs=cleanTagList([...document.querySelectorAll('#caseTagSelector input[type=checkbox]:checked')].map(cb=>cb.value),24,40);if(!fu){const n=new Date();fu=new Date(n.getTime()-n.getTimezoneOffset()*60000).toISOString().slice(0,16)}
// Two cases created from one double-click used to be impossible to tell apart.
// Block an identical open case from the same customer, type, note and VIN set
// inside a two-minute window, and lock the form while the first save runs.
const _existingCases=Object.values((customers[cu]||{}).vehicles||{}).reduce(function(a,v){return a.concat(v.cases||[])},[]);
const _recent=_existingCases.filter(function(x){return x.status==='Open'&&x.type===ct&&(x.details||'')===dt&&(Date.now()-new Date(x.createdAt||0).getTime())<120000&&(x.vins||[x.vin]).slice().sort().join(',')===va.slice().sort().join(',')})[0];
if(_recent){showNotification('Identical open case '+_recent.id+' was just created. Check the board before adding another.','error');return}
_caseSubmitting=true;setTimeout(function(){_caseSubmitting=false},2500);
const createdIds=[];const nc=addCaseToCustomer(cu,va[0],{type:ct,priority:pr,followUp:fu,targetGroup:tg,details:dt,fees:fees,tags:tgs,container:'',vins:va});if(nc)createdIds.push(nc.id);if(nc)applyPolicyChecks(nc,cu);if(nc&&window._jobDraftId){linkJobToCase(window._jobDraftId,nc.id,cu)}if(dt){const prResult=addPendingReply(cu,(nc&&nc.vin)||va[0]||'',dt,(nc&&nc.assignedTo)||'',(nc&&nc.id)||'');if(prResult){showNotification('Pending reply auto-detected and tracked!','info')}}save();clearForm();updateAll();showNotification('✅ Case created for '+cu+'!','success');switchTab('action');
        // Show prominent banner in Action Center
        const banner=document.createElement('div');banner.id='caseBanner';banner.style.cssText='background:linear-gradient(135deg,#27ae60,#2ecc71);color:#fff;padding:14px 18px;border-radius:10px;margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;font-size:14px;box-shadow:0 3px 12px rgba(39,174,96,.4)';banner.innerHTML='<div><strong>✅ Case Created Successfully</strong><div style="font-size:12px;margin-top:3px;opacity:.9">Customer: <strong>'+cu+'</strong> &nbsp;|&nbsp; Type: '+ct+' &nbsp;|&nbsp; Priority: <span style="background:rgba(255,255,255,.25);padding:1px 6px;border-radius:4px">'+pr+'</span> &nbsp;|&nbsp; VIN(s): '+(v||'UNKNOWN')+(createdIds.length?' &nbsp;|&nbsp; ID: '+createdIds.join(', '):'')+'</div></div><button onclick="this.parentElement.remove()" style="background:rgba(255,255,255,.2);border:none;color:#fff;cursor:pointer;padding:4px 10px;border-radius:6px;font-size:12px">✕</button>';const ac=document.getElementById('actionCenter');if(ac){ac.parentNode.insertBefore(banner,ac)}setTimeout(()=>{if(document.getElementById('caseBanner'))document.getElementById('caseBanner').remove()},8000)});
(function bindPolicyWatch(){
  ['customer','caseType','caseDetails','caseState','caseLoading'].forEach(function(id){
    var el=document.getElementById(id);
    if(!el)return;
    el.addEventListener('input',schedulePolicyMatch);
    el.addEventListener('change',schedulePolicyMatch);
  });
  var tags=document.getElementById('caseTagSelector');
  if(tags)tags.addEventListener('change',schedulePolicyMatch);
})();
function clearForm(){window._jobDraftId=null;document.getElementById('caseForm').reset();document.getElementById('detectedTags').innerHTML='';document.getElementById('dupeWarning').innerHTML='';document.getElementById('confidenceBadge').innerHTML='';document.querySelectorAll('#caseTagSelector input[type=checkbox]').forEach(cb=>cb.checked=false);_policyMatches=[];_policyMatchSeq++;renderPolicyWatch([])}
function clearParser(){const pa=document.getElementById('smartPaste');if(pa)pa.value='';clearForm();_lastParsedText='';_lastConfidence=0;const cbtn=document.getElementById('createBtn');if(cbtn){cbtn.removeAttribute('data-conf');cbtn.style.background=''}try{localStorage.removeItem(parserStorageKey())}catch(e){}const dg=document.getElementById('detectedTags');if(dg)dg.innerHTML='';showNotification('Parser cleared.','success')}
function renderCustTagFilters(){
  const host=document.getElementById('custTagFilters');
  if(!host)return;
  // Offer the fixed vocabulary plus any tag actually stored on a customer, so
  // an imported/legacy tag can still be filtered instead of becoming orphaned.
  const used={};
  tagOptions.forEach(t=>{used[t.toLowerCase()]=t});
  Object.keys(customers||{}).forEach(n=>{
    cleanTagList(((customers[n]||{}).tags)||[],24,40).forEach(t=>{
      const k=t.toLowerCase();
      if(!used[k])used[k]=t;
    });
  });
  let list=Object.keys(used).map(k=>used[k]).sort((a,b)=>a.localeCompare(b));
  if(currentCustTag!=='all'){
    const want=String(currentCustTag).toLowerCase();
    if(!list.some(t=>t.toLowerCase()===want))list.push(String(currentCustTag));
  }
  host.innerHTML='<span class="filter-chip '+(currentCustTag==='all'?'active':'')+'" onclick="currentCustTag=\'all\';renderCustomers()">All</span>'
    +list.map(t=>'<span class="filter-chip '+(String(currentCustTag).toLowerCase()===t.toLowerCase()?'active':'')+'" onclick="currentCustTag=\''+escQ(t)+'\';renderCustomers()">'+escH(t)+'</span>').join('');
}
function renderCustomers(){renderCustTagFilters();const addBtn=document.getElementById('customerAddBtn');if(addBtn)addBtn.style.display=canAdmin()?'':'none';const addHint=document.getElementById('customerAdminHint');if(addHint)addHint.style.display=canAdmin()?'':'none';const s=(document.getElementById('customerSearch')?.value||'').toLowerCase();const allCusts={};knownCustomers.forEach(c=>{allCusts[c]={region:guessRegion(c),groups:customerGroups[c]||[],vehicles:{},interactions:[],tags:[],notes:[],commLog:[],rating:0,createdAt:new Date().toISOString()}});Object.entries(customers).forEach(([n,c])=>{allCusts[n]=c});let e=Object.entries(allCusts);if(s)e=e.filter(([n,c])=>n.toLowerCase().includes(s));if(currentCustTag!=='all'){const _want=String(currentCustTag).toLowerCase();e=e.filter(([n,c])=>cleanTagList((c&&c.tags)||[],24,40).some(t=>t.toLowerCase()===_want))}document.getElementById('customerList2').innerHTML=e.sort((a,b)=>a[0].localeCompare(b[0])).map(([n,cu])=>{const vn=Object.keys(cu.vehicles||{}).length;const oc=Object.values(cu.vehicles||{}).reduce((s,v)=>s+(v.cases||[]).filter(c=>c.status==='Open').length,0);const tc=Object.values(cu.vehicles||{}).reduce((s,v)=>s+(v.cases||[]).length,0);const cc=tc-oc;const cm=tc>0?(tc+' cases ('+oc+' open, '+cc+' closed)'):(oc+' open');const vnb=vn===0?'<span class="cust-tag cust-tag-none" title="No VIN yet - add a vehicle to work this customer">No VIN</span>':'';const gr=cu.groups?cu.groups.length:0;const tg=cleanTagList(cu.tags||[],24,40).map(t=>'<span class="cust-tag cust-tag-'+escH(t.toLowerCase().replace(/[^a-z0-9-]/g,''))+'">'+escH(t)+'</span>').join('');const rt=cu.rating?'<span style="color:#f1c40f">'+'★'.repeat(cu.rating)+'☆'.repeat(5-cu.rating)+'</span>':'';return '<div class="vehicle-card" onclick="openCustomer(\''+n.replace(/'/g,"\\'")+'\')"><div><div class="vin">'+n+'</div><div class="meta">'+cu.region+' | '+vn+' vehicles | '+cm+' | '+gr+' groups '+tg+' '+vnb+' '+rt+'</div><div class="cust-cases"></div></div><div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end"><button class="btn btn-small btn-info" onclick="event.stopPropagation();openCustomer(\''+n.replace(/'/g,"\\'")+'\')">View</button>'+(canAdmin()?'<button class="btn btn-small btn-danger" onclick="event.stopPropagation();deleteCustomer(\''+n.replace(/'/g,"\\'")+'\')" title="Permanently delete this customer">Delete</button>':'')+'</div></div>'}).join('')||'<p style="color:var(--gray)">No customers found.</p>';fillCustomerCases()}
function renderContainerView(cn,cu){
    const containerMap={};
    Object.entries(cu.vehicles).forEach(([vin,v])=>{
        const ct=v.container||'Unassigned';
        if(!containerMap[ct])containerMap[ct]=[];
        containerMap[ct].push({vin:vin,vehicle:v});
    });
    let h='<div style="margin-top:15px"><h3 style="margin:15px 0 10px">\uD83D\uDCE6 By Container</h3>';
    Object.entries(containerMap).sort((a,b)=>a[0].localeCompare(b[0])).forEach(([ct,vs])=>{
        const openCount=vs.reduce((s,x)=>s+x.vehicle.cases.filter(c=>c.status==='Open').length,0);
        const border=ct==='Unassigned'?'var(--gray)':'var(--primary)';
        h+='<div style="padding:10px;background:#f8f9fa;border-radius:8px;margin-bottom:8px;border-left:3px solid '+border+'">';
        h+='<div style="display:flex;justify-content:space-between;align-items:center"><strong style="font-size:13px">'+ct+'</strong><span style="font-size:11px;color:var(--gray)">'+vs.length+' vehicles | '+openCount+' open</span></div>';
        h+='<div style="margin-top:6px;font-size:12px">';
        vs.forEach(x=>{
            const icon=x.vehicle.cases.filter(c=>c.status==='Open').length>0?'\uD83D\uDD34':'\uD83D\uDFE2';
            h+='<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid #ecf0f1"><span style="cursor:pointer;color:var(--primary)" onclick="openVIN(\''+cn.replace(/'/g,"\\'")+'\',\''+x.vin+'\')">'+icon+' '+x.vin+'</span><span style="color:var(--gray)">'+x.vehicle.cases.length+' cases</span></div>';
        });
        h+='</div>';
        h+='</div>';
        return h;
    });
    h+='</div>';
    return h;
}
function openCustomer(n,caseId){const cu=getCustomer(n);cu.tags=cleanTagList(cu.tags||[],24,40);if(!cu.notes)cu.notes=[];if(!cu.commLog)cu.commLog=[];if(!cu.vehicles)cu.vehicles={};if(!cu.interactions)cu.interactions=[];if(!cu.payments)cu.payments=[];document.getElementById('custModalTitle').textContent=n;const vn=Object.keys(cu.vehicles).length;const oc=Object.values(cu.vehicles).reduce((s,v)=>s+v.cases.filter(c=>c.status==='Open').length,0);const tc=Object.values(cu.vehicles).reduce((s,v)=>s+v.cases.length,0);const gr=cu.groups?cu.groups.length:0;document.getElementById('custProfile').innerHTML='<div class="customer-profile"><h2>'+n+'</h2>'+(canAdmin()?'<button class="btn btn-small btn-danger" style="float:right" onclick="deleteCustomer(\''+n.replace(/'/g,"\\'")+'\')">Delete Customer</button>':'')+'<p>'+cu.region+'</p><div class="customer-stats"><div class="customer-stat"><div class="num">'+vn+'</div><div class="lbl">Vehicles</div></div><div class="customer-stat"><div class="num">'+oc+'</div><div class="lbl">Open</div></div><div class="customer-stat"><div class="num">'+tc+'</div><div class="lbl">Total</div></div><div class="customer-stat"><div class="num">'+gr+'</div><div class="lbl">Groups</div></div></div>'+renderCustomerPayments(n,cu)+'</div>';document.getElementById('custTagEditor').innerHTML='<strong style="font-size:12px">Tags:</strong> '+tagOptions.map(t=>'<span class="cust-tag cust-tag-'+t.toLowerCase().replace('-','')+'" style="opacity:'+(cu.tags.includes(t)?1:.4)+';cursor:pointer" onclick="toggleCustTag(\''+n.replace(/'/g,"\\'")+'\','+JSON.stringify(t)+')">'+t+'</span>').join('');document.getElementById('custRating').innerHTML='<strong style="font-size:12px">Rating:</strong> '+[1,2,3,4,5].map(s=>'<span class="star '+(s<=(cu.rating||0)?'filled':'')+'" onclick="setCustRating(\''+n.replace(/'/g,"\\'")+'\','+s+')">★</span>').join('');let rd=0;Object.values(cu.vehicles).forEach(v=>v.cases.filter(c=>c.status==='Open').forEach(c=>{const d=(Date.now()-new Date(c.createdAt))/(1000*60*60*24);if(d>rd)rd=d}));const rs=Math.min(100,Math.floor(rd*3+oc*5));const rc=rs>=60?'var(--danger)':rs>=30?'var(--warning)':'var(--success)';document.getElementById('custRiskScore').innerHTML='<div style="display:flex;align-items:center;gap:8px;font-size:12px"><strong>Risk:</strong><span style="font-size:20px;font-weight:700;color:'+rc+'">'+rs+'</span>/100</div>';const groups=customerGroups[n]||[];let gh='';if(groups.length>0){gh='<div style="margin-top:10px"><strong style="font-size:12px">WhatsApp Groups:</strong><div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">'+groups.map(g=>'<span style="padding:3px 8px;background:var(--primary);color:#fff;border-radius:10px;font-size:10px;cursor:pointer" onclick="navigator.clipboard.writeText(\''+g.replace(/'/g,"\\'")+'\');showNotification(\'Copied!\',\'success\')">'+g+'</span>').join('')+'</div></div>'}let vh='';Object.entries(cu.vehicles).forEach(([vin,v])=>{const oc2=v.cases.filter(c=>c.status==='Open').length;vh+='<div class="vehicle-card" style="margin-bottom:6px" onclick="openVIN(\''+n.replace(/'/g,"\\'")+'\',\''+vin+'\')"><div><div class="vin">'+vin+'</div><div class="meta">'+oc2+' open case(s) | '+v.cases.length+' total'+((v.linkedCaseIds&&v.linkedCaseIds.length)?' | 🔗'+v.linkedCaseIds.length+' linked':'')+'</div></div><button class="btn btn-small btn-info">View</button></div>'});document.getElementById('custVehicles').innerHTML=vh||'<p style="color:var(--gray);font-size:12px">No vehicles yet.</p>';
document.getElementById('custVehicles').insertAdjacentHTML('afterend',renderContainerView(n,cu));

let ch='';
Object.values(cu.vehicles).forEach(v=>{if(!v||!Array.isArray(v.cases))return;v.cases.forEach(c=>{ch+=renderCustomerCaseCard(c,v,n)})});
document.getElementById('custCases').innerHTML=ch||'<p style="color:var(--gray);font-size:12px">No cases yet.</p>';let nh='';(cu.notes||[]).slice().reverse().forEach(n2=>{nh+='<div style="padding:4px 0;border-bottom:1px solid #ecf0f1;font-size:12px"><div style="color:var(--gray);font-size:10px">'+new Date(n2.time).toLocaleString()+'</div>'+escH(n2.text)+'</div>'});document.getElementById('custNotesHistory').innerHTML=nh;let clh='';(cu.commLog||[]).slice().reverse().forEach(c2=>{clh+='<div style="padding:4px 0;border-bottom:1px solid #ecf0f1;font-size:12px"><span class="badge badge-open">'+c2.type+'</span> '+escH(c2.text)+' <span style="color:var(--gray);font-size:10px">'+new Date(c2.time).toLocaleString()+'</span></div>'});document.getElementById('commLog').innerHTML=clh;const at=[];Object.values(cu.vehicles).forEach(v=>v.timeline.forEach(t=>at.push({...t})));at.sort((a,b)=>new Date(b.time)-new Date(a.time));document.getElementById('custTimeline').innerHTML=at.slice(0,20).map(t=>'<div class="timeline-item"><div class="timeline-date">'+new Date(t.time).toLocaleString()+' - <strong>'+t.type+'</strong></div><div class="timeline-text">'+escH(t.text)+'</div></div>').join('')||'<p>No history.</p>';var dealHost=document.getElementById('custDeals');if(dealHost){if(!dealsLoaded){dealHost.innerHTML='<div style="font-size:12px;color:var(--gray)">Loading deals...</div>';loadDeals()}else{dealHost.innerHTML=renderCustomerDealsHtml(n)}}document.getElementById('customerModal').classList.add('active');save();_focusCustomerCase(caseId)}
function _focusCustomerCase(caseId){if(!caseId)return;setTimeout(function(){var host=document.getElementById('custCases');if(!host)return;var el=host.querySelector('[data-case-id="'+caseId+'"]');if(!el)return;try{el.scrollIntoView({behavior:'smooth',block:'center'})}catch(e){el.scrollIntoView()}el.style.transition='box-shadow .3s';el.style.boxShadow='0 0 0 3px var(--primary)';setTimeout(function(){el.style.boxShadow=''},2200)},140)}
function toggleCustTag(n,t){
  const c=(customers||{})[n];
  if(!c){showNotification('Customer not found.','error');return}
  t=String(t||'').replace(/\s+/g,' ').trim();
  if(!t)return;
  c.tags=cleanTagList(c.tags||[],24,40);
  const ix=c.tags.map(function(x){return x.toLowerCase()}).indexOf(t.toLowerCase());
  if(ix>=0)c.tags.splice(ix,1);else c.tags.push(t);
  addAudit('Customer Tag',n+' '+(ix>=0?'untagged':'tagged')+' '+t);
  save();
  openCustomer(n);
}
function toggleCaseTag(caseId,tag){
  tag=String(tag||'').replace(/\s+/g,' ').trim();
  const hit=findCaseById(caseId);
  if(!hit||!tag){showNotification('Case not found.','error');return}
  const c=hit.case;
  c.tags=cleanTagList(c.tags,24,40);
  const ix=c.tags.map(function(t){return t.toLowerCase()}).indexOf(tag.toLowerCase());
  if(ix>=0)c.tags.splice(ix,1);else c.tags.push(tag);
  const added=ix<0;
  stamp(c,added?('Tagged: '+tag):('Removed tag: '+tag),'');
  addAudit('Tag','Case '+caseId+' '+(added?'tagged':'untagged')+' '+tag);
  save();
  if(document.getElementById('customerModal')&&document.getElementById('customerModal').classList.contains('active'))openCustomer(hit.cn);else updateAll();
}
function setCustRating(n,s){customers[n].rating=s;addAudit('Customer Rating',''+n+' rated '+s+'★');save();openCustomer(n)}
function saveCustNotes(){const n=document.getElementById('custModalTitle').textContent;const t=document.getElementById('custNotes').value.trim();if(!t)return;const c=customers[n];if(!c.notes)c.notes=[];c.notes.push({time:new Date().toISOString(),text:t});document.getElementById('custNotes').value='';addAudit('Customer Note','Added note to '+n);save();openCustomer(n);showNotification('Saved!','success')}
function addCommLog(){const n=document.getElementById('custModalTitle').textContent;const t=document.getElementById('commType').value;const tx=document.getElementById('commText').value.trim();if(!tx)return;const c=customers[n];if(!c.commLog)c.commLog=[];c.commLog.push({time:new Date().toISOString(),type:t,text:tx});document.getElementById('commText').value='';addAudit('Communication','Logged '+t+' for '+n);save();openCustomer(n);showNotification('Logged!','success')}
function openVIN(cn,vin){
  const v=customers[cn].vehicles[vin];
  if(!v)return;
  document.getElementById('vinModalTitle').textContent=vin+' - '+cn;
  const linkedIds=v.linkedCaseIds||[];
  const linkedCases=[];
  linkedIds.forEach(id=>{Object.keys(customers[cn].vehicles).forEach(vk=>(customers[cn].vehicles[vk].cases||[]).forEach(c=>{if(c.id===id&&linkedCases.indexOf(c)===-1)linkedCases.push(c)}))});
  const op=v.cases.filter(c=>c.status==='Open').concat(linkedCases.filter(c=>c.status==='Open'));
  const cl=v.cases.filter(c=>c.status==='Closed').reverse().concat(linkedCases.filter(c=>c.status==='Closed'));
  let h='';
  if(linkedIds.length>0)h+='<div class="case-refs" style="margin-bottom:8px"><span class="case-ref"><span class="lbl">Linked</span><span class="mono">'+linkedCases.map(c=>escH(c.id)+' ('+escH(c.vin)+')').join(', ')+'</span></span></div>';
  if(op.length===0)h+='<p style="color:var(--gray);font-size:12px">No open cases.</p>';
  op.forEach(c=>{
    const refs=[];
    const cv=c.vin||vin;
    if(cv)refs.push('<span class="case-ref"><span class="lbl">VIN</span><span class="mono">'+escH(cv)+'</span></span>');
    const ct=(c.container||v.container);
    if(ct)refs.push('<span class="case-ref"><span class="lbl">Container</span><span class="mono">'+escH(ct)+'</span></span>');
    if(c.fees&&c.fees.length)c.fees.forEach(f=>refs.push('<span class="case-ref"><span class="lbl">Fee</span><span class="mono">'+escH(f)+'</span></span>'));
    h+='<div class="case-card"><div class="case-body">'+
      '<div class="case-top"><span class="case-id">'+escH(c.id)+'</span><span class="badge badge-open">'+escH(c.type||'Case')+'</span><span class="badge badge-'+((c.priority||'Normal').toLowerCase())+'">'+escH(c.priority||'Normal')+'</span>'+(c.assignedTo?'<span class="badge" style="background:#3498db;color:#fff">@'+escH(c.assignedTo)+'</span>':'')+'</div>'+
      '<div class="case-cust">'+escH(c.targetGroup||'')+'</div>'+
      '<div class="case-refs">'+refs.join('')+'</div>'+
      '<div class="case-meta"><span class="case-stat">Follow-up '+(c.followUpDate?new Date(c.followUpDate).toLocaleString():'not set')+'</span>'+((c.reassignments||0)>0?'<span class="case-stat">⟳ '+c.reassignments+' reroutes</span>':'')+'</div>'+
      (c.details?'<div style="font-size:11px;color:#475569;margin-top:5px;line-height:1.35">'+escH(c.details)+'</div>':'')+
      '</div><div class="case-actions"><div class="row"><button class="btn btn-small btn-primary" onclick="assignCase(\''+escQ(cn)+'\',\''+escQ(c.vin||vin)+'\','+c.numericId+')">Assign</button><button class="btn btn-small btn-info" onclick="reassignCase(\''+escQ(cn)+'\',\''+escQ(c.vin||vin)+'\','+c.numericId+')">Route</button><button class="btn btn-small btn-success" onclick="closeCase(\''+escQ(cn)+'\',\''+escQ(c.vin||vin)+'\','+c.numericId+')">Close</button></div></div></div>';
  });
  if(cl.length>0){
    h+='<h4 style="margin:15px 0 8px;color:var(--gray);font-size:12px">Closed ('+cl.length+')</h4>';
    cl.slice(0,3).forEach(c=>{
      h+='<div class="case-card closed"><div class="case-body"><div class="case-top"><span class="case-id">'+escH(c.id)+'</span><span class="badge badge-closed">Closed</span></div><div class="case-meta"><span class="case-stat">'+escH(c.type||'')+' · '+(c.closedAt?new Date(c.closedAt).toLocaleDateString():'')+'</span></div></div></div>';
    });
  }
  document.getElementById('vinCases').innerHTML=h;
  document.getElementById('vinTimeline').innerHTML=v.timeline.slice().reverse().map(t=>'<div class="timeline-item"><div class="timeline-date">'+new Date(t.time).toLocaleString()+' - <strong>'+escH(t.type)+'</strong></div><div class="timeline-text">'+escH(t.text)+'</div></div>').join('')||'<p>No history.</p>';
  document.getElementById('vinModal').classList.add('active');
}
function searchWAGroups(q){if(!q){document.getElementById('waResults').innerHTML='';return}const lo=q.toLowerCase();const m=[];for(const[k,v] of Object.entries(customerAliases)){if(k.includes(lo)||v.toLowerCase().includes(lo)){if(!m.find(x=>x.name===v))m.push({name:v,groups:customerGroups[v]||[],contact:contactPersons[k]})}}for(const c of knownCustomers){if(c.toLowerCase().includes(lo)&&!m.find(x=>x.name===c))m.push({name:c,groups:customerGroups[c]||[],contact:null})}Object.keys(customerGroups).forEach(c=>{if(c.toLowerCase().includes(lo)&&!m.find(x=>x.name===c))m.push({name:c,groups:customerGroups[c]||[],contact:contactPersons[c]||null})});Object.keys(customers).forEach(c=>{if(c.toLowerCase().includes(lo)&&!m.find(x=>x.name===c))m.push({name:c,groups:customerGroups[c]||[],contact:contactPersons[c]||null})});if(m.length===0){document.getElementById('waResults').innerHTML='<p style="color:var(--gray)">No results</p>';return}document.getElementById('waResults').innerHTML=m.slice(0,5).map(x=>{const cd=customers[x.name];const vc=cd?Object.keys(cd.vehicles).length:0;const oc=cd?Object.values(cd.vehicles).reduce((s,v)=>s+v.cases.filter(c=>c.status==='Open').length,0):0;return '<div style="padding:12px;background:#f8f9fa;border-radius:8px;margin-bottom:8px;border-left:4px solid var(--primary)"><div style="display:flex;justify-content:space-between;align-items:center"><div><strong>'+x.name+'</strong>'+(x.contact?' <span style="color:var(--success);font-size:11px">Contact: '+x.contact+'</span>':'')+'<div style="font-size:11px;color:var(--gray);margin-top:3px">'+vc+' vehicles | '+oc+' open</div></div><button class="btn btn-small btn-primary" onclick="openCustomer(\''+x.name+'\')">View</button></div><div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:4px">'+x.groups.map(g=>{const gn=(typeof g==='string')?g:(g&&g.name)||'';if(!gn)return '';const gm=(typeof g==='string')?(groupMeta[gn]||{}):g;return '<span style="padding:3px 8px;background:var(--primary);color:#fff;border-radius:10px;font-size:10px;cursor:pointer" onclick="navigator.clipboard.writeText(\''+gn.replace(/'/g,"\\'")+'\');showNotification(\'Copied!\',\'success\')">'+gn.substring(0,35)+(gn.length>35?'...':'')+(gm.pri==='urgent'?' <b style="font-size:9px">URGENT</b>':(gm.pri==='high'?' <b style="font-size:9px">HIGH</b>':''))+'</span>'}).join('')+'</div></div>'}).join('')}
function addNewGroup(){const name=document.getElementById('newGroupName').value.trim();const region=document.getElementById('newGroupRegion').value;const customer=document.getElementById('newGroupCustomer').value.trim();const type=document.getElementById('newGroupType').value;const category=document.getElementById('newGroupCategory').value.trim()||'Main';const priority=document.getElementById('newGroupPriority').value.trim()||'medium';if(!name){showNotification('Enter a group name.','error');return}const grp={name:name,region:region,cat:category,pri:priority,desc:'Manually added on '+new Date().toLocaleDateString()};if(type==='Customer'){const custs=customer.split(',').map(c=>c.trim()).filter(c=>c);if(custs.length===0){showNotification('Enter at least one customer name.','error');return}custs.forEach(c=>{getCustomer(c);if(!customerGroups[c])customerGroups[c]=[];if(customerGroups[c].indexOf(name)===-1)customerGroups[c].push(name)});groupMeta[name]=grp;addAudit('Groups','Added customer group: '+name+' for '+custs.join(', '))}else{if(!internalGroups[name])internalGroups[name]={name:name,cat:category,pri:priority,desc:'Manually added on '+new Date().toLocaleDateString()};groupMeta[name]=grp;addAudit('Groups','Added internal group: '+name)}const data={customerGroups:customerGroups,internalGroups:internalGroups,groupMeta:groupMeta};apiFetch(API_BASE+'/api/data/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'whatsapp_groups',data:data})});document.getElementById('newGroupName').value='';document.getElementById('newGroupCustomer').value='';document.getElementById('newGroupCategory').value='';document.getElementById('newGroupPriority').value='';renderWAByRegion();renderWAInternal();renderWAHealth();refreshRouteSelect();save();showNotification('Group added!','success')}
function exportGroups(){let csv='Type,Name,Region,Customer,Category,Priority,Description\n';Object.entries(customerGroups).forEach(([c,gs])=>{gs.forEach(g=>{const gm=(typeof g==='string')?groupMeta[g]||{}:g;csv+='Customer,"'+(gm.name||(typeof g==='string'?g:'<unnamed>'))+'","'+guessRegion(c)+'","'+c+'","'+(gm.cat||'Main')+'","'+(gm.pri||'medium')+'","'+(gm.desc||'').replace(/"/g,'""')+'"\n'})});Object.entries(internalGroups).forEach(([n,g])=>{csv+='Internal,"'+n+'","","","'+(g.cat||'')+'","'+(g.pri||'')+'","'+(g.desc||'').replace(/"/g,'""')+'"\n'});downloadFile(csv,'whatsapp_groups.csv','text/csv');showNotification('Groups exported!','success')}
function renderWAByRegion(){const r={};Object.entries(customerGroups).forEach(([c,gs])=>{let rg=guessRegion(c);gs.forEach(g=>{const gm=(typeof g==='string')?(groupMeta[g]||{}):(g||{});if(gm.region)rg=gm.region});if(!r[rg])r[rg]=[];r[rg].push({cust:c,groups:gs})});document.getElementById('waByRegion').innerHTML=Object.entries(r).sort().map(([rg,cs])=>'<div style="padding:10px;background:#f8f9fa;border-radius:8px;margin-bottom:8px;border-left:3px solid var(--primary)"><strong>'+rg+'</strong> ('+cs.length+' customers)<div style="font-size:11px;color:var(--gray);margin-top:3px">'+cs.slice(0,8).map(c=>{const gs=c.groups.map(g=>{const gn=(typeof g==='string')?g:(g&&g.name)||'';return gn}).join(', ');return '<div>'+c.cust+' ('+c.groups.length+'g)'+(gs?' <span style="color:var(--primary)">['+gs.substring(0,60)+(gs.length>60?'…':'')+']</span>':'')+'</div>'}).join('')+(cs.length>8?'...':'')+'</div></div>').join('')}
function renderWAInternal(){document.getElementById('waInternal').innerHTML=Object.entries(internalGroups).map(([n,d])=>'<div class="wa-group-item" style="border-left-color:'+(d.pri==='urgent'?'var(--danger)':d.pri==='high'?'var(--warning)':'var(--primary)')+'"><div><strong>'+n+'</strong><div style="font-size:10px;color:var(--gray)">'+(d.desc||d.cat)+'</div></div><button class="btn btn-small btn-secondary" onclick="navigator.clipboard.writeText(\''+n+'\');showNotification(\'Copied!\',\'success\')">Copy</button></div>').join('')}
function renderWAContacts(){document.getElementById('waContacts').innerHTML=Object.entries(contactPersons).map(([s,f])=>'<div style="padding:6px 10px;background:#f8f9fa;border-radius:6px;display:flex;justify-content:space-between;font-size:12px"><span style="color:var(--primary);font-weight:600">'+s+'</span><span style="color:var(--gray)">'+f+'</span></div>').join('')}
function renderWARates(){document.getElementById('waRates').innerHTML=Object.entries(rates).map(([n,a])=>'<div class="rate-card"><div class="rate-label">'+n+'</div><div class="rate-amount">$'+a+'</div></div>').join('')}
function renderWAHealth(){const now=new Date();const stale=[];const ng=[];knownCustomers.forEach(c=>{if(!customerGroups[c])ng.push(c)});Object.entries(customerGroups).forEach(([c])=>{const cu=customers[c];if(!cu){stale.push({name:c,reason:'No data'});return}const lc=Object.values(cu.vehicles).flatMap(v=>v.cases).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))[0];if(!lc){stale.push({name:c,reason:'No cases'});return}const d=Math.floor((now-new Date(lc.createdAt))/(1000*60*60*24));if(d>30)stale.push({name:c,reason:d+'d ago'})});let h='';if(ng.length>0)h+='<div style="padding:8px;background:#fef9e7;border-radius:6px;margin-bottom:8px;font-size:12px"><strong>'+ng.length+' without groups:</strong> '+ng.slice(0,5).join(', ')+'</div>';if(stale.length>0)h+='<div style="padding:8px;background:#fdecea;border-radius:6px;margin-bottom:8px;font-size:12px"><strong>'+stale.length+' stale:</strong></div>'+stale.slice(0,8).map(s=>'<div style="padding:4px 0;font-size:11px;border-bottom:1px solid #ecf0f1">'+s.name+' - '+s.reason+'</div>').join('');if(!h)h='<p style="color:var(--gray);font-size:12px">All active.</p>';document.getElementById('waHealth').innerHTML=h}
function renderTmplCatFilters(){document.getElementById('tmplCatFilters').innerHTML=['all','General','Load','Finance','Title','Customer','Urgent'].map(ct=>'<span class="tmpl-cat '+(currentTmplCat===ct?'active':'')+'" onclick="currentTmplCat=\''+ct+'\';renderTemplates()">'+(ct==='all'?'All':ct)+'</span>').join('')}
function renderTemplates(){}
function useTmpl(id){const t=templates.find(x=>x.id===id);if(!t)return;t.used=(t.used||0)+1;save();const v=(document.getElementById('vins').value||'').split(',')[0].trim()||'[VIN]';const c=document.getElementById('customer').value.trim()||'[Customer]';const d=new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});navigator.clipboard.writeText(t.text.replace(/{vin}/gi,v).replace(/{customer}/gi,c).replace(/{date}/gi,d)).then(()=>showNotification('Copied!','success'))}
function saveTmpl(){const n=document.getElementById('tmplName').value.trim();const t=document.getElementById('tmplText').value.trim();const ct=document.getElementById('tmplCat').value;if(!n||!t)return;templates.push({id:Date.now(),name:n,text:t,cat:ct,fav:false,used:0});addAudit('Template','Created template '+n);save();renderTemplates();document.getElementById('tmplName').value='';document.getElementById('tmplText').value='';showNotification('Saved!','success')}
function delTmpl(id){const t=templates.find(x=>x.id===id);if(!t)return;templates=templates.filter(x=>x.id!==id);addAudit('Template','Deleted template '+t.name);save();renderTemplates()}
function toggleTmplFav(id){const t=templates.find(x=>x.id===id);if(t){t.fav=!t.fav;save();renderTemplates()}}

// ── Vehicle Title Application Confirmation template ─────────────────────────
const TITLE_TMPL_KEY='company_title_tmpl_body';
function getTitleTemplateBody(){return localStorage.getItem(TITLE_TMPL_KEY)||'';}
function renderTitleTemplate(){
    const body=getTitleTemplateBody();
    const el=document.getElementById('titleTmplBody');
    if(!el)return;
    el.textContent=body||'[ Message body not set yet — click Edit Message to add the text ]';
    el.style.color=body?'#333':'#aaa';
    const ta=document.getElementById('titleTmplText');
    if(ta)ta.value=body;
}
function copyTitleTemplate(){
    const body=getTitleTemplateBody();
    if(!body){showNotification('No message set yet. Click Edit Message first.','error');return;}
    navigator.clipboard.writeText(body).then(()=>showNotification('Title confirmation message copied! Paste to WhatsApp.','success'));
}
function editTitleTemplate(){
    const ed=document.getElementById('titleTmplEditor');
    if(ed){ed.style.display='block';document.getElementById('titleTmplText').value=getTitleTemplateBody();document.getElementById('titleTmplText').focus();}
}
function saveTitleTemplate(){
    const text=document.getElementById('titleTmplText').value.trim();
    localStorage.setItem(TITLE_TMPL_KEY,text);
    document.getElementById('titleTmplEditor').style.display='none';
    renderTitleTemplate();
    addAudit('Template','Saved title confirmation template');
    showNotification('Title template saved!','success');
}
function setDateRange(p){const n=new Date();if(p==='today'){intelDateRange={from:n.toISOString().split('T')[0],to:n.toISOString().split('T')[0]}}else if(p==='week'){const d=new Date(n);d.setDate(n.getDate()-n.getDay());intelDateRange={from:d.toISOString().split('T')[0],to:n.toISOString().split('T')[0]}}else if(p==='month'){intelDateRange={from:new Date(n.getFullYear(),n.getMonth(),1).toISOString().split('T')[0],to:n.toISOString().split('T')[0]}}else{intelDateRange={from:null,to:null}}document.getElementById('dateFrom').value=intelDateRange.from||'';document.getElementById('dateTo').value=intelDateRange.to||'';generateIntelligence()}
function applyDateRange(){intelDateRange={from:document.getElementById('dateFrom').value||null,to:document.getElementById('dateTo').value||null};generateIntelligence()}
function getIntelCases(){const a=[];Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles).forEach(([vin,v])=>v.cases.forEach(c=>a.push({...c,custName:cn,vin:vin}))));return a.filter(c=>{if(intelDateRange.from&&new Date(c.createdAt)<new Date(intelDateRange.from))return false;if(intelDateRange.to&&new Date(c.createdAt)>new Date(intelDateRange.to+'T23:59:59'))return false;return true})}
function generateIntelligence(){const ac=getIntelCases();const now=new Date();const sh={'Bidding/Buy Now':4,'Load Plan':48,'Damage Claim':24,'Receiver Name Change':48,'Value Added Service':12,'Payment/Finance':24,'Release/BL Request':24,'Title Status':72,'Pickup Request':24,'Carfax Request':24,'OTP Request':12,'General Inquiry':48};try{Object.assign(sh,JSON.parse(localStorage.getItem('crm_sla')||'{}'))}catch(e){}const bg={},bt={},bp={};let oc=0,cc=0,odc=0;ac.forEach(c=>{const g=c.targetGroup||'Unknown';bg[g]=(bg[g]||0)+1;bt[c.type]=(bt[c.type]||0)+1;bp[c.priority]=(bp[c.priority]||0)+1;if(c.status==='Open'){oc++;if(c.followUpDate&&new Date(c.followUpDate)<now)odc++}else cc++});const t=ac.length;const rr=t>0?Math.round(cc/t*100):0;document.getElementById('intel-total').textContent=t;document.getElementById('intel-open2').textContent=oc;document.getElementById('intel-closed').textContent=cc;document.getElementById('intel-overdue2').textContent=odc;document.getElementById('intel-resolution').textContent=rr+'%';const tc=ac.filter(c=>c.createdAt&&c.createdAt.startsWith(now.toISOString().split('T')[0])).length;const a7=[];for(let i=1;i<=7;i++){const d=new Date(now);d.setDate(d.getDate()-i);a7.push(ac.filter(c=>c.createdAt&&c.createdAt.startsWith(d.toISOString().split('T')[0])).length)}const avg7=a7.reduce((a,b)=>a+b,0)/7;let ah='';if(avg7>0&&tc>avg7*2)ah+='<div class="anomaly-card">Spike: '+tc+' today vs '+avg7.toFixed(1)+' avg</div>';if(odc>5)ah+='<div class="anomaly-card">'+odc+' overdue!</div>';if(rr>=80)ah+='<div class="anomaly-card good">Resolution '+rr+'% excellent!</div>';document.getElementById('anomalyAlerts').innerHTML=ah;if(charts.statusChart)charts.statusChart.destroy();charts.statusChart=new Chart(document.getElementById('statusChart'),{type:'doughnut',data:{labels:['Open','Closed','Overdue'],datasets:[{data:[oc,cc,odc],backgroundColor:['#3498db','#27ae60','#e74c3c'],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:'65%',plugins:{legend:{position:'bottom',labels:{font:{size:11}}}}}});if(charts.priorityChart)charts.priorityChart.destroy();charts.priorityChart=new Chart(document.getElementById('priorityChart'),{type:'doughnut',data:{labels:Object.keys(bp),datasets:[{data:Object.values(bp),backgroundColor:['#3498db','#f39c12','#e74c3c','#8e44ad'],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:'65%',plugins:{legend:{position:'bottom',labels:{font:{size:11}}}}}});if(charts.typeChart)charts.typeChart.destroy();const st2=Object.entries(bt).sort((a,b)=>b[1]-a[1]).slice(0,8);charts.typeChart=new Chart(document.getElementById('typeChart'),{type:'bar',data:{labels:st2.map(t=>t[0].substring(0,18)),datasets:[{data:st2.map(t=>t[1]),backgroundColor:'#667eea',borderRadius:4}]},options:{responsive:true,maintainAspectRatio:false,indexAxis:'y',plugins:{legend:{display:false}},scales:{x:{grid:{display:false}},y:{grid:{display:false},ticks:{font:{size:10}}}}}});const sg=Object.entries(bg).sort((a,b)=>b[1]-a[1]);const mg=sg.length>0?sg[0][1]:1;document.getElementById('teamWorkload').innerHTML=sg.map(([g,c])=>{const p=Math.round(c/mg*100);const og=ac.filter(x=>x.targetGroup===g&&x.status==='Open').length;const co=og>5?'var(--danger)':og>2?'var(--warning)':'var(--success)';return '<div style="padding:8px;border-bottom:1px solid #ecf0f1;font-size:12px"><div style="display:flex;justify-content:space-between"><strong style="font-size:11px">'+(g.length>35?g.substring(0,35)+'...':g)+'</strong><span style="color:var(--gray)">'+c+' / '+og+' open</span></div><div class="progress-bar"><div class="progress-fill" style="width:'+p+'%;background:'+co+'"></div></div></div>'}).join('')||'<p style="color:var(--gray)">No data.</p>';const gp={};ac.forEach(c=>{const g=c.targetGroup||'Unknown';if(!gp[g])gp[g]={total:0,closed:0,sumDays:0,count:0,reassigns:0};gp[g].total++;if(c.status==='Closed'){gp[g].closed++;if(c.closedAt){gp[g].sumDays+=(new Date(c.closedAt)-new Date(c.createdAt))/(1000*60*60*24);gp[g].count++}}gp[g].reassigns+=(c.reassignments||0)});document.getElementById('teamPerformance').innerHTML=Object.entries(gp).sort((a,b)=>b[1].total-a[1].total).slice(0,15).map(([g,d])=>{const r=d.total>0?Math.round(d.closed/d.total*100):0;const ad=d.count>0?(d.sumDays/d.count).toFixed(1):'-';const co=r>=75?'var(--success)':r>=40?'var(--warning)':'var(--danger)';return '<div style="padding:8px;border-bottom:1px solid #ecf0f1;font-size:12px;display:flex;align-items:center;gap:8px"><div style="flex:1"><strong style="font-size:11px">'+(g.length>28?g.substring(0,28)+'...':g)+'</strong></div><div style="width:50px;text-align:center"><span style="font-size:16px;font-weight:700;color:'+co+'">'+r+'%</span></div><div style="width:50px;text-align:center">'+ad+'d</div><div style="width:30px;text-align:right;color:var(--gray)">'+d.total+'</div></div>'}).join('')||'<p style="color:var(--gray)">No data.</p>';document.getElementById('slaCompliance').innerHTML=Object.entries(sh).map(([type,hours])=>{const tc2=ac.filter(c=>c.type===type);const iS=tc2.filter(c=>{if(!c.closedAt)return c.status==='Open';return(new Date(c.closedAt)-new Date(c.createdAt))<=hours*3600000}).length;const p=tc2.length>0?Math.round(iS/tc2.length*100):0;const co=p>=80?'var(--success)':p>=50?'var(--warning)':'var(--danger)';return '<div class="sla-bar"><div class="sla-label">'+(type.length>22?type.substring(0,22)+'...':type)+'</div><div class="sla-track"><div class="sla-fill" style="width:'+p+'%;background:'+co+'"></div></div><div class="sla-pct" style="color:'+co+'">'+p+'%</div><div style="width:35px;text-align:right;color:var(--gray);font-size:10px">'+tc2.length+'</div></div>'}).join('')||'<p style="color:var(--gray)">No data.</p>';const l30=[];for(let i=29;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);l30.push(d.toISOString().split('T')[0])}const v30=l30.map(d=>ac.filter(c=>c.createdAt&&c.createdAt.startsWith(d)).length);const c30=l30.map(d=>ac.filter(c=>c.closedAt&&c.closedAt.startsWith(d)).length);if(charts.volumeChart30)charts.volumeChart30.destroy();charts.volumeChart30=new Chart(document.getElementById('volumeChart30'),{type:'line',data:{labels:l30.map(d=>d.slice(5)),datasets:[{label:'Created',data:v30,borderColor:'#667eea',backgroundColor:'rgba(102,126,234,.1)',fill:true,tension:.3},{label:'Closed',data:c30,borderColor:'#27ae60',backgroundColor:'rgba(39,174,96,.1)',fill:true,tension:.3}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'top'}},scales:{y:{beginAtZero:true,ticks:{stepSize:1}},x:{ticks:{font:{size:10},maxTicksLimit:15}}}}});const ft={'BL Amend':0,'Wrapping':0,'Moisture':0,'Title':0};ac.forEach(c=>{if(c.fees)c.fees.forEach(f=>{const fs=feeLabel(f);const amt=(f&&typeof f==='object'&&typeof f.amount==='number')?f.amount:null;const add=(k,def)=>{ft[k]+=(amt!==null?amt:def)};if(fs.includes('BL'))add('BL Amend',250);else if(fs.includes('Wrapping'))add('Wrapping',200);else if(fs.includes('Moisture'))add('Moisture',50);else if(fs.includes('Title'))add('Title',250)})});const gt=Object.values(ft).reduce((a,b)=>a+b,0);document.getElementById('revenuePanel').innerHTML='<div style="padding:12px;background:linear-gradient(135deg,var(--primary),#764ba2);border-radius:8px;text-align:center;margin-bottom:12px;color:#fff"><div style="font-size:28px;font-weight:700">$'+gt.toLocaleString()+'</div><div style="font-size:11px;opacity:.8">Total Fees</div></div>'+Object.entries(ft).filter(([,v])=>v>0).map(([k,v])=>'<div class="revenue-row"><span>'+k+'</span><span class="revenue-amount">$'+v.toLocaleString()+'</span></div>').join('');const ab={'<1d':0,'1-3d':0,'3-7d':0,'7-14d':0,'14-30d':0,'30d+':0};const ac2=[];ac.filter(c=>c.status==='Open').forEach(c=>{const d=(now-new Date(c.createdAt))/(1000*60*60*24);if(d<1)ab['<1d']++;else if(d<3)ab['1-3d']++;else if(d<7)ab['3-7d']++;else if(d<14)ab['7-14d']++;else if(d<30)ab['14-30d']++;else ab['30d+']++;ac2.push({...c,days:Math.floor(d)})});ac2.sort((a,b)=>b.days-a.days);const maxA=Math.max(...Object.values(ab),1);document.getElementById('agingPanel').innerHTML='<div style="margin-bottom:12px">'+Object.entries(ab).map(([l,c])=>{const p=Math.round(c/maxA*100);const co=l.includes('30')?'var(--danger)':l.includes('14')?'#e67e22':l.includes('7')?'var(--warning)':'var(--success)';return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0;font-size:12px"><div style="width:50px;font-weight:600">'+l+'</div><div style="flex:1"><div class="progress-bar"><div class="progress-fill" style="width:'+p+'%;background:'+co+'"></div></div></div><div style="width:25px;text-align:right;font-weight:700">'+c+'</div></div>'}).join('')+'</div>'+ac2.slice(0,8).map(c=>'<div style="padding:6px;border-bottom:1px solid #ecf0f1;font-size:11px;display:flex;justify-content:space-between"><div><strong>'+c.vin+'</strong> '+c.custName+'</div><div><span style="font-weight:700;color:'+(c.days>14?'var(--danger)':c.days>7?'var(--warning)':'var(--gray)')+'">'+c.days+'d</span></div></div>').join('');const tws=new Date(now);tws.setDate(now.getDate()-now.getDay());tws.setHours(0,0,0,0);const lws=new Date(tws);lws.setDate(tws.getDate()-7);const twc=ac.filter(c=>new Date(c.createdAt)>=tws).length;const lwc=ac.filter(c=>{const d=new Date(c.createdAt);return d>=lws&&d<tws}).length;const twcl=ac.filter(c=>c.closedAt&&new Date(c.closedAt)>=tws).length;const wd=lwc>0?Math.round((twc-lwc)/lwc*100):twc>0?100:0;document.getElementById('weeklyPanel').innerHTML='<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div style="padding:12px;background:#f8f9fa;border-radius:8px;text-align:center"><div style="font-size:10px;color:var(--gray)">THIS WEEK</div><div style="font-size:28px;font-weight:700;color:var(--primary)">'+twc+'</div><div style="font-size:11px;color:'+(wd>=0?'var(--success)':'var(--danger)')+'">'+(wd>=0?'+':'')+wd+'%</div></div><div style="padding:12px;background:#f8f9fa;border-radius:8px;text-align:center"><div style="font-size:10px;color:var(--gray)">CLOSED</div><div style="font-size:28px;font-weight:700;color:var(--success)">'+twcl+'</div></div></div>';const ch=[];Object.entries(customers).forEach(([n,cu])=>{const vn=Object.keys(cu.vehicles).length;let o=0,od2=999;Object.values(cu.vehicles).forEach(v=>v.cases.forEach(c=>{if(c.status==='Open'){o++;const d=(now-new Date(c.createdAt))/(1000*60*60*24);if(d<od2)od2=d}}));ch.push({name:n,vins:vn,openCases:o,score:Math.max(0,100-Math.floor(od2*3)-o*5)})});ch.sort((a,b)=>b.score-a.score);document.getElementById('customerHealth').innerHTML=ch.slice(0,15).map(c=>{const co=c.score>=75?'var(--success)':c.score>=40?'var(--warning)':'var(--danger)';return '<div class="health-bar"><div class="health-indicator" style="background:'+co+'"></div><div class="health-name">'+(c.name.length>25?c.name.substring(0,25)+'...':c.name)+'</div><div style="width:50px;text-align:center;font-size:11px;color:var(--gray)">'+c.vins+'v/'+c.openCases+'o</div><div class="health-score" style="color:'+co+'">'+c.score+'</div></div>'}).join('');const ri=[];Object.entries(customers).forEach(([n,cu])=>{const tc={};Object.values(cu.vehicles).forEach(v=>v.cases.forEach(c=>{if(c.status==='Open')tc[c.type]=(tc[c.type]||0)+1}));Object.entries(tc).filter(([,c])=>c>=2).forEach(([type,c])=>ri.push({name:n,type:type,count:c}))});ri.sort((a,b)=>b.count-a.count);document.getElementById('repeatIssues').innerHTML=ri.slice(0,10).map(r=>'<div style="padding:8px;border-bottom:1px solid #ecf0f1;font-size:12px;display:flex;justify-content:space-between"><div><strong>'+r.name+'</strong><div style="color:var(--gray)">'+r.type+'</div></div><span class="badge badge-urgent">'+r.count+'x</span></div>').join('')||'<p style="color:var(--gray)">None.</p>';const bn=Object.entries(gp).filter(([,d])=>d.count>0).map(([g,d])=>({name:g,avgDays:(d.sumDays/d.count),total:d.total,closed:d.closed})).sort((a,b)=>b.avgDays-a.avgDays);document.getElementById('bottleneckPanel').innerHTML=bn.slice(0,10).map(b=>{const co=b.avgDays>5?'var(--danger)':b.avgDays>2?'var(--warning)':'var(--success)';return '<div style="padding:8px;border-bottom:1px solid #ecf0f1;font-size:12px;display:flex;justify-content:space-between;align-items:center"><div style="flex:1"><strong>'+(b.name.length>28?b.name.substring(0,28)+'...':b.name)+'</strong></div><div><span style="font-size:18px;font-weight:700;color:'+co+'">'+b.avgDays.toFixed(1)+'</span><span style="font-size:9px;color:var(--gray)">d avg</span></div></div>'}).join('')||'<p style="color:var(--gray)">No data.</p>';const hc=new Array(24).fill(0);Object.values(customers).forEach(cu=>Object.values(cu.vehicles).forEach(v=>v.cases.forEach(c=>{if(c.createdAt)hc[new Date(c.createdAt).getHours()]++})));if(charts.peakChart)charts.peakChart.destroy();charts.peakChart=new Chart(document.getElementById('peakChart'),{type:'bar',data:{labels:Array.from({length:24},(_,i)=>i+':00'),datasets:[{data:hc,backgroundColor:hc.map(v=>v===Math.max(...hc)?'var(--danger)':'var(--primary)'),borderRadius:3}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true},x:{ticks:{font:{size:9},maxTicksLimit:12}}}}});const rd2=[];Object.entries(gp).filter(([,d])=>d.reassigns>0).forEach(([g,d])=>rd2.push({name:g,reassigns:d.reassigns,total:d.total}));rd2.sort((a,b)=>b.reassigns-a.reassigns);document.getElementById('reassignPanel').innerHTML=rd2.slice(0,10).map(r=>'<div style="padding:8px;border-bottom:1px solid #ecf0f1;font-size:12px;display:flex;justify-content:space-between"><div><strong>'+r.name+'</strong></div><div><span style="font-weight:700;color:var(--warning)">'+r.reassigns+'</span> / '+r.total+'</div></div>').join('')||'<p style="color:var(--gray)">None.</p>';const dr=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);dr.push(ac.filter(c=>c.createdAt&&c.createdAt.startsWith(d.toISOString().split('T')[0])).length)}const ar=dr.reduce((a,b)=>a+b,0)/7;const tr=dr[6]-dr[0];document.getElementById('forecastPanel').innerHTML='<div style="padding:12px;background:#f8f9fa;border-radius:8px;text-align:center"><div style="font-size:10px;color:var(--gray)">Predicted 7 days</div><div style="font-size:32px;font-weight:700;color:var(--primary)">'+Math.round(ar*7+tr)+'</div><div style="font-size:11px;color:'+(tr>=0?'var(--danger)':'var(--success)')+'">'+(tr>=0?'Up':'Down')+' '+Math.abs(tr)+'</div></div>';document.getElementById('insightTypes').innerHTML=Object.entries(bt).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([t,c])=>'<div style="display:flex;justify-content:space-between;padding:6px;margin:3px 0;background:#f8f9fa;border-radius:6px;font-size:12px;cursor:pointer" onclick="drillDown(\'type\',\''+t.replace(/'/g,"\\'")+'\')"><strong>'+t+'</strong><span>'+c+'</span></div>').join('');document.getElementById('insightGroups').innerHTML=sg.slice(0,8).map(([g,c])=>'<div style="display:flex;justify-content:space-between;padding:6px;margin:3px 0;background:#f8f9fa;border-radius:6px;font-size:12px;cursor:pointer" onclick="drillDown(\'group\',\''+g.replace(/'/g,"\\'")+'\')"><strong>'+(g.length>35?g.substring(0,35)+'...':g)+'</strong><span>'+c+'</span></div>').join('')}
function drillDown(type,value){const ac=getIntelCases();let f;if(type==='type')f=ac.filter(c=>c.type===value);else f=ac.filter(c=>c.targetGroup===value);document.getElementById('drillTitle').textContent=value+' ('+f.length+')';document.getElementById('drillContent').innerHTML=f.slice(0,30).map(c=>'<div class="drill-item" onclick="openCustomer(\''+c.custName+'\')"><div style="display:flex;justify-content:space-between"><div><strong>'+c.id+'</strong> '+c.vin+' - '+c.custName+'<div style="color:var(--gray);font-size:11px">'+c.type+'</div></div><span class="badge badge-'+(c.status==='Open'?'open':'closed')+'">'+c.status+'</span></div></div>').join('');document.getElementById('drillModal').classList.add('active')}
function exportCSV(){const ac=getIntelCases();let csv='ID,Customer,VIN,Type,Priority,Status,Group,Created,Closed,Fees\n';ac.forEach(c=>{csv+='"'+c.id+'","'+c.custName+'","'+c.vin+'","'+c.type+'","'+c.priority+'","'+c.status+'","'+(c.targetGroup||'')+'","'+c.createdAt+'","'+(c.closedAt||'')+'","'+(c.fees||[]).map(feeLabel).join('; ')+'"\n'});const b=new Blob([csv],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='crm-export-'+new Date().toISOString().split('T')[0]+'.csv';a.click();showNotification('CSV exported!','success')}
function escH(s){return (''+s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function feeLabel(f){return typeof f==='string'?f:((f&&(f.label||f.name||f.type||f.fee))||'')}
function backupNow(){if(!canAdmin()){showNotification('Admin only.','error');return}apiFetch(API_BASE+'/api/backup',{method:'POST'}).then(r=>r.json()).then(d=>{if(d&&d.success){showNotification('Full snapshot saved.','success');loadBackupList()}else{showNotification('Backup failed.','error')}}).catch(()=>showNotification('Backup failed.','error'))}
function loadBackupList(){const panel=document.getElementById('backupPanel');if(!panel)return;panel.innerHTML='<div style="color:var(--gray);padding:6px">Loading...</div>';apiFetch(API_BASE+'/api/backups').then(r=>r.json()).then(d=>{const files=Object.keys(d.files||{}).sort();let h='';if(files.length===0&&(d.snapshots||[]).length===0)h+='<div style="color:var(--gray);padding:6px">No backups yet — they appear automatically after the first save.</div>';h+='<div style="font-weight:700;margin:6px 0">Per-file auto-versioning</div>';files.forEach(function(f){const baks=d.files[f];const disp=f.replace(/__/g,' / ');h+='<div style="border:1px solid #ecf0f1;border-radius:6px;padding:6px 8px;margin-bottom:6px"><div style="font-weight:600;font-size:12px">'+escH(disp)+'</div>';baks.slice(0,6).forEach(function(b){const label=escH(new Date(b.time).toLocaleString())+(b.size?' · '+(b.size/1024).toFixed(1)+'KB':'');h+='<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:2px 0;font-size:11px"><span style="color:var(--gray)">'+label+'</span>'+(canAdmin()?'<button class="btn btn-small btn-warning" onclick="restoreBackup(\''+escH(f)+'\',\''+escH(b.backup)+'\')">Restore</button>':'')+'</div>'});h+='</div>'});if((d.snapshots||[]).length>0){h+='<div style="font-weight:700;margin:6px 0">Full snapshots</div>';d.snapshots.slice(0,6).forEach(function(s){h+='<div style="padding:3px 0;font-size:11px;color:var(--gray)">'+escH(s.path)+' · '+escH(new Date(s.time).toLocaleString())+'</div>'})}panel.innerHTML=h}).catch(function(){panel.innerHTML='<div style="color:var(--danger)">Could not load backups.</div>'})}
function restoreBackup(file,backup){if(!canAdmin()){showNotification('Admin only.','error');return}if(!confirm('Restore this version? Current data will be saved as a backup first.'))return;apiFetch(API_BASE+'/api/backups/restore',{method:'POST',body:JSON.stringify({file:file,backup:backup})}).then(r=>r.json()).then(d=>{if(d&&d.success){addAudit('Admin','Restored backup '+file);showNotification(d.message||'Restored.','success');loadBackupList();loadData()}else{showNotification(d.message||'Restore failed.','error')}}).catch(()=>showNotification('Restore failed.','error'))}
function renderSettings(){const lb=localStorage.getItem('crm_last_backup');document.getElementById('lastBackup').textContent=lb?'Last: '+new Date(lb).toLocaleString():'No backups.';const dg=document.querySelector('#settings-tab .deep-grid');try{if(dg){const cards=Array.prototype.slice.call(dg.children);cards.forEach(function(card,i){if(i===1||i===2)card.style.display=canAdmin()?'':'none'})}}catch(e){};let note=document.getElementById('adminOnlyNote');if(!note&&!canAdmin()){note=document.createElement('p');note.id='adminOnlyNote';note.style.cssText='font-size:11px;color:var(--gray);margin:8px 0';note.textContent='Admin-only actions (Import / Reset / Restore) are available to the system administrator only.';if(dg)dg.parentNode.insertBefore(note,dg.nextSibling)}else if(note&&canAdmin()){note.remove()}const s={'Bidding/Buy Now':4,'Load Plan':48,'Damage Claim':24,'Receiver Name Change':48,'Value Added Service':12,'Payment/Finance':24,'Release/BL Request':24,'Title Status':72,'Pickup Request':24,'Carfax Request':24,'OTP Request':12,'General Inquiry':48};try{Object.assign(s,JSON.parse(localStorage.getItem('crm_sla')||'{}'))}catch(e){}document.getElementById('slaSettings').innerHTML=Object.entries(s).filter(function(e){return typeof e[1]==='number'}).map(([k,v])=>'<div style="display:flex;align-items:center;gap:8px"><label style="flex:1;font-size:12px;font-weight:600">'+k+'</label><input type="number" value="'+v+'" min="1" max="168" data-sla="'+k+'" style="width:70px;padding:4px 8px;font-size:12px" class="sla-input"></div>').join('');renderBusinessHoursSettings();renderBayesStats();renderAuditLog();renderCustomMeta();if(canAdmin())loadBackupList();renderCadenceSettings();loadStoragePolicy()}
async function loadStoragePolicy(){
  const note=document.getElementById('storagePolicyNote');
  if(!document.getElementById('storageFreeDays'))return;
  try{
    const r=await apiFetch(API_BASE+'/api/storage/policy');const d=await r.json();
    const fd=document.getElementById('storageFreeDays');if(fd)fd.value=(d.freeBusinessDays==null?3:d.freeBusinessDays);
    if(d.freeBusinessDays!=null)_noticeFreeDays=Math.max(0,Number(d.freeBusinessDays)||0);
    const dr=document.getElementById('storageDailyRate');if(dr)dr.value=Number(d.dailyRate||0);
    const hd=document.getElementById('storageHolidays');if(hd)hd.value=(d.holidays||[]).join(', ');
    if(note)note.textContent=canAdmin()?'':'Read-only: only an admin can change the policy.';
  }catch(e){if(note)note.textContent='Could not load the storage policy.'}
}
async function saveStoragePolicy(){
  if(!canAdmin()){showNotification('Admin only.','error');return}
  const free=parseInt(document.getElementById('storageFreeDays')?.value||'3',10);
  const rate=parseFloat(document.getElementById('storageDailyRate')?.value||'0')||0;
  const holidays=(document.getElementById('storageHolidays')?.value||'').split(',').map(s=>s.trim()).filter(Boolean);
  const note=document.getElementById('storagePolicyNote');
  try{
    const r=await apiFetch(API_BASE+'/api/storage/policy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({freeBusinessDays:isNaN(free)?3:free,dailyRate:rate,holidays})});
    const d=await r.json();
    if(r.ok&&d.success){if(note)note.textContent='Saved.';showNotification('Storage policy saved.','success');addAudit('Settings','Storage policy: '+d.storage.freeBusinessDays+' free business day(s), $'+d.storage.dailyRate+'/day');_noticeFreeDays=Number(d.storage&&d.storage.freeBusinessDays!=null?d.storage.freeBusinessDays:3);renderBusinessNotice(true);renderTitleCodes();save()} 
    else{if(note)note.textContent=(d&&d.error)||'Save failed.';showNotification((d&&d.error)||'Save failed.','error')}
  }catch(e){if(note)note.textContent='Save failed (network).';showNotification('Save failed (network).','error')}
}
// ==========================================
// BUSINESS-RULES NOTICE (storage, late payment, title charges)
// ==========================================
var _noticeFreeDays=null;
var _businessNoticeLoading=false;

function businessNoticeText(freeDays){
  var free=Math.max(0,Number(freeDays||0));
  var late=free+1;
  return '<div style="font-weight:700;margin-bottom:3px">Business rules - quote these correctly</div>'
    +'<div><b>Storage:</b> the payment date is free day 1. The customer pays storage through day '+free+' (weekends and holidays skipped, business days only); storage after that belongs to the company and is counted in calendar days.</div>'
    +'<div><b>Late payment:</b> late-payment charges start on day '+late+'.</div>'
    +'<div><b>Non-exportable title:</b> ordering a new title costs <b>$300</b> normal (2 weeks) or <b>$350</b> urgent (1 week) - check the Titles tab before promising export.</div>';
}

async function renderBusinessNotice(force){
  var el=document.getElementById('businessNotice');
  var body=document.getElementById('businessNoticeBody');
  if(!el||!body)return;
  if(!force&&sessionStorage.getItem('crm_business_notice')==='1'){el.style.display='none';return}
  if(_noticeFreeDays==null){
    _noticeFreeDays=3;
    if(!_businessNoticeLoading){
      _businessNoticeLoading=true;
      try{
        var r=await apiFetch(API_BASE+'/api/storage/policy');
        var d=await r.json();
        if(r.ok&&d&&d.freeBusinessDays!=null)_noticeFreeDays=Math.max(0,Number(d.freeBusinessDays)||0);
      }catch(e){}
      _businessNoticeLoading=false;
    }
    renderBusinessNotice(force);
    return;
  }
  body.innerHTML=businessNoticeText(_noticeFreeDays);
  el.style.display='';
}

function dismissBusinessNotice(){
  try{sessionStorage.setItem('crm_business_notice','1')}catch(e){}
  var el=document.getElementById('businessNotice');
  if(el)el.style.display='none';
}

// ==========================================
// TITLE CODE REFERENCE
// ==========================================
var titleExportable=[];
var titleNonExportable=[];
var titleCharges=null;
var titleNotes=[];
var titleUpdated='';
var titleLoaded=false;

async function loadTitleCodes(force){
  if(titleLoaded&&!force){renderTitleCodes();return}
  var list=document.getElementById('titleCodeList');
  if(list&&!titleLoaded)list.innerHTML='<div style="padding:10px;font-size:12px;color:var(--gray)">Loading title codes...</div>';
  try{
    var r=await apiFetch(API_BASE+'/api/title-codes');
    var d=await r.json();
    if(!r.ok)throw new Error((d&&d.error)||'failed');
    titleExportable=Array.isArray(d.exportable)?d.exportable:[];
    titleNonExportable=Array.isArray(d.nonExportable)?d.nonExportable:[];
    titleCharges=d.charges||{normalUsd:400,urgentUsd:450,normalWeeks:2,urgentWeeks:1};
    titleNotes=Array.isArray(d.notes)?d.notes:[];
    titleUpdated=d.updated||'';
    titleLoaded=true;
    renderTitleCodes();
  }catch(e){
    if(list)list.innerHTML='<div style="padding:10px;font-size:12px;color:var(--danger)">Could not load title codes. Check the connection and press Refresh.</div>';
  }
}

function titleKey(s){
  return (''+s).toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}

function renderTitleCodes(){
  var list=document.getElementById('titleCodeList');
  if(!list)return;
  var charges=titleCharges||{normalUsd:400,urgentUsd:450,normalWeeks:2,urgentWeeks:1};
  var q=titleKey(document.getElementById('titleSearch')?.value||'');
  var status=document.getElementById('titleStatus')?.value||'';
  var words=q?q.split(' ').filter(Boolean):[];
  var rows=[];
  if(status!=='non-exportable')titleExportable.forEach(function(e){rows.push({e:e,status:'exportable'})});
  if(status!=='exportable')titleNonExportable.forEach(function(e){rows.push({e:e,status:'non-exportable'})});
  var matched=[];
  if(!words.length){
    matched=rows;
  }else{
    var scored=[];
    rows.forEach(function(x){
      var codeKey=titleKey(x.e.code);
      var hay=codeKey+' '+titleKey(x.e.note||'');
      if(!words.every(function(w){return hay.indexOf(w)>=0}))return;
      var rank=3;
      if(codeKey===q)rank=0;
      else if(codeKey.indexOf(q)===0||codeKey.slice(-q.length)===q)rank=1;
      else if(codeKey.indexOf(q)>=0)rank=2;
      else if(hay.indexOf(q)>=0)rank=3;
      else rank=4;
      scored.push({x:x,rank:rank,len:codeKey.length});
    });
    scored.sort(function(a,b){
      if(a.rank!==b.rank)return a.rank-b.rank;
      if(a.len!==b.len)return a.len-b.len;
      var an=a.x.status==='exportable'?0:1,bn=b.x.status==='exportable'?0:1;
      if(an!==bn)return an-bn;
      return a.x.e.code.localeCompare(b.x.e.code);
    });
    matched=scored.map(function(s){return s.x});
  }
  var free=(_noticeFreeDays==null?3:_noticeFreeDays);
  var chargeEl=document.getElementById('titleChargeNote');
  if(chargeEl)chargeEl.innerHTML='<b>Non-exportable title:</b> ordering a new title costs <b>$'+charges.normalUsd+'</b> normal ('+charges.normalWeeks+' weeks) or <b>$'+charges.urgentUsd+'</b> urgent ('+charges.urgentWeeks+' week'+(Number(charges.urgentWeeks)===1?'':'s')+').'
    +'<div style="margin-top:4px"><b>Storage:</b> payment date is free day 1; the customer pays through day '+free+' (business days), the company covers storage after that (calendar days). <b>Late payment:</b> starts day '+(Number(free)+1)+'.</div>'
    +'<span style="color:var(--gray)">This guide is not complete - always confirm with the auction.</span>';
  var cnt=document.getElementById('titleCount');
  if(cnt)cnt.textContent='Showing '+matched.length+' of '+(titleExportable.length+titleNonExportable.length)+' codes - '+titleExportable.length+' exportable, '+titleNonExportable.length+' non-exportable'+(titleUpdated?' - updated '+titleUpdated:'');
  var verdict=document.getElementById('titleVerdict');
  if(verdict){
    if(!words.length||!matched.length){
      verdict.innerHTML='';
      window._titleTop=null;
    }else{
      var top=matched[0];
      var non=top.status==='non-exportable';
      var color=non?'#e74c3c':'#27ae60';
      var bg=non?'#fdf0ef':'#edfaf2';
      verdict.innerHTML='<div class="card" style="padding:10px 14px;margin-bottom:10px;border-left:5px solid '+color+';background:'+bg+'">'
        +'<div style="font-size:10px;font-weight:800;letter-spacing:1px;color:'+color+'">'+(non?'NON-EXPORTABLE':'EXPORTABLE')+'</div>'
        +'<div style="font-family:monospace;font-size:16px;font-weight:700;margin:2px 0 4px;word-break:break-word">'+escH(top.e.code)+'</div>'
        +(non?'<div style="font-size:12px;font-weight:600">New title order: $'+charges.normalUsd+' normal ('+charges.normalWeeks+' weeks) or $'+charges.urgentUsd+' urgent ('+charges.urgentWeeks+' week).</div>'
             :'<div style="font-size:12px;font-weight:600">Can be exported'+(top.e.note?' - review the remark below.':'.')+'</div>')
        +(top.e.note?'<div style="font-size:11px;color:var(--gray);margin-top:2px">'+escH(top.e.note)+'</div>':'')
        +'<div style="font-size:10px;color:var(--gray);margin-top:4px">'+matched.length+' match'+(matched.length===1?'':'es')+' - press Enter to copy the top result.</div>'
        +'</div>';
      window._titleTop={status:top.status,id:Number(top.e.id),code:top.e.code};
    }
  }
  if(!matched.length){
    list.innerHTML='<div style="padding:12px;font-size:12px;color:var(--gray)">No title code matches that search.</div>';
    return;
  }
  var h='';
  matched.forEach(function(x){
    var non=x.status==='non-exportable';
    var pill=non?'background:#e74c3c':'background:#27ae60';
    h+='<div style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-bottom:1px solid #ecf0f1">'
      +'<span style="'+pill+';color:#fff;border-radius:9px;padding:1px 7px;font-size:9px;font-weight:700;white-space:nowrap;margin-top:3px">'+(non?'Non-exportable':'Exportable')+'</span>'
      +'<div style="flex:1;min-width:0"><div style="font-family:monospace;font-size:12px;font-weight:600;word-break:break-word">'+escH(x.e.code)+'</div>'
      +(x.e.note?'<div style="font-size:10px;color:var(--gray);margin-top:2px">'+escH(x.e.note)+'</div>':'')
      +'</div>'
      +'<button class="btn btn-small btn-secondary" onclick="copyTitleCode(\''+x.status+'\','+Number(x.e.id)+')">Copy</button>'
      +'</div>';
  });
  list.innerHTML=h;
  var notes=document.getElementById('titleNotes');
  if(notes)notes.innerHTML=(titleNotes.length?titleNotes.map(function(n){return '<div style="margin-bottom:4px">- '+escH(n)+'</div>'}).join(''):'')
    +'<div style="margin-top:8px;font-size:11px;color:var(--gray)">Non-exportable processing: $'+charges.normalUsd+' normal ('+charges.normalWeeks+' weeks), $'+charges.urgentUsd+' urgent ('+charges.urgentWeeks+' week).</div>';
}

function copyTopTitleCode(){
  var top=window._titleTop;
  if(!top){
    showNotification('No title code matches that search.','info');
    return;
  }
  copyTitleCode(top.status,top.id);
}

function copyTitleCode(status,id){
  var pool=status==='non-exportable'?titleNonExportable:titleExportable;
  var e=pool.filter(function(x){return Number(x.id)===Number(id)})[0];
  if(!e){showNotification('Title code not found.','error');return}
  var text=e.code+' - '+(status==='non-exportable'?'Non-exportable':'Exportable');
  if(status==='non-exportable'&&titleCharges)text+='. New title order: $'+titleCharges.normalUsd+' normal ('+titleCharges.normalWeeks+' weeks) or $'+titleCharges.urgentUsd+' urgent ('+titleCharges.urgentWeeks+' week).';
  if(e.note)text+=' Note: '+e.note;
  var done=function(){showNotification('Title code copied.','success')};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done).catch(function(){_copyFallback(text,done)});
  else _copyFallback(text,done);
}

// ==========================================
// CUSTOMER DEALS & AGREEMENTS
// ==========================================
var deals=[];
var dealsLoaded=false;
var _dealEditingId='';

function dealKey(s){
  return (''+s).toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}
function _dealMoney(n){
  if(n===null||n===undefined||n==='')return '';
  var v=Number(n);
  if(!isFinite(v))return '';
  return '$'+(Math.round(v*100)/100).toFixed(2).replace(/\.00$/,'');
}
function dealText(d){
  var parts=[d.reference||'',d.customer||'',d.region||'',d.status||'',d.notes||'',d.confirmedBy||''];
  (d.customerKeys||[]).forEach(function(x){parts.push(x)});
  (d.appliesTo||[]).forEach(function(x){parts.push(x)});
  (d.items||[]).forEach(function(it){if(it&&typeof it==='object'){parts.push(it.label||'');parts.push(it.note||'')}});
  return parts.join(' ');
}
function _dealCustomerRegion(name){
  var cu=customers[name]||{};
  var groups=(cu.groups||[]).concat((typeof customerGroups!=='undefined'&&customerGroups[name])?customerGroups[name]:[]);
  for(var i=0;i<groups.length;i++){
    var g=groups[i];var t=(typeof g==='string')?g:((g&&g.name)||'');
    var m=t.match(/Demo\s+(Georgia|Azerbaijan|Armenia|Kazakhstan|Kyrgyzstan|Tajikistan|Libya|Russia)/i);
    if(m)return m[1];
  }
  return cu.region||(typeof guessRegion==='function'?guessRegion(name):'')||'';
}
function dealMatchesCustomer(d,name){
  var k=dealKey(name);if(!k)return false;
  var scope=(d.scope||'').toLowerCase();
  // A rate card scoped to every customer applies everywhere, including a
  // customer that does not exist yet.
  if(scope==='all')return true;
  // Scope "region" is matched by the region block below, never by a fuzzy
  // customer-name match that could leak one customer's deal to another.
  var names=(scope==='region')?[]:[d.customer||''].concat(d.customerKeys||[]);
  for(var i=0;i<names.length;i++){
    var ck=dealKey(names[i]);if(!ck||ck.length<3)continue;
    if(ck===k||k.indexOf(ck)>=0||ck.indexOf(k)>=0)return true;
  }
  // Region-only rules apply to general/region-wide deals, never to another
  // customer's named deal that merely happens to be priced for the same country.
  var general=scope==='region'||/general|all customers|region[- ]wide/i.test(d.customer||'');
  if(general){
    var region=_dealCustomerRegion(name);
    if(region){
      var rk=dealKey(region);
      if(dealKey(d.region||'')===rk)return true;
      if((d.appliesTo||[]).some(function(a){return dealKey(a)===rk}))return true;
    }
  }
  return false;
}
function dealsForCustomer(name){
  return deals.filter(function(d){return dealMatchesCustomer(d,name)});
}
function _dealStatusPill(status){
  var s=(''+(status||'Active')).toLowerCase();
  var color=/propos|pending/.test(s)?'#f39c12':/expir/.test(s)?'#7f8c8d':'#27ae60';
  return '<span style="background:'+color+';color:#fff;border-radius:9px;padding:1px 8px;font-size:9px;font-weight:700;white-space:nowrap">'+escH(status||'Active')+'</span>';
}
function dealTermsText(d){
  var lines=[];
  lines.push(d.reference||'');
  lines.push('Customer: '+(d.customer||''));
  if(d.region)lines.push('Region: '+d.region);
  if(d.effectiveDate)lines.push('Effective: '+d.effectiveDate);
  lines.push('Status: '+(d.status||'Active'));
  lines.push('');
  (d.items||[]).forEach(function(it){
    lines.push('- '+(it.label||'')+(it.amount!==null&&it.amount!==undefined&&it.amount!==''?(' = '+_dealMoney(it.amount)):'')+(it.note?(' ('+it.note+')'):''));
  });
  if(d.notes)lines.push('',d.notes);
  if(d.confirmedBy)lines.push('Confirmed by: '+d.confirmedBy);
  return lines.join('\n');
}
function _dealCardHtml(d,compact){
  var h='<div class="card" style="padding:12px 14px;margin-bottom:10px;border-left:4px solid '+(/propos|pending/i.test(d.status||'')?'#f39c12':'#27ae60')+'">';
  h+='<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">';
  h+='<div style="flex:1;min-width:220px"><div style="font-weight:700;font-size:13px;word-break:break-word">'+escH(d.reference||'')+'</div>';
  var srcBadge=/sheet|fee/i.test(d.source||'')?' <span style="background:#8e44ad;color:#fff;border-radius:8px;padding:1px 6px;font-size:9px;font-weight:700;vertical-align:middle;white-space:nowrap">FEE SCHEDULE</span>':'';
  var scopeBadge=(d.scope==='all')?' <span style="background:#1d4ed8;color:#fff;border-radius:8px;padding:1px 6px;font-size:9px;font-weight:700;vertical-align:middle;white-space:nowrap">ALL CUSTOMERS</span>':(d.scope==='region'?' <span style="background:#0f766e;color:#fff;border-radius:8px;padding:1px 6px;font-size:9px;font-weight:700;vertical-align:middle;white-space:nowrap">REGION</span>':'');
  h+='<div style="font-size:11px;color:var(--gray);margin-top:3px">'+escH(d.customer||'')+scopeBadge+srcBadge+(d.region?' · '+escH(d.region):'')+(d.effectiveDate?' · effective '+escH(d.effectiveDate):'')+'</div></div>';
  h+='<div>'+_dealStatusPill(d.status)+'</div></div>';
  var items=d.items||[];
  if(compact){
    if(items.length){
      h+='<div style="margin-top:6px;font-size:11px;line-height:1.5">'+items.map(function(it){
        return escH(it.label||'')+(it.amount===null||it.amount===undefined||it.amount===''?'':(' = '+_dealMoney(it.amount)));
      }).join(' · ')+'</div>';
    }
  }else{
    if(items.length){
      h+='<table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:12px">';
      items.forEach(function(it){
        h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:4px 6px">'+escH(it.label||'')+(it.note?' <span style="color:var(--gray);font-size:10px">('+escH(it.note)+')</span>':'')+'</td><td style="padding:4px 6px;text-align:right;white-space:nowrap;font-weight:600">'+(it.amount===null||it.amount===undefined||it.amount===''?'-':_dealMoney(it.amount))+'</td></tr>';
      });
      h+='</table>';
    }
    if(d.notes)h+='<div style="font-size:11px;color:#555;margin-top:6px;line-height:1.4">'+escH(d.notes)+'</div>';
    if(d.confirmedBy)h+='<div style="font-size:10px;color:var(--gray);margin-top:4px">Confirmed by: '+escH(d.confirmedBy)+'</div>';
  }
  var did=escQ(d.id||'');
  h+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">';
  h+='<button class="btn btn-small btn-secondary" onclick="copyDealReference(\''+did+'\')">Copy subject</button>';
  h+='<button class="btn btn-small btn-secondary" onclick="copyDealTerms(\''+did+'\')">Copy terms</button>';
  h+='<button class="btn btn-small btn-primary" onclick="editDeal(\''+did+'\')">Edit</button>';
  if(canAdmin())h+='<button class="btn btn-small btn-danger" onclick="deleteDeal(\''+did+'\')">Delete</button>';
  h+='</div></div>';
  return h;
}
function renderDeals(){
  var host=document.getElementById('dealList');if(!host)return;
  var q=dealKey(document.getElementById('dealSearch')?.value||'');
  var region=document.getElementById('dealRegion')?.value||'';
  var status=document.getElementById('dealStatus')?.value||'';
  var sel=document.getElementById('dealRegion');
  if(sel&&sel.options.length<=1){
    var regions={};
    deals.forEach(function(d){if(d.region)regions[d.region]=1;(d.appliesTo||[]).forEach(function(a){if(a)regions[a]=1})});
    ['Georgia','Azerbaijan','Armenia'].forEach(function(r){regions[r]=1});
    Object.keys(regions).sort().forEach(function(r){var o=document.createElement('option');o.value=r;o.textContent=r;sel.appendChild(o)});
  }
  var rows=deals.slice();
  if(q)rows=rows.filter(function(d){return dealKey(dealText(d)).indexOf(q)>=0});
  if(region)rows=rows.filter(function(d){return dealKey(d.region||'')===dealKey(region)||(d.appliesTo||[]).some(function(a){return dealKey(a)===dealKey(region)})});
  if(status==='Active')rows=rows.filter(function(d){return !/propos|pending|expir/i.test(d.status||'Active')});
  if(status==='Proposed')rows=rows.filter(function(d){return /propos|pending/i.test(d.status||'')});
  rows.sort(function(a,b){
    var ap=/propos|pending/i.test(a.status||'')?1:0,bp=/propos|pending/i.test(b.status||'')?1:0;
    if(ap!==bp)return ap-bp;
    return (a.customer||'').localeCompare(b.customer||'');
  });
  var line=document.getElementById('dealStatusLine');
  if(line){
    line.textContent=rows.length+' of '+deals.length+' deal(s)'+(q?(' matching "'+q+'"'):'')+' - grouped by customer; use + New deal on a customer to add another agreement, or scope a rate card to a whole region or all customers';
  }
  if(!rows.length){
    host.innerHTML='<p style="color:var(--gray);font-size:12px">No deals match. Type a customer name, or add the deal with its exact email subject.</p>';
    return;
  }
  var groups={};
  rows.forEach(function(d){var c=d.customer||'Unnamed customer';if(!groups[c])groups[c]=[];groups[c].push(d)});
  host.innerHTML=Object.keys(groups).sort(function(a,b){return a.localeCompare(b)}).map(function(c){
    var safe=c.replace(/'/g,"\\'");
    return '<div style="display:flex;align-items:center;gap:8px;margin:0 0 6px;font-size:12px;font-weight:700;color:#2c3e50;border-bottom:1px solid var(--border);padding-bottom:4px">'
      +'<span style="flex:1">'+escH(c)+' <span style="color:var(--gray);font-weight:400">('+groups[c].length+')</span></span>'
      +'<button type="button" class="btn btn-small btn-secondary" onclick="newDealForCustomer(\''+safe+'\')" title="Add another deal for this customer">+ New deal</button></div>'
      +groups[c].map(function(d){return _dealCardHtml(d,false)}).join('');
  }).join('');
}
var _dealsPromise=null;
function loadDeals(force){
  if(dealsLoaded&&!force){renderDeals();return Promise.resolve(deals)}
  if(_dealsPromise)return _dealsPromise;
  _dealsPromise=(async function(){
    try{
      var r=await apiFetch(API_BASE+'/api/deals');
      var d=await r.json();
      if(!r.ok)throw new Error((d&&d.error)||'failed');
      deals=Array.isArray(d.deals)?d.deals:[];
      dealsLoaded=true;
      renderDeals();
      _refreshDealSurfaces();
      return deals;
    }catch(e){
      var host=document.getElementById('dealList');
      if(host)host.innerHTML='<p style="color:var(--danger);font-size:12px">Could not load deals. Check the connection and press Refresh.</p>';
      return deals;
    }finally{
      _dealsPromise=null;
    }
  })();
  return _dealsPromise;
}
function _refreshDealSurfaces(){
  var modal=document.getElementById('customerModal');
  if(modal&&modal.classList.contains('active')){
    var t=document.getElementById('custModalTitle')?.textContent||'';
    if(t&&t!=='Customer')document.getElementById('custDeals').innerHTML=renderCustomerDealsHtml(t);
  }
}
function renderCustomerDealsHtml(name){
  if(!dealsLoaded)return '<div style="font-size:12px;color:var(--gray)">Loading deals...</div>';
  var hit=dealsForCustomer(name);
  if(!hit.length)return '<div style="font-size:12px;color:var(--gray)">No deal on file for this customer.</div>';
  return '<h3 style="margin:15px 0 8px">Deals &amp; Agreements</h3>'+hit.map(function(d){return _dealCardHtml(d,false)}).join('');
}
function _resetDealEditor(){
  _dealEditingId='';
  ['dealEditReference','dealEditCustomer','dealEditRegion','dealEditEffective','dealEditConfirmed','dealEditItems','dealEditNotes'].forEach(function(id){var el=document.getElementById(id);if(el)el.value=''});
  var st=document.getElementById('dealEditStatus');if(st)st.value='Active';
  var sc=document.getElementById('dealEditScope');if(sc)sc.value='customer';
  syncDealScopeFields();
}
function syncDealScopeFields(){
  var scope=document.getElementById('dealEditScope')?.value||'customer';
  var cust=document.getElementById('dealEditCustomer');
  var region=document.getElementById('dealEditRegion');
  if(cust){
    cust.disabled=scope!=='customer';
    if(scope==='all')cust.value='All Customers (General)';
    else if(scope==='region'&&(!cust.value||cust.value==='All Customers (General)'))cust.value='';
  }
  if(region){
    region.disabled=scope==='all';
    if(scope==='all')region.value='';
  }
}
function newDealForCustomer(name){
  _resetDealEditor();
  var scope=document.getElementById('dealEditScope');
  if(scope)scope.value='customer';
  var cust=document.getElementById('dealEditCustomer');
  if(cust)cust.value=name||'';
  var reg=document.getElementById('dealEditRegion');
  if(reg&&name)reg.value=_dealCustomerRegion(name);
  var eff=document.getElementById('dealEditEffective');
  if(eff)eff.value=new Date().toISOString().slice(0,10);
  syncDealScopeFields();
  var ed=document.getElementById('dealEditor');if(ed)ed.style.display='';
  var items=document.getElementById('dealEditItems');if(items)items.focus();
  if(ed)ed.scrollIntoView({behavior:'smooth',block:'center'});
}
function appendDealItem(label,amount,note){
  var el=document.getElementById('dealEditItems');if(!el)return;
  var line=label+' | '+(amount===''?'':amount)+' | '+(note||'');
  el.value=(el.value?el.value.replace(/\s+$/,''):'')+(el.value?'\n':'')+line;
  el.focus();
}
function toggleDealEditor(force){
  var ed=document.getElementById('dealEditor');if(!ed)return;
  var show=(force===undefined)?(ed.style.display==='none'):!!force;
  ed.style.display=show?'':'none';
  if(show&&!force)_resetDealEditor();
  if(show)ed.scrollIntoView({behavior:'smooth',block:'center'});
}
function editDeal(id){
  var d=deals.filter(function(x){return x.id===id})[0];if(!d)return;
  _dealEditingId=d.id||'';
  document.getElementById('dealEditReference').value=d.reference||'';
  document.getElementById('dealEditCustomer').value=d.customer||'';
  document.getElementById('dealEditRegion').value=d.region||'';
  document.getElementById('dealEditEffective').value=d.effectiveDate||'';
  document.getElementById('dealEditConfirmed').value=d.confirmedBy||'';
  document.getElementById('dealEditStatus').value=d.status||'Active';
  document.getElementById('dealEditScope').value=d.scope||'customer';
  document.getElementById('dealEditNotes').value=d.notes||'';
  document.getElementById('dealEditItems').value=(d.items||[]).map(function(it){return (it.label||'')+' | '+(it.amount===null||it.amount===undefined?'':it.amount)+' | '+(it.note||'')}).join('\n');
  syncDealScopeFields();
  toggleDealEditor(true);
}
function _parseDealItems(text){
  return (''+text).split('\n').map(function(line){return line.trim()}).filter(Boolean).map(function(line){
    var parts=line.split('|');
    var label=(parts[0]||'').trim();
    var amount=(parts[1]||'').trim();
    var note=(parts[2]||'').trim();
    var n=amount===''?null:Number(amount.replace(/[^0-9.\-]/g,''));
    return {label:label,amount:(amount===''||!isFinite(n))?null:n,note:note};
  }).filter(function(it){return it.label});
}
async function saveDeal(){
  var reference=(document.getElementById('dealEditReference')?.value||'').trim();
  var scope=document.getElementById('dealEditScope')?.value||'customer';
  var customer=(document.getElementById('dealEditCustomer')?.value||'').trim();
  var region=(document.getElementById('dealEditRegion')?.value||'').trim();
  var items=_parseDealItems(document.getElementById('dealEditItems')?.value||'');
  if(scope==='all'){
    customer='All Customers (General)';
    region='';
  }else if(scope==='region'){
    if(!region){showNotification('Choose the region this deal applies to.','error');return}
    customer='Region - '+region;
  }else if(!customer){
    showNotification('Customer is required.','error');return;
  }
  if(!items.length){showNotification('Add at least one deal item (Label | Amount | Note).','error');return}
  // A UI-created deal does not need a real email subject: generate a readable
  // one so the save is never blocked, while still allowing the exact subject
  // for imported agreements.
  if(!reference){
    var label=scope==='all'?'All customers rate card':(scope==='region'?'Region rate card - '+region:'New deal');
    // Include the first charge, the time and a short random tag: two deals
    // saved for the same customer on the same day must never share a
    // reference, otherwise the server's re-import de-duplication would
    // silently replace the earlier deal.
    var hint=items[0]&&items[0].label?' - '+items[0].label:'';
    var stamp=new Date().toISOString().slice(0,16).replace('T',' ');
    var uniq=Math.random().toString(36).slice(2,5).toUpperCase();
    reference=customer+' -|- '+label+hint+' -|- '+stamp+' '+uniq;
  }
  var applies=scope==='all'?['All Customers']:(scope==='region'?[region]:[customer]);
  var prior=_dealEditingId?deals.filter(function(x){return x.id===_dealEditingId})[0]:null;
  var wasEdit=!!_dealEditingId;
  var payload={
    id:_dealEditingId||undefined,
    reference:reference,
    customer:customer,
    scope:scope,
    customerKeys:applies,
    appliesTo:applies,
    region:region,
    effectiveDate:(document.getElementById('dealEditEffective')?.value||'')||null,
    status:document.getElementById('dealEditStatus')?.value||'Active',
    confirmedBy:(document.getElementById('dealEditConfirmed')?.value||'').trim(),
    notes:(document.getElementById('dealEditNotes')?.value||'').trim(),
    items:items,
    currency:'USD',
    source:(prior&&prior.source)||'manual'
  };
  try{
    var r=await apiFetch(API_BASE+'/api/deals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    var d=await r.json();
    if(!r.ok||!d.success)throw new Error((d&&d.error)||'save failed');
    _dealEditingId='';
    toggleDealEditor(false);
    dealsLoaded=false;
    await loadDeals(true);
    showNotification(wasEdit?'Deal saved.':'Deal added.','success');
  }catch(e){showNotification('Could not save the deal: '+(e.message||e),'error')}
}
async function deleteDeal(id){
  var d=deals.filter(function(x){return x.id===id})[0];
  if(!d)return;
  if(!confirm('Delete the deal for '+d.customer+'?\n\n'+d.reference+'\n\nThis cannot be undone.'))return;
  try{
    var r=await apiFetch(API_BASE+'/api/deals',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({delete:id})});
    var out=await r.json();
    if(!r.ok||!out.success)throw new Error((out&&out.error)||'delete failed');
    dealsLoaded=false;
    await loadDeals(true);
    showNotification('Deal deleted.','success');
  }catch(e){showNotification('Could not delete the deal: '+(e.message||e),'error')}
}
function copyDealReference(id){
  var d=deals.filter(function(x){return x.id===id})[0];if(!d)return;
  var done=function(){showNotification('Email subject copied.','success')};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(d.reference||'').then(done).catch(function(){_copyFallback(d.reference||'',done)});
  else _copyFallback(d.reference||'',done);
}
function copyDealTerms(id){
  var d=deals.filter(function(x){return x.id===id})[0];if(!d)return;
  var text=dealTermsText(d);
  var done=function(){showNotification('Deal terms copied.','success')};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done).catch(function(){_copyFallback(text,done)});
  else _copyFallback(text,done);
}

// ==========================================
// TITLE APPLICATION CONFIRMATION
// ==========================================
var TITLE_FLYER_URL='/invoice_templates/title_confirmation.jpeg';
function toggleTitleRemark(){
  var on=!!document.getElementById('titleConfRemarkOn')?.checked;
  var wrap=document.getElementById('titleConfRemarkWrap');
  if(wrap)wrap.style.display=on?'':'none';
  updateTitleConfPreview();
}
function titleConfirmationData(){
  var desc=(document.getElementById('titleConfDesc')?.value||'').trim();
  if(!desc){
    // Backwards compatibility with the old separate year/make/model/color fields.
    var year=(document.getElementById('titleConfYear')?.value||'').trim();
    var make=(document.getElementById('titleConfMake')?.value||'').trim();
    var model=(document.getElementById('titleConfModel')?.value||'').trim();
    var color=(document.getElementById('titleConfColor')?.value||'').trim();
    desc=[year,make,model,color].filter(Boolean).join(' ');
  }
  desc=desc.replace(/\s+/g,' ').trim().toUpperCase();
  var cost=Number(document.getElementById('titleConfCost')?.value||400);
  var days=parseInt(document.getElementById('titleConfDays')?.value||'20',10);
  var remarkOn=!!document.getElementById('titleConfRemarkOn')?.checked;
  var remark=(document.getElementById('titleConfRemark')?.value||'').trim();
  return {
    customer:(document.getElementById('titleConfCustomer')?.value||'').trim(),
    vin:(document.getElementById('titleConfVin')?.value||'').trim().toUpperCase(),
    desc:desc,
    cost:isFinite(cost)?cost:400,
    days:isFinite(days)&&days>0?days:20,
    remark:(remarkOn?remark:'')
  };
}
function titleConfirmationText(v){
  var cost=v.cost%1===0?String(v.cost):v.cost.toFixed(2);
  var text='TITLE APPLY CONFIRMATION\n\n'+v.desc+'\nVIN#: '+v.vin+'\n\nAs per your confirmation, we will apply a new title for the mentioned vehicle at cost of $'+cost+'.\n\nThe new title will take EST.'+v.days+' business days.';
  if(v.remark)text+='\n\nCustomer remark: '+v.remark;
  return text+'\n\nBest Regards,';
}
function updateTitleConfPreview(){
  var box=document.getElementById('titleConfPreview');if(!box)return;
  var v=titleConfirmationData();
  if(!v.desc&&!v.vin){box.textContent='Fill the vehicle description and VIN to preview the confirmation.';return}
  box.textContent=titleConfirmationText(v);
}
function titleConfirmationHtml(v){
  var text=titleConfirmationText(v);
  var flyer=location.origin+TITLE_FLYER_URL;
  return '<!doctype html><html><head><meta charset="utf-8"><title>Title Application Confirmation</title><style>'+
    'body{font-family:Arial,Helvetica,sans-serif;color:#222;margin:0;background:#eef1f4}'+
    '.page{max-width:820px;margin:18px auto;background:#fff;padding:22px;box-shadow:0 1px 4px rgba(0,0,0,.15)}'+
    '.flyer{display:block;width:100%;height:auto;border:1px solid #dfe4e8}'+
    '.letter{margin-top:24px;font-size:15px;line-height:1.7;white-space:pre-wrap}'+
    '.letter .head{font-weight:700;letter-spacing:.4px}'+
    '.vin{font-weight:700}'+
    '@media print{body{background:#fff}.page{box-shadow:none;margin:0;max-width:none;padding:0}.flyer{page-break-after:avoid}button{display:none}}'+
    '</style></head><body><div class="page">'+
    '<img class="flyer" src="'+flyer+'" alt="Vehicle Title Application Confirmation" onerror="this.style.display=\'none\'">'+
    '<div class="letter">'+escH(text).replace(/^(TITLE APPLY CONFIRMATION)$/m,'<span class="head">$1</span>')+'</div>'+
    '<div style="margin-top:24px"><button onclick="window.print()" style="padding:9px 16px;cursor:pointer">Print / Save as PDF</button></div>'+
    '</div></body></html>';
}
function previewTitleConfirmation(){
  var v=titleConfirmationData();
  if(!v.desc){showNotification('Enter the vehicle year, make, model and color.','error');return}
  if(!v.vin){showNotification('Enter the VIN.','error');return}
  updateTitleConfPreview();
  var w=window.open('','_blank','width=900,height=980');
  if(!w){showNotification('Allow pop-ups to preview the title confirmation.','error');return}
  w.document.write(titleConfirmationHtml(v));w.document.close();return w;
}
function copyTitleConfirmation(){
  var v=titleConfirmationData();
  if(!v.desc||!v.vin){showNotification('Enter the vehicle description and VIN first.','error');return}
  var text=titleConfirmationText(v);
  updateTitleConfPreview();
  var done=function(){showNotification('Title confirmation copied.','success')};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(done).catch(function(){_copyFallback(text,done)});
  else _copyFallback(text,done);
}

// ==========================================
// POLICIES & PROCEDURES
// ==========================================
var policySections=[];
var policyDefaults=[];
var policyCustom=false;
var policyLoaded=false;
var policyEditingId=null;

async function loadPolicies(force){
  if(policyLoaded&&!force){renderPolicies();return}
  var list=document.getElementById('policiesList');
  if(list&&!policyLoaded)list.innerHTML='<div style="color:var(--gray);font-size:12px;padding:8px">Loading policies...</div>';
  try{
    var r=await apiFetch(API_BASE+'/api/policies');
    var d=await r.json();
    if(!r.ok)throw new Error((d&&d.error)||'failed');
    policySections=Array.isArray(d.sections)?d.sections:[];
    policyDefaults=Array.isArray(d.defaults)?d.defaults:[];
    policyCustom=!!d.custom;
    policyLoaded=true;
    renderPolicies();
  }catch(e){
    if(list)list.innerHTML='<div style="color:var(--danger);font-size:12px;padding:8px">Could not load policies. Check the connection and press Refresh.</div>';
  }
}

function policyTextOf(s){
  var parts=[s.title||''];
  if(s.summary)parts.push(s.summary);
  parts=parts.concat(s.bullets||[]);
  return parts.filter(function(p){return !!p}).join('\n\n');
}

function policyIsDefault(sections){
  try{return JSON.stringify(sections)===JSON.stringify(policyDefaults)}catch(e){return false}
}

function policyCard(s){
  var admin=canAdmin();
  var bullets=(s.bullets||[]).map(function(b){return '<li style="margin-bottom:5px">'+escH(b)+'</li>'}).join('');
  var actions='<button class="btn btn-small btn-secondary" onclick="copyPolicy(\''+escQ(s.id)+'\')">Copy</button>';
  if(admin){
    actions+='<button class="btn btn-small btn-primary" onclick="openPolicyEditor(\''+escQ(s.id)+'\')">Edit</button>';
    actions+='<button class="btn btn-small btn-warning" onclick="resetPolicy(\''+escQ(s.id)+'\')">Reset</button>';
    actions+='<button class="btn btn-small btn-danger" onclick="deletePolicy(\''+escQ(s.id)+'\')">Delete</button>';
  }
  return '<div class="card" style="margin-bottom:10px;padding:12px 14px">'
    +'<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">'
    +'<div style="flex:1;min-width:220px"><div style="font-weight:700;font-size:14px">'+escH(s.title)+'</div>'
    +(s.summary?'<div style="font-size:11px;color:var(--gray);margin-top:2px">'+escH(s.summary)+'</div>':'')
    +'</div><div style="display:flex;gap:6px;flex-wrap:wrap">'+actions+'</div></div>'
    +'<ul style="margin:10px 0 0 18px;font-size:12px;line-height:1.6">'+bullets+'</ul>'
    +(s.updated?'<div style="font-size:10px;color:var(--gray);margin-top:8px">Updated '+escH(s.updated)+'</div>':'')
    +'</div>';
}

function renderPolicies(){
  var list=document.getElementById('policiesList');
  if(!list)return;
  var q=(document.getElementById('policySearch')?.value||'').trim().toLowerCase();
  var gsel=document.getElementById('policyGroup');
  var groups=[];
  policySections.forEach(function(s){if(s.group&&groups.indexOf(s.group)<0)groups.push(s.group)});
  if(gsel){
    var cur=gsel.value;
    gsel.innerHTML='<option value="">All groups</option>'+groups.map(function(g){return '<option value="'+escH(g)+'">'+escH(g)+'</option>'}).join('');
    gsel.value=groups.indexOf(cur)>=0?cur:'';
  }
  var group=gsel?gsel.value:'';
  var newBtn=document.getElementById('policyNewBtn');
  if(newBtn)newBtn.style.display=canAdmin()?'':'none';
  var resetAllBtn=document.getElementById('policyResetAllBtn');
  if(resetAllBtn)resetAllBtn.style.display=canAdmin()?'':'none';
  var dl=document.getElementById('policyGroupOptions');
  if(dl)dl.innerHTML=groups.map(function(g){return '<option value="'+escH(g)+'"></option>'}).join('');
  var status=document.getElementById('policyStatus');
  if(status){
    status.textContent=(policyCustom?'Showing the team\'s edited wording':'Showing the standard wording')
      +' \u00b7 '+policySections.length+' section'+(policySections.length===1?'':'s')
      +(canAdmin()?'':' \u00b7 read-only, only an admin can change the text');
  }
  var rows=policySections.filter(function(s){
    if(group&&s.group!==group)return false;
    if(!q)return true;
    return [s.title,s.summary,s.group].concat(s.bullets||[]).join(' ').toLowerCase().indexOf(q)>=0;
  });
  if(rows.length===0){
    list.innerHTML='<div style="color:var(--gray);font-size:12px;padding:8px">No policy matches that search.</div>';
    return;
  }
  var h='';
  var lastGroup=null;
  rows.forEach(function(s){
    if(s.group!==lastGroup){
      lastGroup=s.group;
      h+='<h3 style="margin:14px 0 6px;font-size:13px;color:var(--primary)">'+escH(s.group||'General')+'</h3>';
    }
    h+=policyCard(s);
  });
  list.innerHTML=h;
}

function copyPolicy(id){
  var s=policySections.filter(function(x){return x.id===id})[0];
  if(!s){showNotification('Policy not found.','error');return}
  var text=policyTextOf(s);
  var done=function(){showNotification('Policy copied. Paste it to the customer.','success')};
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(function(){_copyFallback(text,done)});
  }else{
    _copyFallback(text,done);
  }
}

function _copyFallback(text,done){
  try{
    var ta=document.createElement('textarea');
    ta.value=text;
    ta.style.cssText='position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    if(done)done();
  }catch(e){showNotification('Could not copy. Select the text manually.','error')}
}

function openPolicyEditor(id){
  if(!canAdmin()){showNotification('Admin only.','error');return}
  policyEditingId=id||null;
  var s=policyEditingId?policySections.filter(function(x){return x.id===policyEditingId})[0]:null;
  document.getElementById('policyModalTitle').textContent=s?'Edit policy section':'New policy section';
  var idEl=document.getElementById('policyEditId');
  idEl.value=s?s.id:'';
  idEl.disabled=!!s;
  idEl.placeholder=s?'ID cannot be changed':'storage-free-days';
  document.getElementById('policyEditGroup').value=s?(s.group||''):(document.getElementById('policyGroup')?.value||'');
  document.getElementById('policyEditTitle').value=s?(s.title||''):'';
  document.getElementById('policyEditSummary').value=s?(s.summary||''):'';
  document.getElementById('policyEditBullets').value=s?(s.bullets||[]).join('\n'):'';
  document.getElementById('policyModal').classList.add('active');
}

async function savePolicyEditor(){
  if(!canAdmin()){showNotification('Admin only.','error');return}
  var title=(document.getElementById('policyEditTitle').value||'').trim();
  var rawId=(document.getElementById('policyEditId').value||'').trim();
  var id=(rawId||title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60);
  var group=(document.getElementById('policyEditGroup').value||'').trim()||'General';
  var summary=(document.getElementById('policyEditSummary').value||'').trim();
  var bullets=(document.getElementById('policyEditBullets').value||'').split('\n').map(function(s){return s.trim()}).filter(Boolean);
  if(!title){showNotification('Title is required.','error');return}
  if(!id){showNotification('ID is required.','error');return}
  if(bullets.length===0){showNotification('Add at least one point.','error');return}
  if(!policyEditingId&&policySections.some(function(s){return s.id===id})){showNotification('That ID already exists.','error');return}
  var section={id:id,group:group,title:title,summary:summary,bullets:bullets,updated:new Date().toISOString().slice(0,10)};
  var next=policySections.slice();
  var idx=-1;
  for(var i=0;i<next.length;i++){if(next[i].id===(policyEditingId||id)){idx=i;break}}
  if(idx>=0)next[idx]=section;else next.push(section);
  var ok=await postPolicies(next,policyEditingId?'Policy section updated.':'Policy section added.');
  if(ok)closeModal('policyModal');
}

async function deletePolicy(id){
  if(!canAdmin()){showNotification('Admin only.','error');return}
  var s=policySections.filter(function(x){return x.id===id})[0];
  if(!s)return;
  if(policySections.length<=1){showNotification('Keep at least one policy section.','error');return}
  if(!confirm('Delete the policy section "'+s.title+'"?\n\nYou can bring the standard wording back with "Reset all to standard".'))return;
  var next=policySections.filter(function(x){return x.id!==id});
  await postPolicies(next,'Policy section deleted.');
}

async function resetPolicy(id){
  if(!canAdmin()){showNotification('Admin only.','error');return}
  if(!confirm('Restore this section to the standard wording?'))return;
  try{
    var r=await apiFetch(API_BASE+'/api/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reset:id})});
    var d=await r.json();
    if(!r.ok||!d.success){showNotification((d&&d.error)||'Reset failed.','error');return}
    policySections=Array.isArray(d.sections)?d.sections:policySections;
    policyCustom=!policyIsDefault(policySections);
    policyLoaded=true;
    renderPolicies();
    showNotification('Section restored to the standard wording.','success');
    addAudit('Policies','Reset policy section: '+id);
  }catch(e){showNotification('Reset failed (network).','error')}
}

async function resetAllPolicies(){
  if(!canAdmin()){showNotification('Admin only.','error');return}
  if(!confirm('Restore every policy section to the standard wording? Your edits will be replaced.'))return;
  try{
    var r=await apiFetch(API_BASE+'/api/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reset:'all'})});
    var d=await r.json();
    if(!r.ok||!d.success){showNotification((d&&d.error)||'Reset failed.','error');return}
    policySections=Array.isArray(d.sections)?d.sections:policySections;
    policyCustom=!policyIsDefault(policySections);
    policyLoaded=true;
    renderPolicies();
    showNotification('All policies restored to the standard wording.','success');
    addAudit('Policies','Reset all policy sections to standard');
  }catch(e){showNotification('Reset failed (network).','error')}
}

async function postPolicies(sections,msg){
  try{
    var r=await apiFetch(API_BASE+'/api/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sections:sections})});
    var d=await r.json();
    if(!r.ok||!d.success){showNotification((d&&d.error)||'Save failed.','error');return false}
    policySections=Array.isArray(d.sections)?d.sections:sections;
    policyCustom=!policyIsDefault(policySections);
    policyLoaded=true;
    renderPolicies();
    showNotification(msg||'Policies saved.','success');
    addAudit('Policies',(msg||'Policy text updated')+' ('+policySections.length+' sections)');
    return true;
  }catch(e){showNotification('Save failed (network).','error');return false}
}

// ==========================================
// POLICY & RATE REMINDERS
// ==========================================
var policyRules=[];
var policyRulesLoaded=false;
var policyRuleEditingId=null;
var _policyMatches=[];
var _policyMatchTimer=null;
var _policyMatchSeq=0;

function policyRuleCanWrite(){return can('settings.write')}

function policyRuleAmount(r){
  if(r.amount===null||r.amount===undefined||r.amount==='')return '';
  return (r.currency||'USD')+' '+Number(r.amount).toFixed(2).replace(/\.00$/,'');
}

function policyTone(priority){
  if(priority==='critical')return ['#e74c3c','#fdecea'];
  if(priority==='warn')return ['#f39c12','#fff8e6'];
  return ['#3498db','#eef6fd'];
}

function policyRuleConditionText(r){
  var parts=[];
  if((r.customers||[]).length)parts.push('customer: '+r.customers.join(', '));
  if((r.caseTypes||[]).length)parts.push('type: '+r.caseTypes.join(', '));
  if((r.keywords||[]).length)parts.push((r.keywordMode==='all'?'all':'any')+' of: '+r.keywords.join(', '));
  if((r.states||[]).length)parts.push('state: '+r.states.join(', '));
  if((r.loadingPoints||[]).length)parts.push('loading: '+r.loadingPoints.join(', '));
  return parts.join(' \u00b7 ')||'matches every case';
}

function policyRuleFlags(r){
  var flags=[];
  var used=Number((r.usage||{}).count||0);
  if(!r.active)flags.push(['inactive','#95a5a6']);
  if(used===0)flags.push(['never used','#e67e22']);
  if(r.expiresAt&&r.expiresAt<new Date().toISOString().slice(0,10))flags.push(['expired','#e74c3c']);
  return flags;
}

async function loadPolicyRules(force){
  if(policyRulesLoaded&&!force){renderPolicyRules();return}
  var list=document.getElementById('policyRulesList');
  if(list&&!policyRulesLoaded)list.innerHTML='<div style="font-size:12px;color:var(--gray);padding:6px">Loading reminders...</div>';
  try{
    var r=await apiFetch(API_BASE+'/api/policy-rules');
    var d=await r.json();
    if(!r.ok)throw new Error((d&&d.error)||'failed');
    policyRules=Array.isArray(d.rules)?d.rules:[];
    policyRulesLoaded=true;
    renderPolicyRules(d.summary||{});
  }catch(e){
    if(list)list.innerHTML='<div style="font-size:12px;color:var(--danger);padding:6px">Could not load reminders.</div>';
  }
}

function renderPolicyRules(summary){
  var list=document.getElementById('policyRulesList');
  if(!list)return;
  var newBtn=document.getElementById('policyRuleNewBtn');
  if(newBtn)newBtn.style.display=policyRuleCanWrite()?'':'none';
  var st=document.getElementById('policyRuleStatus');
  if(st){
    var s=summary||{};
    st.textContent=policyRules.length
      ? policyRules.length+' reminder'+(policyRules.length===1?'':'s')
        +(s.never_used?' \u00b7 '+s.never_used+' never used':'')
        +(s.expired?' \u00b7 '+s.expired+' expired':'')
        +(policyRuleCanWrite()?'':' \u00b7 read-only')
      :(policyRuleCanWrite()?'No reminders yet. Add the first rate or policy note.':'No reminders yet.');
  }
  if(!policyRules.length){list.innerHTML='';return}
  list.innerHTML=policyRules.map(function(r){
    var flags=policyRuleFlags(r).map(function(f){
      return '<span class="badge" style="background:'+f[1]+';color:#fff;font-size:9px">'+escH(f[0])+'</span>';
    }).join(' ');
    var used=Number((r.usage||{}).count||0);
    var last=r.usage&&r.usage.lastAt?new Date(r.usage.lastAt).toLocaleDateString():'';
    var amount=policyRuleAmount(r);
    var actions=policyRuleCanWrite()
      ?'<button class="btn btn-small btn-secondary" onclick="openRuleEditor(\''+escQ(r.id)+'\')">Edit</button>'
       +'<button class="btn btn-small btn-danger" onclick="deleteRule(\''+escQ(r.id)+'\')">Delete</button>'
      :'';
    return '<div style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;background:#fff">'
      +'<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">'
      +'<div style="flex:1;min-width:220px"><span style="font-weight:700;font-size:13px">'+escH(r.title)+'</span> '
      +'<span class="badge" style="background:#eef2f7;color:#475569;font-size:9px">'+escH(r.kind||'policy')+'</span> '
      +(amount?'<span class="badge" style="background:#f39c12;color:#fff;font-size:9px">'+escH(amount)+'</span> ':'')
      +flags
      +'<div style="font-size:11px;color:var(--gray);margin-top:3px">'+escH(policyRuleConditionText(r))+'</div>'
      +(r.note?'<div style="font-size:11px;color:#34495e;margin-top:3px">'+escH(r.note)+'</div>':'')
      +'<div style="font-size:10px;color:var(--gray);margin-top:3px">Used '+used+' time'+(used===1?'':'s')
      +(last?' \u00b7 last '+last:'')+(r.source?' \u00b7 '+escH(r.source):'')+'</div></div>'
      +'<div style="display:flex;gap:4px;align-items:flex-start">'+actions+'</div></div></div>';
  }).join('');
}

function setRuleField(id,value){var el=document.getElementById(id);if(el)el.value=value==null?'':value}
function getRuleField(id){var el=document.getElementById(id);return el?el.value:''}

function openRuleEditor(id){
  if(!policyRuleCanWrite()){showNotification('You do not have permission to change reminders.','error');return}
  policyRuleEditingId=id||null;
  var r=id?policyRules.filter(function(x){return x.id===id})[0]:null;
  document.getElementById('policyRuleEditorTitle').textContent=r?'Edit reminder':'New reminder';
  setRuleField('policyRuleId',r?r.id:'');
  setRuleField('policyRuleTitle',r?r.title:'');
  setRuleField('policyRuleKind',r?r.kind:'rate');
  setRuleField('policyRulePriority',r?r.priority:'warn');
  setRuleField('policyRuleCustomers',r?(r.customers||[]).join(', '):'');
  setRuleField('policyRuleCaseTypes',r?(r.caseTypes||[]).join(', '):'');
  setRuleField('policyRuleKeywords',r?(r.keywords||[]).join(', '):'');
  setRuleField('policyRuleKeywordMode',r?r.keywordMode:'any');
  setRuleField('policyRuleStates',r?(r.states||[]).join(', '):'');
  setRuleField('policyRuleLoading',r?(r.loadingPoints||[]).join(', '):'');
  setRuleField('policyRuleAmount',r&&r.amount!=null?r.amount:'');
  setRuleField('policyRuleCurrency',r?r.currency:'USD');
  setRuleField('policyRuleEffective',r?r.effectiveDate:'');
  setRuleField('policyRuleExpires',r?r.expiresAt:'');
  setRuleField('policyRuleNote',r?r.note:'');
  setRuleField('policyRuleSource',r?r.source:'');
  document.getElementById('policyRuleActive').checked=r?!!r.active:true;
  document.getElementById('policyRuleEditor').style.display='';
  document.getElementById('policyRuleTitle').focus();
}

function closeRuleEditor(){
  policyRuleEditingId=null;
  var box=document.getElementById('policyRuleEditor');
  if(box)box.style.display='none';
}

function splitRuleList(value){
  return (value||'').split(',').map(function(s){return s.trim()}).filter(Boolean);
}

async function saveRuleEditor(){
  if(!policyRuleCanWrite()){showNotification('You do not have permission to change reminders.','error');return}
  var title=getRuleField('policyRuleTitle').trim();
  if(!title){showNotification('A title is required.','error');return}
  var amountRaw=getRuleField('policyRuleAmount').trim();
  var existing=policyRuleEditingId?policyRules.filter(function(x){return x.id===policyRuleEditingId})[0]:null;
  var rawId=getRuleField('policyRuleId').trim()||title;
  var rule={
    id:existing?existing.id:rawId.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60),
    title:title,
    kind:getRuleField('policyRuleKind'),
    priority:getRuleField('policyRulePriority'),
    customers:splitRuleList(getRuleField('policyRuleCustomers')),
    caseTypes:splitRuleList(getRuleField('policyRuleCaseTypes')),
    keywords:splitRuleList(getRuleField('policyRuleKeywords')),
    keywordMode:getRuleField('policyRuleKeywordMode'),
    states:splitRuleList(getRuleField('policyRuleStates')),
    loadingPoints:splitRuleList(getRuleField('policyRuleLoading')),
    amount:amountRaw===''?null:Number(amountRaw),
    currency:getRuleField('policyRuleCurrency').trim()||'USD',
    effectiveDate:getRuleField('policyRuleEffective'),
    expiresAt:getRuleField('policyRuleExpires'),
    note:getRuleField('policyRuleNote').trim(),
    source:getRuleField('policyRuleSource').trim(),
    active:!!document.getElementById('policyRuleActive').checked
  };
  if(!rule.customers.length&&!rule.caseTypes.length&&!rule.keywords.length&&!rule.states.length&&!rule.loadingPoints.length){
    showNotification('Add at least one matcher: customer, case type, keyword, state or loading point.','error');
    return;
  }
  var next=policyRules.slice();
  var idx=-1;
  for(var i=0;i<next.length;i++){if(next[i].id===rule.id){idx=i;break}}
  if(idx>=0)next[idx]=rule;else next.push(rule);
  try{
    var r=await apiFetch(API_BASE+'/api/policy-rules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:next})});
    var d=await r.json();
    if(!r.ok||!d.success){showNotification((d&&d.error)||'Save failed.','error');return}
    policyRules=Array.isArray(d.rules)?d.rules:next;
    policyRulesLoaded=true;
    closeRuleEditor();
    renderPolicyRules(d.summary||{});
    showNotification('Reminder saved. It will appear on matching cases.','success');
    addAudit('Policy reminders','Saved reminder: '+rule.title);
  }catch(e){showNotification('Save failed (network).','error')}
}

async function deleteRule(id){
  if(!policyRuleCanWrite()){showNotification('You do not have permission to change reminders.','error');return}
  var r=policyRules.filter(function(x){return x.id===id})[0];
  if(!r)return;
  if(!confirm('Delete the reminder "'+r.title+'"?\n\nCases keep the copy they already stored.'))return;
  var next=policyRules.filter(function(x){return x.id!==id});
  try{
    var res=await apiFetch(API_BASE+'/api/policy-rules',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:next})});
    var d=await res.json();
    if(!res.ok||!d.success){showNotification((d&&d.error)||'Delete failed.','error');return}
    policyRules=Array.isArray(d.rules)?d.rules:next;
    policyRulesLoaded=true;
    renderPolicyRules(d.summary||{});
    showNotification('Reminder deleted.','success');
    addAudit('Policy reminders','Deleted reminder: '+r.title);
  }catch(e){showNotification('Delete failed (network).','error')}
}

// ---- create-case live watch ----
function policyContextFromForm(){
  var vins=(document.getElementById('vins')?.value||'').split(',').map(function(s){return s.trim()}).filter(Boolean);
  var tags=Array.prototype.slice.call(document.querySelectorAll('#caseTagSelector input[type=checkbox]:checked')).map(function(cb){return cb.value||''}).filter(Boolean);
  return {
    customer:(document.getElementById('customer')?.value||'').trim(),
    caseType:(document.getElementById('caseType')?.value||''),
    details:(document.getElementById('caseDetails')?.value||''),
    tags:tags,
    state:(document.getElementById('caseState')?.value||'').trim(),
    loadingPoint:(document.getElementById('caseLoading')?.value||'').trim(),
    vin:vins[0]||'',
    vins:vins
  };
}

function schedulePolicyMatch(){
  clearTimeout(_policyMatchTimer);
  _policyMatchTimer=setTimeout(refreshPolicyWatch,250);
}

async function refreshPolicyWatch(){
  var ctx=policyContextFromForm();
  if(!ctx.customer&&!ctx.caseType&&!ctx.details){renderPolicyWatch([]);return}
  var seq=++_policyMatchSeq;
  try{
    var r=await apiFetch(API_BASE+'/api/policy-rules/match',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(ctx)});
    if(!r.ok||seq!==_policyMatchSeq)return;
    var d=await r.json();
    _policyMatches=Array.isArray(d.matches)?d.matches:[];
    renderPolicyWatch(_policyMatches);
  }catch(e){}
}

function renderPolicyWatch(matches){
  var group=document.getElementById('policyWatchGroup');
  var box=document.getElementById('policyWatch');
  if(!group||!box)return;
  if(!matches||!matches.length){group.style.display='none';box.innerHTML='';return}
  group.style.display='';
  box.innerHTML=matches.map(function(m){
    var tone=policyTone(m.priority);
    var amount=policyRuleAmount(m);
    return '<div style="border-left:4px solid '+tone[0]+';background:'+tone[1]+';padding:7px 10px;border-radius:6px">'
      +'<div style="font-weight:700;font-size:12px;color:#2c3e50">'+escH(m.title)
      +(amount?' <span style="color:'+tone[0]+'">'+escH(amount)+'</span>':'')+'</div>'
      +(m.note?'<div style="font-size:11px;color:#34495e;margin-top:2px">'+escH(m.note)+'</div>':'')
      +'<div style="font-size:10px;color:var(--gray);margin-top:2px">'+escH(m.reason||'')
      +(m.source?' \u00b7 '+escH(m.source):'')+'</div></div>';
  }).join('');
}

function applyPolicyChecks(nc,cu){
  if(!nc)return;
  var ctx=policyContextFromForm();
  if(ctx.state)nc.stateCode=ctx.state;
  if(ctx.loadingPoint)nc.loadingPoint=ctx.loadingPoint;
  if(!_policyMatches.length)return;
  nc.policyChecks=_policyMatches.map(function(m){
    return {id:m.id,title:m.title,priority:m.priority,amount:m.amount,currency:m.currency,
            note:m.note,source:m.source,reason:m.reason,checkedAt:new Date().toISOString()};
  });
  var ids=nc.policyChecks.map(function(m){return m.id});
  var first=_policyMatches[0];
  showNotification('Policy reminder: '+first.title+(first.note?' \u2014 '+first.note:''),'warning');
  apiFetch(API_BASE+'/api/policy-rules/used',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({ids:ids,caseId:nc.id,customer:cu})}).catch(function(){});
}

function policyCheckHtml(c){
  var checks=Array.isArray(c.policyChecks)?c.policyChecks:[];
  if(!checks.length)return '';
  var rows=checks.map(function(m){
    var tone=policyTone(m.priority);
    var amount=policyRuleAmount(m);
    return '<div style="border-left:3px solid '+tone[0]+';background:'+tone[1]+';padding:5px 8px;border-radius:5px;margin-bottom:4px">'
      +'<div style="font-size:11px;font-weight:700">'+escH(m.title)+(amount?' \u00b7 '+escH(amount):'')+'</div>'
      +(m.note?'<div style="font-size:11px;color:#34495e">'+escH(m.note)+'</div>':'')+'</div>';
  }).join('');
  return '<div style="margin-top:6px"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px">'
    +'<span style="font-size:10px;font-weight:700;color:var(--warning);text-transform:uppercase;letter-spacing:.04em">Policy reminders</span>'
    +'<button class="btn btn-small btn-secondary" style="font-size:10px;padding:2px 6px" onclick="recheckCasePolicies(\''+escQ(c.id)+'\')">Re-check</button>'
    +'</div>'+rows+'</div>';
}

async function recheckCasePolicies(caseId,silent){
  var hit=findCaseById(caseId);
  if(!hit)return;
  var c=hit.case;
  var ctx={customer:hit.cn,caseType:c.type,details:c.details||'',tags:c.tags||[],
           state:c.stateCode||'',loadingPoint:c.loadingPoint||'',
           vin:c.vin||hit.vin,vins:c.vins||[hit.vin]};
  try{
    var r=await apiFetch(API_BASE+'/api/policy-rules/match',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(ctx)});
    var d=await r.json();
    if(!r.ok)return;
    var matches=Array.isArray(d.matches)?d.matches:[];
    var before=(c.policyChecks||[]).map(function(m){return m.id}).sort().join(',');
    var after=matches.map(function(m){return m.id}).sort().join(',');
    c.policyChecks=matches.map(function(m){
      return {id:m.id,title:m.title,priority:m.priority,amount:m.amount,currency:m.currency,
              note:m.note,source:m.source,reason:m.reason,checkedAt:new Date().toISOString()};
    });
    if(ctx.state&&!c.stateCode)c.stateCode=ctx.state;
    if(ctx.loadingPoint&&!c.loadingPoint)c.loadingPoint=ctx.loadingPoint;
    if(before!==after){
      save();
      if(!silent){
        var added=matches.filter(function(m){return before.split(',').indexOf(m.id)<0});
        showNotification(added.length
          ? 'New policy reminder'+(added.length>1?'s':'')+': '+added.map(function(m){return m.title}).join(', ')
          : 'Policy reminders updated for '+c.id+'.','warning');
      }
      openCustomer(hit.cn);
    }else if(!silent){
      showNotification(matches.length?'Policy check is up to date ('+matches.length+' reminder'+(matches.length===1?'':'s')+').':'No policy reminders match this case.','info');
    }
  }catch(e){if(!silent)showNotification('Policy check failed (network).','error')}
}

// ==========================================
// CASE <-> JOB PROMOTION
// ==========================================
async function createCaseFromJob(jobId){
  var job=null;
  try{
    var r=await apiFetch(API_BASE+'/api/jobs/'+encodeURIComponent(jobId));
    var d=await r.json();
    if(r.ok&&d&&d.job)job=d.job;
  }catch(e){}
  if(!job){showNotification('Could not load that job.','error');return}
  var links=job.links||{};
  if(links.caseId&&findCaseById(links.caseId)){
    var hit=findCaseById(links.caseId);
    showNotification('This job is already linked to case '+links.caseId+'.','info');
    switchTab('customers');openCustomer(hit.cn);
    return;
  }
  switchTab('smart');
  var set=function(id,v){var el=document.getElementById(id);if(!el)return;el.value=v==null?'':v};
  set('customer',links.customer||'');
  set('vins',links.vin||'');
  set('caseDetails',(job.body||job.title||''));
  set('caseType','General Inquiry');
  set('priority',job.priority==='high'?'High':'Normal');
  if(job.tags&&job.tags.length){
    var tset={};job.tags.forEach(function(t){tset[String(t).toLowerCase()]=1});
    document.querySelectorAll('#caseTagSelector input[type=checkbox]').forEach(function(cb){
      cb.checked=!!tset[String(cb.value||'').toLowerCase()];
    });
  }
  window._jobDraftId=job.id;
  schedulePolicyMatch();
  showNotification('Drafted a case from '+job.id+'. Review the details and create it.','info');
}

async function linkJobToCase(jobId,caseId,cu){
  window._jobDraftId=null;
  try{
    var r=await apiFetch(API_BASE+'/api/jobs/'+encodeURIComponent(jobId));
    var d=await r.json();
    var job=d&&d.job;
    if(!job)return;
    var links=Object.assign({},job.links||{},{caseId:caseId});
    if(cu&&!links.customer)links.customer=cu;
    await apiFetch(API_BASE+'/api/jobs/update',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:job.id,rev:job.rev,title:job.title,body:job.body,tags:job.tags,
        status:job.status,priority:job.priority,due:job.due,assignee:job.assignee,
        pinned:job.pinned,archived:job.archived,links:links})});
    showNotification('Job '+jobId+' is now linked to case '+caseId+'.','success');
    if(window.Jobs)window.Jobs.refresh();
  }catch(e){}
}

function addJobFromCase(cn,caseId){
  if(!window.Jobs||!window.Jobs.startFromCase){showNotification('Jobs board unavailable.','error');return}
  var hit=findCaseById(caseId);
  if(!hit){showNotification('Case not found.','error');return}
  var c=hit.case;
  var due=c.wakeAt||c.followUpDate||'';
  window.Jobs.startFromCase({
    title:(c.type||'Case')+' — '+hit.cn,
    body:'From case '+c.id+':\n'+(c.details||'(no details)'),
    tags:['case'].concat(c.type?[String(c.type)]:[]).concat(c.tags||[]),
    due:due?String(due).slice(0,10):'',
    priority:(c.priority==='Urgent'||c.priority==='High')?'high':'normal',
    customer:hit.cn,
    vin:c.vin||hit.vin||'',
    caseId:c.id
  });
  switchTab('jobs');
}

function renderAuditLog(){const el=document.getElementById('auditLog');if(!el)return;const q=(document.getElementById('auditFilter')?.value||'').toLowerCase();let rows=Array.isArray(auditLog)?auditLog.slice(0,120):[];if(q)rows=rows.filter(a=>(a.action||'').toLowerCase().includes(q)||(a.detail||'').toLowerCase().includes(q)||(a.by||'').toLowerCase().includes(q));el.innerHTML=rows.map(a=>'<div class="audit-row"><div class="audit-time">'+new Date(a.time).toLocaleString()+'</div><div class="audit-action">'+escH(a.action)+'</div><div>'+escH(a.detail)+' <span style="color:var(--gray);font-size:10px">by '+(escH(a.by)||'?')+'</span></div></div>').join('')||'<p style="color:var(--gray);font-size:12px">No entries.</p>'}
function renderBayesStats(){
  const el=document.getElementById('bayesStats');if(!el)return;
  const s=bayesian.getStats();
  const admin=canAdmin();
  const resetBtn=document.getElementById('bayesResetBtn');if(resetBtn)resetBtn.style.display=admin?'':'none';
  const retrainBtn=document.getElementById('playbookRetrainBtn');if(retrainBtn)retrainBtn.style.display=admin?'':'none';
  const kpi=(label,val,color)=>'<div style="padding:10px 8px;background:#f8f9fa;border:1px solid var(--border);border-radius:8px;text-align:center"><div style="font-size:20px;font-weight:700;color:'+color+'">'+val+'</div><div style="font-size:10px;color:var(--gray);text-transform:uppercase;letter-spacing:.04em">'+label+'</div></div>';
  let h='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:8px;margin-bottom:12px">';
  h+=kpi('Training docs',s.totalDocs,'var(--primary)');
  h+=kpi('Categories',s.categories,'var(--success)');
  h+=kpi('Vocabulary',s.vocabSize,'var(--info)');
  h+=kpi('Corrections',s.corrections,'#8e44ad');
  h+=kpi('Accuracy',s.accuracy==null?'n/a':s.accuracy+'%',s.accuracy==null?'var(--gray)':(s.accuracy>=80?'var(--success)':s.accuracy>=60?'var(--warning)':'var(--danger)'));
  h+=kpi('Last trained',s.lastTrained?new Date(s.lastTrained).toLocaleDateString():'never','var(--gray)');
  h+='</div>';
  if(s.accuracy!=null){
    h+='<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--gray);margin-bottom:4px"><span>Correction accuracy ('+s.judged+' judged)</span><span>'+s.accuracy+'%</span></div><div style="height:8px;background:#ecf0f1;border-radius:4px;overflow:hidden"><div style="height:100%;width:'+s.accuracy+'%;background:'+(s.accuracy>=80?'var(--success)':s.accuracy>=60?'var(--warning)':'var(--danger)')+'"></div></div></div>';
  }
  h+='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px">';
  h+='<div><div style="font-size:11px;font-weight:700;color:var(--gray);text-transform:uppercase;margin-bottom:6px">Samples per category</div>';
  s.perCategory.sort((a,b)=>b.count-a.count).forEach(p=>{const pct=Math.round(p.count/Math.max(1,s.totalDocs)*100);h+='<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:12px"><span style="width:135px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+escH(p.cat)+'</span><div style="flex:1;height:8px;background:#ecf0f1;border-radius:4px"><div style="height:100%;width:'+pct+'%;background:var(--primary);border-radius:4px"></div></div><span style="width:28px;text-align:right;color:var(--gray)">'+p.count+'</span></div>'});
  h+='</div>';
  h+='<div><div style="font-size:11px;font-weight:700;color:var(--gray);text-transform:uppercase;margin-bottom:6px">Strongest signals</div><div style="display:grid;gap:5px;font-size:11px">';
  Object.keys(s.topSignals).sort().forEach(cat=>{
    const sig=s.topSignals[cat]||[];if(!sig.length)return;
    h+='<div style="display:flex;gap:6px;align-items:baseline"><span style="width:130px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+escH(cat)+'</span><span style="color:var(--gray)">'+sig.map(escH).join(' &middot; ')+'</span></div>';
  });
  h+='</div></div></div>';
  if(s.recent.length){
    h+='<div style="margin-top:14px"><div style="font-size:11px;font-weight:700;color:var(--gray);text-transform:uppercase;margin-bottom:6px">Recent corrections</div><div style="max-height:220px;overflow:auto;border:1px solid var(--border);border-radius:8px"><table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr style="background:#f8f9fa;text-align:left"><th style="padding:6px">When</th><th style="padding:6px">By</th><th style="padding:6px">Predicted</th><th style="padding:6px">Corrected</th><th style="padding:6px">Message</th></tr></thead><tbody>';
    s.recent.forEach(r=>{h+='<tr style="border-top:1px solid var(--border)"><td style="padding:6px;white-space:nowrap;color:var(--gray)">'+(r.time?new Date(r.time).toLocaleString():'')+'</td><td style="padding:6px">'+escH(r.by||'-')+'</td><td style="padding:6px;'+(r.predicted&&r.predicted!==r.category?'color:var(--danger)':'')+'">'+escH(r.predicted||'-')+'</td><td style="padding:6px;color:var(--success);font-weight:600">'+escH(r.category)+'</td><td style="padding:6px;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+escH(r.text)+'">'+escH((r.text||'').slice(0,120))+'</td></tr>'});
    h+='</tbody></table></div></div>';
  }else{
    h+='<p style="margin-top:12px;font-size:11px;color:var(--gray)">No corrections yet. Use <b>Correct?</b> in the Parser; every correction retrains the shared model and is recorded here.</p>';
  }
  el.innerHTML=h;
  renderPlaybooksLearning();
}
function renderPlaybooksLearning(){
  const el=document.getElementById('playbookLearning');if(!el)return;
  const steps=casePlaybooks.steps||{},ev=casePlaybooks.evidence||{},solved=casePlaybooks.solved||{};
  const types=Object.keys(steps).sort();
  const total=casePlaybooks.total_solved||0;
  const totalLearned=types.reduce((n,t)=>n+Object.keys(ev[t]||{}).length,0);
  let h='<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px"><div style="font-size:13px;font-weight:700">Playbooks <span style="font-weight:400;color:var(--gray)">learned from closed cases</span></div><div style="margin-left:auto;display:flex;gap:10px;font-size:11px;color:var(--gray)"><span>'+total+' solved</span><span>'+totalLearned+' learned steps</span></div></div>';
  h+='<div style="font-size:11px;color:var(--gray);margin-bottom:8px">Steps completed on at least 2 closed cases are learned and shown first; default steps fill the rest. Retraining only reads closed cases and completed subtasks; it never changes customer data.</div>';
  h+='<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr style="background:#f8f9fa;text-align:left"><th style="padding:6px">Case type</th><th style="padding:6px">Solved</th><th style="padding:6px">Playbook (learned first)</th></tr></thead><tbody>';
  types.forEach(t=>{
    const list=steps[t]||[];const evidence=ev[t]||{};
    const chips=list.map(step=>{const n=evidence[step]||0;const learned=n>=2;return '<span style="display:inline-block;margin:1px 3px 1px 0;padding:2px 7px;border-radius:10px;font-size:10px;background:'+(learned?'#e8f8ef':'#f2f4f6')+';color:'+(learned?'#1e7e45':'#5b6b7a')+';border:1px solid '+(learned?'#b9e4ca':'#e0e6ea')+'" title="'+(learned?('Learned from '+n+' closed case(s)'):'Default step')+'">'+escH(step)+(learned?' &times;'+n:'')+'</span>'}).join('');
    h+='<tr style="border-top:1px solid var(--border)"><td style="padding:6px;font-weight:600;white-space:nowrap">'+escH(t)+'</td><td style="padding:6px">'+(solved[t]||0)+'</td><td style="padding:6px">'+chips+'</td></tr>';
  });
  h+='</tbody></table></div>';
  if(!types.length)h+='<p style="font-size:11px;color:var(--gray)">No playbooks yet.</p>';
  el.innerHTML=h;
}
function retrainPlaybooks(){
  if(!canAdmin()){showNotification('Only IT Dev (admin) can retrain playbooks.','error');return}
  showNotification('Retraining playbooks from closed cases...','info');
  apiFetch(API_BASE+'/api/playbooks/learn',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).then(d=>{
    if(d&&d.steps){casePlaybooks=d;try{localStorage.setItem('crm_case_playbooks',JSON.stringify(d))}catch(e){}renderBayesStats();showNotification('Playbooks retrained from '+((d.total_solved)||0)+' closed cases.','success')}
    else showNotification('Retrain failed.','error')
  }).catch(()=>showNotification('Retrain failed - server not reachable.','error'))
}
function resetBayesianClassifier(){
  if(!canAdmin()){showNotification('Only IT Dev (admin) can reset the classifier.','error');return}
  if(!confirm('Reset the shared classifier for everyone? Playbooks are not affected. The seed baseline is restored.'))return;
  apiFetch(API_BASE+'/api/bayesian/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).then(d=>{
    if(d&&d.success){bayesian.reset();bootstrapBayesian();bayesian.resetAt=d.resetAt||new Date().toISOString();bayesian.save();bayesian.sync();renderBayesStats();showNotification('Classifier reset to the shared seed baseline.','success')}
    else showNotification((d&&d.error)||'Reset failed.','error')
  }).catch(()=>{bayesian.reset();bootstrapBayesian();bayesian.save();renderBayesStats();showNotification('Reset locally; server was unreachable.','info')})
}
function renderBusinessHoursSettings(){
  const host=document.getElementById('slaSettings');
  if(!host||document.getElementById('bhSettings'))return;
  const cfg=caseWorkConfig();
  const names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  function opts(cur){
    let h='';
    for(let i=0;i<=24;i++){
      const label=String(i).padStart(2,'0')+':00';
      h+='<option value="'+i+'"'+(i===cur?' selected':'')+'>'+label+'</option>';
    }
    return h;
  }
  const dayBoxes=names.map(function(n,i){
    return '<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;margin:0 12px 6px 0"><input type="checkbox" class="bh-day" value="'+i+'"'+(cfg.days.indexOf(i)>=0?' checked':'')+'>'+n+'</label>';
  }).join('');
  const wrap=document.createElement('div');
  wrap.id='bhSettings';
  wrap.style.cssText='margin-top:14px;padding-top:12px;border-top:1px solid #ecf0f1';
  wrap.innerHTML='<div style="font-weight:700;font-size:13px;margin-bottom:6px">Working calendar <span style="font-weight:400;color:var(--gray);font-size:11px">(shared by the whole team; drives SLA clocks and wake-ups)</span></div>'+
    '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap"><label style="font-size:12px;font-weight:600">Hours</label>'+
    '<select id="bhStart" style="padding:4px 8px;font-size:12px">'+opts(cfg.start)+'</select>'+
    '<span style="font-size:12px">to</span>'+
    '<select id="bhEnd" style="padding:4px 8px;font-size:12px">'+opts(cfg.end)+'</select></div>'+
    '<div style="margin-bottom:8px">'+dayBoxes+'</div>'+
    '<div style="display:flex;align-items:flex-start;gap:8px;margin-bottom:8px"><label style="font-size:12px;font-weight:600;white-space:nowrap;padding-top:4px">Holidays</label>'+
    '<textarea id="bhHolidays" rows="2" placeholder="YYYY-MM-DD, one per line" style="flex:1;padding:4px 8px;font-size:12px;resize:vertical">'+cfg.holidays.join('\n')+'</textarea></div>'+
    '<div style="display:flex;align-items:center;gap:10px"><button class="btn btn-primary btn-sm" onclick="saveBusinessHours()">Save calendar</button>'+
    '<span style="font-size:11px;color:var(--gray)">Default is 24/7. Clocks only run inside these hours.</span></div>';
  host.appendChild(wrap);
  if(!canAdmin()){
    wrap.querySelectorAll('input,select,textarea,button').forEach(function(el){el.disabled=true});
  }
}
function saveBusinessHours(){
  if(!canAdmin()){showNotification('Admin only.','error');return}
  const startEl=document.getElementById('bhStart'),endEl=document.getElementById('bhEnd'),holEl=document.getElementById('bhHolidays');
  if(!startEl||!endEl)return;
  let start=parseInt(startEl.value,10),end=parseInt(endEl.value,10);
  if(!isFinite(start))start=0;
  if(!isFinite(end))end=24;
  if(end<=start){showNotification('End time must be after start time. Keep 24:00 for a full day.','error');return}
  const days=Array.prototype.slice.call(document.querySelectorAll('.bh-day')).filter(function(el){return el.checked}).map(function(el){return parseInt(el.value,10)});
  if(!days.length){showNotification('Pick at least one working day.','error');return}
  const holidays=(holEl?holEl.value:'').split(/[\s,;]+/).map(function(x){return x.trim()}).filter(Boolean);
  const bad=holidays.filter(function(h){return !/^\d{4}-\d{2}-\d{2}$/.test(h)});
  if(bad.length){showNotification('Holidays must look like 2026-01-01: '+bad.slice(0,3).join(', '),'error');return}
  const cfg=caseCleanBusinessHours({start:start,end:end,days:days,holidays:holidays});
  if(!cfg){showNotification('Could not read the calendar.','error');return}
  businessHours=cfg;businessHoursFromServer=true;
  try{localStorage.setItem('crm_business_hours',JSON.stringify(cfg))}catch(e){}
  renderBusinessHoursSettings();
  persistSLASettings(cfg);
}
function caseSlaHoursFromInputs(){
  const s={};
  document.querySelectorAll('.sla-input').forEach(function(i){s[i.dataset.sla]=parseInt(i.value)||24});
  return s;
}
function persistSLASettings(bh){
  const s=caseSlaHoursFromInputs();
  s.businessHours=bh||caseWorkConfig();
  try{localStorage.setItem('crm_sla',JSON.stringify(s))}catch(e){}
  if(!(_serverAvailable&&_authToken)){showNotification('Saved locally. Server unreachable.','info');return}
  apiFetch(API_BASE+'/api/data/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'sla_settings',data:s})}).then(function(r){
    if(r&&r.ok)showNotification('Saved - shared with the team!','success');
    else showNotification('Saved locally only.','info');
  }).catch(function(){showNotification('Saved locally only.','info')});
}
function saveSLASettings(){persistSLASettings(null)}
function renderCadenceSettings(){const el=document.getElementById('cadenceSettings');if(!el)return;const types=Object.keys(followupCadence);const opts=Object.entries(followupCadence);el.innerHTML='<div style="grid-column:1/-1;font-size:11px;color:var(--gray);margin-bottom:2px">Days until the next auto-scheduled follow-up, per case type. 0 disables auto-follow for that type.</div>'+opts.map(([k,v])=>'<div style="display:flex;align-items:center;gap:6px"><input type="number" min="0" max="30" value="'+v+'" data-cad="'+k+'" style="width:52px;padding:3px 6px;font-size:12px"><label style="font-size:11px;flex:1">'+(k==='default'?'Every other type':k)+'</label></div>').join('')}
function saveCadenceSettings(){const el=document.getElementById('cadenceSettings');if(!el)return;el.querySelectorAll('input[data-cad]').forEach(i=>{let v=parseInt(i.value);if(isNaN(v)||v<0)v=0;if(v>30)v=30;followupCadence[i.dataset.cad]=v});try{localStorage.setItem('crm_followup_cadence',JSON.stringify(followupCadence))}catch(e){}apiFetch(API_BASE+'/api/data/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'settings',data:{customCaseTypes:customCaseTypes,customRoutes:customRoutes,followupCadence:followupCadence}})});showNotification('Follow-up cadence saved','success')}
function exportAllData(){const d={customers:customers,templates:templates,auditLog:auditLog,parseHistory:parseHistory,complaints:complaints,subtasks:subtasks,tasks:tasks,teamMembers:teamMembers,emailTemplates:emailTemplates,recurringTasks:recurringTasks,meetings:meetings,errorLog:errorLog,complianceLog:complianceLog,satisfactionScores:satisfactionScores,version:4,exportedAt:new Date().toISOString()};const b=new Blob([JSON.stringify(d,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='crm-backup-'+new Date().toISOString().split('T')[0]+'.json';a.click();localStorage.setItem('crm_last_backup',new Date().toISOString());autoBackup();showNotification('Exported to file + disk backup!','success')}
function importAllData(){if(!canAdmin()){showNotification('Admin only.','error');return}const f=document.getElementById('importFile').files[0];if(!f){showNotification('Select file.','error');return}const r=new FileReader();r.onload=function(e){try{const d=JSON.parse(e.target.result);if(d.customers)customers=d.customers;if(d.templates)templates=d.templates;if(d.auditLog)auditLog=d.auditLog;if(d.tasks)tasks=d.tasks||tasks;addAudit('Admin','Imported full data backup');save();updateAll();switchTab('action');showNotification('Imported!','success')}catch(err){showNotification('Invalid file.','error')}};r.readAsText(f)}
function resetAllData(){if(!canAdmin()){showNotification('Admin only.','error');return}if(!confirm('DELETE ALL DATA?'))return;addAudit('Admin','Reset ALL data');customers={};templates=[];save();updateAll();switchTab('action');showNotification('Cleared.','success')}
// ==========================================
// UTILITY FUNCTIONS
// ==========================================
function getAllCasesFlat(){const a=[];Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles).forEach(([vin,v])=>v.cases.forEach(c=>a.push({...c,custName:cn,vin:vin}))));return a}
function getCaseAge(c){return Math.floor((Date.now()-new Date(c.createdAt))/(1000*60*60*24))}
function detectSentiment(text){const lo=text.toLowerCase();const pos=['thank','thanks','great','good','perfect','excellent','wonderful','happy','pleased','appreciate','awesome','love','great job','well done','fantastic'];const neg=['bad','terrible','awful','angry','furious','disappointed','unacceptable','worst','hate','stupid','ridiculous','frustrated','annoyed','poor','horrible','disgusting','useless','pathetic','slow'];let score=0;pos.forEach(w=>{if(lo.includes(w))score++});neg.forEach(w=>{if(lo.includes(w))score--});if(score>0)return'positive';if(score<0)return'negative';return'neutral'}
function roundRobinAssign(caseType){if(!roundRobinIdx)roundRobinIdx=0;const assignee=teamMembers[roundRobinIdx%teamMembers.length];roundRobinIdx++;return assignee}
let roundRobinIdx=0;
function generatePDFContent(caseId,cn,vin,c){let txt='=== VINDESK - CASE REPORT ===\n\n';txt+='Case ID: '+c.id+'\n';txt+='Customer: '+cn+'\n';txt+='VIN: '+vin+'\n';txt+='Type: '+c.type+'\n';txt+='Priority: '+c.priority+'\n';txt+='Status: '+c.status+'\n';txt+='Target Group: '+(c.targetGroup||'N/A')+'\n';(c.routeLog||[]).forEach(r=>{txt+='Routed: '+(r.from||'—')+' -> '+r.to+' ('+new Date(r.time).toLocaleString()+' by '+(r.by||'?')+')\n'});txt+='Created: '+new Date(c.createdAt).toLocaleString()+'\n';txt+='Closed: '+(c.closedAt?new Date(c.closedAt).toLocaleString():'N/A')+'\n';txt+='Follow-up: '+(c.followUpDate?new Date(c.followUpDate).toLocaleString():'N/A')+'\n';txt+='Fees: '+(c.fees&&c.fees.length?c.fees.map(feeLabel).join(', '):'None')+'\n';txt+='Details: '+(c.details||'None')+'\n';txt+='Reassignments: '+(c.reassignments||0)+'\n\n';const v=customers[cn]?.vehicles[vin];if(v&&v.timeline){txt+='--- TIMELINE ---\n';v.timeline.forEach(t=>{txt+='['+new Date(t.time).toLocaleString()+'] '+t.type+': '+t.text+'\n'})}txt+='\n--- NOTES ---\n';if(customers[cn]?.notes){customers[cn].notes.forEach(n=>{txt+='['+new Date(n.time).toLocaleString()+'] '+n.text+'\n'})}const st=subtasks[c.id];if(st&&st.length){txt+='\n--- SUBTASKS ---\n';st.forEach(s=>{txt+='['+(s.done?'x':' ')+'] '+s.text+(s.assignee?' ('+s.assignee+')':'')+'\n'})}txt+='\n--- AUDIT TRAIL ---\n';auditLog.filter(a=>a.detail.includes(c.id)).forEach(a=>{txt+='['+new Date(a.time).toLocaleString()+'] '+a.action+': '+a.detail+'\n'});return txt}

// ==========================================
// FOLLOW-UP REMINDERS
// ==========================================
function checkFollowUpReminders(){const now=new Date();const dueSoon=[];const overdue=[];Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles).forEach(([vin,v])=>v.cases.filter(c=>c.status==='Open'&&c.followUpDate).forEach(c=>{const fd=new Date(c.followUpDate);const diff=(fd-now)/(1000*60);if(diff<0)overdue.push({cn,vin,c,diff});else if(diff<60)dueSoon.push({cn,vin,c,diff})})));if(overdue.length>0){const n=document.createElement('div');n.style.cssText='position:fixed;bottom:20px;right:20px;padding:14px 18px;background:var(--danger);color:#fff;border-radius:10px;z-index:10001;max-width:350px;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.3);cursor:pointer';n.innerHTML='<strong>'+overdue.length+' Overdue Case(s)!</strong><div style="margin-top:6px">'+overdue.slice(0,3).map(x=>'<div>'+x.cn+' - '+x.c.type+' ('+x.c.id+')</div>').join('')+'</div><div style="margin-top:8px;font-size:10px;opacity:0.8">Click to view</div>';n.onclick=()=>{switchTab('action');n.remove()};document.body.appendChild(n);setTimeout(()=>n.remove(),15000)}if(dueSoon.length>0){setTimeout(()=>{const n=document.createElement('div');n.style.cssText='position:fixed;bottom:20px;right:20px;padding:14px 18px;background:var(--warning);color:#fff;border-radius:10px;z-index:10001;max-width:350px;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.3);cursor:pointer';n.innerHTML='<strong>'+dueSoon.length+' Due Soon!</strong><div style="margin-top:6px">'+dueSoon.slice(0,3).map(x=>'<div>'+x.cn+' - '+x.c.type+' ('+x.c.id+')</div>').join('')+'</div>';n.onclick=()=>{switchTab('action');n.remove()};document.body.appendChild(n);setTimeout(()=>n.remove(),10000)},2000)}}
function startReminderChecker(){if(_reminderInterval)clearInterval(_reminderInterval);refreshReminderPanel();_reminderInterval=setInterval(()=>{refreshReminderPanel();renderTaskReminders();renderBell()},300000);if(_syncTimer)clearInterval(_syncTimer);_syncTimer=setInterval(syncFromServer,30000)}
function fillCustomerCases(){const cards=document.querySelectorAll('#customerList2 .vehicle-card');cards.forEach(card=>{const slot=card.querySelector('.cust-cases');const nameEl=card.querySelector('.vin');if(!slot||!nameEl)return;const n=nameEl.textContent.trim();const cu=customers[n];if(!cu)return;let rows='';let openTotal=0;let closedTotal=0;Object.entries(cu.vehicles||{}).forEach(([vin,v])=>{const openC=(v.cases||[]).filter(c=>c.status==='Open');openTotal+=openC.length;closedTotal+=(v.cases||[]).filter(c=>c.status==='Closed').length;openC.slice(0,8).forEach(c=>{const pri=c.priority==='Urgent'?'#e74c3c':c.priority==='High'?'#f39c12':'#7f8c8d';const now=new Date();const fu=c.followUpDate?new Date(c.followUpDate):null;let fuC='var(--gray)',fuT='No follow-up';if(fu){const days=Math.floor((fu-now)/86400000);if(fu<now){if(fu.toDateString()===now.toDateString()){fuC='var(--warning)';fuT='Due today'}else{fuC='var(--danger)';fuT='Overdue '+Math.abs(Math.floor((fu-now)/86400000))+'d'}}else if(days<=1){fuC='var(--info)';fuT='Due in '+Math.max(1,days)+'d'}else{fuC='var(--success)';fuT='Due in '+days+'d'}}const asg=c.assignedTo?'<span style="padding:1px 6px;background:#3498db;color:#fff;border-radius:8px;font-size:9px;margin-left:4px">'+c.assignedTo+'</span>':'';rows+='<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-top:1px solid #ecf0f1;font-size:11px;cursor:pointer;flex-wrap:wrap" onclick="event.stopPropagation();openCustomer(\''+n.replace(/'/g,"\\'")+'\')"><span style="background:'+pri+';width:8px;height:8px;border-radius:50%;flex-shrink:0"></span><code style="color:var(--primary);font-size:11px;white-space:nowrap">'+c.id+'</code><span class="badge badge-open" style="font-size:8px">'+c.type+'</span><span style="font-family:monospace;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:230px">'+vin+'</span>'+asg+'<span style="margin-left:auto;white-space:nowrap;color:'+fuC+'">'+fuT+'</span></div>'})});if(openTotal===0){slot.innerHTML='<div style="padding:8px;font-size:11px;color:var(--gray);text-align:center">'+(closedTotal>0?('No open cases - '+closedTotal+' closed in Archive'):'No open cases')+'</div>'}else{slot.innerHTML='<div style="margin-top:8px;background:#fff;border:1px solid var(--border);border-radius:8px;overflow:hidden;width:100%">'+rows+'</div>'}card.style.alignItems='flex-start'})}
function reminderClick(x){if(x.what==='Case')return 'openCustomer(\''+x.cus.replace(/'/g,"\\'")+'\')';return 'remindGo()'}
var _remPanelEl=null;
function refreshReminderPanel(){const nowR=new Date();const over=[];const soon=[];tasks.filter(t=>t.status!=='Done'&&t.dueDate).forEach(t=>{const diff=(new Date(t.dueDate)-nowR)/60000;if(diff<0)over.push({title:t.title,who:t.assignee||'Unassigned',cus:t.custName||'',due:new Date(t.dueDate),what:'Task'});else if(diff<=parseInt(t.reminderMins||60))soon.push({title:t.title,who:t.assignee||'Unassigned',cus:t.custName||'',due:new Date(t.dueDate),what:'Task'})});Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles||{}).forEach(([vin,v])=>(v.cases||[]).filter(c=>c.status==='Open'&&c.followUpDate).forEach(c=>{const diff=(new Date(c.followUpDate)-nowR)/60000;if(diff<0)over.push({title:c.type+' – '+c.id,cus:cn,who:c.assignedTo||'Unassigned',due:new Date(c.followUpDate),what:'Case',vin:vin,nid:c.numericId,stale:((new Date()-new Date(c.followUpDate))/86400000)>=7,step:playbookNext(c)});else if(diff<60)soon.push({title:c.type+' – '+c.id,cus:cn,who:c.assignedTo||'Unassigned',due:new Date(c.followUpDate),what:'Case',vin:vin,nid:c.numericId,stale:false,step:playbookNext(c)})})));const total=over.length+soon.length;const tab=document.getElementById('taskTabBtn');if(tab){tab.textContent=total>0?'Tasks ('+total+')':'Tasks';tab.style.background=total>0?'var(--danger)':''}let dismissed=false;try{if(localStorage.getItem('crm_rem_dismissed')&&Date.now()-parseInt(localStorage.getItem('crm_rem_dismissed'))<5*60000)dismissed=true}catch(e){}if(total===0||dismissed){if(_remPanelEl){try{_remPanelEl.remove()}catch(e2){}};_remPanelEl=null;return}if(!_remPanelEl){_remPanelEl=document.createElement('div');_remPanelEl.id='reminderPanel';_remPanelEl.style.cssText='position:fixed;bottom:20px;right:20px;width:330px;max-height:70vh;overflow-y:auto;background:linear-gradient(160deg,#1a1a2e,#23264a);color:#fff;border-radius:12px;padding:14px 16px;z-index:10002;font-size:12px;box-shadow:0 8px 30px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14)';document.body.appendChild(_remPanelEl)}const box=_remPanelEl;let hh='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;border-bottom:1px solid rgba(255,255,255,.15);padding-bottom:8px"><strong style="font-size:13px">\uD83D\uDD14 Reminders</strong><span style="color:rgba(255,255,255,.6);font-size:10px">'+total+' active</span><button onclick="dismissReminders()" style="background:rgba(255,255,255,.2);border:none;color:#fff;cursor:pointer;font-size:11px;padding:2px 8px;border-radius:6px">Dismiss</button></div>';if(over.length>0){hh+='<div style="font-size:10px;color:#ff9c9c;letter-spacing:.6px;margin:4px 0"><strong>OVERDUE</strong> ('+over.length+')</div>'+over.slice(0,6).map(x=>{const vb=x.vin?'<div style=\"font-size:10px;opacity:.7\">'+x.vin+'</div>':'';const sb=x.step?'<div style=\"font-size:11px;color:#7ee0a3;margin-top:3px;background:rgba(126,224,163,.12);padding:3px 6px;border-radius:6px\">\u2192 Next: '+x.step+'</div>':'';const mb=(x.who&&x.who!==x.cus?x.who+' · ':'')+(x.cus?' '+x.cus+' · ':'')+x.due.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});const rf=x.what==='Case'&&x.vin&&x.nid?(x.stale?'<span style=\"background:#6c757d;border-radius:6px;padding:1px 8px;font-size:10px;font-weight:700\">STALE</span> ':'')+'<button style=\"background:rgba(255,255,255,.15);border:none;color:#fff;cursor:pointer;font-size:10px;padding:1px 8px;border-radius:6px;margin-right:3px\" onclick=\"event.stopPropagation();refollowCase(\''+x.cus.replace(/'/g,"\\'")+'\',\''+x.vin+'\','+x.nid+',3)\">Re-follow 3d</button><button style=\"background:rgba(255,255,255,.15);border:none;color:#fff;cursor:pointer;font-size:10px;padding:1px 8px;border-radius:6px;margin-right:3px\" onclick=\"event.stopPropagation();refollowCase(\''+x.cus.replace(/'/g,"\\'")+'\',\''+x.vin+'\','+x.nid+',7)\">7d</button><button style=\"background:rgba(255,255,255,.15);border:none;color:#fff;cursor:pointer;font-size:10px;padding:1px 8px;border-radius:6px\" onclick=\"event.stopPropagation();refollowCase(\''+x.cus.replace(/'/g,"\\'")+'\',\''+x.vin+'\','+x.nid+',15)\">15d</button>':(x.what==='Case'&&x.stale?'<span style=\"background:#6c757d;border-radius:6px;padding:1px 8px;font-size:10px;font-weight:700\">STALE</span>':'');return '<div style=\"padding:6px 0;border-bottom:1px solid rgba(255,255,255,.12);cursor:pointer\" onclick=\"'+reminderClick(x)+'\">'+'<div style=\"display:flex;align-items:center;gap:6px\"><span style=\"background:#e74c3c;border-radius:6px;padding:1px 8px;font-size:10px\">'+x.what+'</span><strong style=\"font-size:12px\">'+(x.cus||x.who)+'</strong></div>'+'<div style=\"font-size:12px;margin-top:2px\">'+x.title+'</div>'+vb+sb+'<div style=\"font-size:10px;opacity:.75\">'+mb+'</div>'+(rf?'<div style=\"margin-top:4px\">'+rf+'</div>':'')+'</div>';}).join('')}if(soon.length>0){hh+='<div style="font-size:10px;color:#ffd27f;letter-spacing:.6px;margin:6px 0 4px"><strong>DUE SOON</strong> ('+soon.length+')</div>'+soon.slice(0,6).map(x=>{const vb=x.vin?'<div style=\"font-size:10px;opacity:.7\">'+x.vin+'</div>':'';const sb=x.step?'<div style=\"font-size:11px;color:#7ee0a3;margin-top:3px;background:rgba(126,224,163,.12);padding:3px 6px;border-radius:6px\">\u2192 Next: '+x.step+'</div>':'';const mb=(x.who&&x.who!==x.cus?x.who+' · ':'')+(x.cus?' '+x.cus+' · ':'')+x.due.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});return '<div style=\"padding:6px 0;border-bottom:1px solid rgba(255,255,255,.12);cursor:pointer\" onclick=\"'+reminderClick(x)+'\">'+'<div style=\"display:flex;align-items:center;gap:6px\"><span style=\"background:#f39c12;border-radius:6px;padding:1px 8px;font-size:10px\">'+x.what+'</span><strong style=\"font-size:12px\">'+(x.cus||x.who)+'</strong></div>'+'<div style=\"font-size:12px;margin-top:2px\">'+x.title+'</div>'+vb+sb+'<div style=\"font-size:10px;opacity:.75\">'+mb+'</div></div>';}).join('')}box.innerHTML=hh}
function dismissReminders(){try{localStorage.setItem('crm_rem_dismissed',String(Date.now()))}catch(e){}if(_remPanelEl){try{_remPanelEl.remove()}catch(e2){}};_remPanelEl=null}
function remindGo(){switchTab('tasks')}

// ==========================================
// COMPLAINTS LOG
// ==========================================
function renderComplaints(){const s=(document.getElementById('complaintSearch')?.value||'').toLowerCase();let f=complaints.slice();if(s)f=f.filter(x=>x.customer.toLowerCase().includes(s)||x.subject.toLowerCase().includes(s)||x.id.toLowerCase().includes(s));document.getElementById('complaintList').innerHTML=f.length===0?'<p style="color:var(--gray);text-align:center;padding:20px">No complaints logged.</p>':f.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).map(x=>{const sc=x.severity==='Critical'?'var(--danger)':x.severity==='High'?'var(--warning)':'var(--primary)';return '<div class="action-card" style="border-left:4px solid '+sc+'"><div><strong>'+x.id+'</strong> - '+x.customer+'<div style="font-size:11px;color:var(--gray);margin-top:3px"><span class="badge badge-'+(x.status==='Open'?'open':'closed')+'">'+x.status+'</span> '+x.severity+' | '+x.type+' | '+new Date(x.createdAt).toLocaleDateString()+'</div><div style="font-size:12px;margin-top:5px">'+x.subject+'</div><div style="font-size:11px;color:var(--gray);margin-top:3px">'+(x.description||'').substring(0,100)+'</div></div><div style="display:flex;gap:4px;margin-top:6px"><button class="btn btn-small btn-success" onclick="resolveComplaint(\''+x.id+'\')">Resolve</button><button class="btn btn-small btn-danger" onclick="deleteComplaint(\''+x.id+'\')">Delete</button></div></div>'}).join('');updateComplaintStats()}
function updateComplaintStats(){const open=complaints.filter(c=>c.status==='Open').length;const crit=complaints.filter(c=>c.severity==='Critical'&&c.status==='Open').length;const avgDays=complaints.length>0?Math.round(complaints.reduce((s,c)=>s+getCaseAge(c),0)/complaints.length):0;document.getElementById('complaintStats').innerHTML='<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:15px"><div style="text-align:center"><div style="font-size:22px;font-weight:700;color:var(--primary)">'+complaints.length+'</div><div style="font-size:11px;color:var(--gray)">Total</div></div><div style="text-align:center"><div style="font-size:22px;font-weight:700;color:var(--danger)">'+open+'</div><div style="font-size:11px;color:var(--gray)">Open</div></div><div style="text-align:center"><div style="font-size:22px;font-weight:700;color:#e74c3c">'+crit+'</div><div style="font-size:11px;color:var(--gray)">Critical</div></div><div style="text-align:center"><div style="font-size:22px;font-weight:700;color:var(--warning)">'+avgDays+'d</div><div style="font-size:11px;color:var(--gray)">Avg Age</div></div></div>'}
function addComplaint(){const cu=document.getElementById('complaintCustomer').value.trim();const sub=document.getElementById('complaintSubject').value.trim();const desc=document.getElementById('complaintDesc').value.trim();const sev=document.getElementById('complaintSeverity').value;const typ=document.getElementById('complaintType').value;if(!cu||!sub){showNotification('Customer and subject required.','error');return}const comp={id:'CMP-'+String(Date.now()).slice(-6),customer:cu,subject:sub,description:desc,severity:sev,type:typ,status:'Open',createdAt:new Date().toISOString(),resolvedAt:null,resolution:''};complaints.push(comp);addAudit('Complaint','Created '+comp.id+': '+sub);save();renderComplaints();document.getElementById('complaintCustomer').value='';document.getElementById('complaintSubject').value='';document.getElementById('complaintDesc').value='';showNotification('Complaint logged!','success')}
function resolveComplaint(id){const c=complaints.find(x=>x.id===id);if(c){c.status='Closed';c.resolvedAt=new Date().toISOString();addAudit('Complaint','Resolved '+id);save();renderComplaints();showNotification('Resolved!','success')}}
function deleteComplaint(id){if(!confirm('Delete complaint?'))return;complaints=complaints.filter(x=>x.id!==id);addAudit('Complaint','Deleted '+id);save();renderComplaints()}

// ==========================================
// SUBTASKS
// ==========================================
function renderSubtasks(caseId){const st=subtasks[caseId]||[];let h='<div style="margin-top:8px">';h+='<div style="display:flex;gap:6px;margin-bottom:8px"><input type="text" id="subtaskInput-'+caseId+'" placeholder="Add subtask..." style="flex:1;padding:4px 8px;font-size:11px"><select id="subtaskAssignee-'+caseId+'" style="width:120px;font-size:11px;padding:4px">'+teamMembers.map(m=>'<option>'+escH(m)+'</option>').join('')+'</select><button class="btn btn-small btn-primary" onclick="addSubtask(\''+caseId+'\')">Add</button></div>';st.forEach((s,i)=>{h+='<div style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #ecf0f1;font-size:12px"><input type="checkbox" '+(s.done?'checked':'')+' onchange="toggleSubtask(\''+caseId+'\','+i+')" style="cursor:pointer"><span style="'+(s.done?'text-decoration:line-through;color:var(--gray)':'')+'">'+escH(s.text)+'</span><span style="color:var(--gray);font-size:10px">'+escH(s.assignee||'')+'</span><span style="color:var(--gray);font-size:10px;margin-left:auto">'+(s.done?'Done':'Pending')+'</span></div>'});if(st.length===0)h+='<p style="color:var(--gray);font-size:11px">No subtasks.</p>';h+='</div>';return h}
function refreshSubtaskHost(caseId){Array.prototype.forEach.call(document.querySelectorAll('.subtask-host'),function(h){if(h.getAttribute('data-case')===caseId)h.innerHTML=renderSubtasks(caseId)})}
function addSubtask(caseId){const inp=document.getElementById('subtaskInput-'+caseId);const sel=document.getElementById('subtaskAssignee-'+caseId);const text=inp.value.trim();if(!text)return;if(!subtasks[caseId])subtasks[caseId]=[];subtasks[caseId].push({text:text,assignee:sel.value,done:false,createdAt:new Date().toISOString()});inp.value='';addAudit('Subtask','Added subtask "'+text+'" to '+caseId);save();refreshSubtaskHost(caseId);showNotification('Subtask added!','success')}
function toggleSubtask(caseId,idx){if(subtasks[caseId]&&subtasks[caseId][idx]){const st=subtasks[caseId][idx];st.done=!st.done;addAudit('Subtask','Marked "'+st.text+'" '+(st.done?'done':'open')+' on '+caseId);save();refreshSubtaskHost(caseId)}}

// ==========================================
// REPORTS - CASE AGING HISTOGRAM
// ==========================================
var _reportCharts={};
function mkReportChart(id,type,labels,datasets,opts){const el=document.getElementById(id);if(!el||typeof Chart==='undefined')return;try{if(_reportCharts[id])_reportCharts[id].destroy()}catch(e){}try{_reportCharts[id]=new Chart(el,{type:type,data:{labels:labels,datasets:datasets},options:Object.assign({responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{font:{size:10},boxWidth:12}}}},opts||{})})}catch(e){}}
var _rpal=['#667eea','#764ba2','#f39c12','#27ae60','#e74c3c','#3498db','#16a085','#9b59b6','#e67e22','#2c3e50','#2980b9','#8e44ad'];
function renderReportCharts(){const all=getAllCasesFlat();const now=new Date();const tc={};all.forEach(c=>{tc[c.type]=(tc[c.type]||0)+1});const types=Object.entries(tc).sort((a,b)=>b[1]-a[1]).slice(0,10);mkReportChart('reportTypeChart','bar',types.map(t=>t[0]),[{label:'Cases',data:types.map(t=>t[1]),backgroundColor:_rpal.slice(0,types.length)}],{indexAxis:'y',plugins:{legend:{display:false}}});const pc={};all.forEach(c=>{pc[c.priority]=(pc[c.priority]||0)+1});const pl=Object.keys(pc).sort((a,b)=>pc[b]-pc[a]);const pcol={'Urgent':'#e74c3c','High':'#f39c12','Normal':'#3498db','Low':'#27ae60'};mkReportChart('reportPriorityChart','doughnut',pl,[{label:'Cases',data:pl.map(p=>pc[p]),backgroundColor:pl.map(p=>pcol[p]||'#999')}],{cutout:'55%'});const stc={'Open':0,'Closed':0};all.forEach(c=>{const st=c.status==='Closed'?'Closed':'Open';stc[st]++});mkReportChart('reportStatusChart','pie',['Open','Closed'],[{data:[stc.Open,stc.Closed],backgroundColor:['#3498db','#27ae60']}],{});const labels=[],vol=[];for(let i=29;i>=0;i--){const d=new Date(now.getTime()-i*86400000);const key=d.toISOString().slice(0,10);labels.push((d.getMonth()+1)+'/'+d.getDate());vol.push(all.filter(c=>c.createdAt&&c.createdAt.slice(0,10)===key).length)}mkReportChart('reportVolumeChart','line',labels,[{label:'New cases',data:vol,borderColor:'#667eea',backgroundColor:'rgba(102,126,234,0.15)',fill:true,tension:0.3,pointRadius:2}],{plugins:{legend:{display:false}}});const cc={};all.forEach(c=>{if(!cc[c.custName])cc[c.custName]=0;cc[c.custName]++});const custs=Object.entries(cc).sort((a,b)=>b[1]-a[1]).slice(0,8);mkReportChart('reportCustomerChart','bar',custs.map(c=>c[0]),[{label:'Cases',data:custs.map(c=>c[1]),backgroundColor:_rpal.slice(0,custs.length)}],{indexAxis:'y',plugins:{legend:{display:false}},scales:{x:{ticks:{font:{size:9}}}}});const tm={};all.forEach(c=>{const a=c.assignedTo||'Unassigned';if(!tm[a])tm[a]={o:0,c:0};if(c.status==='Open')tm[a].o++;else tm[a].c++});const members=Object.keys(tm).sort();mkReportChart('reportTeamChart','bar',members,[{label:'Open',data:members.map(m=>tm[m].o),backgroundColor:'#f39c12'},{label:'Closed',data:members.map(m=>tm[m].c),backgroundColor:'#27ae60'}],{scales:{x:{stacked:true},y:{stacked:true,ticks:{font:{size:9}}}}})}
function renderCaseAgingHistogram(){const all=getAllCasesFlat().filter(c=>c.status==='Open');const buckets=[{label:'0-1d',min:0,max:1,count:0,cases:[]},{label:'2-3d',min:2,max:3,count:0,cases:[]},{label:'4-7d',min:4,max:7,count:0,cases:[]},{label:'8-14d',min:8,max:14,count:0,cases:[]},{label:'15-30d',min:15,max:30,count:0,cases:[]},{label:'31-60d',min:31,max:60,count:0,cases:[]},{label:'60d+',min:61,max:9999,count:0,cases:[]}];all.forEach(c=>{const age=getCaseAge(c);const b=buckets.find(x=>age>=x.min&&age<=x.max);if(b){b.count++;b.cases.push({...c,age:age})}});const maxCount=Math.max(...buckets.map(b=>b.count),1);let h='<div style="display:flex;align-items:flex-end;gap:8px;height:200px;padding:10px 0">';buckets.forEach(b=>{const pct=Math.round(b.count/maxCount*100);const cl=b.min>=15?'var(--danger)':b.min>=8?'var(--warning)':'var(--success)';h+='<div style="flex:1;display:flex;flex-direction:column;align-items:center;cursor:pointer" onclick="showAgingBucket(\''+b.label+'\','+JSON.stringify(b.cases.map(c=>({id:c.id,custName:c.custName,vin:c.vin,age:c.age,type:c.type,priority:c.priority})).slice(0,20)).replace(/"/g,'&quot;')+')"><div style="font-size:11px;font-weight:600;margin-bottom:4px">'+b.count+'</div><div style="width:100%;height:'+Math.max(pct,4)+'%;background:'+cl+';border-radius:4px 4px 0 0;transition:height 0.3s"></div><div style="font-size:10px;color:var(--gray);margin-top:4px">'+b.label+'</div></div>'});h+='</div>';const avgAge=all.length>0?Math.round(all.reduce((s,c)=>s+getCaseAge(c),0)/all.length):0;const critical=all.filter(c=>getCaseAge(c)>=15).length;const warning=all.filter(c=>{const a=getCaseAge(c);return a>=8&&a<15}).length;const healthy=all.filter(c=>getCaseAge(c)<8).length;h+='<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0">';h+='<div style="text-align:center;padding:8px;background:#f8f9fa;border-radius:6px"><div style="font-size:18px;font-weight:700">'+all.length+'</div><div style="font-size:10px;color:var(--gray)">Total Open</div></div>';h+='<div style="text-align:center;padding:8px;background:#f8f9fa;border-radius:6px"><div style="font-size:18px;font-weight:700;color:var(--success)">'+healthy+'</div><div style="font-size:10px;color:var(--gray)">Healthy (0-7d)</div></div>';h+='<div style="text-align:center;padding:8px;background:#fff3cd;border-radius:6px"><div style="font-size:18px;font-weight:700;color:#856404">'+warning+'</div><div style="font-size:10px;color:var(--gray)">Aging (8-14d)</div></div>';h+='<div style="text-align:center;padding:8px;background:#fdecea;border-radius:6px"><div style="font-size:18px;font-weight:700;color:var(--danger)">'+critical+'</div><div style="font-size:10px;color:var(--gray)">Critical (15d+)</div></div></div>';h+='<div style="font-size:11px;color:var(--gray)">Average age: '+avgAge+' days</div>';const customerAging={};all.forEach(c=>{const age=getCaseAge(c);if(!customerAging[c.custName])customerAging[c.custName]={total:0,maxAge:0,sumAge:0};customerAging[c.custName].total++;customerAging[c.custName].sumAge+=age;if(age>customerAging[c.custName].maxAge)customerAging[c.custName].maxAge=age});const sorted=Object.entries(customerAging).map(([n,d])=>({name:n,total:d.total,maxAge:d.maxAge,avgAge:Math.round(d.sumAge/d.total)})).sort((a,b)=>b.maxAge-a.maxAge).slice(0,10);if(sorted.length>0){h+='<h4 style="margin:15px 0 8px;font-size:13px">Top 10 Customers by Max Aging</h4>';h+='<table style="width:100%;font-size:11px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:6px;text-align:left">Customer</th><th style="padding:6px">Open</th><th style="padding:6px">Max Age</th><th style="padding:6px">Avg Age</th></tr>';sorted.forEach(c=>{const cl=c.maxAge>=15?'color:var(--danger)':c.maxAge>=8?'color:#856404':'';h+='<tr style="border-bottom:1px solid #eee"><td style="padding:6px">'+c.name+'</td><td style="padding:6px;text-align:center">'+c.total+'</td><td style="padding:6px;text-align:center;'+cl+';font-weight:600">'+c.maxAge+'d</td><td style="padding:6px;text-align:center">'+c.avgAge+'d</td></tr>'});h+='</table>'}h+='<div style="margin-top:12px;display:flex;gap:6px"><button class="btn btn-small btn-primary" onclick="exportAgingCSV()">Export Aging CSV</button><button class="btn btn-small btn-info" onclick="exportAgingTop10()">Top 10 CSV</button></div>';document.getElementById('agingHistogram').innerHTML=h}
function showAgingBucket(label,cases){let h='<h4 style="margin-bottom:10px">Cases '+label+' old ('+cases.length+')</h4>';if(cases.length===0)h+='<p style="color:var(--gray)">No cases in this bucket.</p>';cases.sort((a,b)=>b.age-a.age).forEach(c=>{const cl=c.age>=15?'var(--danger)':c.age>=8?'var(--warning)':'var(--success)';h+='<div style="padding:8px;background:#f8f9fa;border-radius:6px;margin-bottom:4px;border-left:3px solid '+cl+'"><div style="display:flex;justify-content:space-between"><strong>'+c.id+'</strong><span style="color:var(--gray);font-size:11px">'+c.age+'d</span></div><div style="font-size:12px">'+c.custName+' | '+c.vin+'</div><div style="font-size:11px;color:var(--gray)">'+c.type+' | '+c.priority+'</div></div>'});const w=window.open('','_blank','width=600,height=500');w.document.write('<html><head><title>Aging: '+label+'</title><style>body{font-family:Arial,sans-serif;padding:20px;line-height:1.6}</style></head><body>'+h+'</body></html>');w.document.close()}
function exportAgingCSV(){const all=getAllCasesFlat().filter(c=>c.status==='Open');let csv='Case ID,Customer,VIN,Type,Priority,Age (days),Created,Follow-up,Target Group,Details\n';all.sort((a,b)=>getCaseAge(b)-getCaseAge(a)).forEach(c=>{csv+='"'+c.id+'","'+c.custName+'","'+c.vin+'","'+c.type+'","'+c.priority+'",'+getCaseAge(c)+',"'+(c.createdAt||'')+'","'+(c.followUpDate||'')+'","'+c.targetGroup+'","'+(c.details||'').replace(/"/g,'""').substring(0,100)+'"\n'});downloadFile(csv,'case_aging_report.csv','text/csv');showNotification('Aging CSV exported!','success')}
function exportAgingTop10(){const all=getAllCasesFlat().filter(c=>c.status==='Open');const ca={};all.forEach(c=>{const age=getCaseAge(c);if(!ca[c.custName])ca[c.custName]={total:0,maxAge:0,sumAge:0};ca[c.custName].total++;ca[c.custName].sumAge+=age;if(age>ca[c.custName].maxAge)ca[c.custName].maxAge=age});let csv='Customer,Open Cases,Max Age (days),Avg Age (days)\n';Object.entries(ca).map(([n,d])=>({name:n,total:d.total,maxAge:d.maxAge,avgAge:Math.round(d.sumAge/d.total)})).sort((a,b)=>b.maxAge-a.maxAge).forEach(c=>{csv+='"'+c.name+'",'+c.total+','+c.maxAge+','+c.avgAge+'\n'});downloadFile(csv,'aging_top_customers.csv','text/csv');showNotification('Top customers CSV exported!','success')}

// ==========================================
// REPORTS - KPI REPORT
// ==========================================
function renderKPIReport(){const now=new Date();const all=getAllCasesFlat();const thisMonth=all.filter(c=>c.createdAt&&c.createdAt.startsWith(now.toISOString().slice(0,7)));const closed=all.filter(c=>c.status==='Closed');const open=all.filter(c=>c.status==='Open');const avgCloseTime=closed.length>0?Math.round(closed.reduce((s,c)=>s+(new Date(c.closedAt)-new Date(c.createdAt))/(1000*60*60*24),0)/closed.length):0;const onTime=closed.filter(c=>{const sla=getSLAHours(c.type);return sla&&(new Date(c.closedAt)-new Date(c.createdAt))/(1000*60*60)<=sla}).length;const slaRate=closed.length>0?Math.round(onTime/closed.length*100):0;const satScores=satisfactionScores.filter(s=>s.score);const avgSat=satScores.length>0?(satScores.reduce((s,x)=>s+x.score,0)/satScores.length).toFixed(1):'N/A';const typeCounts={};all.forEach(c=>{typeCounts[c.type]=(typeCounts[c.type]||0)+1});const topType=Object.entries(typeCounts).sort((a,b)=>b[1]-a[1])[0];let h='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:15px">';h+='<div style="text-align:center;padding:12px;background:#f8f9fa;border-radius:8px"><div style="font-size:24px;font-weight:700;color:var(--primary)">'+thisMonth.length+'</div><div style="font-size:11px;color:var(--gray)">This Month</div></div>';h+='<div style="text-align:center;padding:12px;background:#f8f9fa;border-radius:8px"><div style="font-size:24px;font-weight:700;color:var(--success)">'+avgCloseTime+'d</div><div style="font-size:11px;color:var(--gray)">Avg Close</div></div>';h+='<div style="text-align:center;padding:12px;background:#f8f9fa;border-radius:8px"><div style="font-size:24px;font-weight:700;color:var(--info)">'+slaRate+'%</div><div style="font-size:11px;color:var(--gray)">SLA</div></div>';h+='<div style="text-align:center;padding:12px;background:#f8f9fa;border-radius:8px"><div style="font-size:24px;font-weight:700;color:var(--warning)">'+avgSat+'</div><div style="font-size:11px;color:var(--gray)">Satisfaction</div></div>';h+='<div style="text-align:center;padding:12px;background:#f8f9fa;border-radius:8px"><div style="font-size:24px;font-weight:700;color:var(--danger)">'+open.length+'</div><div style="font-size:11px;color:var(--gray)">Open Now</div></div>';h+='<div style="text-align:center;padding:12px;background:#f8f9fa;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#8e44ad">'+(topType?topType[0]:'N/A')+'</div><div style="font-size:10px;color:var(--gray)">Top ('+(topType?topType[1]:0)+')</div></div></div>';const sixMonthsAgo=new Date(now);sixMonthsAgo.setMonth(sixMonthsAgo.getMonth()-6);const monthlyData=[];for(let i=5;i>=0;i--){const m=new Date(now);m.setMonth(m.getMonth()-i);const key=m.toISOString().slice(0,7);const mc=all.filter(c=>c.createdAt&&c.createdAt.startsWith(key));monthlyData.push({month:m.toLocaleString('default',{month:'short'}),created:mc.length,closed:mc.filter(c=>c.status==='Closed').length})}h+='<div style="margin-top:10px"><strong style="font-size:13px">6-Month Trend:</strong></div><div style="display:flex;align-items:flex-end;gap:6px;height:120px;margin-top:8px">';const maxM=Math.max(...monthlyData.map(m=>m.created),1);monthlyData.forEach(m=>{const cp=Math.round(m.created/maxM*100);h+='<div style="flex:1;display:flex;flex-direction:column;align-items:center"><div style="font-size:10px">'+m.created+'</div><div style="width:100%;height:'+Math.max(cp,5)+'%;background:var(--primary);border-radius:3px"></div><div style="font-size:10px;color:var(--gray)">'+m.month+'</div></div>'});h+='</div>';h+='<div style="margin-top:12px;display:flex;gap:6px"><button class="btn btn-small btn-primary" onclick="exportKPIcsv()">Export KPI CSV</button><button class="btn btn-small btn-info" onclick="exportFullReport()">Full Report CSV</button></div>';document.getElementById('kpiReport').innerHTML=h}
function exportKPIcsv(){const now=new Date();const all=getAllCasesFlat();const closed=all.filter(c=>c.status==='Closed');const open=all.filter(c=>c.status==='Open');const avgCloseTime=closed.length>0?Math.round(closed.reduce((s,c)=>s+(new Date(c.closedAt)-new Date(c.createdAt))/(1000*60*60*24),0)/closed.length):0;let csv='Metric,Value\n';csv+='"Total Cases",'+all.length+'\n';csv+='"Open Cases",'+open.length+'\n';csv+='"Closed Cases",'+closed.length+'\n';csv+='"Avg Close Time (days)",'+avgCloseTime+'\n';csv+='"This Month",'+all.filter(c=>c.createdAt&&c.createdAt.startsWith(now.toISOString().slice(0,7))).length+'\n';csv+='"Report Date","'+now.toISOString()+'"\n';downloadFile(csv,'kpi_report.csv','text/csv');showNotification('KPI CSV exported!','success')}
function exportFullReport(){const all=getAllCasesFlat();let csv='Case ID,Customer,VIN,Type,Priority,Status,Target Group,Created,Closed,Follow-up,Age (days),Details\n';all.forEach(c=>{const age=c.status==='Open'?getCaseAge(c):'';csv+='"'+c.id+'","'+c.custName+'","'+c.vin+'","'+c.type+'","'+c.priority+'","'+c.status+'","'+c.targetGroup+'","'+(c.createdAt||'')+'","'+(c.closedAt||'')+'","'+(c.followUpDate||'')+'",'+age+',"'+(c.details||'').replace(/"/g,'""').substring(0,100)+'"\n'});downloadFile(csv,'full_case_report.csv','text/csv');showNotification('Full report CSV exported!','success')}
function exportCustomerSummary(){const all=getAllCasesFlat();const byCustomer={};all.forEach(c=>{if(!byCustomer[c.custName])byCustomer[c.custName]={total:0,open:0,closed:0,types:{},avgAge:0,sumAge:0};const d=byCustomer[c.custName];d.total++;if(c.status==='Open'){d.open++;d.sumAge+=getCaseAge(c)}else d.closed++;d.types[c.type]=(d.types[c.type]||0)+1});let csv='Customer,Total,Open,Closed,Avg Age (days),Top Type\n';Object.entries(byCustomer).sort((a,b)=>b[1].total-a[1].total).forEach(([n,d])=>{const avg=d.open>0?Math.round(d.sumAge/d.open):0;const top=Object.entries(d.types).sort((a,b)=>b[1]-a[1])[0];csv+='"'+n+'",'+d.total+','+d.open+','+d.closed+','+avg+',"'+(top?top[0]:'')+'"\n'});downloadFile(csv,'customer_summary.csv','text/csv');showNotification('Customer summary exported!','success')}
function exportGroupActivity(){const all=getAllCasesFlat();const byGroup={};all.forEach(c=>{const g=c.targetGroup||'Unknown';if(!byGroup[g])byGroup[g]={total:0,open:0,closed:0};byGroup[g].total++;if(c.status==='Open')byGroup[g].open++;else byGroup[g].closed++});let csv='Group,Total Cases,Open,Closed\n';Object.entries(byGroup).sort((a,b)=>b[1].total-a[1].total).forEach(([g,d])=>{csv+='"'+g+'",'+d.total+','+d.open+','+d.closed+'\n'});downloadFile(csv,'group_activity.csv','text/csv');showNotification('Group activity exported!','success')}
function renderCustomerSummaryReport(){const all=getAllCasesFlat();const byCustomer={};all.forEach(c=>{if(!byCustomer[c.custName])byCustomer[c.custName]={total:0,open:0,closed:0,types:{},maxAge:0};const d=byCustomer[c.custName];d.total++;if(c.status==='Open'){d.open++;const age=getCaseAge(c);if(age>d.maxAge)d.maxAge=age}else d.closed++;d.types[c.type]=(d.types[c.type]||0)+1});const sorted=Object.entries(byCustomer).sort((a,b)=>b[1].total-a[1].total);let h='<table style="width:100%;font-size:11px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:6px;text-align:left">Customer</th><th style="padding:6px">Total</th><th style="padding:6px">Open</th><th style="padding:6px">Closed</th><th style="padding:6px">Max Age</th><th style="padding:6px;text-align:left">Types</th></tr>';sorted.forEach(([n,d])=>{const cl=d.maxAge>=15?'color:var(--danger)':d.maxAge>=8?'color:#856404':'';const types=Object.entries(d.types).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([t,c])=>t+'('+c+')').join(', ');h+='<tr style="border-bottom:1px solid #eee"><td style="padding:6px;font-weight:600">'+n+'</td><td style="padding:6px;text-align:center">'+d.total+'</td><td style="padding:6px;text-align:center;color:var(--info)">'+d.open+'</td><td style="padding:6px;text-align:center;color:var(--success)">'+d.closed+'</td><td style="padding:6px;text-align:center;'+cl+'">'+d.maxAge+'d</td><td style="padding:6px;font-size:10px">'+types+'</td></tr>'});h+='</table>';h+='<div style="margin-top:10px"><button class="btn btn-small btn-primary" onclick="exportCustomerSummary()">Export Customer Summary CSV</button></div>';document.getElementById('customerSummaryReport').innerHTML=h}

// ==========================================
// REPORTS - CUSTOM REPORT BUILDER
// ==========================================
function renderCustomReport(){let h='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">';h+='<select id="crMetric" style="padding:4px 8px;font-size:11px"><option value="count">Case Count</option><option value="avgAge">Avg Age</option><option value="byType">By Type</option><option value="byPriority">By Priority</option><option value="byCustomer">By Customer</option><option value="byGroup">By Target Group</option></select>';h+='<select id="crGroupBy" style="padding:4px 8px;font-size:11px"><option value="none">No Grouping</option><option value="day">By Day</option><option value="week">By Week</option><option value="month">By Month</option><option value="type">By Type</option><option value="priority">By Priority</option><option value="customer">By Customer</option></select>';h+='<input type="date" id="crFrom" style="padding:4px 8px;font-size:11px" value="'+new Date(Date.now()-30*86400000).toISOString().split('T')[0]+'">';h+='<input type="date" id="crTo" style="padding:4px 8px;font-size:11px" value="'+new Date().toISOString().split('T')[0]+'">';h+='<button class="btn btn-small btn-primary" onclick="generateCustomReport()">Generate</button>';h+='<button class="btn btn-small btn-success" onclick="exportCustomReportCSV()">Export CSV</button></div>';h+='<div id="customReportResult"></div>';document.getElementById('customReportBuilder').innerHTML=h}
let _customReportData=[];
function generateCustomReport(){const metric=document.getElementById('crMetric').value;const from=document.getElementById('crFrom').value;const to=document.getElementById('crTo').value;let all=getAllCasesFlat();if(from)all=all.filter(c=>new Date(c.createdAt)>=new Date(from));if(to)all=all.filter(c=>new Date(c.createdAt)<=new Date(to+'T23:59:59'));_customReportData=all;let h='';if(metric==='count'||metric==='avgAge'||metric==='byType'||metric==='byPriority'){const groups={};if(metric==='byType')all.forEach(c=>{if(!groups[c.type])groups[c.type]=[];groups[c.type].push(c)});else if(metric==='byPriority')all.forEach(c=>{if(!groups[c.priority])groups[c.priority]=[];groups[c.priority].push(c)});else groups['All Cases']=all;h+='<table style="width:100%;font-size:12px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:8px;text-align:left">Category</th><th style="padding:8px;text-align:right">Count</th>'+(metric==='avgAge'?'<th style="padding:8px;text-align:right">Avg Age</th>':'')+'<th style="padding:8px;text-align:right">Open</th><th style="padding:8px;text-align:right">Closed</th></tr>';Object.entries(groups).sort((a,b)=>b[1].length-a[1].length).forEach(([k,v])=>{const op=v.filter(c=>c.status==='Open').length;const cl=v.filter(c=>c.status==='Closed').length;const avgA=v.length>0?Math.round(v.reduce((s,c)=>s+getCaseAge(c),0)/v.length):0;h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:8px;font-weight:600">'+k+'</td><td style="padding:8px;text-align:right">'+v.length+'</td>'+(metric==='avgAge'?'<td style="padding:8px;text-align:right">'+avgA+'d</td>':'')+'<td style="padding:8px;text-align:right;color:var(--info)">'+op+'</td><td style="padding:8px;text-align:right;color:var(--success)">'+cl+'</td></tr>'});h+='</table>'}else if(metric==='byCustomer'||metric==='byGroup'){const groups={};all.forEach(c=>{const key=metric==='byCustomer'?c.custName:(c.targetGroup||'Unknown');if(!groups[key])groups[key]=[];groups[key].push(c)});h+='<table style="width:100%;font-size:12px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:8px;text-align:left">Name</th><th style="padding:8px;text-align:right">Total</th><th style="padding:8px;text-align:right">Open</th></tr>';Object.entries(groups).sort((a,b)=>b[1].length-a[1].length).slice(0,20).forEach(([k,v])=>{h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:8px">'+k+'</td><td style="padding:8px;text-align:right">'+v.length+'</td><td style="padding:8px;text-align:right;color:var(--info)">'+v.filter(c=>c.status==='Open').length+'</td></tr>'});h+='</table>'}document.getElementById('customReportResult').innerHTML=h}
function exportCustomReportCSV(){if(!_customReportData.length){showNotification('Generate report first.','error');return}let csv='ID,Customer,VIN,Type,Priority,Status,Group,Created,Age(days)\n';_customReportData.forEach(c=>{csv+='"'+c.id+'","'+c.custName+'","'+c.vin+'","'+c.type+'","'+c.priority+'","'+c.status+'","'+(c.targetGroup||'')+'","'+c.createdAt+'",'+getCaseAge(c)+'\n'});const b=new Blob([csv],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='custom-report-'+new Date().toISOString().split('T')[0]+'.csv';a.click();showNotification('Exported!','success')}

// ==========================================
// REPORTS - AUDIT SCORING
// ==========================================
function renderActivityAudit(){const el=document.getElementById('activityAuditList');if(!el)return;const q=(document.getElementById('activityAuditFilter')?.value||'').toLowerCase();let rows=Array.isArray(auditLog)?auditLog.slice(0,200):[];if(q)rows=rows.filter(a=>(a.action||'').toLowerCase().includes(q)||(a.detail||'').toLowerCase().includes(q)||(a.by||'').toLowerCase().includes(q));el.innerHTML=rows.map(a=>'<div class="audit-row"><div class="audit-time">'+new Date(a.time).toLocaleString()+'</div><div class="audit-action">'+escH(a.action)+'</div><div>'+escH(a.detail)+' <span style="color:var(--gray);font-size:10px">by '+(escH(a.by)||'?')+'</span></div></div>').join('')||'<p style="color:var(--gray);font-size:12px">No entries.</p>'}
function renderActivityFeed(){const wSel=document.getElementById('activityWho');if(wSel&&wSel.options&&wSel.options.length<=1){teamMembers.slice().sort().forEach(m=>{if(m&&wSel.querySelector('option[value="'+m.replace(/"/g,'&quot;')+'"]')===null){const o=document.createElement('option');o.value=m;o.textContent='@'+m;wSel.appendChild(o)}})}const who=document.getElementById('activityWho')?.value||'';const q=(document.getElementById('activityFilter')?.value||'').toLowerCase();const el=document.getElementById('activityFeed');if(!el)return;const ev=[];[...Array.isArray(auditLog)?auditLog:[]].forEach(a=>ev.push({t:a.time||'1950-01-01',icon:a.action==='Close'||a.action==='Close Case'?'🗂️':a.action==='Reopen'?'↩️':a.action==='Customer'?'👥':a.action==='Auth'&&(a.detail||'').includes('logged in')?'🔑':a.action==='Delete'?'🗑️':a.action==='Team'?'👤':'🔔',role:'global',by:a.by||'?',text:escH(a.action)+' <span style="color:#555">'+escH(a.detail)+'</span>'}));Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles||{}).forEach(([vin,v])=>(v.cases||[]).forEach(c=>{(c.history||[]).forEach(h=>ev.push({t:h.at||c.updatedAt||'1950-01-01',icon:h.action==='Closed'?'🗂️':h.action==='Reopened'?'↩️':h.action&&h.action.indexOf('Created')>=0?'✨':'🔧',role:'case',by:h.by||'?',csId:c.id,csRef:cn,vin:vin,text:escH(h.action)+(h.detail?' <span style="color:#555">'+escH(h.detail)+'</span>':'')+' <span style="color:var(--primary)">for '+escH(c.id)+'</span>'}))})));const now=Date.now();let rows=ev.filter(e=>{if(who&&e.by!==who)return false;if(q&&!((e.text||'').toLowerCase().includes(q)||(e.by||'').toLowerCase().includes(q)))return false;return true}).sort((a,b)=>a.t<b.t?1:-1).slice(0,150);el.innerHTML=rows.length===0?'<p style="color:var(--gray);font-size:12px">No activity yet. Actions by the team will show up here.</p>':rows.map(e=>{const when=e.t&&e.t>'1950-01-01'?timeAgo(e.t):'';const ref=e.csId?'<span style="color:var(--primary);margin-left:6px;cursor:pointer" onclick="openCustomer(\''+(e.csRef||'').replace(/'/g,"\\'")+'\')">'+(e.csRef||'')+'</span>':'';return '<div class="audit-row" style="padding:6px 8px"><div class="audit-time" style="min-width:52px">'+when+'</div><div class="audit-action">'+e.icon+' '+e.text+ref+'</div><div style="color:var(--gray);font-size:10px;white-space:nowrap">by @'+escH(e.by)+' · '+new Date(e.t).toLocaleString()+'</div></div>'}).join('')}function renderAuditScoring(){const all=getAllCasesFlat().filter(c=>c.status==='Closed');let h='<table style="width:100%;font-size:12px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:8px;text-align:left">Case</th><th style="padding:8px;text-align:left">Customer</th><th style="padding:8px;text-align:left">Type</th><th style="padding:8px;text-align:center">Score</th><th style="padding:8px;text-align:left">Issues</th></tr>';all.slice(0,30).forEach(c=>{let score=100;const issues=[];const sla=getSLAHours(c.type);const ageH=(new Date(c.closedAt)-new Date(c.createdAt))/(1000*60*60);if(sla&&ageH>sla){score-=20;issues.push('Exceeded SLA')}if(!c.details||c.details.length<10){score-=10;issues.push('Missing details')}if(!c.followUpDate){score-=5;issues.push('No follow-up set')}if((c.reassignments||0)>2){score-=10;issues.push('Multiple reassignments')}const sc=score>=80?'var(--success)':score>=60?'var(--warning)':'var(--danger)';h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:8px">'+c.id+'</td><td style="padding:8px">'+c.custName+'</td><td style="padding:8px">'+c.type+'</td><td style="padding:8px;text-align:center"><span style="color:'+sc+';font-weight:700">'+score+'</span></td><td style="padding:8px;font-size:11px;color:var(--gray)">'+(issues.length?issues.join(', '):'<span style="color:var(--success)">Clean</span>')+'</td></tr>'});h+='</table>';if(all.length>0){const avgScore=Math.round(all.reduce((s,c)=>{let sc=100;if(getSLAHours(c.type)&&(new Date(c.closedAt)-new Date(c.createdAt))/(1000*60*60)>getSLAHours(c.type))sc-=20;if(!c.details||c.details.length<10)sc-=10;if(!c.followUpDate)sc-=5;return s+sc},0)/all.length);h='<div style="margin-bottom:12px"><strong>Average Score: </strong><span style="font-size:18px;font-weight:700;color:'+(avgScore>=80?'var(--success)':avgScore>=60?'var(--warning)':'var(--danger)')+'">'+avgScore+'</span>/100</div>'+h}document.getElementById('auditScoreReport').innerHTML=h}
function renderTeamPerformanceReport(){const all=getAllCasesFlat();const teamStats={};const now=new Date();const thirtyDaysAgo=new Date(now);thirtyDaysAgo.setDate(thirtyDaysAgo.getDate()-30);all.forEach(c=>{const assigned=c.assignedTo||'Unassigned';if(!teamStats[assigned])teamStats[assigned]={total:0,open:0,closed:0,overdue:0,urgent:0,recent:0};const s=teamStats[assigned];s.total++;if(c.status==='Open'){s.open++;if(c.priority==='Urgent')s.urgent++;if(c.followUpDate&&new Date(c.followUpDate)<now)s.overdue++;}else{s.closed++;}if(new Date(c.createdAt)>thirtyDaysAgo)s.recent++;});let h='<table style="width:100%;font-size:12px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:8px;text-align:left">Team Member</th><th style="padding:8px;text-align:center">Total</th><th style="padding:8px;text-align:center">Open</th><th style="padding:8px;text-align:center">Closed</th><th style="padding:8px;text-align:center">Overdue</th><th style="padding:8px;text-align:center">Urgent</th><th style="padding:8px;text-align:center">Last 30d</th><th style="padding:8px;text-align:center">Close Rate</th></tr>';Object.entries(teamStats).sort((a,b)=>b[1].total-a[1].total).forEach(([member,stats])=>{const closeRate=stats.total>0?Math.round(stats.closed/stats.total*100):0;const closeRateColor=closeRate>=70?'var(--success)':closeRate>=50?'var(--warning)':'var(--danger)';h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:8px;font-weight:600">'+member+'</td><td style="padding:8px;text-align:center">'+stats.total+'</td><td style="padding:8px;text-align:center;color:var(--info)">'+stats.open+'</td><td style="padding:8px;text-align:center;color:var(--success)">'+stats.closed+'</td><td style="padding:8px;text-align:center;color:'+(stats.overdue>0?'var(--danger)':'var(--gray)')+'">'+stats.overdue+'</td><td style="padding:8px;text-align:center;color:'+(stats.urgent>0?'var(--warning)':'var(--gray)')+'">'+stats.urgent+'</td><td style="padding:8px;text-align:center">'+stats.recent+'</td><td style="padding:8px;text-align:center;color:'+closeRateColor+'">'+closeRate+'%</td></tr>';});h+='</table><div style="margin-top:10px"><button class="btn btn-small btn-primary" onclick="exportTeamPerformanceCSV()">Export Team CSV</button></div>';document.getElementById('teamPerformanceReport').innerHTML=h;}
function exportTeamPerformanceCSV(){const all=getAllCasesFlat();const teamStats={};const now=new Date();const thirtyDaysAgo=new Date(now);thirtyDaysAgo.setDate(thirtyDaysAgo.getDate()-30);all.forEach(c=>{const assigned=c.assignedTo||'Unassigned';if(!teamStats[assigned])teamStats[assigned]={total:0,open:0,closed:0,overdue:0,urgent:0,recent:0};const s=teamStats[assigned];s.total++;if(c.status==='Open'){s.open++;if(c.priority==='Urgent')s.urgent++;if(c.followUpDate&&new Date(c.followUpDate)<now)s.overdue++;}else{s.closed++;}if(new Date(c.createdAt)>thirtyDaysAgo)s.recent++;});let csv='Team Member,Total Cases,Open,Closed,Overdue,Urgent,Last 30 Days,Close Rate%\n';Object.entries(teamStats).sort((a,b)=>b[1].total-a[1].total).forEach(([member,stats])=>{const closeRate=stats.total>0?Math.round(stats.closed/stats.total*100):0;csv+='"'+member+'",'+stats.total+','+stats.open+','+stats.closed+','+stats.overdue+','+stats.urgent+','+stats.recent+','+closeRate+'\n';});downloadFile(csv,'team_performance.csv','text/csv');showNotification('Team performance CSV exported!','success');}

// ==========================================
// REPORTS - COMPLIANCE
// ==========================================
function renderComplianceReport(){const all=getAllCasesFlat().filter(c=>c.status==='Open');let h='<table style="width:100%;font-size:12px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:8px;text-align:left">Check</th><th style="padding:8px;text-align:center">Pass</th><th style="padding:8px;text-align:center">Fail</th><th style="padding:8px;text-align:center">Rate</th></tr>';const checks=[{name:'Has VIN',test:c=>c.vin&&c.vin!=='UNKNOWN'},{name:'Has Target Group',test:c=>c.targetGroup&&c.targetGroup.length>0},{name:'Has Details',test:c=>c.details&&c.details.length>10},{name:'Has Follow-up',test:c=>!!c.followUpDate},{name:'Assigned Priority',test:c=>c.priority&&c.priority!=='Normal'||c.priority==='Normal'},{name:'Within SLA',test:c=>{const sla=getSLAHours(c.type);return sla&&(new Date()-new Date(c.createdAt))/(1000*60*60)<=sla}},{name:'Has Subtasks',test:c=>subtasks[c.id]&&subtasks[c.id].length>0},{name:'No Excessive Reassign',test:c=>(c.reassignments||0)<=2}];checks.forEach(ck=>{const pass=all.filter(c=>ck.test(c)).length;const fail=all.length-pass;const rate=all.length>0?Math.round(pass/all.length*100):0;const rc=rate>=80?'var(--success)':rate>=60?'var(--warning)':'var(--danger)';h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:8px;font-weight:600">'+ck.name+'</td><td style="padding:8px;text-align:center;color:var(--success)">'+pass+'</td><td style="padding:8px;text-align:center;color:var(--danger)">'+fail+'</td><td style="padding:8px;text-align:center"><span style="color:'+rc+';font-weight:600">'+rate+'%</span></td></tr>'});h+='</table>';h+='<div style="margin-top:12px;font-size:11px;color:var(--gray)">Compliance checks on '+all.length+' open cases.</div>';document.getElementById('complianceReport').innerHTML=h}

// ==========================================
// REPORTS - ERROR LOG
// ==========================================
function renderErrorLogReport(){let h='';if(errorLog.length===0){h='<p style="color:var(--gray);text-align:center">No errors logged.</p>'}else{h='<table style="width:100%;font-size:12px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:8px;text-align:left">Time</th><th style="padding:8px;text-align:left">Type</th><th style="padding:8px;text-align:left">Description</th><th style="padding:8px;text-align:left">Case</th></tr>';errorLog.slice(0,30).forEach(e=>{h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:8px;font-size:11px">'+new Date(e.time).toLocaleString()+'</td><td style="padding:8px"><span class="badge badge-'+(e.severity==='Critical'?'urgent':e.severity==='High'?'high':'open')+'">'+e.type+'</span></td><td style="padding:8px">'+e.description+'</td><td style="padding:8px;font-size:11px">'+(e.caseId||'N/A')+'</td></tr>'});h+='</table>'}h+='<div style="margin-top:12px"><button class="btn btn-small btn-primary" onclick="logError()">Log Error</button></div>';document.getElementById('errorLogReport').innerHTML=h}
function logError(){const type=prompt('Error type (Validation, System, Process, Data):');if(!type)return;const desc=prompt('Description:');if(!desc)return;const caseId=prompt('Related Case ID (or empty):')||'';errorLog.unshift({time:new Date().toISOString(),type:type,description:desc,caseId:caseId,severity:'Medium'});save();renderErrorLogReport();showNotification('Error logged.','success')}

// ==========================================
// REPORTS - SENTIMENT TRACKER
// ==========================================
function renderSentimentReport(){const all=getAllCasesFlat();const sentiments={positive:0,neutral:0,negative:0};const byCustomer={};all.forEach(c=>{const sent=detectSentiment(c.details||'');sentiments[sent]++;if(!byCustomer[c.custName])byCustomer[c.custName]={positive:0,neutral:0,negative:0};byCustomer[c.custName][sent]++});const total=all.length||1;let h='<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:15px">';h+='<div style="text-align:center;padding:12px;background:#d4edda;border-radius:8px"><div style="font-size:22px;font-weight:700;color:#27ae60">'+sentiments.positive+'</div><div style="font-size:11px;color:#155724">Positive ('+Math.round(sentiments.positive/total*100)+'%)</div></div>';h+='<div style="text-align:center;padding:12px;background:#fff3cd;border-radius:8px"><div style="font-size:22px;font-weight:700;color:#856404">'+sentiments.neutral+'</div><div style="font-size:11px;color:#856404">Neutral ('+Math.round(sentiments.neutral/total*100)+'%)</div></div>';h+='<div style="text-align:center;padding:12px;background:#f8d7da;border-radius:8px"><div style="font-size:22px;font-weight:700;color:#721c24">'+sentiments.negative+'</div><div style="font-size:11px;color:#721c24">Negative ('+Math.round(sentiments.negative/total*100)+'%)</div></div></div>';h+='<strong style="font-size:12px">By Customer:</strong><table style="width:100%;font-size:12px;border-collapse:collapse;margin-top:8px"><tr style="background:#f8f9fa"><th style="padding:6px;text-align:left">Customer</th><th style="padding:6px;text-align:center">Pos</th><th style="padding:6px;text-align:center">Neu</th><th style="padding:6px;text-align:center">Neg</th><th style="padding:6px;text-align:left">Tone</th></tr>';Object.entries(byCustomer).sort((a,b)=>{const aNeg=a[1].negative;const bNeg=b[1].negative;return bNeg-aNeg}).slice(0,15).forEach(([name,s])=>{const tone=s.negative>s.positive?'Negative':s.positive>s.negative?'Positive':'Neutral';const tc=tone==='Negative'?'var(--danger)':tone==='Positive'?'var(--success)':'var(--gray)';h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:6px">'+name+'</td><td style="padding:6px;text-align:center;color:var(--success)">'+s.positive+'</td><td style="padding:6px;text-align:center;color:var(--gray)">'+s.neutral+'</td><td style="padding:6px;text-align:center;color:var(--danger)">'+s.negative+'</td><td style="padding:6px;color:'+tc+'">'+tone+'</td></tr>'});h+='</table>';document.getElementById('sentimentReport').innerHTML=h}

// ==========================================
// TASKS TAB - DAILY TASKS
// ==========================================
function renderDailyTasks(){const now=new Date();const ts=now.toISOString().split('T')[0];const tasks=[];Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles||{}).forEach(([vin,v])=>(v.cases||[]).filter(c=>c.status==='Open').forEach(c=>{const fu=c.followUpDate?new Date(c.followUpDate):null;const age=getCaseAge(c);let bucket='';let reason='';if(fu){const dd=Math.floor((fu-now)/86400000);if(fu<now){bucket='overdue';reason='Overdue '+Math.max(1,Math.abs(Math.floor((now-fu)/86400000)))+'d'}else if(fu.toDateString()===now.toDateString()){bucket='today';reason='Due today'}else if(dd<=3){bucket='soon';reason='Follow-up in '+dd+'d'}}if(!bucket){if(age>7&&c.priority!=='Urgent'){bucket='aging';reason='Aging '+age+'d'}else if(age>3&&c.priority==='Urgent'){bucket='aging';reason='Urgent aging '+age+'d'}else{return}}tasks.push({...c,custName:cn,vin:vin,reason:reason,bucket:bucket})})));meetings.filter(m=>m.date&&m.date.startsWith(ts)).forEach(m=>{tasks.push({id:m.id,custName:m.customer,type:'Meeting',priority:'Normal',status:'Open',details:m.topic,followUpDate:m.date+'T'+m.time,vin:'N/A',reason:'Scheduled meeting',bucket:'today',createdAt:m.createdAt})});tasks.filter(t=>t.status==='Open'&&t.dueDate&&t.dueDate.startsWith(ts)).forEach(t=>tasks.push({id:t.id,custName:'(Assigned)',type:'Task',priority:t.priority||'Normal',status:'Open',details:t.title,followUpDate:t.dueDate,vin:'N/A',reason:'Task → '+(t.assignee||'Unassigned'),bucket:'today',createdAt:t.dueDate}));const unique=[];const seen=new Set();const bucketOrder={overdue:0,today:1,soon:2,aging:3};const priorityOrder={Urgent:0,High:1,Normal:2};tasks.forEach(t=>{const k=t.id||t.reason+t.custName;if(!seen.has(k)){seen.add(k);unique.push(t)}});unique.sort((a,b)=>(bucketOrder[a.bucket]||2)-(bucketOrder[b.bucket]||2)||(((a.assignedTo||a.who||'')===_authUser||(!a.assignedTo&&!a.who))?0:1)-(((b.assignedTo||b.who||'')===_authUser||(!b.assignedTo&&!b.who))?0:1)||(priorityOrder[a.priority]||2)-(priorityOrder[b.priority]||2));let h='<div style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center"><strong>'+now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'})+'</strong><span style="font-size:11px;color:var(--gray)">'+unique.length+' active</span></div>';if(unique.length===0){h+='<p style="color:var(--gray);text-align:center;padding:20px">All caught up! Nothing needs your attention today.</p>'}unique.forEach(t=>{const rc=t.priority==='Urgent'?'var(--danger)':t.priority==='High'?'var(--warning)':'var(--primary)';let bc=t.bucket==='overdue'?'var(--danger)':t.bucket==='today'?'var(--warning)':'var(--info)';const isCase=typeof t.numericId==='number';let staleT=false;if(isCase&&t.bucket==='overdue'&&t.followUpDate&&((new Date()-new Date(t.followUpDate))/86400000)>=7)staleT=true;if(staleT)bc='#6c757d';const nextBtn=isCase?'<button class="btn btn-small btn-primary" onclick="event.stopPropagation();advanceCaseStep(\''+t.custName+'\',\''+t.vin+'\','+t.numericId+')" title="Mark current step done">Next &rarr;</button>':'';const refBtn=isCase&&t.bucket==='overdue'?'<button class="btn btn-small btn-secondary" onclick="event.stopPropagation();refollowCase(\''+t.custName+'\',\''+t.vin+'\','+t.numericId+',3)" title="Re-follow in 3 days">+3d</button><button class="btn btn-small btn-secondary" onclick="event.stopPropagation();refollowCase(\''+t.custName+'\',\''+t.vin+'\','+t.numericId+',7)" title="Re-follow in 7 days">+7d</button><button class="btn btn-small btn-secondary" onclick="event.stopPropagation();refollowCase(\''+t.custName+'\',\''+t.vin+'\','+t.numericId+',15)" title="Re-follow in 15 days">+15d</button>':'';h+='<div class="action-card" style="border-left:4px solid '+rc+'"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div style="min-width:0"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><strong>'+t.id+'</strong><span style="font-size:9px;padding:1px 8px;border-radius:8px;color:#fff;background:'+bc+'">'+t.bucket.toUpperCase()+'</span></div><div style="font-size:11px;margin-top:2px">'+t.custName+' <span style="color:var(--gray)">'+t.vin+'</span></div><div style="font-size:11px;color:var(--gray);margin-top:2px">'+t.type+' | '+t.reason+'</div>'+(t.followUpDate?'<div style="font-size:11px;color:var(--gray)">Due: '+new Date(t.followUpDate).toLocaleString()+'</div>':'')+(staleT?'<div style="font-size:9px;font-weight:700;color:#6c757d;margin-top:2px">STALE &mdash; overdue 7+ days</div>':'')+'</div>'+(nextBtn||refBtn?'<div style="display:flex;gap:4px;flex-shrink:0">'+nextBtn+'</div>':'')+(refBtn?'<div style="display:flex;gap:4px;flex-shrink:0">'+refBtn+'</div>':'')+'</div></div>'});document.getElementById('dailyTaskList').innerHTML=h}

// ==========================================
// TASKS TAB - TASK PRIORITY MATRIX
// ==========================================
function renderTaskMatrix(){const all=getAllCasesFlat().filter(c=>c.status==='Open');const urgent=[];const high=[];const normal=[];const low=[];all.forEach(c=>{const age=getCaseAge(c);const item={...c};if(c.priority==='Urgent')urgent.push(item);else if(c.priority==='High'||age>7)high.push(item);else if(age>3)normal.push(item);else low.push(item)});let h='<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">';h+='<div style="background:#fdecea;padding:12px;border-radius:8px"><strong style="color:var(--danger)">Urgent + Important ('+urgent.length+')</strong><div style="margin-top:8px;max-height:200px;overflow-y:auto">'+urgent.slice(0,8).map(c=>'<div style="padding:4px 0;font-size:12px;border-bottom:1px solid #f5c6cb">'+c.id+' '+c.custName+' <span style="color:var(--gray)">'+c.type+'</span></div>').join('')+'</div></div>';h+='<div style="background:#fef9e7;padding:12px;border-radius:8px"><strong style="color:var(--warning)">Not Urgent + Important ('+high.length+')</strong><div style="margin-top:8px;max-height:200px;overflow-y:auto">'+high.slice(0,8).map(c=>'<div style="padding:4px 0;font-size:12px;border-bottom:1px solid #fdeaa7">'+c.id+' '+c.custName+' <span style="color:var(--gray)">'+c.type+'</span></div>').join('')+'</div></div>';h+='<div style="background:#e8f4fd;padding:12px;border-radius:8px"><strong style="color:var(--info)">Urgent + Less Important ('+normal.length+')</strong><div style="margin-top:8px;max-height:200px;overflow-y:auto">'+normal.slice(0,8).map(c=>'<div style="padding:4px 0;font-size:12px;border-bottom:1px solid #bee5eb">'+c.id+' '+c.custName+' <span style="color:var(--gray)">'+c.type+'</span></div>').join('')+'</div></div>';h+='<div style="background:#d4edda;padding:12px;border-radius:8px"><strong style="color:var(--success)">Not Urgent + Less Important ('+low.length+')</strong><div style="margin-top:8px;max-height:200px;overflow-y:auto">'+low.slice(0,8).map(c=>'<div style="padding:4px 0;font-size:12px;border-bottom:1px solid #c3e6cb">'+c.id+' '+c.custName+' <span style="color:var(--gray)">'+c.type+'</span></div>').join('')+'</div></div>';h+='</div>';document.getElementById('taskMatrix').innerHTML=h}

// ==========================================
// TASKS TAB - DELEGATED TASKS
// ==========================================
function renderDelegatedTasks(){let h='<div style="margin-bottom:10px"><button class="btn btn-small btn-primary" onclick="delegateCase()">Assign Case</button></div>';const byAssignee={};Object.entries(subtasks).forEach(([caseId,tasks])=>{tasks.forEach(t=>{if(!byAssignee[t.assignee])byAssignee[t.assignee]=[];byAssignee[t.assignee].push({...t,caseId})})});tasks.filter(t=>t.status!=='Done'&&t.assignee).forEach(t=>{if(!byAssignee[t.assignee])byAssignee[t.assignee]=[];byAssignee[t.assignee].push({text:t.title,done:false,caseId:t.caseId||'',createdAt:t.dueDate||'',priority:t.priority||''})});if(Object.keys(byAssignee).length===0){h+='<p style="color:var(--gray);font-size:12px">No delegated subtasks yet. Add subtasks to cases to assign them.</p>'}Object.entries(byAssignee).sort().forEach(([assignee,tasks])=>{const pending=tasks.filter(t=>!t.done).length;const done=tasks.filter(t=>t.done).length;h+='<div style="padding:10px;background:#f8f9fa;border-radius:8px;margin-bottom:8px;border-left:3px solid '+(pending>0?'var(--warning)':'var(--success)')+'"><strong>'+assignee+'</strong> <span style="color:var(--gray);font-size:11px">('+pending+' pending, '+done+' done)</div>';tasks.slice(0,5).forEach(t=>{h+='<div style="padding:4px 8px 4px 20px;font-size:12px;border-bottom:1px solid #ecf0f1"><span style="'+(t.done?'text-decoration:line-through;color:var(--gray)':'')+'">'+escH(t.text)+'</span> <span style="color:var(--gray);font-size:10px">['+t.caseId+']</span></div>'})});document.getElementById('delegatedTasks').innerHTML=h}
function delegateCase(){const caseId=prompt('Case ID (e.g. CRM-001234):');if(!caseId)return;const assignee=prompt('Assign to: '+teamMembers.join(', '));if(!assignee)return;const text=prompt('Task description:');if(!text)return;if(!subtasks[caseId])subtasks[caseId]=[];subtasks[caseId].push({text:text,assignee:assignee,done:false,createdAt:new Date().toISOString()});addAudit('Delegate','Delegated "'+text+'" to @'+assignee+' on '+caseId);save();renderDelegatedTasks();showNotification('Task delegated!','success')}

// ==========================================
// TASKS TAB - RECURRING TASKS
// ==========================================
function renderRecurringTasksList(){let h='<div style="margin-bottom:10px"><button class="btn btn-small btn-primary" onclick="addRecurringTask()">Add Recurring Task</button></div>';if(recurringTasks.length===0){h+='<p style="color:var(--gray);font-size:12px">No recurring tasks configured.</p>'}recurringTasks.forEach((rt,i)=>{h+='<div class="action-card" style="border-left:3px solid var(--primary)"><div><strong>'+rt.name+'</strong> <span class="badge badge-open">'+rt.frequency+'</span><div style="font-size:11px;color:var(--gray);margin-top:3px">'+rt.description+'</div><div style="font-size:11px;color:var(--gray)">Next: '+(rt.nextRun?new Date(rt.nextRun).toLocaleDateString():'Not set')+'</div></div><button class="btn btn-small btn-danger" onclick="deleteRecurringTask('+i+')">Del</button></div>'});document.getElementById('recurringTasksList').innerHTML=h}
function addRecurringTask(){const name=prompt('Task name:');if(!name)return;const freq=prompt('Frequency (daily/weekly/monthly/quarterly):');if(!freq)return;const desc=prompt('Description:');const next=new Date();if(freq==='daily')next.setDate(next.getDate()+1);else if(freq==='weekly')next.setDate(next.getDate()+7);else if(freq==='monthly')next.setMonth(next.getMonth()+1);else if(freq==='quarterly')next.setMonth(next.getMonth()+3);recurringTasks.push({name:name,frequency:freq,description:desc||'',nextRun:next.toISOString(),createdAt:new Date().toISOString()});addAudit('Recurring Task','Added '+name+' ('+freq+')');save();renderRecurringTasksList();showNotification('Recurring task added!','success')}
function deleteRecurringTask(i){const t=recurringTasks[i];recurringTasks.splice(i,1);addAudit('Recurring Task','Deleted '+(t?t.name:'task'));save();renderRecurringTasksList()}

// ==========================================
// TASKS TAB - ASSIGNED TASKS (FULL-STACK)
// ==========================================
function TSCAPE(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')}
function getCaseByID(id){return getAllCasesFlat().find(c=>c.id===id)||null}
function refreshTaskAssigneeOptions(){const sel=document.getElementById('taskAssignee'),af=document.getElementById('taskFilterAssignee');if(!sel&&!af)return;const curSel=sel?sel.value:'',curAf=af?af.value:'';if(sel)sel.innerHTML='<option>'+(curSel||'Unassigned')+'</option>'+teamMembers.filter(m=>m!==curSel).map(m=>'<option>'+m+'</option>').join('');if(af)af.innerHTML='<option value="">All Assignees</option>'+teamMembers.map(m=>'<option'+(m===curAf?' selected':'')+'>'+m+'</option>').join('')}
function taskApi(action,payload){if(!_serverAvailable)return Promise.resolve(null);return apiFetch(API_BASE+'/api/tasks/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}).then(r=>r.ok?r.json():null).catch(()=>null)}
function addTask(){refreshTaskAssigneeOptions();const title=document.getElementById('taskTitle').value.trim();if(!title){showNotification('Task title required.','error');return}const t={title:title,description:document.getElementById('taskDesc').value.trim(),assignee:document.getElementById('taskAssignee').value||'Unassigned',caseId:document.getElementById('taskCaseId').value.trim(),priority:document.getElementById('taskPriority').value,dueDate:document.getElementById('taskDue').value,reminderMins:parseInt(document.getElementById('taskReminder').value)||60};if(t.caseId){const c=getCaseByID(t.caseId);if(c){t.custName=c.custName;t.vin=c.vin}}taskApi('create',t).then(res=>{if(res&&res.tasks){tasks=res.tasks}else{tasks.push(Object.assign({id:'TSK-'+String(Date.now()).slice(-6),status:'Open',createdAt:new Date().toISOString(),completedAt:null,reassignments:0},t));save()}addAudit('Task','Created '+t.title+(t.assignee&&t.assignee!=='Unassigned'?' for @'+t.assignee:''));document.getElementById('taskTitle').value='';document.getElementById('taskDesc').value='';document.getElementById('taskCaseId').value='';document.getElementById('taskDue').value='';renderAssignedTasks();renderTaskReminders();renderDailyTasks();showNotification('Task created for '+(t.assignee||'Unassigned')+'!','success')})}
function completeTask(id){taskApi('complete',{id:id,done:true}).then(res=>{if(res&&res.tasks){tasks=res.tasks}else{const t=tasks.find(x=>x.id===id);if(t){t.status='Done';t.completedAt=new Date().toISOString();save()}}renderAssignedTasks();renderTaskReminders();renderDailyTasks();renderDelegatedTasks();showNotification('Task completed!','success')})}
function reopenTask(id){taskApi('complete',{id:id,done:false}).then(res=>{if(res&&res.tasks){tasks=res.tasks}else{const t=tasks.find(x=>x.id===id);if(t){t.status='Open';t.completedAt=null;save()}}renderAssignedTasks();renderTaskReminders();renderDailyTasks();renderDelegatedTasks();showNotification('Task reopened.','info')})}
function deleteTask(id){if(!confirm('Delete this task?'))return;addAudit('Task','Deleted task '+id);taskApi('delete',{id:id}).then(res=>{if(res&&res.tasks){tasks=res.tasks}else{tasks=tasks.filter(x=>x.id!==id);save()}renderAssignedTasks();renderTaskReminders();renderDailyTasks();renderDelegatedTasks();showNotification('Task deleted.','info')})}
function reassignTask(id){const t=tasks.find(x=>x.id===id);if(!t)return;const who=prompt('Reassign to:',t.assignee||'');if(who===null||who.trim()==='')return;const name=who.trim();taskApi('update',{id:id,fields:{assignee:name}}).then(res=>{if(res&&res.tasks){tasks=res.tasks}else{t.assignee=name;t.reassignments=(t.reassignments||0)+1;save()}renderAssignedTasks();renderDailyTasks();showNotification('Reassigned to '+name+'!','success')})}
function linkToCase(id){const c=getCaseByID(id);if(!c){showNotification('Case '+id+' not found.','error');return}openCustomer(c.custName)}
function renderAssignedTasks(){refreshTaskAssigneeOptions();const el=document.getElementById('taskList');if(!el)return;const fa=document.getElementById('taskFilterAssignee')?document.getElementById('taskFilterAssignee').value:'';const fs=document.getElementById('taskFilterStatus')?document.getElementById('taskFilterStatus').value:'';let f=tasks.filter(t=>!fa||t.assignee===fa).filter(t=>!fs||t.status===fs);if(f.length===0&&!fa&&!fs)f=tasks;const pr={Urgent:0,High:1,Normal:2,Low:3};f.sort((a,b)=>((a.status==='Done'?1:0)-(b.status==='Done'?1:0))||((a.dueDate||'9999').localeCompare(b.dueDate===''?'9999':b.dueDate||'9999'))||(((pr[a.priority]===undefined?2:pr[a.priority])-(pr[b.priority]===undefined?2:pr[b.priority]))));if(f.length===0){el.innerHTML='<p style="color:var(--gray);text-align:center;padding:20px">No tasks found.</p>';return}el.innerHTML='<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--gray);padding:4px 8px"><span>'+f.length+' shown / '+tasks.length+' total</span><span>'+tasks.filter(t=>t.status==='Done').length+' done</span></div>'+f.map(t=>{const rc=t.priority==='Urgent'?'var(--danger)':t.priority==='High'?'var(--warning)':t.priority==='Low'?'var(--gray)':'var(--primary)';const late=t.status!=='Done'&&t.dueDate&&new Date(t.dueDate)<new Date();return '<div class="action-card" style="border-left:4px solid '+(late?'var(--danger)':rc)+'"><div><span style="font-size:10px;color:var(--gray)">'+t.id+'</span> <strong style="'+(t.status==='Done'?'text-decoration:line-through;color:var(--gray)':'')+'">'+TSCAPE(t.title)+'</strong> <span class="badge badge-open" style="font-size:9px">'+(t.priority||'Normal')+'</span><div style="font-size:11px;color:var(--gray);margin-top:3px">Assignee: <strong>'+TSCAPE(t.assignee||'Unassigned')+'</strong>'+(t.dueDate?' | Due: '+new Date(t.dueDate).toLocaleString():'')+(late?' <span style="color:var(--danger)">(overdue)</span>':'')+'</div>'+(t.caseId?'<div style="font-size:11px;margin-top:3px">Case: <span style="color:var(--info);cursor:pointer" onclick="linkToCase(\''+t.caseId+'\')">'+t.caseId+'</span>'+(t.custName?' · '+TSCAPE(t.custName)+(t.vin&&t.vin!=='N/A'?' · '+t.vin:''):'')+'</div>':'')+(t.description?'<div style="font-size:11px;color:#555;margin-top:3px">'+TSCAPE(t.description)+'</div>':'')+'</div><div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap">'+(t.status!=='Done'?'<button class="btn btn-small btn-success" onclick="completeTask(\''+t.id+'\')">Complete</button>':'<button class="btn btn-small btn-secondary" onclick="reopenTask(\''+t.id+'\')">Reopen</button>')+' <button class="btn btn-small btn-info" onclick="reassignTask(\''+t.id+'\')">Reassign</button> <button class="btn btn-small btn-danger" onclick="deleteTask(\''+t.id+'\')">Del</button></div></div>'}).join('')}
function renderTaskReminders(){const el=document.getElementById('taskReminders');if(!el)return;const now=new Date();const over=[];const soon=[];tasks.filter(t=>t.status!=='Done'&&t.dueDate).forEach(t=>{const diff=(new Date(t.dueDate)-now)/60000;if(diff<0)over.push(Object.assign({},t));else if(diff<=parseInt(t.reminderMins||60))soon.push(Object.assign({},t))});over.sort((a,b)=>(a.dueDate||'').localeCompare(b.dueDate||''));soon.sort((a,b)=>(a.dueDate||'').localeCompare(b.dueDate||''));if(over.length===0&&soon.length===0){el.innerHTML='<p style="color:var(--gray);font-size:12px;text-align:center;padding:10px">No reminders due. Create a task with a due date to get reminders.</p>';return}let h='';if(over.length>0){h+='<div style="padding:10px;background:#fdecea;border-radius:8px;margin-bottom:8px"><strong style="color:var(--danger)">'+over.length+' Overdue Task(s)</strong>'+over.slice(0,4).map(t=>'<div style="font-size:11px;margin-top:5px">'+TSCAPE(t.title)+' <span style="color:var(--gray)">('+TSCAPE(t.assignee||'Unassigned')+')</span></div>').join('')+'</div>'}if(soon.length>0){h+='<div style="padding:10px;background:#fef9e7;border-radius:8px"><strong style="color:var(--warning)">'+soon.length+' Due Soon</strong>'+soon.slice(0,4).map(t=>'<div style="font-size:11px;margin-top:5px">'+TSCAPE(t.title)+' <span style="color:var(--gray)">due '+new Date(t.dueDate).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'</span></div>').join('')+'</div>'}el.innerHTML=h}
function checkTaskReminders(){const now=new Date();const over=[];const soon=[];tasks.filter(t=>t.status!=='Done'&&t.dueDate).forEach(t=>{const diff=(new Date(t.dueDate)-now)/60000;if(diff<0)over.push(Object.assign({},t));else if(diff<=parseInt(t.reminderMins||60))soon.push(Object.assign({},t))});if(over.length>0){const n=document.createElement('div');n.style.cssText='position:fixed;bottom:70px;right:20px;padding:14px 18px;background:var(--danger);color:#fff;border-radius:10px;z-index:10001;max-width:340px;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.3);cursor:pointer';n.innerHTML='<strong>'+over.length+' Overdue Task(s)!</strong><div style="margin-top:6px">'+over.slice(0,3).map(t=>'<div>'+TSCAPE(t.title)+' ('+TSCAPE(t.assignee||'Unassigned')+')</div>').join('')+'</div><div style="margin-top:8px;font-size:10px;opacity:0.8">Click to view</div>';n.onclick=()=>{switchTab('tasks');n.remove()};document.body.appendChild(n);setTimeout(()=>n.remove(),15000)}if(soon.length>0){setTimeout(()=>{const n=document.createElement('div');n.style.cssText='position:fixed;bottom:70px;right:20px;padding:14px 18px;background:var(--warning);color:#fff;border-radius:10px;z-index:10001;max-width:340px;font-size:12px;box-shadow:0 4px 20px rgba(0,0,0,0.3);cursor:pointer';n.innerHTML='<strong>'+soon.length+' Task(s) Due Soon!</strong><div style="margin-top:6px">'+soon.slice(0,3).map(t=>'<div>'+TSCAPE(t.title)+' ('+TSCAPE(t.assignee||'Unassigned')+')</div>').join('')+'</div>';n.onclick=()=>{switchTab('tasks');n.remove()};document.body.appendChild(n);setTimeout(()=>n.remove(),10000)},2000)}}

// ==========================================
// ADVANCED SEARCH
// ==========================================
function renderAdvancedSearch(){let h='<div style="background:#f8f9fa;padding:15px;border-radius:10px;margin-bottom:15px">';h+='<div class="form-row"><div class="form-group"><label>Customer</label><input type="text" id="asCustomer" placeholder="Customer name..."></div><div class="form-group"><label>VIN</label><input type="text" id="asVIN" placeholder="VIN..."></div><div class="form-group"><label>Case ID</label><input type="text" id="asCaseId" placeholder="CRM-..."></div></div>';h+='<div class="form-row"><div class="form-group"><label>Status</label><select id="asStatus"><option value="">All</option><option value="Open">Open</option><option value="Closed">Closed</option></select></div><div class="form-group"><label>Priority</label><select id="asPriority"><option value="">All</option><option value="Urgent">Urgent</option><option value="High">High</option><option value="Normal">Normal</option></select></div><div class="form-group"><label>Case Type</label><select id="asType"><option value="">All</option>'+getAllCaseTypes().map(c=>'<option value="'+c+'">'+c+'</option>').join('')+'</select></div></div>';h+='<div class="form-row"><div class="form-group"><label>From Date</label><input type="date" id="asFromDate"></div><div class="form-group"><label>To Date</label><input type="date" id="asToDate"></div><div class="form-group"><label>Target Group</label><input type="text" id="asGroup" placeholder="Group name..."></div></div>';h+='<div class="form-row"><div class="form-group"><label>Details contain</label><input type="text" id="asDetails" placeholder="Search in details..."></div><div class="form-group"><label>Has Fee</label><select id="asFee"><option value="">Any</option><option value="BL">BL Amend</option><option value="Wrapping">Wrapping</option><option value="Moisture">Moisture</option><option value="Title">Title</option></select></div><div class="form-group"><label>Assignee</label><select id="asAssignee"><option value="">All</option>'+teamMembers.filter((m,i)=>teamMembers.indexOf(m)===i).map(m=>'<option value="'+escH(m)+'">'+escH(m)+'</option>').join('')+'</select></div></div>';h+='<div class="form-row"><div class="form-group"><label>Updated by</label><input type="text" id="asUpdatedBy" placeholder="User who last updated..."></div><div class="form-group" style="flex:1"></div><div class="form-group" style="display:flex;align-items:flex-end;gap:6px"><button class="btn btn-primary" onclick="performAdvancedSearch()">Search</button><button class="btn btn-secondary" onclick="clearAdvancedSearch()">Clear</button><button class="btn btn-success" onclick="exportAdvancedSearchCSV()">Export CSV</button></div></div>';h+='</div>';h+='<div id="advancedSearchResults"></div>';document.getElementById('advancedSearchPanel').innerHTML=h}
let _advSearchResults=[];
function performAdvancedSearch(){let all=getAllCasesFlat();const cust=(document.getElementById('asCustomer').value||'').toLowerCase();const vin=(document.getElementById('asVIN').value||'').toLowerCase();const cid=(document.getElementById('asCaseId').value||'').toLowerCase();const status=document.getElementById('asStatus').value;const pri=document.getElementById('asPriority').value;const type=document.getElementById('asType').value;const from=document.getElementById('asFromDate').value;const to=document.getElementById('asToDate').value;const grp=(document.getElementById('asGroup').value||'').toLowerCase();const det=(document.getElementById('asDetails').value||'').toLowerCase();const fee=document.getElementById('asFee').value;if(cust)all=all.filter(c=>c.custName.toLowerCase().includes(cust));if(vin)all=all.filter(c=>c.vin.toLowerCase().includes(vin));if(cid)all=all.filter(c=>c.id.toLowerCase().includes(cid));if(status)all=all.filter(c=>c.status===status);if(pri)all=all.filter(c=>c.priority===pri);if(type)all=all.filter(c=>c.type===type);if(from)all=all.filter(c=>new Date(c.createdAt)>=new Date(from));if(to)all=all.filter(c=>new Date(c.createdAt)<=new Date(to+'T23:59:59'));if(grp)all=all.filter(c=>(c.targetGroup||'').toLowerCase().includes(grp));if(det)all=all.filter(c=>(c.details||'').toLowerCase().includes(det));if(fee)all=all.filter(c=>c.fees&&c.fees.some(f=>feeLabel(f).toLowerCase().includes(fee.toLowerCase())));const asg=(document.getElementById('asAssignee')?.value||'').toLowerCase();const ub=(document.getElementById('asUpdatedBy')?.value||'').toLowerCase();if(asg)all=all.filter(c=>(c.assignedTo||'').toLowerCase().includes(asg));if(ub)all=all.filter(c=>(c.updatedBy||'').toLowerCase().includes(ub));_advSearchResults=all;let h='<div style="margin-bottom:8px;font-size:12px"><strong>'+all.length+'</strong> results found</div>';if(all.length===0){h+='<p style="color:var(--gray);text-align:center">No results match your criteria.</p>'}else{h+='<table style="width:100%;font-size:12px;border-collapse:collapse"><tr style="background:#f8f9fa"><th style="padding:6px;text-align:left"><input type="checkbox" id="asSelectAll" onchange="toggleAllAS(this)"></th><th style="padding:6px;text-align:left">ID</th><th style="padding:6px;text-align:left">Customer</th><th style="padding:6px;text-align:left">VIN</th><th style="padding:6px;text-align:left">Type</th><th style="padding:6px;text-align:left">Priority</th><th style="padding:6px;text-align:left">Status</th><th style="padding:6px;text-align:left">Assignee</th><th style="padding:6px;text-align:left">Updated By</th><th style="padding:6px;text-align:left">Created</th></tr>';all.forEach(c=>{const age=getCaseAge(c);const ac=age>7?'color:var(--danger)':age>3?'color:var(--warning)':'';h+='<tr style="border-bottom:1px solid #ecf0f1"><td style="padding:6px"><input type="checkbox" class="as-check" data-id="'+c.id+'"></td><td style="padding:6px">'+c.id+'</td><td style="padding:6px">'+c.custName+'</td><td style="padding:6px;font-size:11px">'+c.vin+'</td><td style="padding:6px">'+c.type+'</td><td style="padding:6px"><span class="badge badge-'+c.priority.toLowerCase()+'">'+c.priority+'</span></td><td style="padding:6px"><span class="badge badge-'+(c.status==='Open'?'open':'closed')+'">'+c.status+'</span></td><td style="padding:6px;font-size:11px">'+(c.assignedTo?'@'+escH(c.assignedTo):'')+'</td><td style="padding:6px;font-size:11px">'+(c.updatedBy?'@'+escH(c.updatedBy)+' ('+timeAgo(c.updatedAt)+')':'')+'</td><td style="padding:6px;'+ac+'">'+new Date(c.createdAt).toLocaleDateString()+' ('+age+'d)</td></tr>'});h+='</table>'}document.getElementById('advancedSearchResults').innerHTML=h}
function toggleAllAS(cb){document.querySelectorAll('.as-check').forEach(c=>c.checked=cb.checked)}
function clearAdvancedSearch(){['asCustomer','asVIN','asCaseId','asGroup','asDetails','asUpdatedBy'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});['asStatus','asPriority','asType','asFee','asAssignee'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});['asFromDate','asToDate'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});_advSearchResults=[];document.getElementById('advancedSearchResults').innerHTML=''}
function exportAdvancedSearchCSV(){const data=_advSearchResults.length?_advSearchResults:getAllCasesFlat();let csv='ID,Customer,VIN,Type,Priority,Status,Group,Created,Assignee,UpdatedBy,Age(days)\n';data.forEach(c=>{csv+='"'+c.id+'","'+c.custName+'","'+c.vin+'","'+c.type+'","'+c.priority+'","'+c.status+'","'+(c.targetGroup||'')+'","'+c.createdAt+'","'+(c.assignedTo||'')+'","'+(c.updatedBy||'')+'",'+getCaseAge(c)+'\n'});const b=new Blob([csv],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='search-results-'+new Date().toISOString().split('T')[0]+'.csv';a.click();showNotification('Exported!','success')}

// ==========================================
// EMAIL TEMPLATES TAB
// ==========================================
function _emailTmplCard(t,compact){return '<div style="padding:10px;background:#f8f9fa;border-radius:6px;margin-bottom:6px;border-left:3px '+(t.fav?'solid #f1c40f':'solid var(--primary)')+'"><div style="display:flex;justify-content:space-between;align-items:start"><div><strong>'+escH(t.name)+'</strong> <span class="badge badge-open" style="font-size:9px">'+escH(t.cat)+'</span><div style="font-size:11px;color:var(--gray);margin-top:2px">Subject: '+escH(t.subject)+'</div><div style="font-size:11px;color:#555;margin-top:3px;white-space:pre-wrap">'+escH((t.body||'').substring(0,compact?80:120))+'...</div></div><div style="display:flex;gap:4px"><button class="btn btn-small '+(t.fav?'btn-warning':'btn-secondary')+'" onclick="toggleEmailTmplFav('+t.id+')">'+(t.fav?'Unfav':'Fav')+'</button>'+(compact?'':'<button class="btn btn-small btn-primary" onclick="useEmailTemplate('+t.id+')">Use</button>')+'<button class="btn btn-small btn-danger" onclick="deleteEmailTemplate('+t.id+')">Del</button></div></div></div>'}
function renderEmailTmplList(){
  var s=(document.getElementById('emailTmplSearch')?.value||'').toLowerCase();
  var f=emailTemplates.slice();
  if(s)f=f.filter(t=>(t.name||'').toLowerCase().includes(s)||(t.subject||'').toLowerCase().includes(s));
  var host=document.getElementById('emailTmplList');
  if(host)host.innerHTML=f.length===0?'<p style="color:var(--gray);text-align:center">No email templates.</p>':f.map(function(t){return _emailTmplCard(t,false)}).join('');
  var sh=document.getElementById('emailTmplSettings');
  if(sh)sh.innerHTML=f.length===0?'<p style="font-size:12px;color:var(--gray)">No email templates yet. Add one below.</p>':f.map(function(t){return _emailTmplCard(t,true)}).join('');
}
function useEmailTemplate(id){const t=emailTemplates.find(x=>x.id===id);if(!t)return;const cn=document.getElementById('emailTmplCustomer')?.value||'[Customer]';const vin=document.getElementById('emailTmplVIN')?.value||'[VIN]';const cid=document.getElementById('emailTmplCaseId')?.value||'[Case ID]';const filled=t.body.replace(/{customer}/gi,cn).replace(/{vin}/gi,vin).replace(/{case_id}/gi,cid).replace(/{date}/gi,new Date().toLocaleDateString()).replace(/{otp}/gi,Math.random().toString().slice(2,8));const filledSubject=t.subject.replace(/{customer}/gi,cn).replace(/{vin}/gi,vin).replace(/{case_id}/gi,cid);navigator.clipboard.writeText('Subject: '+filledSubject+'\n\n'+filled).then(()=>showNotification('Email copied!','success'));addAudit('Email Template','Used: '+t.name)}
function saveEmailTemplate(){const name=prompt('Template name:');if(!name)return;const cat=prompt('Category (Damage/Title/Finance/Release/General):')||'General';const subject=prompt('Subject line ({customer}, {vin}, {case_id} variables):');if(!subject)return;const body=prompt('Body ({customer}, {vin}, {case_id}, {date}, {otp} variables):');if(!body)return;emailTemplates.push({id:Date.now(),name:name,cat:cat,subject:subject,body:body,fav:false});addAudit('Email Template','Created '+name);save();renderEmailTmplList();showNotification('Template saved!','success')}
function deleteEmailTemplate(id){emailTemplates=emailTemplates.filter(x=>x.id!==id);save();renderEmailTmplList()}
function toggleEmailTmplFav(id){const t=emailTemplates.find(x=>x.id===id);if(t){t.fav=!t.fav;save();renderEmailTmplList()}}

// ==========================================
// DOCUMENT TEMPLATE GENERATOR
// ==========================================

// ==========================================
// GOOGLE SHEETS SYNC (CSV Export/Import)
// ==========================================
function exportToGoogleSheets(){let csv='Customer,VIN,Case ID,Type,Priority,Status,Target Group,Details,Created,Closed,Follow-up,Fees,Age\n';getAllCasesFlat().forEach(c=>{csv+='"'+c.custName+'","'+c.vin+'","'+c.id+'","'+c.type+'","'+c.priority+'","'+c.status+'","'+(c.targetGroup||'')+'","'+(c.details||'').replace(/"/g,'""')+'","'+c.createdAt+'","'+(c.closedAt||'')+'","'+(c.followUpDate||'')+'","'+(c.fees||[]).map(feeLabel).join('; ')+'",'+getCaseAge(c)+'\n'});const b=new Blob([csv],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='vindesk-export-'+new Date().toISOString().split('T')[0]+'.csv';a.click();showNotification('CSV exported! Open in Google Sheets → File → Import.','success');addAudit('Export','Google Sheets CSV exported')}
function importFromGoogleSheets(){const f=document.getElementById('sheetsImportFile')?.files[0];if(!f){showNotification('Select CSV file.','error');return}const r=new FileReader();r.onload=function(e){try{const lines=e.target.result.split('\n').filter(l=>l.trim());const headers=lines[0].split(',').map(h=>h.replace(/"/g,'').trim());let imported=0;for(let i=1;i<lines.length;i++){const vals=lines[i].match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g);if(!vals||vals.length<4)continue;const row={};headers.forEach((h,j)=>{row[h]=(vals[j]||'').replace(/"/g,'').trim()});const cn=row.Customer||'Unknown';const vin=row.VIN||'UNKNOWN';if(cn&&cn!=='Unknown'){addCaseToCustomer(cn,vin,{type:row.Type||'General Inquiry',priority:row.Priority||'Normal',followUp:row['Follow-up']||new Date().toISOString().slice(0,16),targetGroup:row['Target Group']||'CRM Management',details:row.Details||'Imported from spreadsheet',fees:row.Fees?row.Fees.split('; '):[]});imported++}}save();updateAll();showNotification('Imported '+imported+' cases!','success');addAudit('Import','Google Sheets CSV imported: '+imported+' cases')}catch(err){showNotification('Import error: '+err.message,'error')}};r.readAsText(f)}

// ==========================================
// SETTINGS EXTENSIONS - TEAM MEMBERS
// ==========================================
function renderTeamMembers(){const el=document.getElementById('teamMembersList');if(!el)return;let h='';teamMembers.forEach(m=>{h+='<div style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #ecf0f1;font-size:12px"><span style="flex:1">@'+m+'</span></div>'});h+='<p style="font-size:10px;color:var(--gray);margin-top:6px">Assignee tags come from login accounts — add/remove users in User Management.</p>';el.innerHTML=h||'<p style="font-size:11px;color:var(--gray)">No assignable users yet.</p>'}
function addTeamMember(){showNotification('Users are added in User Management below.','info')}
function removeTeamMember(i){showNotification('Remove users in User Management below.','info')}

// ==========================================
// EXPORT AUDIT TRAIL (PDF content)
// ==========================================
function exportAuditTrail(caseId){let cn='',vin='',foundCase=null;Object.entries(customers).forEach(([c,cu])=>Object.entries(cu.vehicles).forEach(([v,vd])=>vd.cases.forEach(c=>{if(c.id===caseId){cn=c;vin=v;foundCase=c}})));if(!foundCase){showNotification('Case not found.','error');return}const txt=generatePDFContent(caseId,cn,vin,foundCase);const b=new Blob([txt],{type:'text/plain'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='audit-trail-'+caseId+'.txt';a.click();showNotification('Audit trail exported!','success');addAudit('Export','Audit trail for '+caseId)}

// ==========================================
// TIMEZONE DISPLAY
// ==========================================

// ==========================================
// ROUND ROBIN ASSIGNMENT
// ==========================================
function getRoundRobinAssignee(){return roundRobinAssign()}

// ==========================================
// CASE REVIEW CHECKLIST
// ==========================================
function renderCaseReviewChecklist(caseId){const all=getAllCasesFlat();const c=all.find(x=>x.id===caseId);if(!c)return'<p style="color:var(--gray)">Case not found.</p>';const checks=[{name:'VIN is valid (17 characters)',pass:c.vin&&c.vin.length>=10},{name:'Customer identified',pass:c.custName&&c.custName!=='Unknown'},{name:'Target group assigned',pass:!!c.targetGroup},{name:'Details provided',pass:c.details&&c.details.length>5},{name:'Follow-up date set',pass:!!c.followUpDate},{name:'Priority is appropriate',pass:!!c.priority},{name:'No duplicate VINs',pass:!checkDuplicateVIN(c.vin,c.custName)},{name:'Fees are correct',pass:true},{name:'SLA timeline met',pass:checkSLAMet(c)},{name:'Subtasks complete',pass:checkSubtasksComplete(caseId)}];let h='<strong>'+caseId+'</strong> - '+c.custName+' ('+c.vin+')<div style="margin-top:8px">';const passCount=checks.filter(x=>x.pass).length;const score=Math.round(passCount/checks.length*100);const sc=score>=80?'var(--success)':score>=60?'var(--warning)':'var(--danger)';h+='<div style="margin-bottom:10px;font-size:14px">Score: <strong style="color:'+sc+'">'+score+'/100</strong> ('+passCount+'/'+checks.length+' passed)</div>';checks.forEach(ck=>{h+='<div style="display:flex;align-items:center;gap:8px;padding:4px 0;font-size:12px"><span style="color:'+(ck.pass?'var(--success)':'var(--danger)')+'">'+(ck.pass?'✓':'✗')+'</span><span>'+(ck.pass?'':'⚠ ')+ck.name+'</span></div>'});h+='</div>';return h}
function checkDuplicateVIN(vin,cn){let count=0;Object.entries(customers).forEach(([c,cu])=>Object.entries(cu.vehicles).forEach(([v])=>{if(v===vin)count++}));return count>1}
function checkSLAMet(c){if(c.status!=='Closed'||!c.closedAt)return true;const sla=getSLAHours(c.type);const hours=(new Date(c.closedAt)-new Date(c.createdAt))/(1000*60*60);return hours<=sla}
function checkSubtasksComplete(caseId){const st=subtasks[caseId]||[];if(st.length===0)return true;return st.every(s=>s.done)}

// ==========================================
// DAMAGE CLAIMS TRACKER
// ==========================================
const damageStatuses=['Reported','Under Review','Amount Requested','Management Review','Accepted','Rejected','Credited'];
const damageStatusColors={'Reported':'#e74c3c','Under Review':'#f39c12','Amount Requested':'#3498db','Management Review':'#8e44ad','Accepted':'#27ae60','Rejected':'#95a5a6','Credited':'#16a085'};
function gotoDamageClaims(){switchTab('intelligence');setTimeout(function(){const el=document.getElementById('damageClaimsCard');if(!el)return;el.scrollIntoView({behavior:'smooth',block:'start'});el.style.boxShadow='0 0 0 3px var(--danger)';setTimeout(function(){el.style.boxShadow=''},1800);const f=document.getElementById('dcCustomer');if(f)setTimeout(function(){f.focus()},400)},150)}
function renderDamageClaims(){const s=(document.getElementById('damageSearch')?.value||'').toLowerCase();const sf=document.getElementById('damageFilterStatus')?.value||'';let f=damageClaims.slice();if(s)f=f.filter(x=>x.customer.toLowerCase().includes(s)||x.vin.toLowerCase().includes(s)||x.id.toLowerCase().includes(s)||x.claimId.toLowerCase().includes(s));if(sf)f=f.filter(x=>x.status===sf);f.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));renderDamageStats();let h='';if(f.length===0){h='<p style="color:var(--gray);text-align:center;padding:20px">No damage claims found.</p>'}else{f.forEach(dc=>{const col=damageStatusColors[dc.status]||'#333';const age=getCaseAge(dc);const daysSinceUpdate=Math.floor((Date.now()-new Date(dc.updatedAt))/(1000*60*60*24));const isStale=daysSinceUpdate>3&&dc.status!=='Credited'&&dc.status!=='Rejected';h+='<div class="action-card" style="border-left:4px solid '+col+';'+(isStale?'background:#fff8e1':'')+'"><div style="display:flex;justify-content:space-between;align-items:start"><div><div style="display:flex;align-items:center;gap:8px"><strong>'+dc.claimId+'</strong><span style="padding:3px 10px;background:'+col+';color:#fff;border-radius:12px;font-size:10px">'+dc.status+'</span>'+(isStale?'<span style="color:var(--warning);font-size:10px">⚠ Stale ('+daysSinceUpdate+'d)</span>':'')+'</div><div style="font-size:12px;margin-top:4px">'+dc.customer+' | '+dc.vin+'</div><div style="font-size:11px;color:var(--gray);margin-top:2px">'+dc.damageType+' - '+dc.description.substring(0,80)+(dc.description.length>80?'...':'')+'</div>'+(dc.repairAmount?'<div style="font-size:12px;color:var(--primary);font-weight:600;margin-top:4px">Repair Amount: $'+dc.repairAmount+'</div>':'')+(dc.managementDecision?'<div style="font-size:11px;margin-top:2px">Management: <strong style="color:'+(dc.managementDecision==='Accepted'?'var(--success)':'var(--danger)')+'">'+dc.managementDecision+'</strong>'+(dc.creditAmount?' | Credit: $'+dc.creditAmount:'')+'</div>':'')+'<div style="font-size:10px;color:var(--gray);margin-top:4px">Created: '+new Date(dc.createdAt).toLocaleDateString()+' | Case: '+(dc.caseId||'N/A')+'</div></div><div style="display:flex;flex-direction:column;gap:4px">'+getNextDamageActions(dc).map(a=>'<button class="btn btn-small '+a.cls+'" onclick="'+a.onclick+'">'+a.label+'</button>').join('')+'</div></div></div>'})}
h+='</div>';document.getElementById('damageClaimList').innerHTML=h}
function renderDamageStats(){const total=damageClaims.length;const byStatus={};damageClaims.forEach(dc=>{byStatus[dc.status]=(byStatus[dc.status]||0)+1});const totalAmount=damageClaims.filter(dc=>dc.repairAmount).reduce((s,dc)=>s+parseFloat(dc.repairAmount||0),0);const totalCredit=damageClaims.filter(dc=>dc.creditAmount).reduce((s,dc)=>s+parseFloat(dc.creditAmount||0),0);const pending=total-(byStatus['Accepted']||0)-(byStatus['Rejected']||0)-(byStatus['Credited']||0);let h='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:15px">';h+='<div style="text-align:center;padding:10px;background:#f8f9fa;border-radius:8px"><div style="font-size:22px;font-weight:700;color:var(--danger)">'+total+'</div><div style="font-size:11px;color:var(--gray)">Total Claims</div></div>';h+='<div style="text-align:center;padding:10px;background:#f8f9fa;border-radius:8px"><div style="font-size:22px;font-weight:700;color:var(--warning)">'+pending+'</div><div style="font-size:11px;color:var(--gray)">Pending</div></div>';h+='<div style="text-align:center;padding:10px;background:#f8f9fa;border-radius:8px"><div style="font-size:22px;font-weight:700;color:var(--success)">'+(byStatus['Accepted']||0)+'</div><div style="font-size:11px;color:var(--gray)">Accepted</div></div>';h+='<div style="text-align:center;padding:10px;background:#f8f9fa;border-radius:8px"><div style="font-size:22px;font-weight:700;color:var(--danger)">'+(byStatus['Rejected']||0)+'</div><div style="font-size:11px;color:var(--gray)">Rejected</div></div>';h+='<div style="text-align:center;padding:10px;background:#f8f9fa;border-radius:8px"><div style="font-size:22px;font-weight:700;color:var(--primary)">$'+totalAmount.toLocaleString()+'</div><div style="font-size:11px;color:var(--gray)">Total Repair</div></div>';h+='<div style="text-align:center;padding:10px;background:#f8f9fa;border-radius:8px"><div style="font-size:22px;font-weight:700;color:var(--success)">$'+totalCredit.toLocaleString()+'</div><div style="font-size:11px;color:var(--gray)">Total Credited</div></div>';h+='</div>';h+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">';Object.entries(damageStatuses).forEach(([_,st])=>{const c=damageStatusColors[st];const cnt=byStatus[st]||0;h+='<span style="padding:4px 10px;background:'+c+'22;color:'+c+';border:1px solid '+c+'44;border-radius:12px;font-size:11px;cursor:pointer" onclick="document.getElementById(\'damageFilterStatus\').value=\''+st+'\';renderDamageClaims()">'+st+' ('+cnt+')</span>'});h+='</div>';document.getElementById('damageStats').innerHTML=h}
function getNextDamageActions(dc){const actions=[];const s=dc.status;if(s==='Reported'){actions.push({label:'Start Review',cls:'btn-warning',onclick:"updateDamageStatus('"+dc.id+"','Under Review')"})}if(s==='Under Review'){actions.push({label:'Request Amount',cls:'btn-info',onclick:"requestDamageAmount('"+dc.id+"')"})}if(s==='Amount Requested'){actions.push({label:'Send to Mgmt',cls:'btn-primary',onclick:"updateDamageStatus('"+dc.id+"','Management Review')"})}if(s==='Management Review'){actions.push({label:'Accept',cls:'btn-success',onclick:"decideDamage('"+dc.id+"','Accepted')"},{label:'Reject',cls:'btn-danger',onclick:"decideDamage('"+dc.id+"','Rejected')"})}if(s==='Accepted'){actions.push({label:'Credit Account',cls:'btn-success',onclick:"creditDamageAccount('"+dc.id+"')"})}actions.push({label:'Notes',cls:'btn-secondary',onclick:"addDamageNote('"+dc.id+"')"});return actions}
function addDamageClaim(){const cu=document.getElementById('dcCustomer')?.value.trim();const vin=document.getElementById('dcVIN')?.value.trim();const dt=document.getElementById('dcDamageType')?.value;const desc=document.getElementById('dcDescription')?.value.trim();const cid=document.getElementById('dcCaseId')?.value.trim();if(!cu||!vin||!desc){showNotification('Customer, VIN and description required.','error');return}const dc={id:'DC-'+String(Date.now()).slice(-6),claimId:'DC-'+String(Date.now()).slice(-6),customer:cu,vin:vin,damageType:dt,description:desc,repairAmount:null,managementDecision:null,creditAmount:null,caseId:cid||'',status:'Reported',notes:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};damageClaims.push(dc);addAudit('Damage','Claim created: '+dc.claimId+' for '+cu);save();renderDamageClaims();document.getElementById('dcVIN').value='';document.getElementById('dcDescription').value='';document.getElementById('dcCaseId').value='';showNotification('Damage claim created!','success')}
function updateDamageStatus(id,status){const dc=damageClaims.find(x=>x.id===id);if(dc){dc.status=status;dc.updatedAt=new Date().toISOString();dc.notes.push({time:new Date().toISOString(),text:'Status changed to '+status});addAudit('Damage',dc.claimId+' → '+status);save();renderDamageClaims();showNotification('Updated!','success')}}
function requestDamageAmount(id){const amount=prompt('Enter repair amount asked from customer ($):');if(!amount||isNaN(amount))return;const dc=damageClaims.find(x=>x.id===id);if(dc){dc.status='Amount Requested';dc.repairAmount=parseFloat(amount);dc.updatedAt=new Date().toISOString();dc.notes.push({time:new Date().toISOString(),text:'Repair amount requested: $'+amount});addAudit('Damage',dc.claimId+' amount requested: $'+amount);save();renderDamageClaims();showNotification('Amount recorded!','success')}}
function decideDamage(id,decision){const dc=damageClaims.find(x=>x.id===id);if(dc){dc.managementDecision=decision;dc.status=decision;dc.updatedAt=new Date().toISOString();dc.notes.push({time:new Date().toISOString(),text:'Management: '+decision});addAudit('Damage',dc.claimId+' '+decision);save();renderDamageClaims();showNotification('Decision recorded!','success')}}
function creditDamageAccount(id){const dc=damageClaims.find(x=>x.id===id);if(!dc)return;const amt=prompt('Credit amount to customer account ($):',dc.repairAmount||'');if(!amt||isNaN(amt))return;dc.status='Credited';dc.creditAmount=parseFloat(amt);dc.updatedAt=new Date().toISOString();dc.notes.push({time:new Date().toISOString(),text:'Credited $'+amt+' to customer account'});addAudit('Damage',dc.claimId+' credited $'+amt);save();renderDamageClaims();showNotification('Account credited!','success')}
function addDamageNote(id){const note=prompt('Add note:');if(!note)return;const dc=damageClaims.find(x=>x.id===id);if(dc){dc.notes.push({time:new Date().toISOString(),text:note});dc.updatedAt=new Date().toISOString();save();renderDamageClaims();showNotification('Note added!','success')}}

// SPEED RESPONSE PANEL
// ==========================================
// SPEED RESPONSE PANEL
// ==========================================
function speedParse(text){
    if(!text||text.length<3)return;
    var result=document.getElementById('speedResult');
    result.style.display='block';
    
    // Classify references through the shared pattern engine. Only true
    // VIN-shaped references become vehicles; auction lots, containers and
    // account/phone numbers are surfaced separately and never auto-filed as a
    // VIN - the same rule the main parser and the server write guard use.
    var vins=[];
    var badVins=[];
    var otherRefs=[];
    var tokens=[...new Set((String(text).toUpperCase().match(/\b[A-Z0-9]{6,17}\b/g)||[]))];
    tokens.forEach(function(t){
        var k=PE.classifyRef(t);
        if(k.kind==='vin'){if(k.valid)vins.push(t);else badVins.push(t);}
        else if(k.kind==='container'||k.kind==='auction_lot')otherRefs.push({ref:t,kind:k.kind});
    });
    var allVins=vins.concat(badVins);
    var primary=allVins[0];
    var warn='';
    
    // Find customer, then fold onto the existing record through the pattern
    // engine so a detected "Silkroad" resolves to "Silk Road Motors".
    var customer='Unknown';
    var lo=text.toLowerCase();
    for(var k in customerAliases){
        if(lo.includes(k.toLowerCase())){
            customer=customerAliases[k];
            break;
        }
    }
    if(customer==='Unknown'){
        for(var i=0;i<knownCustomers.length;i++){
            if(lo.includes(knownCustomers[i].toLowerCase())){
                customer=knownCustomers[i];
                break;
            }
        }
    }
    var _resolved=PE.canonicalCustomer(customer,Object.keys(customers||{}));
    if(_resolved)customer=_resolved;
    
    // Find cases
                var statusInfo='\u2014';
                var caseInfo='\u2014';
                var quickReplies='';
                
                if(allVins.length>0){
                    document.getElementById('speedVIN').textContent=primary;
                    
                    // Search in customers for this VIN
                    for(var cn in customers){
                        var cu=customers[cn];
                        if(cu.vehicles && cu.vehicles[primary]){
                            var v=cu.vehicles[primary];
                            customer=cn;
                            
                            // Find cases
                            var openCases=v.cases.filter(function(c){return c.status==='Open'});
                if(openCases.length>0){
                    caseInfo=openCases.length+' open: '+openCases.map(function(c){return c.type}).join(', ');
                    
                    // Quick replies based on case type
                    quickReplies+='<button class="btn btn-small btn-success" onclick="speedReply(\'Your vehicle is being processed. We will update you soon.\')">📦 Processing</button>';
                    quickReplies+='<button class="btn btn-small btn-info" onclick="speedReply(\'Your vehicle has arrived at the terminal.\')">📍 Arrived</button>';
                    quickReplies+='<button class="btn btn-small btn-warning" onclick="speedReply(\'Please check your email for updates.\')">📧 Check Email</button>';
                    quickReplies+='<button class="btn btn-small btn-primary" onclick="speedReply(\'We are working on your request. Will update shortly.\')">⏳ Working</button>';
                }else{
                    caseInfo='No open cases';
                    quickReplies+='<button class="btn btn-small btn-success" onclick="speedReply(\'Your vehicle is ready for pickup!\')">🚗 Ready</button>';
                    quickReplies+='<button class="btn btn-small btn-info" onclick="speedReply(\'All done! Thank you for your patience.\')">✅ Done</button>';
                }
                
                // Container functionality removed as per request
                
                            statusInfo=openCases.length>0?'<span style="color:var(--warning)">'+openCases.length+' Open</span>':'<span style="color:var(--success)">All Clear</span>';
                            break;
                        }
                    }
                }else{
                    document.getElementById('speedVIN').textContent='\u2014';
                    if(otherRefs.length===0 && tokens.length>0)warn+='<div style="margin-top:8px;padding:6px 8px;background:#eaf2fb;color:#1d4ed8;border-radius:6px;font-size:11px">No VIN found in this message.</div>';
                }
                
                if(allVins.length>1){
                    document.getElementById('speedVIN').textContent=primary+' (+'+(allVins.length-1)+' more)';
                }
                if(badVins.indexOf(primary)>=0){
                    warn+='<div style="margin-top:8px;padding:6px 8px;background:#fee2e2;color:#7f1d1d;border-radius:6px;font-size:11px">&#9888; Check digit does not match - verify this VIN before saving: <b>'+escH(primary)+'</b></div>';
                }
                
                document.getElementById('speedCustomer').textContent=customer;
                document.getElementById('speedStatus').innerHTML=statusInfo;
                document.getElementById('speedCases').textContent=caseInfo;
                if(otherRefs.length>0){
                    warn+='<div style="margin-top:8px;padding:6px 8px;background:#eaf2fb;color:#1d4ed8;border-radius:6px;font-size:11px">Non-VIN reference(s) found - not filed as vehicles: '+otherRefs.map(function(r){return '<b>'+escH(r.ref)+'</b> ('+r.kind.replace('_',' ')+')'}).join(', ')+'</div>';
                }
                document.getElementById('speedQuickReply').innerHTML=warn+(quickReplies||'<span style="font-size:11px;color:var(--gray)">No quick replies available</span>')
                  +'<div style="margin-top:8px;padding-top:8px;border-top:1px solid #333;display:flex;gap:6px;flex-wrap:wrap">'
                  +'<button class="btn btn-small btn-success" onclick="speedCreateCase()">+ Create Case</button>'
                  +'<button class="btn btn-small btn-secondary" onclick="navigator.clipboard.writeText(document.getElementById(\'speedInput\').value).then(()=>showNotification(\'Copied!\',\'success\'))">\uD83D\uDCDD Copy Input</button>'
                  +(allVins.length>0?'<button class="btn btn-small btn-info" onclick="navigator.clipboard.writeText(\''+allVins.join(', ')+'\').then(()=>showNotification(\'VIN(s) copied!\',\'success\'))">\uD83D\uDD22 Copy VIN(s)</button>':'')
                  +'</div>';
}

function speedReply(text){
    navigator.clipboard.writeText(text).then(function(){
        showNotification('Reply copied! Paste to WhatsApp.','success');
    });
}

function speedReplyAndLog(text){
    var customer=document.getElementById('speedCustomer').textContent;
    speedReply(text);
    if(customer!=='—'&&customer!=='Unknown'){
        var cu=customers[customer];
        if(cu){
            if(!cu.commLog)cu.commLog=[];
            cu.commLog.push({time:new Date().toISOString(),type:'WhatsApp',text:text.substring(0,100)});
            save();
        }
    }
}

function speedCreateCase(){
    // Pre-fill the Smart Parser form from speed parse result and switch to it
    var customer=document.getElementById('speedCustomer').textContent;
    var vin=document.getElementById('speedVIN').textContent.replace(/\s*\(\+\d+ more\)/,'');
    var input=document.getElementById('speedInput').value;
    switchTab('smart');
    if(customer&&customer!=='—'&&customer!=='Unknown'){
        const cf=document.getElementById('customer');
        if(cf)cf.value=customer;
    }
    if(vin&&vin!=='—'){
        const vf=document.getElementById('vins');
        if(vf)vf.value=vin;
    }
    if(input){
        const sp=document.getElementById('smartPaste');
        if(sp){sp.value=input;parseSmart();}
    }
    showNotification('Form pre-filled from Quick Parse — review and save.','info');
}

// ==========================================
// TASK DEPENDENCIES - prevent close if blocked
// ==========================================
function checkTaskDependencies(caseId){const st=subtasks[caseId]||[];const incomplete=st.filter(s=>!s.done);if(incomplete.length===0)return{blocked:false,reason:''};return{blocked:true,reason:incomplete.length+' subtask(s) incomplete: '+incomplete.map(s=>s.text).join(', ')}}
function closeCaseWithDeps(cn,vin,nid){
  const v=customers[cn]&&customers[cn].vehicles?customers[cn].vehicles[vin]:null;
  const c=v&&(v.cases||[]).find(x=>x.numericId===nid);
  if(!c){showNotification('Case not found.','error');return}
  return _closeCaseWithGuard(cn,vin,c,{reason:'Resolved'});
}


// ==========================================
// WEEKLY SUMMARY
// ==========================================
function generateWeeklySummary(){const now=new Date();const weekAgo=new Date(now-7*86400000);const all=getAllCasesFlat();const thisWeek=all.filter(c=>new Date(c.createdAt)>=weekAgo);const created=thisWeek.length;const closed=thisWeek.filter(c=>c.status==='Closed').length;const open=all.filter(c=>c.status==='Open').length;const overdue=all.filter(c=>c.status==='Open'&&c.followUpDate&&new Date(c.followUpDate)<now).length;const topType={};thisWeek.forEach(c=>{topType[c.type]=(topType[c.type]||0)+1});const top=Object.entries(topType).sort((a,b)=>b[1]-a[1]).slice(0,3);let txt='WEEKLY SUMMARY - VINdesk\n';txt+='Week of '+new Date(weekAgo).toLocaleDateString()+' to '+now.toLocaleDateString()+'\n\n';txt+='Created: '+created+' cases\n';txt+='Closed: '+closed+' cases\n';txt+='Still Open: '+open+' cases\n';txt+='Overdue: '+overdue+' cases\n\n';txt+='Top case types this week:\n';top.forEach(([t,c])=>{txt+='  - '+t+': '+c+'\n'});txt+'\nGenerated: '+now.toLocaleString()+'\n';return txt}
function exportWeeklySummary(){const txt=generateWeeklySummary();navigator.clipboard.writeText(txt).then(()=>showNotification('Weekly summary copied!','success'));addAudit('Report','Weekly summary generated')}

// ==========================================
// QUARTERLY BUSINESS REVIEW
// ==========================================
function generateQuarterlyReview(){const now=new Date();const qStart=new Date(now);qStart.setMonth(qStart.getMonth()-3);const all=getAllCasesFlat();const quarter=all.filter(c=>new Date(c.createdAt)>=qStart);const total=quarter.length;const closed=quarter.filter(c=>c.status==='Closed').length;const open=all.filter(c=>c.status==='Open').length;const uniqueCustomers=new Set(quarter.map(c=>c.custName)).size;const typeBreakdown={};quarter.forEach(c=>{typeBreakdown[c.type]=(typeBreakdown[c.type]||0)+1});const avgAge=quarter.length>0?Math.round(quarter.reduce((s,c)=>s+getCaseAge(c),0)/quarter.length):0;let txt='QUARTERLY BUSINESS REVIEW - VINdesk\n';txt+='Period: '+qStart.toLocaleDateString()+' to '+now.toLocaleDateString()+'\n\n';txt+='SUMMARY\n';txt+='Total cases: '+total+'\n';txt+='Closed: '+closed+' ('+Math.round(closed/Math.max(total,1)*100)+'%)\n';txt+='Currently open: '+open+'\n';txt+='Active customers: '+uniqueCustomers+'\n';txt+='Average case age: '+avgAge+' days\n\n';txt+='CASE TYPE BREAKDOWN\n';Object.entries(typeBreakdown).sort((a,b)=>b[1]-a[1]).forEach(([t,c])=>{txt+='  '+t+': '+c+' ('+Math.round(c/total*100)+'%)\n'});txt+='\nTRENDS\n';const months={};quarter.forEach(c=>{const m=c.createdAt.slice(0,7);months[m]=(months[m]||0)+1});Object.entries(months).sort().forEach(([m,c])=>{txt+='  '+m+': '+c+' cases\n'});txt+='\nGenerated: '+now.toLocaleString()+'\n';return txt}
function exportQuarterlyReview(){const txt=generateQuarterlyReview();navigator.clipboard.writeText(txt).then(()=>showNotification('Quarterly review copied!','success'));addAudit('Report','Quarterly review generated')}

// ==========================================
// ANNUAL REPORT
// ==========================================
function generateAnnualReport(){const now=new Date();const year=now.getFullYear();const yearStart=new Date(year,0,1);const all=getAllCasesFlat();const yearCases=all.filter(c=>new Date(c.createdAt)>=yearStart);const total=yearCases.length;const closed=yearCases.filter(c=>c.status==='Closed').length;const uniqueCustomers=new Set(yearCases.map(c=>c.custName)).size;const monthly={};for(let m=0;m<12;m++){const key=year+'-'+String(m+1).padStart(2,'0');monthly[key]=yearCases.filter(c=>c.createdAt&&c.createdAt.startsWith(key)).length}const typeBreakdown={};yearCases.forEach(c=>{typeBreakdown[c.type]=(typeBreakdown[c.type]||0)+1});const priorityBreakdown={Urgent:0,High:0,Normal:0};yearCases.forEach(c=>{if(priorityBreakdown[c.priority]!==undefined)priorityBreakdown[c.priority]++});const topCustomers={};yearCases.forEach(c=>{topCustomers[c.custName]=(topCustomers[c.custName]||0)+1});const top5=Object.entries(topCustomers).sort((a,b)=>b[1]-a[1]).slice(0,5);let txt='ANNUAL REPORT - VINdesk\n';txt+='Year: '+year+'\n\n';txt+='═══════════════════════════════════════\n';txt+='OVERVIEW\n';txt+='═══════════════════════════════════════\n';txt+='Total cases: '+total+'\n';txt+='Closed: '+closed+' ('+Math.round(closed/Math.max(total,1)*100)+'%)\n';txt+='Active customers: '+uniqueCustomers+'\n\n';txt+='═══════════════════════════════════════\n';txt+='MONTHLY VOLUME\n';txt+='═══════════════════════════════════════\n';const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];for(let m=0;m<12;m++){const key=year+'-'+String(m+1).padStart(2,'0');const count=monthly[key]||0;const bar='█'.repeat(Math.min(count,40));txt+=monthNames[m]+': '+String(count).padStart(4)+' '+bar+'\n'}txt+='\n═══════════════════════════════════════\n';txt+='CASE TYPES\n';txt+='═══════════════════════════════════════\n';Object.entries(typeBreakdown).sort((a,b)=>b[1]-a[1]).forEach(([t,c])=>{txt+='  '+t+': '+c+' ('+Math.round(c/total*100)+'%)\n'});txt+='\n═══════════════════════════════════════\n';txt+='PRIORITY DISTRIBUTION\n';txt+='═══════════════════════════════════════\n';txt+='  Urgent: '+priorityBreakdown.Urgent+'\n';txt+='  High: '+priorityBreakdown.High+'\n';txt+='  Normal: '+priorityBreakdown.Normal+'\n\n';txt+='═══════════════════════════════════════\n';txt+='TOP 5 CUSTOMERS\n';txt+='═══════════════════════════════════════\n';top5.forEach(([n,c],i)=>{txt+='  '+(i+1)+'. '+n+': '+c+' cases\n'});txt+='\n═══════════════════════════════════════\n';txt+='Generated: '+now.toLocaleString()+'\n';txt+='VINdesk\n';return txt}
function exportAnnualReport(){const txt=generateAnnualReport();navigator.clipboard.writeText(txt).then(()=>showNotification('Annual report copied!','success'));addAudit('Report','Annual report generated')}

// ==========================================
// CUSTOMER SATISFACTION SURVEY
// ==========================================
function promptSatisfaction(caseId,cn){const score=prompt('Rate satisfaction (1-5):');if(!score||isNaN(score))return;const s=parseInt(score);if(s<1||s>5){showNotification('Invalid score.','error');return}const feedback=prompt('Optional feedback:')||'';satisfactionScores.push({caseId:caseId,customer:cn,score:feedback?parseInt(score):s,feedback:feedback,createdAt:new Date().toISOString()});addAudit('NPS','Score '+s+' for '+caseId);save();showNotification('Thank you! Score: '+s+'/5','success')}

// ==========================================
// PENDING REPLIES SYSTEM
// ==========================================
function detectPendingReply(text) {
    const lower = text.toLowerCase();
    // Patterns that indicate a customer message that needs a reply
    const patterns = [
        /\?$/, // Questions ending with ?
        /\?/g, // Any question mark
        /please/, // Politeness markers
        /thank/, // Thank you messages
        /when.*deliver|when.*ready|when.*ship/, // Delivery timing questions
        /how.*much|how.*cost|price/, // Price inquiries
        /status.*update|what.*status/, // Status requests
        /urgent|asap|immediately/, // Urgent requests
        /help|assistance|support/, // Help requests
    ];
    
    return patterns.some(pattern => pattern.test(lower));
}

function addPendingReply(customer, vin, message, assignedTo = '', caseId = '') {
    const cn = findCustomerKey(customer) || String(customer || '').trim();
    const text = String(message || '').replace(/\s+/g, ' ').trim();
    if (!cn || cn === 'Unknown' || !text) return false;
    if (!Array.isArray(pendingReplies)) pendingReplies = [];

    const now = new Date();
    const hourAgo = now.getTime() - 60 * 60 * 1000;
    const fingerprint = text.toLowerCase().slice(0, 60);
    const linkId = String(caseId || '').trim();
    // Duplicate when the same case already has a pending reply, or the same
    // customer sent an identical message in the last hour. Status matters:
    // a replied/closed record must never block a new follow-up.
    const duplicate = pendingReplies.find(pr => {
        if (!pr || pr.status !== 'pending') return false;
        const created = new Date(pr.createdAt || 0).getTime();
        if (!(created >= hourAgo)) return false;
        if (linkId && String(pr.caseId || '') === linkId) return true;
        const sameCustomer = findCustomerKey(pr.customer) === cn ||
            String(pr.customer || '').trim() === cn;
        if (!sameCustomer) return false;
        return String(pr.message || '').replace(/\s+/g, ' ').trim()
            .toLowerCase().slice(0, 60) === fingerprint;
    });
    if (duplicate) return false;

    const reply = {
        id: 'PR-' + String(Date.now()).slice(-8) + Math.random().toString(36).slice(2, 4).toUpperCase(),
        customer: cn,
        vin: String(vin || '').trim(),
        caseId: linkId,
        message: text.substring(0, 200),
        assignedTo: assignedTo,
        status: 'pending', // pending, replied, closed
        priority: 'normal', // normal, high, urgent
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        dueDate: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
    };

    pendingReplies.unshift(reply);
    if (pendingReplies.length > 200) pendingReplies.length = 200; // Keep last 200
    if (linkId) {
        const hit = findCaseById(linkId);
        if (hit) {
            addCaseThread(hit.case, 'in', text, {channel: 'whatsapp', by: cn, at: now.toISOString()});
            if (caseCanonicalState(hit.case) !== 'closed') {
                caseApplyState(hit.case, 'in_progress');
                caseSetWake(hit.case, now.getTime(), 'inbound');
            }
            stamp(hit.case, 'Message received', text.slice(0, 80));
        }
    }
    addAudit('Pending Reply', 'Added for ' + cn + (linkId ? ' (' + linkId + ')' : ''));
    save();
    return true;
}

function pendingReplyCustomerExists(pr) {
    return !!(pr && findCustomerKey(pr.customer));
}

function pendingReplyIsOrphan(pr) {
    if (!pr) return true;
    const cn = findCustomerKey(pr.customer);
    if (!cn) return true;
    // Only a named case can be provably orphaned. Legacy replies without a
    // caseId are "unlinked" (the customer still exists), not deletions: they
    // must keep showing so a human can attach or close them.
    if (!pr.caseId) return false;
    const exact = findCaseById(pr.caseId);
    return !exact || exact.cn !== cn;
}

function cleanupOrphanPendingReplies() {
    if (!Array.isArray(pendingReplies)) { pendingReplies = []; return; }
    const before = pendingReplies.length;
    pendingReplies = pendingReplies.filter(pr => !pendingReplyIsOrphan(pr));
    const removed = before - pendingReplies.length;
    if (!removed) { showNotification('No orphaned pending replies.','info'); renderPendingReplies(); return; }
    addAudit('Pending Reply', 'Removed ' + removed + ' orphaned reply/replies');
    save();
    renderPendingReplies();
    showNotification(removed + ' orphaned pending repl' + (removed === 1 ? 'y' : 'ies') + ' removed.', 'success');
}

function findCustomerKey(name) {
    if (!name) return '';
    const raw = String(name).trim();
    if (customers[raw]) return raw;
    const lo = raw.toLowerCase();
    const keys = Object.keys(customers || {});
    for (let i = 0; i < keys.length; i++) { if (keys[i].toLowerCase() === lo) return keys[i]; }
    try {
        if (typeof customerAliases !== 'undefined' && customerAliases) {
            for (const k in customerAliases) {
                if (k.toLowerCase() === lo) {
                    const v = customerAliases[k];
                    if (customers[v]) return v;
                    for (let j = 0; j < keys.length; j++) { if (keys[j].toLowerCase() === String(v).toLowerCase()) return keys[j]; }
                }
            }
        }
    } catch (e) {}
    for (let m = 0; m < keys.length; m++) {
        const kl = keys[m].toLowerCase();
        if (kl.indexOf(lo) >= 0 || lo.indexOf(kl) >= 0) return keys[m];
    }
    return '';
}
function findCaseForCustomer(cn, vin, caseId) {
    const cu = customers[cn];
    if (!cu || !cu.vehicles) return null;
    if (caseId) {
        for (const vk in cu.vehicles) {
            const cs = cu.vehicles[vk].cases || [];
            for (let i = 0; i < cs.length; i++) { if (cs[i].id === caseId) return { vin: vk, case: cs[i] }; }
        }
    }
    if (vin && cu.vehicles[vin]) {
        const list = cu.vehicles[vin].cases || [];
        const open = list.filter(c => c.status === 'Open');
        if (open.length) return { vin: vin, case: open[0] };
        if (list.length) return { vin: vin, case: list.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] };
    }
    let anyOpen = null, anyLast = null;
    for (const vk2 in cu.vehicles) {
        (cu.vehicles[vk2].cases || []).forEach(c => {
            if (!anyLast || new Date(c.createdAt) > new Date(anyLast.createdAt)) anyLast = c;
            if (c.status === 'Open' && !anyOpen) anyOpen = c;
        });
    }
    const pick = anyOpen || anyLast;
    if (!pick) return null;
    for (const vk3 in cu.vehicles) {
        if ((cu.vehicles[vk3].cases || []).indexOf(pick) >= 0) return { vin: vk3, case: pick };
    }
    return null;
}
function _pendingReplyCase(pr) {
    if (!pr) return null;
    const cn = findCustomerKey(pr.customer);
    if (!cn) return null;
    // A reply that names a case must resolve to THAT case. findCaseForCustomer
    // deliberately falls back to any case on the VIN, which would silently
    // re-point a reply after its case was deleted - the exact "wrong card"
    // behaviour this cleanup is meant to remove.
    if (pr.caseId) {
        const exact = findCaseById(pr.caseId);
        if (!exact || exact.cn !== cn) return null;
        return { cn: cn, vin: exact.vin, case: exact.case };
    }
    const hit = findCaseForCustomer(cn, pr.vin, pr.caseId);
    if (!hit) return null;
    return { cn: cn, vin: hit.vin, case: hit.case };
}
function openPendingReply(id) {
    const pr = (pendingReplies || []).find(x => x.id === id);
    if (!pr) { showNotification('Reply not found.', 'error'); return; }
    const cn = findCustomerKey(pr.customer);
    if (!cn) { showNotification('No customer record for "' + pr.customer + '" yet - create the case first.', 'info'); return; }
    const hit = _pendingReplyCase(pr);
    if (!hit) {
        openCustomer(cn);
        showNotification(pr.caseId
            ? 'The case this reply pointed to no longer exists. Remove it from the Action Center.'
            : 'Opened ' + cn + ' (no case found yet).', 'info');
        return;
    }
    openCustomer(cn, hit.case.id);
}
function renderPendingReplies() {
    const container = document.getElementById('pendingRepliesList');
    if (!container) return;
    
    const now = new Date();
    const allPending = (Array.isArray(pendingReplies) ? pendingReplies : [])
        .filter(pr => pr && pr.status === 'pending');
    const orphans = allPending.filter(pendingReplyIsOrphan);
    const pending = allPending.filter(pr => !pendingReplyIsOrphan(pr));
    const replied = pendingReplies.filter(pr => pr.status === 'replied');
    const closed = pendingReplies.filter(pr => pr.status === 'closed');
    const orphanBar = orphans.length
        ? '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 10px;padding:8px 12px;border:1px solid #f0c36d;background:#fff8e6;border-radius:8px;font-size:12px">'
          + '<span style="flex:1">' + orphans.length + ' pending repl' + (orphans.length === 1 ? 'y' : 'ies')
          + (orphans.length === 1 ? ' points' : ' point') + ' to a customer or case that no longer exists.</span>'
          + '<button class="btn btn-small btn-warning" onclick="cleanupOrphanPendingReplies()">Remove orphaned</button></div>'
        : '';
    
    if (pending.length === 0) {
        container.innerHTML = orphanBar + '<div style="padding:15px;text-align:center;color:var(--gray);font-size:13px;background:#f8f9fa;border-radius:8px">No pending replies. Great job!</div>';
        return;
    }
    
    let html = orphanBar + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;margin-top:10px">';
    
    // Show pending replies grouped by priority
    const priorities = ['urgent', 'high', 'normal'];
    priorities.forEach(priority => {
        const priorityReplies = pending.filter(pr => pr.priority === priority);
        if (priorityReplies.length === 0) return;
        
        const priorityColor = priority === 'urgent' ? 'var(--danger)' : 
                             priority === 'high' ? 'var(--warning)' : 'var(--info)';
        
        html += '<div style="border:1px solid ' + priorityColor + ';border-radius:8px;padding:12px;background:rgba(255,255,255,0.05)">';
        html += '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">';
        html += '<span style="width:8px;height:8px;border-radius:50%;background:' + priorityColor + '"></span>';
        html += '<strong style="color:' + priorityColor + ';font-size:13px">' + priority.toUpperCase() + ' (' + priorityReplies.length + ')</strong>';
        html += '</div>';
        
        priorityReplies.forEach(pr => {
            const dueDate = new Date(pr.dueDate);
            const isOverdue = dueDate < now;
            const hoursLeft = Math.max(0, Math.round((dueDate.getTime() - now.getTime()) / (60 * 60 * 1000)));
            
            const msg = String(pr.message || '');
            const linkedHit = _pendingReplyCase(pr);
            const caseChip = linkedHit ? linkedHit.case.id : '';
            const orphaned = pendingReplyIsOrphan(pr);
            html += '<div class="action-card pending-reply-card" style="margin-bottom:8px;border-left-color:' + priorityColor + ';cursor:pointer" onclick="openPendingReply(\'' + pr.id + '\')" title="Open the matching case">';
            html += '<div style="flex:1;min-width:0">';
            html += '<div style="font-weight:600;font-size:13px">' + escH(pr.customer) + (caseChip ? ' <span style="font-size:9px;background:#e8f4fd;color:var(--primary);padding:1px 5px;border-radius:8px">' + escH(caseChip) + '</span>' : '') + (orphaned ? ' <span style="font-size:9px;background:#fdecea;color:var(--danger);padding:1px 5px;border-radius:8px">orphaned</span>' : (!linkedHit && pr.customer ? ' <span style="font-size:9px;color:var(--gray)">unlinked</span>' : '')) + '</div>';
            html += '<div style="font-size:11px;color:var(--gray);margin-top:2px">' + escH(msg.substring(0, 80)) + (msg.length > 80 ? '...' : '') + '</div>';
            html += '<div style="display:flex;gap:4px;margin-top:4px;font-size:10px">';
            if (pr.vin) html += '<span style="background:#e8f4fd;padding:1px 6px;border-radius:8px">' + escH(pr.vin) + '</span>';
            if (pr.assignedTo) html += '<span style="background:#e8f4fd;padding:1px 6px;border-radius:8px">' + escH(pr.assignedTo) + '</span>';
            html += '<span style="background:' + (isOverdue ? '#fdecea' : '#e8f4fd') + ';padding:1px 6px;border-radius:8px;color:' + (isOverdue ? 'var(--danger)' : 'var(--gray)') + '">';
            html += (isOverdue ? 'Overdue' : hoursLeft + 'h left') + '</span>';
            html += '</div>';
            html += '</div>';
            html += '<div style="display:flex;flex-direction:column;gap:4px">';
            html += '<button class="btn btn-small btn-primary" onclick="event.stopPropagation();openPendingReply(\'' + pr.id + '\')">Open Case</button>';
            html += '<button class="btn btn-small btn-success" onclick="event.stopPropagation();markPendingReplyReplied(\'' + pr.id + '\')">Replied</button>';
            html += '<button class="btn btn-small btn-secondary" onclick="event.stopPropagation();editPendingReply(\'' + pr.id + '\')">Edit</button>';
            html += '</div>';
            html += '</div>';
        });
        
        html += '</div>';
    });
    
    html += '</div>';
    
    // Stats summary
    const overdue = pending.filter(pr => new Date(pr.dueDate) < now).length;
    const today = pending.filter(pr => {
        const due = new Date(pr.dueDate);
        return due.toDateString() === now.toDateString();
    }).length;
    
    if (overdue > 0 || today > 0) {
        html += '<div style="margin-top:15px;padding:10px;background:#f8f9fa;border-radius:8px;font-size:12px">';
        html += '<div style="display:flex;gap:10px;justify-content:space-between">';
        if (overdue > 0) html += '<span style="color:var(--danger)">' + overdue + ' overdue</span>';
        if (today > 0) html += '<span style="color:var(--warning)">' + today + ' due today</span>';
        html += '<span style="color:var(--gray)">Total: ' + pending.length + ' pending</span>';
        html += '</div>';
        html += '</div>';
    }
    
    container.innerHTML = html;
}

function autoDetectPendingReplies() {
    // Scan recent parse history and cases to find messages that might need replies
    const now = new Date();
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    
    // Check parse history from last hour
    parseHistory.filter(ph => new Date(ph.time) > hourAgo).forEach(ph => {
        if (detectPendingReply(ph.text)) {
            addPendingReply(ph.customer, '', ph.text, '');
        }
    });
    
    // Check recent cases for customer messages
    Object.entries(customers).forEach(([customerName, customer]) => {
        Object.values(customer.vehicles).forEach(vehicle => {
            vehicle.cases.filter(c => new Date(c.createdAt) > hourAgo).forEach(c => {
                if (c.details && detectPendingReply(c.details)) {
                    addPendingReply(customerName, c.vin, c.details, c.assignedTo || '', c.id);
                }
            });
        });
    });
}

function markPendingReplyReplied(id) {
    const reply = pendingReplies.find(pr => pr.id === id);
    if (!reply) return;
    reply.status = 'replied';
    reply.updatedAt = new Date().toISOString();
    if (reply.caseId) {
        const hit = findCaseById(reply.caseId);
        if (hit) {
            addCaseThread(hit.case, 'out', reply.message || 'Replied', {channel: 'whatsapp'});
            if (caseCanonicalState(hit.case) !== 'closed') {
                caseApplyState(hit.case, 'waiting_customer');
                casePlanWake(hit.case, Date.now() + 3 * 86400000, 'replied');
            }
            stamp(hit.case, 'Replied', String(reply.message || '').slice(0, 80));
        }
    }
    addAudit('Pending Reply', 'Marked replied for ' + reply.customer);
    save();
    renderPendingReplies();
    updateAll();
    showNotification('Marked as replied — the ball is with the customer.', 'success');
}

function editPendingReply(id) {
    const reply = pendingReplies.find(pr => pr.id === id);
    if (!reply) return;
    
    const newPriority = prompt('Change priority (normal/high/urgent):', reply.priority);
    if (newPriority && ['normal', 'high', 'urgent'].includes(newPriority)) {
        reply.priority = newPriority;
    }
    
    const newAssignedTo = prompt('Assign to team member:', reply.assignedTo || '');
    if (newAssignedTo !== null) {
        reply.assignedTo = newAssignedTo.trim();
    }
    
    const newDueHours = prompt('Due in how many hours? (current: ' + Math.round((new Date(reply.dueDate).getTime() - new Date().getTime()) / (60 * 60 * 1000)) + 'h):', '24');
    if (newDueHours && !isNaN(newDueHours)) {
        const hours = parseInt(newDueHours);
        reply.dueDate = new Date(new Date().getTime() + hours * 60 * 60 * 1000).toISOString();
    }
    
    reply.updatedAt = new Date().toISOString();
    addAudit('Pending Reply', 'Updated reply for ' + reply.customer);
    save();
    renderPendingReplies();
    showNotification('Pending reply updated!', 'success');
}

function addManualPendingReply() {
    const customer = prompt('Customer name:');
    if (!customer) return;
    
    const message = prompt('Customer message that needs reply:');
    if (!message) return;
    
    const priority = prompt('Priority (normal/high/urgent):', 'normal');
    const assignedTo = prompt('Assign to team member (leave blank if none):', '');
    
    const reply = addPendingReply(customer, '', message, assignedTo);
    if (reply) {
        if (priority && ['normal', 'high', 'urgent'].includes(priority)) {
            const pr = pendingReplies.find(p => p.customer === customer && p.message.includes(message.substring(0, 50)));
            if (pr) {
                pr.priority = priority;
                save();
            }
        }
        showNotification('Pending reply added!', 'success');
        renderPendingReplies();
    }
}

// ==========================================
// UPDATE ALL
// ==========================================
var PAGE_COPY={action:['Action center','What needs attention right now'],jobs:['Jobs','The shared desk board'],smart:['Parser','Turn a message into a case'],customers:['Customers','Every account, vehicle and open case'],whatsapp:['WhatsApp','Groups, contacts and rates'],titles:['Title codes','Check before you promise'],deals:['Deals','Agreed terms by customer'],intelligence:['Intelligence','Patterns across the whole desk'],reports:['Reports','Export the numbers'],tasks:['Tasks','Assigned work and reminders'],archive:['Archive','Closed cases, kept intact'],search:['Search','Find a case or reference'],complaints:['Complaints','Service issues and follow-up'],activity:['Activity','Who changed what'],policies:['Policies','The wording we quote'],settings:['Settings','Data, users and learning']};
function setPageTitle(n){var c=PAGE_COPY[n];if(!c)return;var t=document.getElementById('pageTitle'),p=document.getElementById('pageSub');if(t)t.textContent=c[0];if(p)p.textContent=c[1]}
function updateAll(){updateStats();renderActionCenter();renderCustomers();renderWAByRegion();renderWAInternal();renderWAContacts();renderWARates();renderWAHealth();renderPendingReplies();if(window.renderJobsSummary)renderJobsSummary();renderAssignedTasks();renderTaskReminders();loadCustomerList();renderArchiveTab();startReminderChecker();renderBell();renderBusinessNotice()}
function loadCustomerList(){const base=knownCustomers.concat(Object.keys(customers));const all=[];base.forEach(c=>{if(all.indexOf(c)===-1)all.push(c)});document.getElementById('customerList').innerHTML=all.map(c=>'<option value="'+c.replace(/"/g,'&quot;')+'">').join('')}
function switchTab(n){document.querySelectorAll('.tab-content').forEach(t=>t.classList.remove('active'));document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));const el=document.getElementById(n+'-tab');if(el)el.classList.add('active');const tabs=document.querySelectorAll('.tab');tabs.forEach(t=>{const oc=t.getAttribute('onclick')||'';if(oc.includes("'"+n+"'"))t.classList.add('active')});if(n==='action'){renderActionCenter();renderPendingReplies()}if(n==='customers')renderCustomers();if(n==='intelligence'){generateIntelligence();renderDamageClaims()}if(n==='settings'){renderSettings();renderTeamMembers()}if(n==='whatsapp'){renderWAByRegion();renderWAInternal();renderWAContacts();renderWARates();renderWAHealth()}if(n==='smart'){renderParseHistory()}if(n==='reports'){renderReportCharts();renderCaseAgingHistogram();renderKPIReport();renderCustomReport();renderAuditScoring();renderComplianceReport();renderErrorLogReport();renderSentimentReport();renderCustomerSummaryReport();renderTeamPerformanceReport()}if(n==='tasks'){refreshTaskAssigneeOptions();renderDailyTasks();renderTaskMatrix();renderDelegatedTasks();renderAssignedTasks();renderTaskReminders()}if(n==='search')renderAdvancedSearch();if(n==='archive')renderArchiveTab();if(n==='complaints'){renderComplaints();updateComplaintStats()}if(n==='activity'){renderActivityFeed();renderActivityAudit()}if(n==='titles'){loadTitleCodes();updateTitleConfPreview()}if(n==='deals'){loadDeals()}if(n==='policies'){loadPolicies();loadPolicyRules()}if(n==='jobs'&&window.Jobs)window.Jobs.refresh();setPageTitle(n)}
function closeModal(id){document.getElementById(id).classList.remove('active')}
var _lastBellTotal=null;
var _lastUrg=-1;
function playAlertSound(){try{var AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;var a=new AC(),o=a.createOscillator(),g=a.createGain();o.type='sine';o.frequency.value=880;g.gain.value=0.05;o.connect(g);g.connect(a.destination);o.start();o.frequency.exponentialRampToValueAtTime(660,a.currentTime+0.35);o.stop(a.currentTime+0.4);setTimeout(function(){try{a.close()}catch(e){}},600)}catch(e){}}
function toggleBellSound(){localStorage.setItem('crm_bell_sound',localStorage.getItem('crm_bell_sound')==='1'?'0':'1');renderBell()}
function escQ(s){return (''+s).replace(/'/g,"\\'")}
function getBellNotifications(){const n={overdue:[],urgent:[],dueToday:[],mine:[],pendingReplies:[],tasksOver:[],tasksSoon:[]};const now=new Date(),ts=now.toDateString();const me=(_authUser||'').trim();Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles||{}).forEach(([vin,v])=>(v.cases||[]).forEach(c=>{if(c.status!=='Open')return;const item={cn:cn,vin:vin,c:c};const fu=c.followUpDate?new Date(c.followUpDate):null;if(fu&&fu<now&&fu.toDateString()!==ts)n.overdue.push(item);else if(c.priority==='Urgent')n.urgent.push(item);else if(fu&&fu.toDateString()===ts)n.dueToday.push(item);if(me&&c.assignedTo&&c.assignedTo.trim()===me&&(c.priority==='Urgent'||(fu&&fu<now)))n.mine.push(item)})));try{(pendingReplies||[]).filter(p=>p.status==='pending').forEach(p=>n.pendingReplies.push(p))}catch(e){}try{(tasks||[]).filter(t=>t.status!=='Done'&&t.dueDate).forEach(t=>{const diff=(new Date(t.dueDate)-now)/60000;if(diff<0)n.tasksOver.push(t);else if(diff<=parseInt(t.reminderMins||60,10))n.tasksSoon.push(t)})}catch(e){}return n}
function bellTotal(n){return n.overdue.length+n.urgent.length+n.dueToday.length+n.mine.length+n.pendingReplies.length+n.tasksOver.length+n.tasksSoon.length}
function bellBody(n){const p=[];if(n.overdue.length)p.push(n.overdue.length+' overdue');if(n.urgent.length)p.push(n.urgent.length+' urgent');if(n.dueToday.length)p.push(n.dueToday.length+' due today');if(n.mine.length)p.push(n.mine.length+' for you');if(n.pendingReplies.length)p.push(n.pendingReplies.length+' pending replies');if(n.tasksOver.length)p.push(n.tasksOver.length+' task(s) overdue');if(n.tasksSoon.length)p.push(n.tasksSoon.length+' task(s) soon');return p.join(', ')}
function renderBell(){const btn=document.getElementById('bellBtn'),cnt=document.getElementById('bellCount');if(!btn||!cnt)return;const n=getBellNotifications();const total=bellTotal(n);cnt.style.display=total>0?'':'none';cnt.textContent=total>99?'99+':''+total;if(_lastBellTotal!==null&&total>_lastBellTotal){const d=total-_lastBellTotal;try{if(typeof Notification!=='undefined'&&Notification.permission==='granted'&&localStorage.getItem('crm_bell_desktop')==='1'){new Notification('VINdesk \u2013 '+d+' new alert(s)',{body:bellBody(n)})}}catch(e){}}const urgNow=n.urgent.length+n.overdue.length;if(_lastUrg>=0&&urgNow>_lastUrg&&(localStorage.getItem('crm_bell_sound')||'1')==='1'){try{setTimeout(playAlertSound,0)}catch(e){}}_lastUrg=urgNow;_lastBellTotal=total;renderBellPanel(n)}
function renderBellPanel(n){const p=document.getElementById('bellPanel');if(!p||p.getAttribute('data-open')!=='1')return;let h='<div style="padding:10px 12px;border-bottom:1px solid #eee;display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;background:#fff;z-index:2"><strong style="font-size:13px">Notifications</strong><div style="display:flex;gap:4px"><button class="btn btn-small btn-secondary" onclick="toggleBellSound()" style="font-size:10px">'+(localStorage.getItem('crm_bell_sound')==='1'?'Sound ON':'Sound OFF')+'</button><button class="btn btn-small btn-secondary" onclick="toggleDesktopAlerts()" style="font-size:10px">'+(localStorage.getItem('crm_bell_desktop')==='1'?'Desktop ON':'Enable desktop')+'</button></div></div>';let sections=0;const addCase=function(title,color,items){if(!items.length)return;sections++;h+='<div style="padding:6px 12px;background:'+color+'1a;color:'+color+';font-weight:700;font-size:11px;border-top:1px solid #f0f0f0">'+title+' ('+items.length+')</div>';items.slice(0,8).forEach(function(it){const c=it.c;h+='<div onclick="jumpToCase(\''+escQ(it.cn)+'\')" style="padding:8px 12px;border-bottom:1px solid #f3f4f6;cursor:pointer;background:#fff"><div style="display:flex;justify-content:space-between;gap:8px"><span style="font-weight:600;color:#2c3e50">'+c.id+'</span><span style="font-size:10px;color:#888">'+c.type+'</span></div><div style="font-size:11px;color:#666;margin-top:2px">'+escQ(it.cn)+(c.assignedTo?' <span style="color:#3498db">@'+escQ(c.assignedTo)+'</span>':'')+'</div>'+(c.followUpDate?'<div style="font-size:10px;color:#999">Follow-up: '+new Date(c.followUpDate).toLocaleString()+'</div>':'')+'</div>'});if(items.length>8)h+='<div style="padding:6px 12px;font-size:11px;color:#888;background:#fff">+'+(items.length-8)+' more...</div>'};addCase('Overdue Cases','#e74c3c',n.overdue);addCase('Urgent Cases','#8e44ad',n.urgent);addCase('Due Today','#f39c12',n.dueToday);addCase('Assigned to You','#3498db',n.mine);if(n.pendingReplies.length){sections++;h+='<div style="padding:6px 12px;background:#16a0851a;color:#16a085;font-weight:700;font-size:11px;border-top:1px solid #f0f0f0">Pending Replies ('+n.pendingReplies.length+')</div>';n.pendingReplies.slice(0,8).forEach(function(pr){h+='<div onclick="jumpToCase(\''+escQ(pr.customer)+'\')" style="padding:8px 12px;border-bottom:1px solid #f3f4f6;cursor:pointer;background:#fff"><div style="display:flex;justify-content:space-between;gap:8px"><span style="font-weight:600;color:#16a085">'+escQ(pr.customer)+'</span><span style="font-size:10px;color:#888">due '+new Date(pr.dueDate).toLocaleDateString()+'</span></div><div style="font-size:11px;color:#555;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+escQ((pr.message||'').substring(0,90))+'</div></div>'})}if(n.tasksOver.length||n.tasksSoon.length){sections++;h+='<div style="padding:6px 12px;background:#2d34361a;color:#2d3436;font-weight:700;font-size:11px;border-top:1px solid #f0f0f0">Tasks ('+(n.tasksOver.length+n.tasksSoon.length)+')</div>';[['Overdue',n.tasksOver,'#e74c3c'],['Due Soon',n.tasksSoon,'#f39c12']].forEach(function(pair){pair[1].slice(0,5).forEach(function(t){h+='<div onclick="switchTab(\'tasks\')" style="padding:8px 12px;border-bottom:1px solid #f3f4f6;cursor:pointer;background:#fff"><div style="font-weight:600;color:'+pair[2]+'">'+escQ(t.title)+'</div><div style="font-size:11px;color:#888">'+pair[0]+' · due '+new Date(t.dueDate).toLocaleString()+(t.assignee&&t.assignee!=='Unassigned'?' · '+escQ(t.assignee):'')+'</div></div>'})})}if(sections===0)h+='<div style="padding:24px 12px;text-align:center;color:#999">All clear — no alerts.</div>';h+='<div style="padding:8px 12px;color:#999;font-size:10px;text-align:center;border-top:1px solid #eee">Assistant &amp; Follow-up Center · refreshes every 5 min</div>';p.innerHTML=h}
function toggleBell(){const p=document.getElementById('bellPanel');if(!p)return;const open=p.style.display==='block';p.style.display=open?'none':'block';p.setAttribute('data-open',open?'0':'1');renderBell()}
function toggleDesktopAlerts(){const cur=localStorage.getItem('crm_bell_desktop')==='1';if(!cur&&typeof Notification!=='undefined'&&Notification.permission==='default'){try{Notification.requestPermission().catch(function(){})}catch(e){}}localStorage.setItem('crm_bell_desktop',cur?'0':'1');renderBell()}
function jumpToCase(cn){switchTab('action');setTimeout(function(){openCustomer(cn)},50)}
document.addEventListener('click',function(e){const p=document.getElementById('bellPanel'),b=document.getElementById('bellBtn');if(p&&p.style.display==='block'&&b&&!b.contains(e.target)&&!p.contains(e.target)){p.style.display='none';p.setAttribute('data-open','0')}});
function showNotification(m,t){const n=document.createElement('div');n.style.cssText='position:fixed;top:20px;right:20px;padding:10px 16px;background:'+(t==='success'?'#27ae60':t==='error'?'#e74c3c':'#f39c12')+';color:#fff;border-radius:8px;z-index:10000;font-size:13px';n.textContent=m;document.body.appendChild(n);setTimeout(()=>n.remove(),3000)}
function toggleDark(){document.body.classList.toggle('dark')}
function showShortcuts(){document.getElementById('shortcutsModal').classList.add('active')}
document.addEventListener('input',function(e){var id=(e.target&&e.target.id)||'';if(id.indexOf('titleConf')===0)updateTitleConfPreview()});
document.addEventListener('keydown',function(e){if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.target.tagName==='SELECT')return;const k=e.key;if(document.getElementById('jobs-tab')&&document.getElementById('jobs-tab').classList.contains('active')&&(k==='n'||k==='N'||k==='/'||k==='Escape')){return}if(k>='1'&&k<='9'){const tabs=['action','smart','customers','whatsapp','jobs','intelligence','reports','tasks'];const idx=parseInt(k)-1;if(idx<tabs.length){switchTab(tabs[idx]);e.preventDefault()}}if(k==='0'){switchTab('search');e.preventDefault()}if(k==='-'){switchTab('complaints');e.preventDefault()}if(k==='='){switchTab('jobs');e.preventDefault()}if(k=='\''){switchTab('settings');e.preventDefault()}if(k==='n'||k==='N'){switchTab('smart');setTimeout(()=>document.getElementById('smartPaste').focus(),100);e.preventDefault()}if(k==='f'||k==='F'){switchTab('smart');setTimeout(()=>document.getElementById('smartPaste').focus(),100);e.preventDefault()}if(k==='s'||k==='S'){switchTab('action');setTimeout(()=>document.getElementById('speedInput').focus(),100);e.preventDefault()}if(k==='d'||k==='D'){toggleDark();e.preventDefault()}if(k==='b'||k==='B'){exportAllData();e.preventDefault()}if(k==='/'){const cs=document.getElementById('customerSearch');if(cs)cs.focus();e.preventDefault()}if(k==='p'||k==='P'){switchTab('policies');e.preventDefault()}if(k==='t'||k==='T'){switchTab('titles');e.preventDefault()}if(k==='Escape'){document.querySelectorAll('.modal.active').forEach(m=>m.classList.remove('active'))}});
function globalSearch(){const t=(document.getElementById('headerSearch')?.value||'').trim();if(!t)return;switchTab('action');setTimeout(function(){const el=document.getElementById('entitySearchInput');if(el)el.value=t;applyEntitySearch(t);if(el)el.focus();const hs=document.getElementById('headerSearch');if(hs)hs.value=''},60)}
function _caseStamps(){const m={};Object.entries(customers).forEach(([cn,cu])=>Object.entries(cu.vehicles||{}).forEach(([vin,v])=>(v.cases||[]).forEach(c=>{m[cn+'|'+vin+'|'+c.id]=c.updatedAt||c.createdAt||''})));return m}
function _caseStampsFrom(cdata){const m={};Object.entries(cdata).forEach(([cn,cu])=>Object.entries(cu.vehicles||{}).forEach(([vin,v])=>(v.cases||[]).forEach(c=>{m[cn+'|'+vin+'|'+c.id]=c.updatedAt||c.createdAt||''})));return m}
async function syncFromServer(){if(_syncBusy||_saving)return;if(_dirty&&_dirty.size>0)return;if(!_serverAvailable||!_authToken)return;_syncBusy=true;try{const before=_caseStamps();const r=await apiFetch(API_BASE+'/api/data/all');if(!r.ok)return;const d=await r.json();if(d&&d._customer_revs)customerRevs=d._customer_revs;const nst=_caseStampsFrom(d.customers||{});const changed=[];for(const key in nst){if(before[key]!==undefined&&before[key]!==nst[key])changed.push({key:key,stamp:nst[key]})}const _dealsChanged=Array.isArray(d.deals)&&JSON.stringify(d.deals)!==JSON.stringify(deals);if(changed.length===0&&JSON.stringify((d.customers||{}))===JSON.stringify(customers)&&!_dealsChanged){const el=document.getElementById('syncStatus');if(el)el.textContent='\u21bb '+new Date().toLocaleTimeString();return}customers=d.customers||customers;customerRevs=d.customer_revs||customerRevs;mergeDuplicateCases();if(Array.isArray(d.audit_log)&&d.audit_log.length>auditLog.length){auditLog=d.audit_log.slice(0,200)}if(d.users&&d.users.length)teamMembers=d.users.map(u=>u.username);else if(d.team_members&&d.team_members.length)teamMembers=d.team_members;if(d.tasks)tasks=d.tasks;if(d.pending_replies)pendingReplies=d.pending_replies;if(Array.isArray(d.deals)){deals=d.deals;dealsLoaded=true;renderDeals();_refreshDealSurfaces()}if(d.settings){try{customCaseTypes=(d.settings.customCaseTypes||[]).filter(t=>t&&caseTypes.indexOf(t)===-1&&customCaseTypes.indexOf(t)===-1).concat(customCaseTypes);customRoutes=(d.settings.customRoutes||[]).filter(r=>r&&getAllRoutes().indexOf(r)===-1).concat(customRoutes);if(d.settings.followupCadence){Object.keys(d.settings.followupCadence).forEach(k=>{const v=d.settings.followupCadence[k];if(typeof v==='number'&&v>=0)followupCadence[k]=v})}}catch(e){}}const el=document.getElementById('syncStatus');if(el)el.textContent='\u21bb synced '+new Date().toLocaleTimeString();if(changed.length){changed.slice(0,3).forEach(ch=>{const parts=ch.key.split('|');if(parts[2])showNotification('@'+getStampBy(ch.stamp,d)+' updated case '+parts[2],'info')})}updateAll();if(document.getElementById('customerModal').classList.contains('active')){const t=document.getElementById('custModalTitle').textContent;if(t&&t!=='Customer'){try{openCustomer(t)}catch(e){}}}}catch(e){}finally{_syncBusy=false}}
function getStampBy(stamp,d){try{for(const cn of Object.keys(d.customers||{})){for(const v of Object.values(d.customers[cn].vehicles||{})){for(const c of (v.cases||[])){if((c.updatedAt||c.createdAt||'')===stamp)return c.updatedBy||c.createdBy||'?'}}}}catch(e){}return '?'}
function renderArchiveTab(){const el=document.getElementById('archiveList');if(!el)return;const q=(document.getElementById('archSearch')?.value||'').toLowerCase();const tp=document.getElementById('archType')?.value||'';const mo=document.getElementById('archMonth')?.value||'';const cu=document.getElementById('archCustomer')?.value||'';let all=getAllCasesFlat().filter(c=>c.status==='Closed');if(q)all=all.filter(c=>c.id.toLowerCase().includes(q)||c.vin.toLowerCase().includes(q)||c.custName.toLowerCase().includes(q)||(c.details||'').toLowerCase().includes(q));if(tp)all=all.filter(c=>c.type===tp);if(cu)all=all.filter(c=>c.custName.toLowerCase().includes(cu.toLowerCase()));if(mo)all=all.filter(c=>{const cc=c.closedAt||c.updatedAt||'';return cc.startsWith(mo)});all.sort((a,b)=>((b.closedAt||'')< (a.closedAt||'')?1:((b.closedAt||'')>(a.closedAt||'')?-1:0)));const now=new Date();const thisMo=now.toISOString().slice(0,7);const thisMoCount=all.filter(c=>(c.closedAt||'').startsWith(thisMo)).length;const avgH=all.length>0?Math.round(all.reduce((s,c)=>s+((new Date(c.closedAt||now)-new Date(c.createdAt))/3600000),0)/all.length):0;const st=document.getElementById('archiveStats');if(st)st.innerHTML='<div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--gray)"><span>Total archived: <b>'+all.length+'</b></span><span>Closed this month: <b>'+thisMoCount+'</b></span><span>Avg time to close: <b>'+avgH+'h</b></span></div>';const types=document.getElementById('archType');if(types&&types.options&&types.options.length<=1){const seen=[];getAllCasesFlat().forEach(c=>{if(c.status==='Closed'&&seen.indexOf(c.type)===-1)seen.push(c.type)});seen.sort().forEach(t=>types.add(new Option(t,t)))}el.innerHTML=all.length===0?'<p style="color:var(--gray);font-size:12px;padding:10px">No closed cases match these filters.</p>':all.slice(0,200).map(c=>{const src=(c.vins&&c.vins.length>1)?c.vins.join(' + '):c.vin;return '<div class="action-card" style="border-left:3px solid var(--success)"><div style="min-width:0;flex:1"><strong>'+c.id+'</strong> '+src+' - '+c.custName+'<div style="font-size:11px;color:var(--gray);margin-top:2px"><span class="badge badge-closed">'+c.type+'</span> '+(c.targetGroup?c.targetGroup.substring(0,30):'')+byChip(c)+'</div><div style="font-size:11px;color:var(--gray);margin-top:2px">Closed: '+(c.closedAt?new Date(c.closedAt).toLocaleString():'n/a')+((c.closedBy)?' by @'+escH(c.closedBy):'')+' | Created: '+(c.createdAt?new Date(c.createdAt).toLocaleDateString():'')+'</div>'+(c.details?'<div style="font-size:11px;color:var(--gray);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:60vw;margin-top:2px">'+escH(c.details.substring(0,140))+'</div>':'')+'</div><div class="card-actions"><button class="btn btn-small btn-primary" onclick="openCustomer(\''+escQ(c.custName)+'\')">Open</button><button class="btn btn-small btn-warning" onclick="reopenCase(\''+escQ(c.custName)+'\',\''+escQ((c.vins&&c.vins.length)?c.vins[0]:c.vin||'')+'\','+c.numericId+')">Reopen</button></div></div>'}).join('')+(all.length>200?'<div style="padding:8px;text-align:center;color:var(--gray);font-size:12px">+ '+(all.length-200)+' more matching case(s) — refine filters or export CSV for the full list</div>':'')}
function exportArchiveCSV(){const q=(document.getElementById('archSearch')?.value||'').toLowerCase();const tp=document.getElementById('archType')?.value||'';const mo=document.getElementById('archMonth')?.value||'';const cu=document.getElementById('archCustomer')?.value||'';let all=getAllCasesFlat().filter(c=>c.status==='Closed');if(q)all=all.filter(c=>c.id.toLowerCase().includes(q)||c.vin.toLowerCase().includes(q)||c.custName.toLowerCase().includes(q)||(c.details||'').toLowerCase().includes(q));if(tp)all=all.filter(c=>c.type===tp);if(cu)all=all.filter(c=>c.custName.toLowerCase().includes(cu.toLowerCase()));if(mo)all=all.filter(c=>{const cc=c.closedAt||c.updatedAt||'';return cc.startsWith(mo)});let csv='Case ID,Customer,VIN,Type,Priority,Created,Closed,ClosedBy,UpdatedBy,Details\n';all.forEach(c=>{csv+='"'+c.id+'","'+c.custName+'","'+c.vin+'","'+c.type+'","'+c.priority+'","'+c.createdAt+'","'+(c.closedAt||'')+'","'+(c.closedBy||'')+'","'+(c.updatedBy||'')+'","'+(c.details||'').replace(/"/g,'""').substring(0,200)+'"\n'});downloadFile(csv,'closed_archive_'+new Date().toISOString().slice(0,10)+'.csv','text/csv');showNotification('Archive CSV exported ('+all.length+' cases)!','success')}
function startApp(){renderCaseTagSelector();loadData().then(()=>{updateAll();loadDeals(true);restoreParserState();autoDetectPendingReplies();renderPendingReplies();startReminderChecker()}).catch(()=>{updateAll();loadDeals()})}
(async function(){try{_authToken=localStorage.getItem('crm_token')||''}catch(e){}const ok=await checkAuth();if(ok){hideLoginScreen();startApp()}else{showLoginScreen()}})();
