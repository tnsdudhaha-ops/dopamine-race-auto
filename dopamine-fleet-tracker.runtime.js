// Dopamine Fleet Tracker runtime — Vehicle Analyzer Release 1.0 (bootstrap compatibility marker)
(function () {
  'use strict';
  const VERSION = '1.0.14';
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
  // Actual unlocked options, read only from the native participant garage details.
  // Never infer values from summary icons, probability popups or catalog maxima.
  function optionEligible(v) {
    return ['SR','SSR'].includes(v.grade)&&Number(v.stars??v.maxStars)>=3&&!/굴삭기|불도저|덤프/.test(v.model);
  }
  function optionExpected(v) {
    const qty=Number(v.qty??v.quantity),stars=Number(v.stars??v.maxStars),b=v.breakdown??v.starBreakdown;
    if(qty===1)return 1;
    if(Array.isArray(b)&&b.length&&b.reduce((n,x)=>n+Number(x.qty),0)===qty)
      return b.filter(x=>x.stars>=3).reduce((n,x)=>n+Number(x.qty),0);
    return null;
  }
  function readOptionRow(row,grade,stars,quantity) {
    const slots={aeroI:null,aeroII:null,gear:null},issues=[],evidence=[];
    const max=grade==='SSR'?20:15;
    for(const e of row.querySelectorAll('.sprint-option-details .aero-card')){
      const field=sel=>canonicalText(e.querySelector(sel)?.innerText||'');
      const name=field('.aero-card-name'),effect=field('.ability-effect'),value=field('.aero-card-value');
      const label=canonicalText(e.getAttribute('aria-label'));
      const slot=/^액티브\s*에어로\s*I$/i.test(name)?'aeroI':/^액티브\s*에어로\s*II$/i.test(name)?'aeroII':
        name&&effect==='가속도'?'gear':null;
      const m=value.match(/^\+\s*(\d+(?:\.\d)?)\s*%$/);
      const ticks=m?Math.round(Number(m[1])*10):null;
      const expected=slot==='aeroI'?stars>=3:slot==='aeroII'?stars>=4:slot==='gear'?stars===5:false;
      const valid=expected&&ticks!==null&&ticks>=5&&ticks<=(slot==='gear'?10:max)&&
        (slot==='gear'?effect==='가속도':['최고속도','코너속도'].includes(effect))&&
        (!label||label===canonicalText(name+' '+effect+' '+value));
      evidence.push({name,effect,value,label});
      if(!valid||slots[slot]){issues.push(!valid?'invalid-option':'duplicate-slot');continue;}
      slots[slot]={name,effect,percent:ticks/10};
    }
    const required=['aeroI',...(stars>=4?['aeroII']:[]),...(stars===5?['gear']:[])];
    const complete=required.every(k=>slots[k]!==null)&&!issues.length;
    // A collapsed grouping of multiple physical cars is not evidence that
    // each has the same individual roll. Preserve the displayed row, but do not rank it.
    const status=issues.length?'ambiguous':!complete?'incomplete':quantity!==1?'grouped-unverified':'collected';
    return {stars,quantity,slots,status,totalPercent:status==='collected'?required.reduce((n,k)=>n+Math.round(slots[k].percent*10),0)/10:null,evidence,issues};
  }
  function readOptionDetail(detail,v) {
    const content=[...detail.children].find(x=>x.classList?.contains('visit-car-detail'));
    const rows=content?[...content.children].filter(x=>x.tagName==='DIV'):[];
    const counts=new Map(),groups=[];
    let invalid=!rows.length;
    for(const row of rows){
      const header=row.querySelector('p')?.innerText||'';
      // Native per-vehicle/group heading: ★5 · 8 (vehicle RP) · 1대.
      const m=canonicalText(header).match(/^★\s*([1-5])\s*[·•]\s*\d+\s*[·•]\s*(\d+)\s*대(?:\s|$)/);
      if(!m||Number(m[2])<1){invalid=true;continue;}
      const stars=Number(m[1]),quantity=Number(m[2]);
      counts.set(stars,(counts.get(stars)||0)+quantity);
      if(stars>=3)groups.push(readOptionRow(row,v.grade,stars,quantity));
    }
    const total=[...counts.values()].reduce((a,b)=>a+b,0);
    const expected=v.breakdown||[];
    if(total!==v.qty||Math.max(0,...counts.keys())!==v.stars||
       (expected.length&&(expected.length!==counts.size||expected.some(b=>counts.get(b.stars)!==b.qty))))invalid=true;
    if(invalid)return {optionStatus:'detail-count-mismatch',optionEligibleCount:optionExpected(v),optionGroups:[]};
    const eligible=groups.reduce((n,g)=>n+g.quantity,0),rankable=groups.filter(g=>g.status==='collected').length;
    return {optionStatus:eligible===rankable?'collected':rankable?'partial':'unconfirmed',optionEligibleCount:eligible,optionGroups:groups};
  }
  // The generic locator intentionally requires an on-screen heading. After the
  // quantity scan the modal may be scrolled to its end, hiding its heading.
  // Verify ownership within the SAME connected modal instead, without the viewport filter.
  function optionGarageOwner(p) {
    if(!p?.isConnected||!p.getClientRects().length)return null;
    const found=new Set();
    for(const el of p.querySelectorAll('h1,h2,h3,h4,h5,header,div,span,strong,b,p')){
      if(!el.getClientRects().length)continue;
      const t=String(el.textContent||'').replace(/[\u200b-\u200d\ufeff\s]/g,'');
      const m=t.match(/^(.{1,24})의차고$/);
      if(!m)continue;
      const name=who(m[1]);
      if(USERS.includes(name))found.add(name);
    }
    return found.size===1?[...found][0]:null;
  }
  function optionOwnerVerified(p,d,owner){
    if(!p?.isConnected||!d?.isConnected||!p.contains(d)||optionGarageOwner(p)!==owner)return false;
    const visibleOwner=currentGarageOwner();
    return !visibleOwner||visibleOwner===owner;
  }
  async function collectGarageOptions(p,cars,owner) {
    const summaryRe=/최고\s*★\s*([1-5])\s*[·•]?\s*(\d+)\s*대/;
    const targets=new Map(cars.filter(optionEligible).map(v=>[vehicleIdentity(v),v]));
    for(const v of targets.values())Object.assign(v,{optionStatus:'not-visible',optionEligibleCount:optionExpected(v),optionGroups:[]});
    if(!targets.size)return;
    const matches=new Map();
    for(const d of p.querySelectorAll('details.visit-car')){
      if(d.tagName!=='DETAILS')continue;
      const summary=[...d.children].find(x=>x.tagName==='SUMMARY');
      if(!summary)continue;
      const h=cardHeader(summary,summaryRe);
      if(!h||h.conflict)continue;
      const stars=Number(h.summary[1]),qty=Number(h.summary[2]);
      const key=vehicleIdentity({grade:h.grade,model:h.model,stars,variant:h.variant});
      const v=targets.get(key);
      if(!v||qty!==v.qty)continue;
      if(!matches.has(key))matches.set(key,[]);
      matches.get(key).push(d);
    }
    for(const [key,details] of matches){
      const v=targets.get(key);
      if(details.length!==1){v.optionStatus='ambiguous-card';continue;}
      const d=details[0],wasOpen=d.open;
      try{
        if(!optionOwnerVerified(p,d,owner)){v.optionStatus='owner-changed';continue;}
        // Only expand the verified native details element, never an info or trade button.
        d.open=true;
        await pause(60);
        if(!optionOwnerVerified(p,d,owner)){v.optionStatus='owner-changed';continue;}
        Object.assign(v,readOptionDetail(d,v));
      }catch(_){v.optionStatus='detail-read-error';}
      finally{if(d.isConnected)d.open=wasOpen;}
    }
  }
  function buildOptionRankings(participants) {
    const rows=[],unranked=[];
    let expectedCount=0,unknownCountGroups=0;
    for(const p of participants)for(const v of p.vehicles||[]){
      if(!optionEligible(v))continue;
      const count=v.optionEligibleCount??optionExpected(v);
      if(count===null)unknownCountGroups++;else expectedCount+=count;
      let confirmed=0;
      const groups=Array.isArray(v.optionGroups)?v.optionGroups:[];
      for(const [i,g] of groups.entries()){
        if(g.status!=='collected'||g.quantity!==1||!Number.isFinite(g.totalPercent))continue;
        rows.push({user:p.user,grade:v.grade,model:v.model,variant:v.variant||null,stars:g.stars,row:i+1,
          updatedAt:p.updatedAt,slots:g.slots,totalPercent:g.totalPercent});
        confirmed++;
      }
      if(count===null||confirmed<count)unranked.push({user:p.user,grade:v.grade,model:v.model,maxStars:v.maxStars,
        quantity:count===null?null:count-confirmed,status:v.optionStatus||'not-collected'});
    }
    const rank=list=>list.slice().sort((a,b)=>b.totalPercent-a.totalPercent||a.user.localeCompare(b.user)||a.model.localeCompare(b.model)||a.row-b.row)
      .map((r,i,all)=>({...r,rank:i&&all[i-1].totalPercent===r.totalPercent?all.findIndex(x=>x.totalPercent===r.totalPercent)+1:i+1}));
    return {schema:'dopamine-race-option-rankings-v1',unit:'percentage-points',expectedCount,unknownCountGroups,rankedCount:rows.length,
      overall:rank(rows),byGradeStars:Object.fromEntries(['SR','SSR'].flatMap(grade=>[3,4,5].map(stars=>[grade+'-'+stars,rank(rows.filter(r=>r.grade===grade&&r.stars===stars))]))),unranked};
  }
  function optionRankingText(r) {
    const sections=Object.entries(r.byGradeStars).filter(([,rows])=>rows.length).map(([key,rows])=>
      key+' '+rows.map(x=>x.rank+'위 '+x.user+' '+x.model+' '+x.totalPercent.toFixed(1)+'%').join(' / '));
    return '옵션 '+r.rankedCount+'/'+r.expectedCount+'대'+(r.unknownCountGroups?' · 대상 수량 미확정 '+r.unknownCountGroups+'종':'')+
      (sections.length?' · '+sections.join(' | '):' · 순위 없음')+(r.unranked.length?' · 미확인 '+r.unranked.length+'종':'');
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
      // Quantity verification remains the gate. Option collection is supplementary.
      try{await collectGarageOptions(p,cars,actual);}catch(_){}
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
    const payload={schema:'dopamine-race-garages-ai-v1',generatedAt,generatedAtKst:toKst(generatedAt),timeZone:'Asia/Seoul',
      source:'도파민레이스 차량 추적기',trackerVersion:VERSION,
      participants:USERS.map(user=>{
        const g=db.garages[user];
        const vehicles=(g?.vehicles||[]).map(v=>({
          grade:v.grade,model:v.model,...(v.hiddenR===true?{hiddenR:true}:{}),...(v.variant?{variant:v.variant}:{}),gradeEvidence:v.gradeEvidence||[],maxStars:Number(v.stars),
          quantity:Number(v.qty),starBreakdown:Array.isArray(v.breakdown)?v.breakdown:[],
          star5Count:v.star5Count??(v.stars===5?(v.qty===1?1:null):0),
          ersBonuses:Array.isArray(v.ersBonuses)?v.ersBonuses:[],
          ersStatus:v.ersStatus||(v.stars===5?'not-collected':'not-applicable'),
          ersEvidence:Array.isArray(v.ersEvidence)?v.ersEvidence:[],
          ...(optionEligible(v)?{optionStatus:v.optionStatus||'not-collected',optionEligibleCount:v.optionEligibleCount??optionExpected(v),optionGroups:v.optionGroups||[]}: {})
        }));
        return {user,updatedAt:g?.updatedAt||null,updatedAtKst:toKst(g?.updatedAt),modelCount:vehicles.length,
          vehicleCount:vehicles.reduce((n,v)=>n+v.quantity,0),vehicles};
      })};
    payload.optionRankings=buildOptionRankings(payload.participants);return payload;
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
      note('GitHub 자동 업로드 성공 · '+toKst(payload.generatedAt)+' · 총 '+payload.participants.reduce((n,p)=>n+p.vehicleCount,0)+'대 · 신규 관측 도감 '+payload.vehicleCatalog.newCount+'종 (누적 '+payload.vehicleCatalog.observedOnlyCount+'종) · ERS '+captured+'/'+knownStar5+'대'+(unknownStar5?' (★5 수량 일부 미확정)':'')+(captured<knownStar5||unknownStar5?' · ERS 미확인 있음':'')+(pendingQuotaSave?' · ⚠ 로컬 저장공간 초과: GitHub 업로드 완료, 브라우저 저장 보류':'')+' | '+optionRankingText(payload.optionRankings));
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
 const records=[], rejected=[],links=[];
 for(const row of history.querySelectorAll('table tbody tr')){
  if(history.contains(row.closest('table').parentElement.closest('table')))continue;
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
  links.push({record:records[records.length-1],row});
 }
 return {records,rejected,links};
}
function bidLabel(r){return r.day+' '+r.item+' '+r.grade+' ★'+r.stars;}
function bidToggle(row){
 return [...row.querySelectorAll('button')].find(b=>b.closest('tr')===row&&
   /^입찰내역(보기|접기)$/.test(clean(b.innerText).replace(/\s/g,'')));
}
function settledBids(row,r){
 const next=row.nextElementSibling;
 const tables=[...row.querySelectorAll('table')];
 if(next?.cells?.length===1)tables.push(...next.querySelectorAll('table'));
 for(const t of tables){
  const head=[...t.rows[0]?.cells||[]].map(c=>clean(c.innerText).replace(/\s/g,'').replace(/(금액|가|액)$/,''));
  const idx=['입찰자','최초입찰','추가입찰','최종입찰'].map(k=>head.indexOf(k));
  if(idx.includes(-1))continue;
  const bids=[],seen=new Set();
  for(const tr of [...t.rows].slice(1)){
   const [person,start,extra,end]=idx.map(i=>tr.cells[i]);
   if(!end)return null;
   const name=clean(person.querySelector('.luck-player-name')?.textContent||person.innerText);
   const amount=cell=>{
    const v=clean(cell.querySelector('.energy-value')?.textContent||cell.innerText).replace(/낙찰|[,⚡️E+\s]/g,'');
    return /^\d+$/.test(v)?Number(v):NaN;
   };
   const initial=amount(start),price=amount(end),additional=/^[-–—−]$/.test(clean(extra.innerText))?0:amount(extra);
   if(!eName(name)||seen.has(who(name))||![price,initial,additional].every(Number.isSafeInteger)||
      initial<1||initial+additional!==price||price>r.price)return null;
   seen.add(who(name));
   const bid={name,price,initial,additional};
   const time=clean(tr.cells[head.findIndex(h=>/^(최종)?입찰(시각|시간)$/.test(h))]?.innerText);
   if(/^\d\d:\d\d(:\d\d)?$/.test(time))bid.time=time;
   bids.push(bid);
  }
  if(bids.some(b=>who(b.name)===who(r.winner)&&b.price===r.price))return bids;
 }
 return null;
}
async function collectSettledBids(history,nav,wait,db){
 const candidates=readAwards(history()).links.filter(({row})=>bidToggle(row));
 let found=0,missed=0;
 for(const {record:r} of candidates){
  nav.guard();
  const key=bidLabel(r);
  const current=()=>{
   const matches=readAwards(history()).links.filter(x=>bidLabel(x.record)===key);
   return matches.length===1?matches[0].row:null;
  };
  const row=current(),button=row&&bidToggle(row);
  if(!button||!r.stars){missed++;continue;}
  const open=clean(button.innerText).endsWith('보기');
  try{
   if(open)nav.tap(button);
   let last='',verified;
   for(let i=0;i<16;i++){
    await wait();
    const active=current(),list=active&&settledBids(active,r);
    if(list&&JSON.stringify(list)===last){verified=list;break;}
    last=list?JSON.stringify(list):'';
   }
   if(!verified){missed++;continue;}
   db.bids??={};
   db.bids[key]=verified;
   found++;
  }catch{nav.guard();missed++;}
  finally{
   if(open&&!nav.stopped()){
    const active=current(),close=active&&bidToggle(active);
    if(close&&clean(close.innerText).endsWith('접기')){nav.tap(close);await wait();}
   }
  }
 }
 return {found,missed};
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


  // Read public evidence only. A listed balance is the midnight snapshot, not a wallet API.
  const energyDay=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const eText=e=>clean(e?.innerText||e?.textContent||'');
  const eList=(sel,root=document)=>[...root.querySelectorAll(sel)].filter(e=>e.getClientRects().length);
  const eOne=(sel,root=document)=>eList(sel,root)[0];
  const eName=s=>USERS.includes(who(clean(s)))?who(clean(s)):null;
  const ePlayer=el=>eName(eText(el?.querySelector('.luck-player-name'))||eText(el));
  function eNumber(x){
    const t=clean(x).replace(/[,⚡\s]/g,'').replace(/E$/,'');
    return /^[+-]?\d{1,7}$/.test(t)?Number(t):null;
  }
  function eStamp(t){
    const m=clean(t).match(/^(?:20)?(\d\d)\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s+(\d{1,2}):(\d\d)/);
    if(!m)return null;
    return {day:'20'+m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'),time:m[4].padStart(2,'0')+':'+m[5]};
  }
  function eItem(s){
    const t=clean(s);
    return /^[\p{L}\p{N} .+()&·/'_★☆:-]{1,70}$/u.test(t)&&!/(token|bearer|github|https?|gh[pousr]_)/i.test(t)?t:null;
  }
  const eTypes={balances:'자정 잔액',requests:'구매 예치',offers:'판매 등록',draws:'출고',predictions:'승부예측',dealer:'딜러',trades:'장터',rewards:'공개 보상',missions:'보급 기준',timeAttack:'타임어택',sprint:'스프린트',auctions:'낙찰',activity:'기타 공개 거래'};
  const eFail=(reason='unavailable')=>({ok:false,rows:[],reason});
  const eOK=(rows,extra={})=>({ok:true,rows,...extra});
  function energyBalances(){
    for(const table of eList('#shop-content table')){
      const col=[...table.querySelectorAll('thead th')].findIndex(th=>/^(보유 )?에너지$/.test(th.getAttribute('aria-label')||eText(th)));
      if(col<0)continue;
      const rows=[...table.querySelectorAll('tbody tr')].map(tr=>({user:ePlayer(tr.cells[0]),energy:eNumber(eText(tr.cells[col]))}));
      if(rows.length===USERS.length&&new Set(rows.map(r=>r.user)).size===USERS.length&&rows.every(r=>r.user&&r.energy!==null&&r.energy>=0))
        return eOK(rows,{asOf:'00:00 KST'});
    }
    return null;
  }
  function energyOrders(column,type){
    if(!column)return eFail();
    const cards=eList('.market-mini-card',column),rows=[];
    for(const card of cards){
      const user=ePlayer(card.querySelector('.market-mini-person'))||eName(eText(card.querySelector('.market-mini-person')).replace(/^(구매자|판매자)\s*/,''));
      const amount=eNumber(eText(card.querySelector('.market-mini-trade .energy-value,.market-mini-trade .energy-amount')));
      const item=eItem([eText(card.querySelector('.market-mini-brand')),eText(card.querySelector('.market-mini-name'))].filter(Boolean).join(' '));
      const stars=Number(eText(card).match(/★\s*([1-5])/)?.[1])||null;
      if(!user||!(amount>0)||!item)return eFail('unrecognizedCard');
      rows.push({user,item,stars,[type==='requests'?'escrow':'askingPrice']:amount});
    }
    if(!rows.length&&!/없습니다|없음|없어요|등록된 .*없/.test(eText(column)))return eFail('emptyUnverified');
    return eOK(rows,{basis:'activeOnly',cashFlow:false});
  }
  function eFeedRows(root){
    return eList('.luck-ticker-row',root).map(row=>{
      const stamp=eStamp(eText(row.querySelector('time')));
      const body=row.querySelector('.luck-ticker-body')||row.querySelector('.luck-ticker-headline');
      const kind=eText(row.querySelector('.luck-ticker-game,.luck-main-ticker-label')).replace(/^\[|\]$/g,'');
      const people=body?[...new Set([...body.querySelectorAll('.luck-player-name')].map(e=>eName(eText(e))).filter(Boolean))]:[];
      return {stamp,kind,people,body:eText(body)};
    });
  }
  function energySales(items,day,kind){
    const rows=[];let skipped=0;
    for(const {stamp,kind:label,body} of items){
      if(!stamp||stamp.day!==day)continue;
      const time=stamp.time;
      if(kind==='dealer'){
        const m=body.match(/^(.+?)의\s+(.+?)\s*·\s*([\d,]+)\s*(?:E\s*)?에\s*매입/);
        if(!m||!eName(m[1])||!eItem(m[2])||!(eNumber(m[3])>0)){skipped++;continue;}
        rows.push({time,user:eName(m[1]),item:eItem(m[2]),amount:eNumber(m[3])});
      }else{
        if(/대차/.test(label))continue;
        const m=body.match(/^(.+?)\s*→\s*(.+?)\s*·\s*(.+?)\s*·\s*([\d,]+)\s*E?$/);
        if(!m||!eName(m[1])||!eName(m[2])||!eItem(m[3])||!(eNumber(m[4])>0)){skipped++;continue;}
        const price=eNumber(m[4]);
        rows.push({time,seller:eName(m[1]),buyer:eName(m[2]),item:eItem(m[3]),price,estimatedSellerNet:price-Math.max(1,Math.floor(price/20)),payoutConfirmed:false,escrowUsed:null});
      }
    }
    return {...eOK(rows),ok:!skipped,skipped};
  }
  function energyNews(items,day,prices){
    const sets={draws:eOK([]),predictions:eOK([]),rewards:eOK([]),activity:eOK([])};
    const miss=s=>{s.ok=false;s.skipped=(s.skipped||0)+1;};
    for(const {stamp,kind,people,body} of items){
      if(!stamp||stamp.day!==day)continue;
      const time=stamp.time,user=people[0]||eName(body.split(',')[0]);
      if(/차량\s*출고/.test(kind)){
        const count=Number(body.match(/(\d+)\s*대\s*출고/)?.[1]||1);
        if(!user||count<1||count>50){miss(sets.draws);continue;}
        const reward=/확정 보상|마일리지|무료/.test(body);
        const cars=body.slice(body.indexOf(',')+1).replace(/^\s*(?:\d+\s*대\s*|(?:SSR|SR)\s*확정 보상 차량\s*)?출고!\s*·?\s*/,'').replace(/출고!\s*·/,' ').split(/\s+\/\s+/).map(eItem).filter(Boolean);
        sets.draws.rows.push({time,user,count,cars,reward,estimatedCost:reward?0:prices[count]??null,actualCost:null});
      }else if(/승부예측\s*결과/.test(kind)){
        const players=people.length?people:body.split('·')[0].replace(/^적중\s*/,'').split(',').map(eName).filter(Boolean);
        const hits=/^적중/.test(body)&&!/적중자\s*없/.test(body)?players:[];
        const league=eItem(body.split('·')[1]);
        sets.predictions.rows.push({time,league,hits,payout:null});
        if(!hits.length&&!/없|실패|미적중/.test(body))miss(sets.predictions);
      }else if(/핫딜|경매|딜러|장터|대차|승부예측\s*생성/.test(kind)){
        continue; // read these in their own tables, never count the same headline again
      }else if(/보상|보급|업적|상금|충전|일일|주간|월간|에너지|스프린트|매각|거래|컬러|타임어택|입금|지급|환불|반환|수리|정비|강화|합성/.test(kind)){
        const category=kind.match(/보급|업적|스프린트|타임어택|충전|일일|주간|월간|상금|보상|지급|환불|반환|매각|거래|컬러|수리|정비|강화|합성|에너지/)?.[0]||'기타';
        const value=body.match(/([+-]?\d[\d,]*)\s*(?:E\b|에너지)/);
        const set=/보상|상금|업적|지급|보급|충전|일일|주간|월간/.test(kind)?sets.rewards:sets.activity;
        set.rows.push({time,category,players:people,listedAmount:value?eNumber(value[1]):null,received:null});
      }
    }
    return sets;
  }
  // Owner ledger stays in the userscript store. Never pass it to saveEnergy or GitHub.
  function energyLocal(day){
    const rows=[];
    for(const row of eList('#shop-content article.shop-entry')){
      const stamp=eStamp(eText(row.querySelector('time')));
      if(stamp?.day!==day)continue;
      const label=eText(row.querySelector('strong')),amount=eNumber(eText(row.querySelector('b')));
      if(amount===null)continue;
      const type=['일일 에너지 보급','차고관리','차고 관리','에너지 충전소','승부예측','업적','스프린트','타임어택','딜러','출고','경매','예치','반환','장터','구매','판매','컬러','정비','강화','합성','주간','월간'].find(t=>label.includes(t))||'기타';
      const bonus=label.match(/타임어택 보상\s*\+([\d,]+)/);
      rows.push({time:stamp.time,type,amount,...(bonus?{timeAttackIncluded:eNumber(bonus[1])}:{})});
    }
    if(!rows.length)return '내역 · 오늘 표시된 수입·지출 없음';
    const key='du-own-energy-v1:server2:'+day;
    GM_setValue(key,JSON.stringify(rows));
    const old=new Date(Date.parse(day)-7*86400000).toISOString().slice(0,10);
    if(GM_getValue('du-own-energy-v1:server2:'+old,''))GM_setValue('du-own-energy-v1:server2:'+old,'');
    return '내역 · 기기 전용 '+rows.length+'건 · '+rows.map(r=>r.type+' '+(r.amount>0?'+':'')+r.amount+(r.timeAttackIncluded?'(타임어택 '+r.timeAttackIncluded+' 포함)':'')).join(' / ');
  }


  function energyMissions(day){
    const guides=eList('.garage-reward-guide').map(eText),rows=[];
    const weekday=new Date(day+'T00:00:00Z').getUTCDay();
    for(const t of guides){
      const d=t.match(/매일\s*0시\s*기본\s*(\d+)/),m=t.match(/매월\s*1일\s*0시\s*(\d+)\s*[~～]\s*(\d+)/);
      const w=t.match(/매주\s*월\s*·\s*금\s*0시\s*각\s*(\d+)\s*\+\s*완료\s*(\d+)\s*총\s*(\d+)/);
      if(d)rows.push({type:'daily',base:+d[1],resetsToday:true,plusTimeAttack:t.includes('타임어택'),received:null});
      if(w)rows.push({type:'weekly',days:['Mon','Fri'],resetsToday:weekday===1||weekday===5,perTask:+w[1],completion:+w[2],max:+w[3],received:null});
      if(m)rows.push({type:'monthly',day:1,resetsToday:day.endsWith('-01'),min:+m[1],max:+m[2],received:null});
    }
    return {ok:new Set(rows.map(x=>x.type)).size===3,rows,basis:'rulesOnly'};
  }
  function energyLaps(table,race){
    const rows=[];
    for(const tr of table.querySelectorAll('tbody tr')){
      const cell=tr.cells[0],rank=Number(eText(cell).match(/^(\d+)/)?.[1])||null;
      const user=ePlayer(cell)||eName(eText(cell).replace(/^(?:\d+|—)\s*/,'').split(' ')[0]);
      const lap=eText(tr.cells[1]).match(/^\d+\.\d+/)?.[0];
      if(user)rows.push({user,race,rank,seconds:lap?Number(lap):null});
    }
    return rows;
  }
  function energySprint(){
    const board=eOne('.mr-final-board'),title=eText(board),round=Number(title.match(/제\s*(\d+)\s*회/)?.[1]);
    if(!round||!board)return eFail('noSettledRound');
    const rows=[];
    for(const tr of eList('.sprint-result-table tr.sprint-result-driver',board)){
      const user=ePlayer(tr.querySelector('.luck-player-name'))||[...tr.cells].map(ePlayer).find(Boolean);
      const energy=eNumber(eText(tr.cells[tr.cells.length-1]?.querySelector('.energy-value,.energy-amount')));
      if(user&&energy!==null)rows.push({round,user,energy});
    }
    return {ok:rows.length>0&&new Set(rows.map(r=>r.user)).size===rows.length,rows,settled:/정산 완료|지급이 완료/.test(title),basis:'latestRoundNotDaily',paidDay:null};
  }

  function energyNavigation(){
    const own=(sel)=>eOne(sel),homeMark=()=>own('button[aria-label="핫딜 경매장 열기"]');
    const label=b=>clean(b?.innerText).replace(/\s*N$/,'').trim();
    const exact=(sel,name)=>eList(sel).find(b=>!b.disabled&&label(b)===name);
    const shopTab=t=>exact('button[aria-controls="shop-content"]',t);
    const originalTab=label(own('button[aria-controls="shop-content"][aria-current="page"]'));
    const originalTrade=own('#shop-content button[aria-pressed="true"][aria-label]')?.getAttribute('aria-label');
    const start={x:window.scrollX,y:window.scrollY,home:!!homeMark(),inAuction:!!own('.s2-auction-market')};
    let cancelled=false;
    const abort=e=>{if(e.isTrusted)cancelled=true;};
    const events=['pointerdown','keydown','touchstart','popstate'];
    const listen=on=>events.forEach(k=>window[on?'addEventListener':'removeEventListener'](k,abort,true));
    const guard=()=>{if(cancelled||window.__duAuto?.state?.().running||window.__duAuto?.state?.().chainEnabled)throw Error('interrupted');};
    const wait=async(test,ms=5000)=>{
      const end=Date.now()+ms;
      do{guard();const result=test();if(result)return result;await pause(120);}while(Date.now()<end);
      throw Error('timeout');
    };
    const tap=button=>{guard();if(!button?.isConnected||button.disabled||button.tagName!=='BUTTON'||!button.getClientRects().length)throw Error('control');button.click();};
    const say=t=>{const b=shadow.getElementById('du-auction');if(b)b.textContent=t;};
    const home=async()=>{
      guard();
      if(own('dialog[open]')||own('.s2-auction-market'))throw Error('modal');
      if(!homeMark())tap(await wait(()=>own('button.s2-home-return'),2400));
      await wait(homeMark);
    };
    const section=async(title)=>{
      await home();
      tap(await wait(()=>exact('button.s2-title',title)||own('button.s2-feature[aria-label="'+title+'"]')||own('button[aria-label="'+title+'"]')));
      await wait(()=>!homeMark()&&own('button.s2-home-return'));
    };
    const tab=async t=>{
      const b=await wait(()=>shopTab(t));
      if(b.getAttribute('aria-current')!=='page')tap(b);
      await wait(()=>shopTab(t)?.getAttribute('aria-current')==='page'&&own('#shop-content'));
    };
    const trade=async name=>{
      const active=()=>own('#shop-content button[aria-label="'+name+'"]');
      const b=await wait(active);
      if(b.getAttribute('aria-pressed')!=='true')tap(b);
      await wait(()=>active()?.getAttribute('aria-pressed')==='true'&&own('#shop-content .luck-ticker-view-all'));
    };
    const restore=async()=>{
      if(cancelled||start.inAuction)return;
      await home();
      if(originalTab){
        await section('상점');await tab(originalTab);
        if(originalTab==='차량거래'&&['장터','딜러 매입','초롱이 창고'].includes(originalTrade))await trade(originalTrade);
      }
      window.scrollTo(start.x,start.y);
    };
    const eligible=()=>!start.inAuction&&!own('dialog[open]')&&(start.home||!!originalTab)&&
      !own('#shop-content input:focus,#shop-content textarea:focus,#shop-content input[type="number"],#shop-content form textarea');
    return {wait,tap,say,home,section,tab,trade,restore,listen,guard,eligible,stopped:()=>cancelled};
  }
  async function energyFeed(nav,day,mode){
    const news=mode==='news',cutoff=mode==='dealer'?day:energyYesterday(day);
    const scope=()=>eOne(news?'.luck-all-notices-content':'dialog.trade-feed-dialog[open] .luck-all-notices-content');
    let modal=null;
    try{
      if(news)await nav.section('전광판 · 전체보기');
      else{
        if(eOne('dialog[open]'))throw Error('modal');
        nav.tap(await nav.wait(()=>eOne('#shop-content button.luck-ticker-view-all')));
        modal=await nav.wait(()=>eOne('dialog.trade-feed-dialog[open]'));
      }
      const read=()=>scope()?eFeedRows(scope()):[];
      const ready=()=>read().length||scope()&&/내역이 없|소식이 없|거래가 없|기록이 없/.test(eText(scope()));
      await nav.wait(ready);
      let rows=read();
      for(let i=0;i<12;i++){
        if(rows.some(r=>!r.stamp))throw Error('timestamp');
        if(!rows.length||rows.some(r=>r.stamp.day<cutoff))break;
        const more=eList('.luck-all-notices-end button',scope()).find(b=>eText(b)==='더 보기');
        if(!more)break;
        if(i===11)throw Error('pageLimit');
        const n=rows.length;
        nav.tap(more);await nav.wait(()=>read().length>n);
        rows=read();
      }
      return rows;
    }finally{
      if(!news&&!nav.stopped()){
        const d=modal||eOne('dialog.trade-feed-dialog[open]');
        const close=d?.querySelector('button[aria-label="거래현황 닫기"]');
        if(close){nav.tap(close);await nav.wait(()=>!d.open);}
      }
    }
  }
  async function collectEnergy(nav,day,awards){
    const out=Object.fromEntries(Object.keys(eTypes).map(k=>[k,eFail()]));
    let local='내역 · 미확인',prices={};
    const step=async(label,fn)=>{
      nav.guard();if(energyDay()!==day)throw Error('rollover');
      nav.say(label+' 확인 중…');
      try{await fn();}catch(e){nav.guard();}
    };
    if(awards)out.auctions=eOK(awards.filter(r=>r.day===day&&eName(r.winner)).map(r=>({user:eName(r.winner),item:eItem(r.item),grade:eItem(r.grade),stars:r.stars,price:r.price})),{basis:'settlementNotSecondDebit'});
    await step('참가자',async()=>{
      await nav.section('상점');await nav.tab('출고장');
      const content=await nav.wait(()=>{const t=eText(eOne('#shop-content'));return /3회 출고/.test(t)&&t;},3000);
      for(const count of [1,3]){
        const values=[...content.matchAll(new RegExp(count+'회 출고\\s*([0-9,]+)','g'))].map(m=>eNumber(m[1]));
        if(values.length>=2&&new Set(values).size===1&&values[0]>0)prices[count]=values[0];
      }
    });
    await step('자정 잔액',async()=>{await nav.tab('참가자 현황');out.balances=await nav.wait(energyBalances);});
    await step('장터',async()=>{
      await nav.tab('차량거래');await nav.trade('장터');
      const columns=await nav.wait(()=>{const a=eList('#shop-content .market-column');return a.length===2&&a;});
      const myOnly=eList('#shop-content button[aria-pressed="true"]').some(b=>eText(b)==='내 등록');
      const filtered=eList('#shop-content select').some(s=>s.selectedOptions?.length&&!/전체/.test(eText(s.selectedOptions[0])));
      if(!myOnly&&!filtered){
        out.requests=energyOrders(columns.find(c=>c.matches('.sales-buy-orders')),'requests');
        out.offers=energyOrders(columns.find(c=>!c.matches('.sales-buy-orders')),'offers');
      }
    });
    await step('거래 완료',async()=>{await nav.trade('장터');const feed=await energyFeed(nav,day,'trades');
      const prev=energySales(feed,energyYesterday(day),'trades');
      out.trades={...energySales(feed,day,'trades'),previousRows:prev.rows,previousOK:prev.ok};});
    await step('딜러',async()=>{await nav.trade('딜러 매입');out.dealer=energySales(await energyFeed(nav,day,'dealer'),day,'dealer');});
    await step('내역 · 기기 전용',async()=>{
      await nav.tab('내 이용 내역');await nav.wait(()=>eOne('#shop-content article.shop-entry'));
      local=energyLocal(day);
    });
    await step('출고·예측',async()=>{const feed=await energyFeed(nav,day,'news'),prev=energyNews(feed,energyYesterday(day),prices);
      Object.assign(out,energyNews(feed,day,prices));
      for(const k of ['predictions','rewards'])Object.assign(out[k],{previousRows:prev[k].rows,previousOK:prev[k].ok});});
    await step('보급 기준',async()=>{
      await nav.section('차고');await nav.wait(()=>eList('.garage-reward-guide').length>=3);
      out.missions=energyMissions(day);
    });
    await step('스프린트',async()=>{
      await nav.section('스프린트 레이스');await nav.wait(()=>eOne('.mr-final-board .sprint-result-table tr.sprint-result-driver'),3000);
      out.sprint=energySprint();
    });
    await step('타임어택',async()=>{
      await nav.section('타임랩스');
      const table=()=>eList('table').find(t=>eText(t).includes('LAP TIME')&&t.querySelector('tbody tr'));
      const tabButton=s=>eList('button[aria-pressed]').find(b=>eText(b)===s);
      const ready=await nav.wait(()=>table()&&tabButton('개인전 기록'));
      const keep=ready.getAttribute('aria-pressed')==='true'?'개인전 기록':'타임어택-R 기록';
      const rows=[];
      for(const [race,text] of [['solo','개인전 기록'],['R','타임어택-R 기록']]){
        if(tabButton(text)?.getAttribute('aria-pressed')!=='true')nav.tap(tabButton(text));
        await nav.wait(()=>tabButton(text)?.getAttribute('aria-pressed')==='true'&&table());
        await pause(220);rows.push(...energyLaps(table(),race));
      }
      if(tabButton(keep)?.getAttribute('aria-pressed')!=='true')nav.tap(tabButton(keep));
      const all=eText(document.body);
      const rules=all.match(/00시\s*개인전\s*1위\s*(\d+)\s*·\s*2위\s*(\d+)\s*·\s*3위\s*(\d+)\s*·\s*FASTEST\s*(\d+)\s*·\s*R\s*1위\s*(\d+)\s*\/\s*2위\s*(\d+)\s*\/\s*3위\s*(\d+)/);
      const fastest=eName(all.match(/전체 FASTEST LAP\s*(\S+)\s+[\d.]+/)?.[1]);
      const valid=rows.length===USERS.length*2&&new Set(rows.map(r=>r.race+':'+r.user)).size===USERS.length*2;
      if(rules&&valid)for(const r of rows)r.ifHeldAtMidnight=r.rank&&r.rank<=3?Number(rules[r.rank+(r.race==='R'?4:0)]):0;
      out.timeAttack={ok:valid,rows,fastest,fastestIfHeld:rules&&fastest?Number(rules[4]):null,basis:'currentRankNotPayment'};
    });
    if(energyDay()!==day)throw Error('rollover');
    return {snapshot:{day,observedAt:date(),sources:out},local};
  }

  // Server 2 daily evidence. Save a durable outbox before using GitHub credentials.
  async function saveEnergy(snapshot) {
    const key='du-energy-outbox-v1:server2';
    const latest=new Set(['balances','requests','offers','missions','timeAttack','sprint']);
    const events=new Set(['draws','predictions','dealer','trades','rewards','auctions','activity']);
    const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const check=x=>{if(!x)throw Error('format');};
    const stamp=x=>typeof x==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x));
    const dayOf=t=>new Date(Date.parse(t)+32400000).toISOString().slice(0,10);
    const safe=(k,v)=>{
      check(!/^(?:__proto__|constructor|prototype|raw.*|.*(?:cookie|authorization|password|secret|token|session|email|phone|address|html|innerText|textContent|private|credential).*)$/i.test(k));
      if(typeof v==='string')check(v.length<=240&&!/[\r\n<>@]|https?:|github_pat_|gh[pousr]_|bearer\s|\b01[016789][- ]?\d{3,4}[- ]?\d{4}\b/i.test(v));
      return v;
    };
    // A repeated line in a single feed can be a distinct transaction at the same minute.
    const canonical=x=>Array.isArray(x)?x.map(canonical):isObj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
    function union(a,b){
      const counts=new Map(), result=a.slice();
      // The price pane may be slow or unavailable on a later read of the same draw.
      const id=r=>JSON.stringify(canonical({...r,estimatedCost:undefined}));
      for(const [i,r] of a.entries()){
        const k=id(r);if(!counts.has(k))counts.set(k,[]);
        counts.get(k).push(i);
      }
      for(const r of b){
        const i=counts.get(id(r))?.shift();
        if(i==null)result.push(r);
        else if(result[i].estimatedCost==null&&r.estimatedCost!=null)result[i]=r;
      }
      return result;
    }
    const newer=(a,b)=>!b||(!!a&&Date.parse(a)>=Date.parse(b));
    function merge(days,day,{observedAt,sources}){
      check(stamp(observedAt)&&dayOf(observedAt)===day&&isObj(sources));
      const dest=days[day]??={observedAt,sources:{}};
      if(newer(observedAt,dest.observedAt))dest.observedAt=observedAt;
      for(const [name,s] of Object.entries(sources)){
        check((latest.has(name)||events.has(name))&&isObj(s)&&typeof s.ok==='boolean'&&Array.isArray(s.rows)&&s.rows.every(isObj));
        const p=dest.sources[name]||{rows:[]};
        const lastAttemptAt=s.lastAttemptAt||observedAt, lastSuccessAt=s.lastSuccessAt||(s.ok?lastAttemptAt:null);
        check(stamp(lastAttemptAt)&&(!lastSuccessAt||stamp(lastSuccessAt)));
        const out=newer(lastAttemptAt,p.lastAttemptAt)?{...s,lastAttemptAt}:{...p};
        const replace=lastSuccessAt&&newer(lastSuccessAt,p.lastSuccessAt);
        out.lastSuccessAt=replace?lastSuccessAt:p.lastSuccessAt||null;
        out.rows=latest.has(name)?(replace?s.rows:p.rows):union(p.rows,s.rows);
        if(p.previousRows||s.previousRows){
          out.previousRows=union(p.previousRows||[],s.previousRows||[]);
          out.previousOK=out.previousOK??p.previousOK??false;
        }
        if(name==='requests'||name==='offers'||name==='sprint'){
          // Keep observation changes, never infer a cancellation or receipt from disappearance.
          const history=[...(p.history||[]),...(s.history||[])];
          if(s.ok)history.push({at:lastSuccessAt,rows:s.rows});
          const seen=new Map();
          for(const item of history)if(stamp(item.at)&&Array.isArray(item.rows))seen.set(item.at,item);
          let previous;
          out.history=[...seen.values()].sort((x,y)=>Date.parse(x.at)-Date.parse(y.at)).filter(h=>{
            const key=JSON.stringify(h.rows.map(canonical).map(x=>JSON.stringify(x)).sort());
            const changed=key!==previous;previous=key;return changed;
          });
        }
        dest.sources[name]=out;
      }
    }
    function validateDays(days){
      check(isObj(days));
      for(const [day,d] of Object.entries(days)){
        check(isObj(d)&&stamp(d.observedAt)&&dayOf(d.observedAt)===day&&isObj(d.sources));
        for(const [name,s] of Object.entries(d.sources))
          check((latest.has(name)||events.has(name))&&isObj(s)&&typeof s.ok==='boolean'&&Array.isArray(s.rows)&&s.rows.every(isObj)&&stamp(s.lastAttemptAt)&&(!s.lastSuccessAt||stamp(s.lastSuccessAt)));
      }
    }
    let queued=false;
    try{
      if(window.location.hostname!=='dopamine-race-server2.jihwan1010.chatgpt.site')return '에너지 · 서버2 전용';
      const outbox=JSON.parse(GM_getValue(key,'{}'));
      validateDays(outbox);
      merge(outbox,snapshot.day,snapshot);
      const pending=JSON.stringify(outbox,safe);
      GM_setValue(key,pending);
      check(GM_getValue(key,'')===pending);
      queued=true;
      const token=localStorage.getItem(GH_TOKEN_KEY)?.trim();
      if(!token)return '에너지 기기 저장 · 차고 인증 필요';
      const request=(method,body)=>new Promise((resolve,reject)=>{
        const fail=()=>reject(Error('network'));
        GM_xmlhttpRequest({method,anonymous:true,timeout:20000,
          url:'https://api.github.com/repos/tnsdudhaha-ops/dopamine-race-auto/contents/data/latest-energy.json'+(method==='GET'?'?ref=main&t='+Date.now():''),
          headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json','Cache-Control':'no-cache'},
          ...(body?{data:JSON.stringify(body)}:{}),onerror:fail,onabort:fail,ontimeout:fail,
          onload:r=>{
            if(method==='PUT'&&r.status===409)return resolve(null);
            if(r.status!==200&&r.status!==201)return reject(Error('HTTP '+Number(r.status)));
            try{resolve(JSON.parse(r.responseText));}catch{fail();}
          }
        });
      });
      for(let attempt=0;attempt<3;attempt++){
        const file=await request('GET');
        check(file?.sha&&file.encoding==='base64'&&file.content);
        const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));
        check(data?.schema==='dopamine-energy-v1'&&data.server===2);
        validateDays(data.days);
        const before=JSON.stringify(data.days);
        for(const [day,d] of Object.entries(outbox))merge(data.days,day,d);
        const keys=Object.keys(data.days).sort();
        forecastEnergy(data.days,snapshot.day);
        const today=data.days[snapshot.day];
        today.trackerVersion=VERSION;
        snapshot.forecast=today.forecast;snapshot.comparison=today.comparison;
        const changed=before!==JSON.stringify(data.days);
        if(changed){
          data.updatedAt=new Date().toISOString();
          let bytes=0,cut=0;
          for(const day of keys.slice().reverse()){
            bytes+=new TextEncoder().encode(JSON.stringify(data.days[day])).length+20;
            if(++cut>90||bytes>930000){
              if(day===snapshot.day||outbox[day])throw Error('size');
              delete data.days[day];
            }
          }
          const json=JSON.stringify(data,safe)+'\n';
          if(new TextEncoder().encode(json).length>950000)throw Error('size');
          const saved=await request('PUT',{branch:'main',sha:file.sha,content:base64Utf8(json),message:'Sync server 2 daily game energy evidence'});
          if(!saved)continue;
          check(saved.content?.sha&&saved.commit?.sha);
        }
        if(GM_getValue(key,'')===pending)GM_setValue(key,'{}');
        const parts=Object.values(snapshot.sources);
        return '에너지 GitHub '+(changed?'완료':'동일')+' · '+parts.filter(s=>s.ok).length+'/'+parts.length+'개 항목 확인';
      }
      throw Error('conflict');
    }catch(e){
      const why=/^HTTP \d{3}$/.test(e?.message)?e.message:({network:'연결 실패',size:'용량 확인',conflict:'동시 갱신',format:'형식 확인'})[e?.message]||'저장 오류';
      return queued?'에너지 기기 저장 · '+why+' · 재전송 대기':'에너지 저장 실패 · '+why;
    }
  }

  function energyYesterday(day){
    return new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  }

  function forecastEnergy(days,day){
    const d=days[day],s=d.sources,prev=energyYesterday(day),y=days[prev],ys=y?.sources||{};
    const balances=s.balances?.rows||[],valid=b=>Number.isSafeInteger(b.energy)&&b.energy>=0&&b.user;
    if(!s.balances?.ok||balances.length!==6||new Set(balances.map(valid)).size!==6||!balances.every(valid))return;
    const kst=t=>new Date(Date.parse(t)+32400000).toISOString();
    const prior=y?.forecast;
    // Compare only a saved prediction. Never reconstruct yesterday from today's feed.
    if(prior?.version===1&&kst(prior.at).slice(0,10)===prev){
      d.comparison={day:prev,at:prior.at,rows:balances.flatMap(({user,energy})=>{
        const f=prior.rows.find(r=>r.user===user);
        if(!f)return [];
        return [{user,actual:energy,estimate:f.gap?null:f.estimate,error:f.gap?null:energy-f.estimate,
          baselineError:energy-f.baseline,learn:kst(prior.at).slice(11,13)>='21'&&!f.unknown&&!f.gap&&!prior.partial}];
      })};
    }
    const rows=k=>s[k]?.rows||[],sum=(list,key)=>list.reduce((n,r)=>n+(r[key]??0),0);
    const past=k=>s[k]?.previousRows??ys[k]?.rows??d.previousEvidence?.[k]??[];
    // Keep partial forecasts current after settlement, but exclude them from learning.
    const partial=['draws','dealer','trades','auctions','predictions','rewards','missions'].some(k=>!s[k]?.ok)
      ||['trades','predictions','rewards'].some(k=>!(s[k]?.previousOK??ys[k]?.ok));
    if(partial&&d.forecast&&!d.forecast.partial&&d.forecast.at===d.observedAt)return;
    const history=Object.keys(days).filter(k=>k<=day).sort().reverse().map(k=>days[k].comparison).filter(Boolean);
    const daily=rows('missions').find(r=>r.type==='daily');
    const estimates=balances.map(({user,energy})=>{
      const mine=k=>rows(k).filter(r=>r.user===user);
      let fixed=energy+sum(mine('dealer'),'amount')-sum(mine('auctions'),'price'),unknown=0,carry=0,optional=0,buy=0;
      for(const r of mine('draws')){
        const cost=r.actualCost??r.estimatedCost;
        if(cost==null)unknown++;else fixed-=cost;
      }
      if(s.sprint?.settled&&s.sprint.paidDay===day)fixed+=sum(mine('sprint'),'energy');
      if(daily?.base!=null)optional+=daily.base;
      const laps=ys.timeAttack;
      if(daily?.plusTimeAttack&&laps?.ok){
        optional+=sum(laps.rows.filter(r=>r.user===user),'ifHeldAtMidnight');
        if(laps.fastest===user)optional+=laps.fastestIfHeld||0;
      }
      if(daily?.plusTimeAttack&&(!laps?.ok||laps.rows.some(r=>r.ifHeldAtMidnight==null)))unknown++;
      for(const old of [true,false]){
        const list=k=>old?past(k):rows(k);
        const credit=(value,received)=>{
          if(old&&received===true)return;
          if(!Number.isFinite(value)){unknown++;return;}
          if(old)carry+=value;
          else if(received===true)fixed+=value;
          else optional+=value;
        };
        for(const t of list('trades')){
          if(t.seller===user)credit(t.estimatedSellerNet,t.payoutConfirmed);
          if(!old&&t.buyer===user){
            if(t.escrowUsed===false)fixed-=t.price;
            else if(t.escrowUsed==null)buy+=t.price;
          }
        }
        for(const p of list('predictions'))if(p.hits?.includes(user)){
          const event=(old?(y?.matchEstimates??d.previousEvidence?.matchEstimates):d.matchEstimates)?.find(m=>m.time===p.time&&m.league===p.league);
          credit(p.payout??event?.amount,p.received);
        }
        for(const r of list('rewards'))if(r.players?.includes(user)&&!['일일','타임어택','스프린트','매각','거래'].includes(r.category)){
          if(r.players.length===1&&r.listedAmount>0)credit(r.listedAmount,r.received);
          else unknown++;
        }
      }
      const lo=Math.max(0,fixed-buy),hi=Math.max(0,fixed+optional+carry),gap=Math.max(0,-fixed-optional-carry);
      const baseline=Math.round((lo+hi)/2);
      const errors=history.map(c=>c.rows.find(e=>e.user===user&&e.learn)?.baselineError)
        .filter(Number.isFinite).slice(0,7).sort((a,b)=>a-b);
      const n=errors.length,median=n>=3?(errors[(n-1)>>1]+errors[n>>1])/2:0;
      const offset=Math.max(-20,Math.min(20,Math.round(median/2)));
      return {user,fixed,carry,optional,buy,lo,hi,gap,unknown,baseline,samples:n,offset,estimate:gap?null:Math.max(0,baseline+offset)};
    });
    d.forecast={version:1,at:d.observedAt,partial,rows:estimates};
  }


function showEnergy(add,result){
 if(!result)return;
 add('hr','');add('strong',result.status);
 if(!result.snapshot)return;
 const {sources:s,day}=result.snapshot;
 const failed=Object.keys(s).filter(k=>!s[k].ok).map(k=>eTypes[k]);
 if(failed.length)add('div','미확인·일부 누락 가능 · '+failed.join(', '));
 const totals=(k,user,prop)=>s[k].ok?s[k].rows.filter(r=>r.user===user).reduce((n,r)=>n===null||r[prop]==null?null:n+r[prop],0):null;
 const display=n=>n===null?'?':String(n);
 const det=add('details',''),head=document.createElement('summary');
 head.textContent=day+' · 자정 / 딜러 / 예상 출고비 / 현재 예치 (E)';
 det.append(head);det.open=true;
 const summary=document.createElement('div');summary.style.whiteSpace='pre-line';
 summary.textContent=USERS.map(u=>u+'  '+['balances:energy','dealer:amount','draws:estimatedCost','requests:escrow'].map(p=>{const [k,v]=p.split(':');return display(totals(k,u,v));}).join(' / ')).join('\n');
 det.append(summary);
 const {forecast:f,comparison:c}=result.snapshot;
 if(f){
   const clock=new Date(Date.parse(f.at)+32400000).toISOString().slice(11,16);
   add('strong',clock+' 추정 E · 전날 수령 가능액'+(f.partial?' · 일부 누락':''));
   add('div',f.rows.map(r=>r.user+'  '+(r.gap?'산정 보류':r.estimate+'E')+' · 이월 0~'+r.carry+
     (r.gap?' · 추가 필요 ≥'+r.gap+'E':' · 시나리오 '+r.lo+'~'+r.hi)+(r.unknown?' · 금액 미상 '+r.unknown+'건':'')+
     (r.offset?' · 보정 '+(r.offset>0?'+':'')+r.offset:'')).join('\n')).style.whiteSpace='pre-line';
   add('div','수령 여부는 추정 · 미공개 수입과 지출에 따라 달라짐');
 }
 if(c){
   add('strong',c.day+' 추정 → 오늘 0시 실제 (차이 E)');
   add('div',c.rows.map(r=>r.user+'  '+(r.estimate??'보류')+' → '+r.actual+(r.error==null?'':' ('+(r.error>0?'+':'')+r.error+')')).join('\n')).style.whiteSpace='pre-line';
 }else add('div','전날 추정 또는 자정 잔액 미확인 · 비교 대기');
 add('div','장터 '+(s.trades.ok?s.trades.rows.length:'?')+'건 · 승부예측 '+(s.predictions.ok?s.predictions.rows.length:'?')+'건 · 보상 수령 미확인');
 add('div','현재 예치액·진행 순위·직전 스프린트는 오늘 잔액에 합산하지 않음');
 add('div',result.local);
}
function auctionReport(title,db,energy){
 const dlg=document.createElement('dialog');
 dlg.style.cssText='background:#142137;color:#fff;border:1px solid #65829e;border-radius:12px;width:min(94vw,480px);max-height:78vh;overflow:auto;padding:14px;font:13px/1.6 system-ui';
 const add=(tag,s)=>{const el=document.createElement(tag);el.textContent=s;dlg.append(el);return el;};
 add('strong',title);
 const rows=Object.values(db.results).sort((a,b)=>b.day.localeCompare(a.day));
 const data=JSON.stringify({results:rows,bids:db.bids,publicDetails:db.details});
 const copy=add('button','분석용 복사'),close=add('button','닫기');
 for(const el of [copy,close]){el.type='button';el.style.cssText='margin:6px;padding:7px;background:#30547e;border:0;border-radius:6px;color:white';}
 showEnergy(add,energy);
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
async function readAuctionPanel(nav){
 const btn=shadow.getElementById('du-auction');btn.textContent='경매 읽는 중…';
 const wait=async()=>{await pause(150);nav.guard();};
 const market=()=>[...document.querySelectorAll('.s2-auction-market')].find(e=>e.getClientRects().length);
 let opened=false,expanded=false,db;
 try{
  db=JSON.parse(GM_getValue(auctionKey,'{"results":{},"details":{}}'));
  if(!db?.results||!db?.details)throw Error('저장 형식 오류');
  if(!market()){
   const entry=[...document.querySelectorAll('button[aria-label="핫딜 경매장 열기"]')].find(e=>e.getClientRects().length);
   if(!entry)throw Error('핫딜이 보이는 화면에서 다시 눌러줘');
   nav.tap(entry);opened=true;
  }
  const history=()=>market()?.querySelector('.s2-auction-history');
  for(let i=0;i<40&&!history()?.querySelector('tbody tr td:nth-child(5)');i++)await wait();
  const more=history()?.querySelector('button.s2-auction-history-more[aria-expanded="false"]');
  if(more&&clean(more.innerText)==='전체보기'){nav.tap(more);expanded=true;}
  let stable=0,last='';
  for(let i=0;i<60&&stable<4;i++){
   await wait();const now=history()?.innerText||'';
   stable=now&&now===last&&!/불러오는 중|로딩/.test(now)?stable+1:0;last=now;
  }
  if(!history()||stable<4)throw Error('경매 내역 로딩 미완료');
  const {records,rejected}=readAwards(history());
  if(!records.length)throw Error('확정 낙찰 행을 확인할 수 없음');
  const details=await collectSettledBids(history,nav,wait,db);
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
  return {db,records,details,added:Object.keys(db.results).length-before,excluded:rejected.length};
 }finally{
  if(!nav.stopped()){
   if(expanded)market()?.querySelector('.s2-auction-history-more[aria-expanded="true"]')?.click();
   if(opened){
    market()?.querySelector('button[aria-label="경매장 닫기"]')?.click();
    await nav.wait(()=>!market(),2400);
   }
  }
 }
}
async function refreshAuction(){
 if(auctionBusy||fleetRefreshing||collecting||window.__duAuto?.state?.().running||window.__duAuto?.state?.().chainEnabled)return;
 const nav=energyNavigation(),day=energyDay();
 const canMove=nav.eligible();
 if(!canMove&&!eOne('.s2-auction-market')){
  window.alert('작성 중인 창을 닫고 메인이나 상점에서 경매 갱신을 눌러줘.');return;
 }
 auctionBusy=true;render();
 let report,energy,restoreFailed=false,interrupted=false;
 try{
  nav.listen(true);
  try{
   if(canMove)await nav.home();
   try{report=await readAuctionPanel(nav);}catch{nav.guard();}
   if(canMove){
    try{energy=await collectEnergy(nav,day,report?.records);}
    catch(e){interrupted=true;}
   }
  }catch{interrupted=true;}
  finally{
   if(canMove&&!nav.stopped()){nav.say('원래 화면으로…');try{await nav.restore();}catch{restoreFailed=true;}}
   nav.listen(false);
  }
  nav.say('GitHub 저장 중…');
  let state='경매 원본 미확인 · 이전 기록 유지';
  if(report){
   try{state=await syncAuction(report.db);}
   catch(err){state='경매 기기 저장 · '+(/^(GitHub HTTP \d+|차고 갱신에서 GitHub 인증 필요|동시 갱신 충돌|파일 분할 필요|서버2에서만 지원)$/.test(err.message)?err.message:'업로드 미확인')+' · 재시도 필요';}
   state+=' · 입찰 내역 '+report.details.found+'표 확인 · '+report.details.missed+'표 미확인';
   state+=' · 기기 신규 '+report.added+'건 · 제외 '+report.excluded+'건';
  }
  if(energy){
   nav.say('에너지 저장 중…');energy.status=await saveEnergy(energy.snapshot);
  }else energy={status:!canMove?'입찰 창 유지 · 에너지는 메인에서 갱신해줘':energyDay()!==day?'날짜 변경 · 다시 갱신해줘':interrupted?'화면 이동 중단 · 에너지 미갱신':'에너지 미확인'};
  if(restoreFailed)state+=' · 원래 화면 복귀 미확인';
  let previous;try{previous=JSON.parse(GM_getValue(auctionKey,''));}catch{}
  auctionReport(state,report?.db||(previous?.results&&previous?.details?previous:{results:{},details:{}}),energy);
 }finally{nav.listen(false);auctionBusy=false;render();}
}

  function render() {
    root.style.setProperty('width','min(230px, calc(100vw - 16px))','important');
    const busy=fleetRefreshing||collecting||auctionBusy;
    const status=String(message||'');
    const shortStatus=status.includes('GitHub 자동 업로드 성공')?'업로드 완료 ✓ · '+(status.split(' | 옵션 ')[1]?'옵션 '+status.split(' | 옵션 ')[1]:''):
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
