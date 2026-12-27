// Dopamine Fleet Tracker runtime — Vehicle Analyzer Release 1.0 (bootstrap compatibility marker)
(function () {
  'use strict';
  const VERSION = '1.0.9';
  const KEY = 'dopamine-fleet-tracker-v1';
  const USERS = ['ㅇ발','구레긔','피콜로','ㅇ샘','영감','톩끼'];
  const ALIASES = {'GTR':'구레긔','○발':'ㅇ발','◯발':'ㅇ발','〇발':'ㅇ발','그레이트':'구레긔','픸홀':'피콜로','픽홀':'피콜로','핔홀':'피콜로','핗홀':'피콜로','픽홀':'피콜로','콜로':'피콜로','참돔':'ㅇ샘','킹황':'영감','갱서':'톩끼'};
  if (document.getElementById('dft-root')) return;
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { db = {}; }
  db = Object.assign({version:1,garages:{},snapshots:[],transactions:[],events:[],seen:[],settings:{auto:true}},db);
  db.settings = Object.assign({auto:true},db.settings || {});
  let auctionBusy=false;
  let selected = 'ㅇ발';
  let message = '차고 팝업을 열고 참가자를 선택해 저장하세요.';
  let lastRefresh={status:'idle',stage:'idle',message:null,results:[]};
  let lastCaptureFailure=null;
  let pendingQuotaSave=false;
  let collapsed = true;
  const root = document.createElement('div');
  root.id = 'dft-root';
  const shadow = root.attachShadow({mode:'open'});
  const clean = s => String(s || '').replace(/\s+/g,' ').trim();
  const who = s => ALIASES[clean(s)] || clean(s);
  const date = () => new Date().toISOString();
  const toKst = utc => { const ms=Date.parse(utc||'');return Number.isFinite(ms)?new Date(ms+9*60*60*1000).toISOString().replace('Z','+09:00'):null; };
  const save = () => localStorage.setItem(KEY,JSON.stringify(db));
  function saveGarageOrDefer(){
    try{save();pendingQuotaSave=false;return true;}
    catch(e){
      if(e?.name==='QuotaExceededError'||/quota|storage full|저장.*초과/i.test(String(e?.message||e))){
        pendingQuotaSave=true; // preserve current scan in memory; do not delete unsent history
        return false;
      }
      throw e;
    }
  }
  const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g,c => {
    if (c === '&') return '&amp;';
    if (c === '<') return '&lt;';
    if (c === '>') return '&gt;';
    if (c === '"') return '&quot;';
    return '&#39;';
  });
  function note(s) { message = s; render(); }
  function panels() {
    const selectors = '[role="dialog"],[aria-modal="true"],[class*="modal"],[class*="Modal"],[class*="popup"],[class*="Popup"]';
    return [...document.querySelectorAll(selectors)].filter(e => e !== root && !root.contains(e) && e.getClientRects().length);
  }
  function garageOwnerFromText(raw) {
    const t=String(raw||'').replace(/\s+/g,'').replace(/[\u200b-\u200d\ufeff]/g,'');
    const names=[...Object.keys(ALIASES),...USERS].sort((a,b)=>b.length-a.length);
    for(const name of names) {
      if(t.includes(name+'의차고')||t.includes(name+'차고')) return who(name);
    }
    return null;
  }
  function garageTitleCandidates() {
    const found=[];
    const els=document.querySelectorAll('h1,h2,h3,h4,h5,div,span,strong,b,p');
    for(const el of els) {
      if(el===root||root.contains(el)||!el.getClientRects().length) continue;
      const r=el.getBoundingClientRect();
      if(r.width<1||r.height<1||r.bottom<0||r.top>innerHeight) continue;
      const t=(el.textContent||'').replace(/[\u200b-\u200d\ufeff]/g,'').replace(/\s+/g,'').trim();
      if(t.length<3||t.length>55||!t.includes('의차고')) continue;
      const owner=garageOwnerFromText(t);
      found.push({text:t,owner,top:Math.round(r.top),length:t.length,area:Math.round(r.width*r.height)});
    }
    return found.sort((a,b)=>a.length-b.length||a.area-b.area||a.top-b.top).slice(0,12);
  }
  function currentGarageOwner() {
    const titles=garageTitleCandidates();
    return titles.find(x=>x.owner)?.owner||null;
  }
  function showDiagnostics() {
    const screen=tradeScreen();
    if(screen) {
      const saved=db.transactions.filter(x=>x.screen===screen.type);
      const samples=saved.filter(x=>/출고|거래|매입/.test(x.raw||'')).slice(0,3);
      const lines=['원문 진단 v'+VERSION,'화면: '+screen.type,'저장: '+saved.length+'건',
        ...samples.map((x,i)=>'샘플'+(i+1)+': '+JSON.stringify(x.raw).slice(0,360)),
        '샘플 해석: '+samples.map(x=>{const p=parseTradeEntry(x.raw,screen.type);return p?JSON.stringify({seller:p.seller,model:p.model,stars:p.stars}):'실패';}).join(' / ')];
      note(lines.join(' | '));
      return;
    }
    const titles=garageTitleCandidates();
    const p=activeGaragePanel();
    note(['진단 v'+VERSION,'제목 후보: '+titles.length,
      ...titles.map(x=>x.text+' => '+(x.owner||'미인식')),
      '차고 영역: '+(p?'찾음':'없음'),
      '현재 소유주: '+(currentGarageOwner()||'미인식')].join(' / '));
  }
  function activeGaragePanel() {
    const visible=el=>!!(el&&el.getClientRects().length);
    const all=panels();
    // Select the complete dialog, not a nested card or an inner popup-like component.
    const titled=[...document.querySelectorAll('h1,h2,h3,h4,header,div,span')]
      .filter(el=>visible(el)&&el.children.length<5&&
        garageOwnerFromText(el.textContent||'')&&
        (el.textContent||'').length<160);
    for(const title of titled) {
      const owner=garageOwnerFromText(title.textContent);
      let ancestor=title;
      for(let i=0;i<12&&ancestor.parentElement;i++) {
        ancestor=ancestor.parentElement;
        if(!visible(ancestor)) break;
        const text=ancestor.textContent||'';
        if(/보유\s*차량/.test(text)&&/최고\s*★/.test(text)&&text.length<30000) {
          if(owner) return ancestor;
        }
      }
    }
    const candidates=all.filter(el=>/보유\s*차량/.test(el.textContent||'')&&/최고\s*★/.test(el.textContent||''));
    return candidates.sort((a,b)=>(b.textContent||'').length-(a.textContent||'').length)[0]||null;
  }
  function panel() {
    return activeGaragePanel()||panels().sort((a,b)=>(b.textContent||'').length-(a.textContent||'').length)[0]||null;
  }
  function detectOwner(p) {
    if(!p) return null;
    return currentGarageOwner();
  }
  function expectedTotal(p) {
    const m=(p?.innerText||'').match(/보유\s*차량\s*[·•:]?\s*(\d+)\s*대/);
    return m ? Number(m[1]) : null;
  }
  function readStar5Ers(raw,stars,qty,breakdown){
  const count=stars!==5?0:qty===1?1:Array.isArray(breakdown)&&breakdown.reduce((n,b)=>n+b.qty,0)===qty?breakdown.filter(b=>b.stars===5).reduce((n,b)=>n+b.qty,0):null;
  if(count===0)return {star5Count:0,ersBonuses:[],ersStatus:'not-applicable'};
  const re=/\bERS\s*(?:(?:효율|에너지)\s*)?(?:(?:증가|보너스)\s*)?[:：]?\s*\+?\s*(\d{1,3})\s*%(?!\s*[~～–—-]\s*\d)/gi;
  const matches=[...String(raw||'').matchAll(re)];
  const values=matches.map(m=>Number(m[1]));
  const valid=values.every(v=>Number.isInteger(v)&&v>=10&&v<=100);
  // A grouped card with an unknown count or an unequal label count cannot identify all individual cars.
  const confirmed=count!==null&&count>0&&valid&&values.length===count;
  const evidence=matches.slice(0,12).map(m=>m[0].replace(/\s+/g,' ').trim().slice(0,100));
  return {star5Count:count,ersBonuses:confirmed?values:count===null?[]:Array(count).fill(null),ersStatus:confirmed?'collected':!matches.length?'not-visible':'ambiguous',ersEvidence:evidence};
}
  // The official baseline is dated evidence, never a recognition whitelist.
  const CATALOG_BASELINE = {"R":["현대 캐스퍼","쉐보레 스파크","대우 티코","대우 다마스","현대 포터","기아 레이 EV","두산 굴삭기","폭스바겐 폴로","기아 엘란","현대 스쿠프"],"S":["현대 쏘나타","쉐보레 말리부","현대 아이오닉 5","제네시스 G70","현대 아반떼 N","현대 싼타페","쉐보레 콜로라도","볼보 XC40","토요타 GR86","기아 스팅어","기아 K5"],"SR":["BMW M3","BMW M4","포르쉐 718","포드 머스탱 GT","쉐보레 콜벳","벤츠 G바겐","테슬라 사이버트럭","아우디 RS6 아반트","토요타 수프라","현대 아이오닉 6 N","캐터필러 불도저","현대 제네시스 쿠페","테슬라 모델 S"],"SSR":["제네시스 마그마 GT","페라리 458 이탈리아","람보르기니 아벤타도르","포르쉐 911","아우디 R8","닛산 GT-R R35","볼보 P1800","테슬라 로드스터","페라리 루체","벤츠 AMG GT R","애스턴마틴 DB12","BMW M5 E60"]};
  const BASELINE_DATE = '2026-12-20';
  const canonicalText=s=>clean(String(s||'').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF\uFE0F]/g,''));
  const specialKind=s=>/이벤트|EVENT|한정|LIMITED|콜라보|COLLAB/i.test(s)?'event':/히든|HIDDEN|핫딜|HOT\s*DEAL/i.test(s)?'hidden':/특수|SPECIAL/i.test(s)?'special':null;
  function badgeInfo(raw){
    const label=canonicalText(raw);
    // Only a complete badge, not a grade-like word inside a car name.
    const compact=label.toUpperCase().replace(/이벤트|EVENT|한정|LIMITED|콜라보|COLLAB|히든|HIDDEN|핫딜|HOT\s*DEAL|특수|SPECIAL|등급|GRADE|RARITY|차량/g,'').replace(/[\s\p{P}\p{S}\p{M}]/gu,'');
    return /^(SSR|SR|S|R)$/.test(compact)?{grade:compact,variant:specialKind(label),label}:null;
  }
  function variantTag(raw){
    const label=canonicalText(raw);
    return /^(?:이벤트|EVENT|한정|LIMITED|콜라보|COLLAB|히든|HIDDEN|핫딜|HOT\s*DEAL|특수|SPECIAL)(?:\s*(?:전용|차량|CAR))?$/i.test(label.replace(/[\p{P}\p{S}]/gu,'').trim())?specialKind(label):null;
  }
  function gradeEvidence(card,head){
    const lines=head.split('\n').map(canonicalText).filter(Boolean);
    const evidence=(card.innerText||card.textContent||'').split('\n').map(badgeInfo).filter(Boolean);
    const nodes=[card,...card.querySelectorAll('[data-grade],[data-rarity],[data-variant],[data-event],[aria-label],[title],[class]')];
    for(const node of nodes){
      for(const attr of ['data-grade','data-rarity','aria-label','title']){
        const raw=node.getAttribute?.(attr);
        const b=badgeInfo(raw);
        if(b)evidence.push(b);
      }
      for(const token of String(node.getAttribute?.('class')||'').split(/\s+/)){
        const m=token.match(/^(?:grade|rarity|badge)[_-](SSR|SR|S|R)$/i);
        if(m)evidence.push({grade:m[1].toUpperCase(),variant:null,label:token});
      }
    }
    // Old inline header format: only accept a leading bare/decorated grade,
    // never search arbitrary tokens such as "모델 S" or "GT R".
    let inline=null;
    if(!evidence.length&&lines.length){
      const m=lines[0].match(/^(\S+)\s+(.+)$/);
      if(m&&badgeInfo(m[1])){inline=m[1];evidence.push(badgeInfo(inline));}
    }
    const grades=[...new Set(evidence.map(x=>x.grade))];
    const variants=[...new Set([...evidence.map(x=>x.variant),...(card.innerText||card.textContent||'').split('\n').map(variantTag),
      ...nodes.flatMap(n=>[variantTag(n.getAttribute?.('data-variant')),variantTag(n.getAttribute?.('aria-label')),variantTag(n.getAttribute?.('title')),n.getAttribute?.('data-event')==='true'?'event':null])].filter(Boolean))];
    return {grade:grades.length===1?grades[0]:null,conflict:grades.length>1||variants.length>1,
      variant:variants.length===1?variants[0]:null,inline,labels:[...new Set(evidence.map(x=>x.label))].slice(0,8)};
  }
  function vehicleIdentity(v){
    return [v.grade,canonicalText(v.model),v.stars??v.maxStars??null,...(v.variant&&v.variant!=='hidden'?[v.variant]:v.variant==='hidden'&&!v.hiddenR?['hidden']:[])].join('|');
  }
  function catalogIdentity(v){
    return JSON.stringify([v.grade,canonicalText(v.model),v.variant||(v.hiddenR?'hidden':'')]);
  }
  function hiddenRModel(raw,summaryRe){
    const head=String(raw||'').split(summaryRe)[0].split('\n').map(canonicalText).filter(Boolean);
    for(const model of ['기아 엘란','현대 스쿠프']){
      if(head.includes(model)||head.some((line,i)=>line+' '+head[i+1]===model))return model;
    }
    return null;
  }
  function cardHeader(card,summaryRe){
    const text=card.innerText||card.textContent||'';
    const summary=text.match(summaryRe);
    if(!summary)return null;
    const head=text.slice(0,summary.index);
    const info=gradeEvidence(card,head);
    const hidden=hiddenRModel(text,summaryRe);
    if(info.conflict||(hidden&&info.grade&&info.grade!=='R'))return {conflict:true};
    const grade=info.grade||(hidden?'R':null);
    if(!grade)return null;
    const lines=head.split('\n').map(canonicalText).filter(Boolean);
    if(info.inline)lines[0]=lines[0].slice(info.inline.length).trim();
    const names=lines.filter(x=>x&&!badgeInfo(x)&&!variantTag(x)&&
      !/^(?:ERS\b|⚡|탑승\s*중|대표\s*차량|보유\s*차량|차고|최고\s*★)/.test(x)&&
      !/^\d+\s*(?:RP|E)$/.test(x));
    // A title is one line (full name) or two lines (maker + model).
    // Refuse ambiguous outer dialog text instead of guessing a new model.
    const model=hidden||((names.length===1||names.length===2)?names.join(' '):'');
    if(!model||model.length>80||!/[\p{L}\p{N}]/u.test(model))return null;
    const variant=hidden?(info.variant==='event'?'event':'hidden'):info.variant;
    return {grade,model,hidden,variant,labels:info.labels,summary};
  }
  function mergeVehicleCatalog(previous,payload){
    const official=Object.entries(CATALOG_BASELINE).flatMap(([grade,models])=>models.map(model=>({
      grade,model,...(['기아 엘란','현대 스쿠프'].includes(model)?{variant:'hidden'}:{})
    })));
    const officialKeys=new Set(official.map(catalogIdentity));
    const observations=new Map();
    const priorCatalog=previous.vehicleCatalog;
    if(priorCatalog&&(priorCatalog.schema!=='dopamine-race-observed-catalog-v1'||!Array.isArray(priorCatalog.observed)))
      throw new Error('기존 도감 형식 확인 실패');
    for(const v of priorCatalog?.observed||[]){
      if(!v||!['R','S','SR','SSR'].includes(v.grade)||!v.model||!v.firstSeenAt||!v.lastSeenAt)
        throw new Error('기존 도감 항목 확인 실패');
      observations.set(catalogIdentity(v),v);
    }
    // Import the previous verified snapshot too, so a sold model is retained on migration.
    const ingest=snapshot=>{
      for(const p of snapshot.participants||[])for(const v of p.vehicles||[]){
        if(!['R','S','SR','SSR'].includes(v.grade)||!v.model)continue;
        const key=catalogIdentity(v),at=p.updatedAt||snapshot.generatedAt;
        if(!at||!Number.isFinite(Date.parse(at)))continue;
        const old=observations.get(key);
        const variant=v.variant||(v.hiddenR?'hidden':null);
        observations.set(key,{grade:v.grade,model:canonicalText(v.model),...(variant?{variant}:{}),
          status:officialKeys.has(key)?'official-baseline':'observed-only',
          firstSeenAt:old&&old.firstSeenAt<at?old.firstSeenAt:at,
          lastSeenAt:old&&old.lastSeenAt>at?old.lastSeenAt:at,
          gradeEvidence:[...new Set([...(old?.gradeEvidence||[]),...(v.gradeEvidence||[])])].slice(0,12)});
      }
    };
    ingest(previous);
    const before=new Set(observations.keys());
    ingest(payload);
    const observed=[...observations.values()].sort((a,b)=>catalogIdentity(a).localeCompare(catalogIdentity(b)));
    const newCount=observed.filter(v=>v.status==='observed-only'&&!before.has(catalogIdentity(v))).length;
    return {schema:'dopamine-race-observed-catalog-v1',officialBaselineDate:BASELINE_DATE,
      officialBaseline:official,observed,observedOnlyCount:observed.filter(v=>v.status==='observed-only').length,newCount};
  }
  function parseGarage(p,rejected=null) {
    if (!p) return [];
    const items=[];
    const summaryRe=/최고\s*★\s*([1-5])\s*[·•]?\s*(\d+)\s*대/;
    const reject=(raw,reason)=>{
      if(rejected&&rejected.size<12)rejected.add(reason+' '+clean(raw).slice(0,90));
    };
    const nodes=[...p.querySelectorAll('div,li,article,section,span,p')];
    const candidates=nodes.filter(el=>{
      if(el===root||root.contains(el)) return false;
      const t=el.textContent||'';
      if(!summaryRe.test(t)||t.length>650) return false;
      return ![...el.children].some(ch=>summaryRe.test(ch.textContent||''));
    });
    for(const leaf of candidates) {
      let card=leaf,header=null,headerCard=null;
      // Stop at the first complete single-model scope; a grade conflict is
      // never replaced by a broader parent. Keep unknown cards rejected.
      for(let i=0;i<=7;i++){
        const raw=card.innerText||card.textContent||'';
        if(raw.length>650||(raw.match(/최고\s*★\s*[1-5]\s*[·•]?\s*\d+\s*대/g)||[]).length!==1)break;
        if(/보유\s*차량/.test(raw))break;
        const candidate=cardHeader(card,summaryRe);
        if(candidate?.conflict){header=candidate;break;}
        if(candidate){
          if(header&&(candidate.model!==header.model||candidate.grade!==header.grade))break;
          header=candidate;headerCard=card;
        }else if(header)break;
        if(!card.parentElement||card.parentElement===p)break;
        const parent=card.parentElement;
        const next=parent.innerText||parent.textContent||'';
        if(next.length>650||(next.match(/최고\s*★\s*[1-5]\s*[·•]?\s*\d+\s*대/g)||[]).length!==1||/보유\s*차량/.test(next))break;
        card=parent;
      }
      if(headerCard&&!header?.conflict)card=headerCard;
      const t=card.innerText||card.textContent||'';
      if(!header||header.conflict){reject(t,header?.conflict?'등급/유형 충돌:':'등급/차종 미인식:');continue;}
      const {grade,model,hidden,variant,labels,summary}=header;
      const lines=t.split(/\n/).map(clean).filter(Boolean);
      const ix=lines.findIndex(x=>summaryRe.test(x));
      if(ix<0){reject(t,'성급 요약 미인식:');continue;}
      const qty=Number(summary[2]),stars=Number(summary[1]);
      const breakdown=[];
      for(const m of lines.slice(ix+1).join(' ').matchAll(/([1-5])\s*성\s*[×x]\s*(\d+)/g))
        breakdown.push({stars:Number(m[1]),qty:Number(m[2])});
      const verifiedBreakdown=breakdown.reduce((n,x)=>n+x.qty,0)===qty?breakdown:[];
      let ers=readStar5Ers(t,stars,qty,verifiedBreakdown);
      if(stars===5){
        // A badge may sit beside the title/summary rather than inside the first matched card.
        // Never read a second model's summary or the whole dialog.
        let scope=card;
        for(let i=0;i<3&&scope.parentElement&&scope.parentElement!==p;i++){
          const parent=scope.parentElement;
          const raw=parent.innerText||parent.textContent||'';
          if(raw.length>1000||(raw.match(/최고\s*★\s*[1-5]\s*[·•]?\s*\d+\s*대/g)||[]).length!==1)break;
          scope=parent;
          const candidate=readStar5Ers(raw,stars,qty,verifiedBreakdown);
          if(ers.ersStatus==='not-visible'&&candidate.ersStatus!=='not-visible')ers=candidate;
          else if(ers.ersStatus==='collected'&&candidate.ersStatus!=='collected')break;
          else if(ers.ersStatus==='ambiguous'&&candidate.ersStatus==='collected')ers=candidate;
          if(ers.ersStatus==='collected')break;
        }
      }
      items.push({grade,model,stars,qty,breakdown:verifiedBreakdown,...ers,...(hidden&&variant==='hidden'?{hiddenR:true}:{}),...(variant?{variant}:{}),gradeEvidence:labels});
    }
    const map=new Map();
    for(const v of items) map.set(vehicleIdentity(v),v);
    return [...map.values()];
  }
  function differences(a,b) {
    const x = new Map(a.map(v=>[vehicleIdentity(v),v.qty]));
    const y = new Map(b.map(v=>[vehicleIdentity(v),v.qty]));
    return [...new Set([...x.keys(),...y.keys()])].map(k=>({key:k,delta:(y.get(k)||0)-(x.get(k)||0)})).filter(v=>v.delta);
  }
  let collecting = false;
  const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
  function scrollContainer(p) {
    const nodes = [p,...p.querySelectorAll('*')];
    const possible = nodes.filter(el => {
      const cs = getComputedStyle(el);
      return el.scrollHeight > el.clientHeight + 12 &&
        el.clientHeight > 65 && /(auto|scroll)/.test(cs.overflowY);
    });
    return possible.sort((a,b) => (b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0] || null;
  }
  async function captureGarage(silent=false, ownerOverride=null) {
    lastCaptureFailure=null;
    if(collecting){lastCaptureFailure='이미 수집 중';return false;}
    const p=activeGaragePanel(),observedOwner=currentGarageOwner(),actual=ownerOverride||observedOwner;
    if(!p){lastCaptureFailure='차고 팝업 인식 실패';return false;}
    if(!actual||(ownerOverride&&observedOwner!==ownerOverride)){
      lastCaptureFailure='소유주 불일치: 요청 '+ownerOverride+', 화면 '+observedOwner;return false;
    }
    if (actual !== selected) { selected=actual; render(); }
    collecting = true;
    const scroll = scrollContainer(p);
    const oldTop = scroll ? scroll.scrollTop : 0;
    const seen = new Map(), rejected=new Set();
    const collect = () => {
      for (const v of parseGarage(p,rejected)) {
        const key=vehicleIdentity(v),old=seen.get(key);
        if(old&&old.qty===v.qty&&JSON.stringify(old.breakdown)===JSON.stringify(v.breakdown)){
          if(old.ersStatus==='conflicting'){continue;}
          if(old.ersStatus==='collected'&&v.ersStatus==='collected'&&JSON.stringify([...old.ersBonuses].sort((a,b)=>a-b))!==JSON.stringify([...v.ersBonuses].sort((a,b)=>a-b))){
            seen.set(key,{...v,ersBonuses:Array(v.star5Count).fill(null),ersStatus:'conflicting',ersEvidence:[...(old.ersEvidence||[]),...(v.ersEvidence||[])].slice(0,12)});continue;
          }
          if(old.ersStatus==='collected'&&v.ersStatus!=='collected')continue;
        }
        seen.set(key,v);
      }
    };
    let complete = !scroll;
    try {
      if (!silent) note(actual+' 차고 전체 차량 수집 중…');
      collect();
      if (scroll) {
        scroll.scrollTop = 0;
        await pause(180);
        collect();
        let stable = 0;
        for (let i=0;i<160;i++) {
          if (!p.isConnected || !scroll.isConnected) break;
          const before = scroll.scrollTop;
          const step = Math.max(100,Math.floor(scroll.clientHeight*0.75));
          scroll.scrollTop = Math.min(scroll.scrollHeight, before+step);
          await pause(120);
          collect();
          if (scroll.scrollTop === before) stable++;
          else stable=0;
          if (stable >= 2 && scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight-5) {complete=true;break;}
        }
      }
      const cars = [...seen.values()];
      const total=cars.reduce((n,v)=>n+v.qty,0);
      const expected=expectedTotal(p);
      if (!complete || !p.isConnected) {
        lastCaptureFailure='스크롤 완료 실패 '+cars.length+'종';if(!silent)note(lastCaptureFailure);return false;
      }
      const rejectionHint=rejected.size?' · 미인식 후보: '+[...rejected].slice(0,2).join(' / '):'';
      if (expected===null) {lastCaptureFailure='보유 수량 미확인'+rejectionHint;if(!silent)note(lastCaptureFailure);return false;}
      if (!cars.length && expected!==0) {lastCaptureFailure='차량 카드 0건 인식'+rejectionHint;if(!silent)note(lastCaptureFailure);return false;}
      if (total!==expected) {lastCaptureFailure='수량 불일치: 게임 '+expected+'대 / 인식 '+total+'대'+rejectionHint;if(!silent)note(lastCaptureFailure);return false;}
      const prev = db.garages[actual]?.vehicles || [];
      const changes = differences(prev,cars);
      const at = date();
      if (prev.length && !changes.length) {
        // A successful scan counts as a new scan even when ownership is unchanged.
        // Keep change snapshots/events unchanged; update only last-confirmed scan time.
        db.garages[actual] = {...db.garages[actual],vehicles:cars,updatedAt:at,source:'full-popup-scroll'};
        saveGarageOrDefer();
        if (!silent) note(actual+' 차고 변경 없음 ('+cars.length+'종 / '+total+'대) · 조회 '+toKst(at));
        return true;
      }
      db.garages[actual] = {vehicles:cars,updatedAt:at,source:'full-popup-scroll'};
      db.snapshots.push({user:actual,at,vehicles:cars,changes});
      if (prev.length && changes.length) db.events.push({user:actual,at,changes,note:'변동 원인 미확정'});
      db.snapshots = db.snapshots.slice(-800);
      db.events = db.events.slice(-800);
      saveGarageOrDefer();
      selected = actual;
      if (!silent) note(actual+' 전체 수집 '+cars.length+'종 / '+total+'대 저장, 변경 '+changes.length+'건');
      return true;
    } catch(e) {
      lastCaptureFailure='차고 수집 오류: '+String(e?.message||e);if(!silent)note(lastCaptureFailure);return false;
    } finally {
      if (scroll && scroll.isConnected) scroll.scrollTop = oldTop;
      collecting = false;
    }
  }
  function resetGarageTest() {
    if(fleetRefreshing||collecting){note('수집 진행 중에는 초기화할 수 없습니다.');return;}
    if(!window.confirm('6명 차고 저장정보와 차고 변동 기록을 초기화할까요? 거래 원문과 거래 기록은 유지됩니다.'))return;
    const backupKey='dopamine-fleet-backup-'+Date.now();
    try {
      localStorage.setItem(backupKey,JSON.stringify(db));
      db.garages={};db.snapshots=[];db.events=[];
      save();
      note('차고 테스트 초기화 완료. 기존 전체 데이터 백업: '+backupKey+' / 거래 기록 유지. 전체 차고 갱신을 누르세요.');
    }catch(e){note('백업 실패로 초기화 취소: '+String(e.message||e));}
  }
  let fleetRefreshing=false;
  function participantRows() {
    const names=[...new Set([...Object.keys(ALIASES),...USERS])].sort((a,b)=>b.length-a.length);
    const buttons=[...document.querySelectorAll('button,[role="button"]')].filter(b=>
      b.getClientRects().length&&/차고\s*구경/.test(clean(b.innerText||b.textContent))&&clean(b.innerText||b.textContent).length<30);
    return buttons.map(button=>{
      let row=button.parentElement,owner=null;
      for(let n=0;n<12&&row;n++,row=row.parentElement){
        const t=clean(row.innerText||row.textContent);
        const matches=names.filter(name=>t.includes(name));
        const distinct=[...new Set(matches.map(who))];
        const buttonCount=[...row.querySelectorAll('button,[role="button"]')].filter(b=>/차고\s*구경/.test(clean(b.innerText||b.textContent))&&clean(b.innerText||b.textContent).length<30).length;
        if(distinct.length===1&&buttonCount===1){owner=distinct[0];break;}
        if(buttonCount>1)break;
      }
      return {button,owner};
    });
  }
  async function waitForGarage(owner,timeout=6000) {
    const start=Date.now();
    while(Date.now()-start<timeout){
      const p=activeGaragePanel();
      if(p&&p.getClientRects().length&&currentGarageOwner()===owner)return p;
      await pause(150);
    }
    return null;
  }
  function closeGarage(p) {
    if(!p)return false;
    const buttons=[...p.querySelectorAll('button')];
    const btn=buttons.find(b=>/닫기/.test(clean(b.innerText||b.textContent))||b.getAttribute('aria-label')==='Close');
    if(!btn)return false;
    btn.click();return true;
  }
  const GH_TOKEN_KEY='dopamine-fleet-github-token-v1';
  const GH_FILE_API='https://api.github.com/repos/tnsdudhaha-ops/dopamine-race-auto/contents/data/latest-garages.json';
  function aiGaragePayload(){
    const generatedAt=date();
    return {schema:'dopamine-race-garages-ai-v1',generatedAt,generatedAtKst:toKst(generatedAt),timeZone:'Asia/Seoul',
      source:'도파민레이스 차량 추적기',trackerVersion:VERSION,
      participants:USERS.map(user=>{
        const g=db.garages[user];
        const vehicles=(g?.vehicles||[]).map(v=>({
          grade:v.grade,model:v.model,...(v.hiddenR===true?{hiddenR:true}:{}),...(v.variant?{variant:v.variant}:{}),gradeEvidence:v.gradeEvidence||[],maxStars:Number(v.stars),
          quantity:Number(v.qty),starBreakdown:Array.isArray(v.breakdown)?v.breakdown:[],
          star5Count:v.star5Count??(v.stars===5?(v.qty===1?1:null):0),
          ersBonuses:Array.isArray(v.ersBonuses)?v.ersBonuses:[],
          ersStatus:v.ersStatus||(v.stars===5?'not-collected':'not-applicable'),
          ersEvidence:Array.isArray(v.ersEvidence)?v.ersEvidence:[]
        }));
        return {user,updatedAt:g?.updatedAt||null,updatedAtKst:toKst(g?.updatedAt),modelCount:vehicles.length,
          vehicleCount:vehicles.reduce((n,v)=>n+v.quantity,0),vehicles};
      })};
  }
  function base64Utf8(s){
    const bytes=new TextEncoder().encode(s);
    let binary='';
    for(let i=0;i<bytes.length;i+=8192)
      binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(binary);
  }
  function downloadAiGarageJson(payload){
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;link.download='dopamine-race-garages-'+payload.generatedAt.replace(/[:.]/g,'-')+'.json';
    document.body.appendChild(link);
    try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    return link.download;
  }

  // Use the Tampermonkey cross-origin transport; keep credentials browser-local.
  function ghRequest(method,token,body=null){
    const headers={'Accept':'application/vnd.github+json','Authorization':'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28'};
    if(body!==null)headers['Content-Type']='application/json';
    const parse=(status,raw)=>{let data=null;try{data=JSON.parse(raw||'null');}catch(_){}return {status,data};};
    if(typeof GM_xmlhttpRequest==='function')return new Promise((resolve,reject)=>{
      try{GM_xmlhttpRequest({method,url:GH_FILE_API,headers,...(body===null?{}:{data:body}),timeout:20000,
        onload:r=>resolve(parse(r.status,r.responseText)),
        onerror:()=>reject(new Error('GitHub 네트워크/권한 연결 실패')),
        ontimeout:()=>reject(new Error('GitHub 접속 시간 초과'))});}
      catch(e){reject(new Error('GitHub 요청 실패: '+String(e?.message||e)));}
    });
    return fetch(GH_FILE_API,{method,headers,...(body===null?{}:{body}),cache:'no-store'}).then(async r=>parse(r.status,await r.text()));
  }
  async function uploadAiGarageJson(payload,token){
    const prior=await ghRequest('GET',token);
    if(prior.status!==200)throw new Error('GitHub 기존 원본 HTTP '+prior.status+' · '+String(prior.data?.message||''));
    const sha=prior.data?.sha;
    if(prior.status===200&&!sha)throw new Error('기존 원본 SHA 확인 실패');
    let previous={participants:[]};
    if(prior.status===200){
      if(prior.data?.encoding!=='base64'||typeof prior.data.content!=='string')throw new Error('기존 차고 원문 확인 실패');
      previous=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(prior.data.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));
      if(previous.schema!=='dopamine-race-garages-ai-v1'||!Array.isArray(previous.participants))throw new Error('기존 차고 형식 확인 실패');
    }
    payload.vehicleCatalog=mergeVehicleCatalog(previous,payload);
    const body={message:'Update latest garages and observed catalog '+payload.generatedAt,content:base64Utf8(JSON.stringify(payload,null,2)),branch:'main'};
    if(sha)body.sha=sha;
    const saved=await ghRequest('PUT',token,JSON.stringify(body));
    if(saved.status!==200&&saved.status!==201)throw new Error('GitHub 업로드 HTTP '+saved.status+' · '+String(saved.data?.message||''));
    if(!saved.data?.content?.sha)throw new Error('GitHub 저장 응답 검증 실패');
    return true;
  }

  function ensureGhToken(){
    if(localStorage.getItem(GH_TOKEN_KEY))return true;
    // Prompt before the first await: mobile browsers can reject a delayed prompt.
    const input=(window.prompt('GitHub 차고 업로드 토큰을 이 브라우저에 입력하세요 (Contents 읽기/쓰기). 채팅에 공유하지 마세요.')||'').trim();
    if(!input)return false;
    localStorage.setItem(GH_TOKEN_KEY,input);return true;
  }
  async function publishAiGarageJson(){
    const payload=aiGaragePayload(),token=localStorage.getItem(GH_TOKEN_KEY)||'';
    if(!token){note('GitHub 인증 토큰 없음');return false;}
    note('6/6명 수집 완료 · GitHub 업로드 중…');
    try{
      await uploadAiGarageJson(payload,token);
      const vehicles=payload.participants.flatMap(p=>p.vehicles);
      const knownStar5=vehicles.reduce((n,v)=>n+(v.star5Count??(v.maxStars===5?1:0)),0);
      const captured=vehicles.reduce((n,v)=>n+v.ersBonuses.filter(Number.isInteger).length,0);
      const unknownStar5=vehicles.some(v=>v.maxStars===5&&v.star5Count===null);
      note('GitHub 자동 업로드 성공 · '+toKst(payload.generatedAt)+' · 총 '+payload.participants.reduce((n,p)=>n+p.vehicleCount,0)+'대 · 신규 관측 도감 '+payload.vehicleCatalog.newCount+'종 (누적 '+payload.vehicleCatalog.observedOnlyCount+'종) · ERS '+captured+'/'+knownStar5+'대'+(unknownStar5?' (★5 수량 일부 미확정)':'')+(captured<knownStar5||unknownStar5?' · ERS 미확인 있음':'')+(pendingQuotaSave?' · ⚠ 로컬 저장공간 초과: GitHub 업로드 완료, 브라우저 저장 보류':''));
      return true;
    }catch(e){
      const err=String(e?.message||e);
      if(/HTTP 401/.test(err))localStorage.removeItem(GH_TOKEN_KEY);
      try{downloadAiGarageJson(payload);}catch(_){}
      note('GitHub 업로드 실패: '+err+' · 로컬 백업 확인');
      return false;
    }
  }

  function rowsReady(rows){return rows.length===6&&rows.every(x=>x.owner)&&new Set(rows.map(x=>x.owner)).size===6;}
  function navButton(re){
    return [...document.querySelectorAll('button,[role="button"],[role="tab"],a')]
      .find(el=>el.getClientRects().length&&!el.disabled&&clean(el.innerText||el.textContent).length<36&&re.test(clean(el.innerText||el.textContent)))||null;
  }
  async function awaitRows(ms=3200){
    const start=Date.now();
    while(Date.now()-start<ms){const r=participantRows();if(rowsReady(r))return r;await pause(180);}
    return participantRows();
  }
  async function findRows(){
    let rows=participantRows();if(rowsReady(rows))return rows;
    const garage=activeGaragePanel();
    if(garage&&closeGarage(garage)){note('열린 차고 닫는 중…');await pause(250);rows=participantRows();if(rowsReady(rows))return rows;}
    let tab=navButton(/참가자\s*현황/);
    if(tab){note('참가자 현황으로 이동 중…');tab.click();rows=await awaitRows();if(rowsReady(rows))return rows;}
    const shop=navButton(/(?:^|\s)상점\s*$/);
    if(shop){note('상점 화면 이동 중…');shop.click();await pause(400);tab=navButton(/참가자\s*현황/);
      if(tab){tab.click();rows=await awaitRows();if(rowsReady(rows))return rows;}
      rows=await awaitRows(1000);
    }
    return rows;
  }
  function done(status,stage,msg,results){
    lastRefresh={status,ok:status==='success',stage,message:msg,timeKst:toKst(date()),results:results||[]};
    note(msg);return lastRefresh;
  }
  async function refreshAllGarages() {
    const garageUrl='https://dopamine-race-server2.jihwan1010.chatgpt.site/?view=shop';
    if(window.location.origin!==new URL(garageUrl).origin){
      window.open(garageUrl,'_blank','noopener');
      note('새 서버 상점에서 차량 추적기의 차고 갱신을 실행하세요.');
      return {ok:false,stage:'redirect',message:'새 서버 상점으로 이동'};
    }
    if(auctionBusy||fleetRefreshing||collecting)return {ok:false,stage:'busy',message:'이미 수집 중'};
    if(!ensureGhToken())return done('failed','auth','GitHub 업로드 토큰이 없어 갱신하지 않았습니다');
    pendingQuotaSave=false;
    fleetRefreshing=true;lastRefresh={status:'running',stage:'navigate',message:'차고 갱신 시작',results:[]};
    const results=[];let successes=0;
    try{
      const initial=await findRows();
      if(!rowsReady(initial))return done('failed','navigation','참가자 인식 실패 '+initial.filter(x=>x.owner).length+'/6 · 상점 → 참가자 현황 화면 확인',results);
      for(let i=0;i<initial.length;i++){
        const owner=initial[i].owner;note('차고 수집 '+(i+1)+'/6 · '+owner);
        const row=participantRows().find(x=>x.owner===owner);
        if(!row||!row.button.isConnected){results.push({owner,ok:false,reason:'행 없음'});continue;}
        row.button.click();const p=await waitForGarage(owner);
        if(!p){results.push({owner,ok:false,reason:'차고 팝업/소유주 확인 실패'});continue;}
        await pause(250);const ok=await captureGarage(true,owner);
        const garage=db.garages[owner];
        const reason=ok?garage.vehicles.length+'종/'+garage.vehicles.reduce((n,v)=>n+v.qty,0)+'대 · ERS '+garage.vehicles.reduce((n,v)=>n+(v.ersBonuses||[]).filter(Number.isInteger).length,0)+'/'+garage.vehicles.reduce((n,v)=>n+(v.star5Count??(v.stars===5?1:0)),0)+'대'+(garage.vehicles.some(v=>v.stars===5&&v.star5Count===null)?' (★5 수량 일부 미확정)':''):(lastCaptureFailure||'차량 수집 실패');
        results.push({owner,ok:!!ok,reason});if(ok)successes++;
        note((i+1)+'/6 '+owner+' '+(ok?'저장':'실패')+' · '+reason);
        if(!closeGarage(p)){results.push({owner,ok:false,reason:'차고 닫기 실패'});break;}
        await pause(350);
      }
      if(successes!==6)return done('failed','scanning','차고 갱신 실패 '+successes+'/6 · '+results.filter(r=>!r.ok).map(r=>r.owner+': '+r.reason).join(' / ')+' · 원본 업로드 보류',results);
      const uploaded=await publishAiGarageJson();
      return done(uploaded?'success':'failed','upload',message,results);
    }catch(e){return done('failed','exception','차고 갱신 예외: '+String(e?.message||e),results);}
    finally{fleetRefreshing=false;}
  }
  function tradeScreen() {
    const titles=['전체 공지','유저장터 거래현황 전체보기','딜러 매입 현황 전체보기'];
    const headings=[...document.querySelectorAll('h1,h2,h3,h4,div,span,strong')].filter(el=>{
      if(el===root||root.contains(el)||!el.getClientRects().length) return false;
      const t=(el.textContent||'').trim();
      return t.length<45&&titles.includes(t);
    });
    for(const h of headings) {
      let node=h;
      for(let i=0;i<12&&node.parentElement;i++) {
        node=node.parentElement;
        const t=node.innerText||'';
        if(t.length>250000) break;
        if(/(?:\d{2}\.\d{2}\.\d{2}\.?\s*\d{2}:\d{2}|차량출고|거래 완료|매입)/.test(t)&&t.length>80)
          return {type:h.textContent.trim(),container:node};
      }
    }
    return null;
  }
  function tradeRows(container) {
    const rows=[];
    const nodes=[...container.querySelectorAll('div,li,article,section')].filter(el=>el!==root&&!root.contains(el));
    const valid=t=>/(\d{2}\.\d{2}\.\d{2}\.?\s*\d{2}:\d{2})/.test(t)&&/(차량출고|거래\s*완료|매입|출고|성사)/.test(t)&&/(★\s*[1-5]|⚡\s*\d+)/.test(t);
    for(const el of nodes){
      const t=(el.innerText||el.textContent||'').trim();
      if(t.length<25||t.length>1000||!valid(t))continue;
      if([...el.children].some(ch=>{const ct=(ch.innerText||ch.textContent||'').trim();return ct.length>=25&&valid(ct)}))continue;
      rows.push(t);
    }
    return [...new Set(rows)];
  }
  function parseTradeEntry(raw,screen) {
    const t=clean(raw);
    const time=t.match(/(\d{2}\.\d{2}\.\d{2}\.?\s*\d{2}:\d{2})/);
    const names='그레이트|픸홀|픽홀|핔홀|핗홀|참돔|킹황|갱서|ㅇ발|○발|◯발|〇발|구레긔|피콜로|ㅇ샘|영감|톩끼';
    const pair=t.match(new RegExp('('+names+')\\s*(?:→|->)\\s*('+names+')'));
    const stars=t.match(/★\s*([1-5])/);
    let type=screen==='유저장터 거래현황 전체보기'?'market':screen==='딜러 매입 현황 전체보기'?'dealer':'notice';
    if(type==='notice') {
      if(/차량\s*출고|출고!/.test(t)) type='shipment';
      else if(/초롱이|거래\s*성사/.test(t)) type='dealer_notice';
      else return null;
    }
    let seller=null,buyer=null,model=null;
    if(type==='market'&&pair) {
      seller=who(pair[1]);buyer=who(pair[2]);
      const tail=t.slice(t.indexOf(pair[0])+pair[0].length);
      model=(tail.match(/^[\s·:]*([^★⚡]+?)\s*★\s*[1-5]/)||[])[1];
    } else if(type==='dealer') {
      const m=t.match(new RegExp('('+names+')\\s*의\\s*(.+?)\\s*★\\s*[1-5]'));
      if(m){seller=who(m[1]);model=m[2];}
    } else if(type==='shipment') {
      // Notice text: "픽홀, 제네시스 G70 출고! · ★1".
      const m=t.match(new RegExp('('+names+')\\s*[,，]\\s*(.+?)\\s*출고!?\\s*[·:]?\\s*★\\s*[1-5]'));
      if(m){seller=who(m[1]);model=m[2];}
    } else if(type==='dealer_notice') {
      const m=t.match(new RegExp('('+names+')\\s*[,，]\\s*원치\\s*않은\\s*쿨거래\\s*성사!?\\s*(.+?)\\s*⚡'));
      if(m){seller=who(m[1]);model=m[2];}
    }
    if(type==='market'&&(!seller||!model)){
      const m=t.match(new RegExp('('+names+')\\s*(?:→|->)\\s*('+names+')\\s*[·:]?\\s*([^★⚡]+?)\\s*★\\s*([1-5])'));
      if(m){seller=who(m[1]);buyer=who(m[2]);model=m[3];}
    }
    if(!seller||!model||!stars)return null;
    model=clean(model).replace(/^[·:]\s*/,'').replace(/[!·:]\s*$/,'');
    const price=t.match(/⚡\s*([\d,]+)/);
    return {type,screen,seller,buyer,model,stars:Number(stars[1]),price:price?Number(price[1].replace(/,/g,'')):null,occurredAt:time?time[1]:null,raw:t,observedAt:date(),parsed:true};
  }
  function reparseStoredTrades() {
    let updated=0;
    for(const old of db.transactions){
      if(old.parsed||!old.raw||!old.screen)continue;
      const parsed=parseTradeEntry(old.raw,old.screen);
      if(parsed){
        Object.assign(old,parsed,{observedAt:old.observedAt||parsed.observedAt});
        updated++;
      }
      old.category=classifyFeedItem(old);
    }
    if(updated)save();
    return updated;
  }
  function classifyFeedItem(item) {
    const raw=String(item.raw||'');
    if(item.screen!=='전체 공지') return 'vehicle';
    if(/차량출고|출고!|거래\s*성사|쿨거래|블로저/.test(raw)&&/★\s*[1-5]/.test(raw))return 'vehicle';
    return 'other';
  }
  function tradeScrollContainer(container) {
    const nodes=[container,...container.querySelectorAll('*')].filter(el=>el!==root&&!root.contains(el));
    return nodes.filter(el=>{
      const cs=getComputedStyle(el);
      return el.clientHeight>120&&el.scrollHeight>el.clientHeight+25&&/(auto|scroll)/.test(cs.overflowY);
    }).sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0]||null;
  }
  db.feedCheckpoints=db.feedCheckpoints||{};
  function feedTimestamp(raw) {
    const m=String(raw||'').match(/(?:^|\s)(\d{2})\.(\d{2})\.(\d{2})\.\s*(\d{2}):(\d{2})/);
    if(!m)return null;
    return '20'+m[1]+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5];
  }
  let tradeCollecting=false;
  async function captureTrades(silent=false) {
    if(tradeCollecting)return;
    const screen=tradeScreen();
    if(!screen){if(!silent)note('전체 공지 / 유저장터 / 딜러 매입 화면을 열어주세요.');return;}
    tradeCollecting=true;
    const scroll=tradeScrollContainer(screen.container);
    const oldTop=scroll?scroll.scrollTop:0;
    const found=new Set();
    const checkpoint=db.feedCheckpoints[screen.type]||null;
    const collect=()=>{for(const raw of tradeRows(screen.container))found.add(raw);};
    let complete=!scroll;
    try {
      if(!silent)note(screen.type+' 전체 내역 스크롤 수집 중…');
      collect();
      if(scroll){
        scroll.scrollTop=0;await pause(180);collect();
        let stable=0;
        for(let i=0;i<160;i++){
          if(!scroll.isConnected||!screen.container.isConnected)break;
          const before=scroll.scrollTop;
          scroll.scrollTop=Math.min(scroll.scrollHeight,before+Math.max(140,Math.floor(scroll.clientHeight*.75)));
          await pause(100);collect();
          if(scroll.scrollTop===before)stable++;else stable=0;
          if(stable>=2&&scroll.scrollTop+scroll.clientHeight>=scroll.scrollHeight-5){complete=true;break;}
        }
      }
      const reparsed=reparseStoredTrades();
      let added=0,skipped=0,rawAdded=0,parsedAdded=0,vehicleCount=0,otherCount=0,older=0,latest=null,undated=0;
      for(const raw of found){
        const stamp=feedTimestamp(raw);
        if(stamp&&(!latest||stamp>latest))latest=stamp;
        if(checkpoint&&stamp&&stamp<checkpoint&&!db.transactions.some(x=>x.screen===screen.type&&!x.parsed&&feedTimestamp(x.raw)===stamp)){older++;continue;}
        if(!stamp)undated++;
        let item=parseTradeEntry(raw,screen.type);
        if(!item) {
          // Preserve an unparsed source entry without inventing seller, car or transaction.
          const t=clean(raw);
          const tm=t.match(/(\d{2}\.\d{2}\.\d{2}\.?\s*\d{2}:\d{2})/);
          item={type:'unparsed',screen:screen.type,seller:null,buyer:null,model:null,stars:null,price:null,
            occurredAt:tm?tm[1]:null,raw:t,parsed:false,observedAt:date()};
        } else {item.parsed=true;}
        item.category=classifyFeedItem(item);
        const key='feed|'+screen.type+'|'+clean(raw);
        const old=db.transactions.find(x=>x.screen===screen.type&&!x.parsed&&stamp&&feedTimestamp(x.raw)===stamp&&clean(x.raw).length<clean(raw).length);
        if(old&&item.parsed){
          Object.assign(old,item,{observedAt:old.observedAt||item.observedAt});
          db.seen.push(key);parsedAdded++;continue;
        }
        if(db.seen.includes(key))continue;
        db.seen.push(key);db.transactions.push(item);added++;
        if(item.parsed)parsedAdded++;else rawAdded++;
        if(item.category==='vehicle')vehicleCount++;else otherCount++;
      }
      for(const item of db.transactions)if(!item.category)item.category=classifyFeedItem(item);
      db.seen=db.seen.slice(-6000);db.transactions=db.transactions.slice(-4000);
      if(complete&&latest&&undated===0)db.feedCheckpoints[screen.type]=!checkpoint||latest>checkpoint?latest:checkpoint;
      save();
      if(added||!silent)note(screen.type+': 신규 '+added+'건 (차량 관련 '+vehicleCount+' / 기타 '+otherCount+' / 신규 구조화 '+parsedAdded+' / 기존 재분석 '+reparsed+' / 원문 '+rawAdded+') / 이전 기록 건너뜀 '+older+' / 기준 '+(db.feedCheckpoints[screen.type]||'미설정')+' / 누적 '+db.transactions.length+'건'+(complete?' (끝까지 확인)':' (일부만 확인)'));
    }catch(e){if(!silent)note('거래 수집 오류: '+String(e.message||e));}
    finally{if(scroll&&scroll.isConnected)scroll.scrollTop=oldTop;tradeCollecting=false;}
  }
  function exportJson() {
    const blob = new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'dopamine-fleet-'+date().slice(0,10)+'.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
const auctionKey='du-auctions-v1:'+window.location.host;

function readAwards(history){
 const records=[], rejected=[];
 for(const row of history.querySelectorAll('table tbody tr')){
  const c=row.cells;
  if(c.length<5){if(c.length>1)rejected.push(clean(row.innerText));continue;}
  const date=clean(c[0].innerText).match(/^(\d{2}|\d{4})\.(\d\d)\.(\d\d)$/);
  const item=clean(c[1].querySelector('.s2-auction-vehicle-name')?.textContent||c[1].innerText);
  const grade=c[1].querySelector('[data-grade]')?.dataset.grade||'기타';
  const stars=c[1].querySelector('.s2-auction-stars')?.textContent.match(/★/g)?.length||null;
  const winner=clean(c[2].querySelector('.luck-player-name')?.textContent||c[2].innerText);
  const amount=clean(c[3].querySelector('.energy-value')?.textContent||c[3].innerText).replace(/,/g,'');
  if(!date||!item||!winner||/유찰|미정|대기|^[-—]$/.test(winner)||!(/^\d+$/.test(amount)&&+amount>0)){
   rejected.push(clean(row.innerText));continue;
  }
  records.push({day:date[1].padStart(4,'20')+'-'+date[2]+'-'+date[3],item,grade,stars,winner,price:+amount});
 }
 return {records,rejected};
}
function summarizeAwards(records){
 const groups=new Map();
 for(const r of records){
  const label=(r.day<'2026-12-27'?'종전':'변경 후')+' · '+r.winner+' · '+r.grade+' '+(r.stars?'★'+r.stars:'');
  if(!groups.has(label))groups.set(label,[]);
  groups.get(label).push(r.price);
 }
 return [...groups].map(([k,v])=>{
  v.sort((a,b)=>a-b);
  return k+'  '+v.length+'건 · 중앙 '+(v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2+'E · 최고 '+v[v.length-1]+'E';
 }).join('\n');
}

async function syncAuction(db){
 if(window.location.hostname!=='dopamine-race-server2.jihwan1010.chatgpt.site')throw Error('서버2에서만 지원');
 const token=localStorage.getItem('dopamine-fleet-github-token-v1')?.trim();
 if(!token)throw Error('차고 갱신에서 GitHub 인증 필요');
 const request=(method,body)=>new Promise((resolve,reject)=>{
  const fail=()=>reject(Error('GitHub 연결 실패'));
  try{GM_xmlhttpRequest({method,url:'https://api.github.com/repos/tnsdudhaha-ops/dopamine-race-auto/contents/data/latest-auctions.json'+(method==='GET'?'?ref=main&t='+Date.now():''),
   headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json','Cache-Control':'no-cache'},
   ...(body?{data:JSON.stringify(body)}:{}),timeout:20000,anonymous:true,
   onerror:fail,onabort:fail,ontimeout:fail,onload:r=>{
    if(r.status===409)return resolve(null);
    if(r.status!==200&&r.status!==201)return reject(Error('GitHub HTTP '+r.status));
    try{resolve(JSON.parse(r.responseText));}catch{fail();}
   }});}catch{fail();}
 });
 const valid=s=>typeof s==='string'&&s.trim()&&s.length<=100&&!/[\r\n<>]|https?:|github_pat_|gh[pousr]_|bearer\s/i.test(s);
 const money=n=>Number.isSafeInteger(n)&&n>0;
 const entries=Object.values(db.results).map(({day,item,grade,stars,winner,price})=>{
  if(!/^\d{4}-\d\d-\d\d$/.test(day)||![item,grade,winner].every(valid)||!money(price)||!(stars===null||money(stars)&&stars<=5))throw Error('낙찰 기록 형식 확인 필요');
  return {day,item,grade,stars,winner,price};
 });
 const groups={};
 for(const [key,list] of Object.entries(db.bids||{})){
  if(!valid(key)||!/^20\d\d-\d\d-\d\d .+/.test(key)||!Array.isArray(list))throw Error('입찰표 확인 필요');
  groups[key]=list.map(({name,price,initial,additional,time})=>{
   if(!valid(name)||!money(price))throw Error('입찰 데이터 확인 필요');
   const bid={name,price};
   if(money(initial))bid.initial=initial;
   if(Number.isSafeInteger(additional)&&additional>=0)bid.additional=additional;
   if(typeof time==='string'&&/^\d\d:\d\d(:\d\d)?$/.test(time))bid.time=time;
   return bid;
  });
 }
 for(let attempt=0;attempt<3;attempt++){
  const file=await request('GET');
  if(!file?.sha||file.encoding!=='base64'||!file.content)throw Error('원격 원본 확인 실패');
  const prev=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));
  if(prev?.schema!=='dopamine-auctions-v1'||prev.server!==2||!Array.isArray(prev.results)||!prev.bids||typeof prev.bids!=='object'||Array.isArray(prev.bids))throw Error('원격 형식 불일치');
  const results=prev.results.slice(),bids={...prev.bids},counts=new Map();
  const id=r=>JSON.stringify([r.day,r.item,r.grade,r.stars,r.winner,r.price]);
  for(const r of results)counts.set(id(r),(counts.get(id(r))||0)+1);
  for(const r of entries){
   const k=id(r),n=counts.get(k)||0;
   if(n)counts.set(k,n-1);else results.push(r);
  }
  for(const [key,list] of Object.entries(groups)){
   const names=new Map((bids[key]||[]).map(b=>[b.name,b]));
   for(const b of list){
    const old=names.get(b.name);
    if(!old||b.price>=old.price)names.set(b.name,{...old,...b});
   }
   bids[key]=[...names.values()];
  }
  if(results.length===prev.results.length&&JSON.stringify(bids)===JSON.stringify(prev.bids))return 'GitHub 동일 · 누적 '+results.length+'건';
  const raw=new TextEncoder().encode(JSON.stringify({...prev,updatedAt:new Date().toISOString(),results,bids})+'\n');
  if(raw.length>950000)throw Error('파일 분할 필요');
  let binary='';for(let i=0;i<raw.length;i+=8192)binary+=String.fromCharCode(...raw.subarray(i,i+8192));
  const saved=await request('PUT',{branch:'main',sha:file.sha,content:btoa(binary),message:'Sync published auction results (server 2)'});
  if(!saved)continue;
  if(!saved.content?.sha||!saved.commit?.sha)throw Error('저장 응답 검증 실패');
  return 'GitHub 완료 · 누적 '+results.length+'건';
 }
 throw Error('동시 갱신 충돌');
}

function auctionReport(title,db){
 const dlg=document.createElement('dialog');
 dlg.style.cssText='background:#142137;color:#fff;border:1px solid #65829e;border-radius:12px;width:min(94vw,480px);max-height:78vh;overflow:auto;padding:14px;font:13px/1.6 system-ui';
 const add=(tag,s)=>{const el=document.createElement(tag);el.textContent=s;dlg.append(el);return el;};
 add('strong',title);
 const rows=Object.values(db.results).sort((a,b)=>b.day.localeCompare(a.day));
 const data=JSON.stringify({results:rows,bids:db.bids,publicDetails:db.details});
 const copy=add('button','분석용 복사'),close=add('button','닫기');
 for(const el of [copy,close]){el.type='button';el.style.cssText='margin:6px;padding:7px;background:#30547e;border:0;border-radius:6px;color:white';}
 close.onclick=()=>dlg.close();dlg.onclose=()=>dlg.remove();
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(data);copy.textContent='복사 완료';}
 catch{const area=add('textarea','');area.value=data;area.readOnly=true;copy.after(area);area.select();copy.textContent='길게 눌러 복사';}};
 add('div','기기 누적 '+rows.length+'건 · 낙찰가 기준 · 패찰자/미입찰 추정 제외');
 add('div',rows.slice(0,6).map(r=>r.day.slice(5)+' '+r.item+' '+(r.stars?'★'+r.stars:'')+' · '+r.winner+' '+r.price+'E').join('\n')).style.whiteSpace='pre-line';
 add('hr','');
 const players=new Map();
 for(const bids of Object.values(db.bids||{}))for(const {name,price} of bids){
  const list=players.get(name)||[];list.push(price);players.set(name,list);
 }
 add('div',players.size?'공개 최종 입찰 · '+[...players].map(([n,v])=>n+' '+v.length+'건 평균 '+Math.round(v.reduce((a,b)=>a+b,0)/v.length)+'E').join(' / '):'최종 입찰표 미확인');
 add('hr','');
 add('div',summarizeAwards(rows)).style.whiteSpace='pre-line';
 for(const [day,raw] of Object.entries(db.details).sort().reverse().slice(0,3)){
  const det=add('details','');const s=document.createElement('summary');s.textContent=day+' 공개 화면 원문';det.append(s,document.createTextNode(raw));
 }
 document.body.append(dlg);dlg.showModal();
}
async function refreshAuction(){
 if(auctionBusy||fleetRefreshing||collecting||window.__duAuto?.state?.().running||window.__duAuto?.state?.().chainEnabled)return;
 auctionBusy=true;render();
 const btn=shadow.getElementById('du-auction');btn.textContent='경매 읽는 중…';
 const wait=()=>new Promise(r=>setTimeout(r,150));
 const market=()=>[...document.querySelectorAll('.s2-auction-market')].find(e=>e.getClientRects().length);
 let opened=false,expanded=false,db;
 try{
  db=JSON.parse(GM_getValue(auctionKey,'{"results":{},"details":{}}'));
  if(!db?.results||!db?.details)throw Error('저장 형식 오류');
  if(!market()){
   const entry=[...document.querySelectorAll('button[aria-label="핫딜 경매장 열기"]')].find(e=>e.getClientRects().length);
   if(!entry)throw Error('핫딜이 보이는 화면에서 다시 눌러줘');
   entry.click();opened=true;
  }
  const history=()=>market()?.querySelector('.s2-auction-history');
  for(let i=0;i<40&&!history()?.querySelector('tbody tr td:nth-child(5)');i++)await wait();
  const more=history()?.querySelector('button.s2-auction-history-more[aria-expanded="false"]');
  if(more&&clean(more.innerText)==='전체보기'){more.click();expanded=true;}
  let stable=0,last='';
  for(let i=0;i<60&&stable<4;i++){
   await wait();const now=history()?.innerText||'';
   stable=now&&now===last&&!/불러오는 중|로딩/.test(now)?stable+1:0;last=now;
  }
  if(!history()||stable<4)throw Error('경매 내역 로딩 미완료');
  const {records,rejected}=readAwards(history());
  if(!records.length)throw Error('확정 낙찰 행을 확인할 수 없음');
  const before=Object.keys(db.results).length;
  const counts=new Map();
  for(const r of records){
   const key=JSON.stringify(r),n=(counts.get(key)||0)+1;
   counts.set(key,n);db.results[key+'#'+n]=r;
  }
  const kst=new Date(Date.now()+32400000).toISOString(),day=kst.slice(0,10);
  const visible=[...market().children].filter(e=>!e.matches('.s2-auction-history')).map(e=>e.innerText).join('\n');
  const detailTables=[...market().querySelectorAll('table')].filter(e=>!e.closest('.s2-auction-history')&&/입찰/.test(e.innerText));
  for(const table of detailTables){
   const headers=[...table.querySelectorAll('thead th')].map(e=>clean(e.innerText));
   const who=headers.findIndex(h=>/^(입찰자|참가자|닉네임|플레이어)$/.test(h));
   const final=headers.findIndex(h=>/^최종(\s*입찰)?(액|가|금액)?$/.test(h.replace(/\s/g,'')));
   if(who<0||final<0||+kst.slice(11,13)<21||visible.includes('남은 시간'))continue;
   const bids=[...table.querySelectorAll('tbody tr')].map(tr=>{
    const c=tr.cells, name=clean(c[who]?.innerText),price=clean(c[final]?.querySelector('.energy-value')?.textContent||c[final]?.innerText).replace(/[,⚡E\s]/g,'');
    const field=re=>{const cell=c[headers.findIndex(h=>re.test(h.replace(/\s/g,'')))];return clean(cell?.querySelector('.energy-value')?.textContent||cell?.innerText);};
    const amount=re=>{const s=field(re).replace(/[,⚡E\s+]/g,'');return /^\d+$/.test(s)?Number(s):undefined;};
    return name&&/^\d+$/.test(price)&&+price>0?{name,price:+price,initial:amount(/^최초입찰(가|액|금액)?$/),additional:amount(/^추가입찰(가|액|금액)?$/),time:field(/^(최종)?입찰(시각|시간)$/),raw:tr.innerText}:null;
   }).filter(Boolean);
   if(bids.length){
    const label=table.closest('article,[aria-label$="매물"]')?.getAttribute('aria-label')||table.caption?.innerText||'표 '+detailTables.indexOf(table);
    db.bids??={};db.bids[day+' '+label]=bids;
   }
  }
  if(+kst.slice(11,13)>=21&&visible.trim()&&!visible.includes('남은 시간')){
   const raw=visible.trim();
   if(raw.length>(db.details[day]||'').length)db.details[day]=raw;
  }
  const encoded=JSON.stringify(db);
  if(encoded!==GM_getValue(auctionKey,''))GM_setValue(auctionKey,encoded);
  if(GM_getValue(auctionKey,'')!==encoded)throw Error('저장 검증 실패');
  btn.textContent='GitHub 저장 중…';
  let state;
  try{state=await syncAuction(db);}catch(err){
   state='기기 저장됨 · 업로드 미확인 ('+(/^(GitHub HTTP \d+|차고 갱신에서 GitHub 인증 필요|동시 갱신 충돌|파일 분할 필요|서버2에서만 지원)$/.test(err.message)?err.message:'연결 또는 형식 확인')+') · 경매 갱신으로 재시도';
  }
  auctionReport(state+' · 기기 신규 '+(Object.keys(db.results).length-before)+'건 · 제외 '+rejected.length+'건',db);
 }catch(e){
  let saved;try{saved=GM_getValue(auctionKey,'');}catch{}
  let prior;try{prior=JSON.parse(saved);}catch{}
  if(prior?.results&&prior?.details)auctionReport('갱신 실패 · '+e.message+' · 이전 기록',prior);
  else window.alert('경매 갱신 실패 · '+e.message);
 }finally{
  if(expanded)market()?.querySelector('.s2-auction-history-more[aria-expanded="true"]')?.click();
  if(opened)market()?.querySelector('button[aria-label="경매장 닫기"]')?.click();
  auctionBusy=false;btn.textContent='경매 갱신';render();
 }
};


  function render() {
    root.style.setProperty('width','min(230px, calc(100vw - 16px))','important');
    const busy=fleetRefreshing||collecting||auctionBusy;
    const status=String(message||'');
    const shortStatus=status.includes('GitHub 자동 업로드 성공')?'업로드 완료 ✓':
      status.includes('업로드 중')?'GitHub 업로드 중…':
      status.includes('전체 차고 갱신')?status.match(/전체 차고 갱신 \d+\/6[^:]*/)?.[0]||'차고 수집 중…':
      status.includes('오류')||status.includes('실패')||status.includes('보류')||status.includes('미등록')?status:'';
    shadow.innerHTML='<style>:host{all:initial}*{box-sizing:border-box}.wrap{font:12px system-ui,sans-serif;color:#f4f6fa;background:#172334;border:1px solid #71859b;border-radius:9px;box-shadow:0 3px 15px #0008;padding:6px;max-width:230px}button{width:100%;background:#395471;color:#fff;border:1px solid #9aafc4;border-radius:6px;padding:8px 10px;cursor:pointer;font-weight:700;font-size:12px}button:disabled{opacity:.65;cursor:wait}.status{font-size:10px;line-height:1.35;color:#d7e0ee;margin-top:4px;overflow-wrap:anywhere;max-height:62px;overflow:auto}</style>'+
      '<div class="wrap"><button id="fleet" '+(busy?'disabled':'')+'>🚗 차량 분석기 '+VERSION+' · '+(fleetRefreshing||collecting?'갱신 중…':'차량 갱신')+'</button>'+
      '<button type="button" id="du-auction" style="margin-top:5px;background:#205b52" '+(busy?'disabled':'')+'>'+(auctionBusy?'경매 읽는 중…':'경매 갱신')+'</button>'+
      (shortStatus?'<div class="status" title="'+escapeHtml(status)+'">'+escapeHtml(shortStatus)+'</div>':'')+'</div>';
    shadow.getElementById('fleet').onclick=refreshAllGarages;
    shadow.getElementById('du-auction').onclick=refreshAuction;
  }
  function relocateOverlay() {
    if(window.__duMode){root.style.setProperty('display','none','important');return;}
    // Ordinary CSS modals are not in the browser top layer: mount on body.
    // Only native showModal() dialogs require the toolbar inside the dialog.
    const nativeDialogs=[...document.querySelectorAll('dialog[open]')]
      .filter(d=>d.getClientRects().length&&d.matches(':modal'));
    const parent=nativeDialogs[nativeDialogs.length-1]||document.body;
    if(root.parentElement!==parent) parent.appendChild(root);
    root.style.setProperty('position','fixed','important');
    root.style.setProperty('right','8px','important');
    root.style.setProperty('bottom','8px','important');
    root.style.setProperty('z-index','2147483647','important');
    root.style.setProperty('visibility','visible','important');
    root.style.setProperty('opacity','1','important');
    root.style.setProperty('display','block','important');
  }
  if(window.__duMode)window.__duFleet={refresh:refreshAllGarages,exportJson,captureTrades,state:()=>({busy:fleetRefreshing||collecting,message,users:Object.keys(db.garages||{}).length,version:VERSION,lastRefresh,pendingQuotaSave})};
  function init() {
    document.body.appendChild(root);
    relocateOverlay();
    root.style.setProperty('position','fixed','important');
    root.style.setProperty('right','8px','important');
    root.style.setProperty('bottom','8px','important');
    root.style.setProperty('width','min(230px, calc(100vw - 16px))','important');
    root.style.setProperty('z-index','2147483647','important');
    root.style.setProperty('display','block','important');
    render();
    if(window.__duMode)root.style.setProperty('display','none','important');
    setInterval(relocateOverlay,1200);
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();