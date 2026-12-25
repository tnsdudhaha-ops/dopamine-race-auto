// Run from a full repository checkout: node tests/fleet-universal.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const cwd=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(cwd,f),'utf8');
const baseline='4cae6d714ed4800f9068d9fd3d5073470b21d7f0';
const prior=f=>execFileSync('git',['show',baseline+':'+f],{cwd,encoding:'utf8',maxBuffer:4*1024*1024});
const old=prior('dopamine-fleet-tracker.runtime.js'),next=read('dopamine-fleet-tracker.runtime.js');
const get=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+a.length));
const root={contains:()=>false},clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const parser=s=>new Function('root','clean',get(s,'function readStar5Ers','function differences')+';return parseGarage;')(root,clean);
const a=parser(old),b=parser(next);
class El{
 constructor(text='',children=[],attrs={}){this._text=text;this.children=children;this.attrs=attrs;this.parentElement=null;this.isConnected=true;children.forEach(c=>c.parentElement=this);}
 get innerText(){return [this._text,...this.children.map(c=>c.innerText)].filter(Boolean).join('\n');}
 get textContent(){return this.innerText;}
 getAttribute(n){return this.attrs[n]??null;}
 querySelectorAll(){return this.children.flatMap(c=>[c,...c.querySelectorAll()]);}
}
const el=s=>new El(s);
function card(g,model,stars=1,qty=1,breakdown='',ers='',opts={}){
 const [brand,...parts]=model.split(' '),name=parts.join(' ');
 let fields=[el(brand),el(name)];
 if(opts.zeroWidth)fields[1]=el(name.slice(0,1)+'\u200B'+name.slice(1));
 if(opts.oneLine)fields=[el(model)];
 if(opts.inline)fields=[el(g+' '+model)];
 const sum=el('최고 ★'+stars+' · '+qty+'대');
 const summaryArea=new El('',[sum,...(breakdown?[el(breakdown)]:[]),...(ers?[el(ers)]:[])]);
 const titleArea=new El('',[...fields,summaryArea]);
 return new El('',[...(!opts.inline&&g?[el(g)]:[]),titleArea,...(opts.rep?[el('대표차량')]:[])],opts.attrs);
}
const panel=(cards,total)=>new El(total===null?'차고':'보유차량 · '+total+'대',[new El('',cards)]);
const qty=v=>v.reduce((n,x)=>n+x.qty,0);
const doc=prior('PROJECT_KNOWLEDGE.md');
const catalog=Object.fromEntries(['R','S','SR','SSR'].map(g=>[g,doc.match(new RegExp('^- '+g+' \\(\\d+\\): (.+)\\.$','m'))[1].split(' / ')]));
const snapshot=JSON.parse(prior('data/latest-garages.json'));
const all=Object.entries(catalog).flatMap(([g,models])=>models.map(model=>({g,model})));
const regular=all.filter(x=>!['기아 엘란','현대 스쿠프'].includes(x.model));
const legacy=v=>v.map(({variant,gradeEvidence,...rest})=>rest);
const ordinary=panel(regular.map(({g,model},i)=>card(g,model,(i%5)+1,2,((i%5)+1)+'성×2',(i%5)===4?'ERS +38%\nERS +42%':'')),88);
assert.equal(all.length,46);
assert.deepEqual(legacy(b(ordinary)),a(ordinary));
console.log('44 ordinary model regressions: identical grade/model/stars/count/ERS');
let count=0;for(const p of snapshot.participants){
 const cards=p.vehicles.map(v=>card(v.grade,v.model,v.maxStars,v.quantity,(v.starBreakdown||[]).map(x=>x.stars+'성×'+x.qty).join('\n'),(v.ersBonuses||[]).filter(Number.isInteger).map(n=>'ERS +'+n+'%').join('\n')));
 const fixture=panel(cards,p.vehicleCount);
 assert.deepEqual(legacy(b(fixture)),a(fixture));assert.equal(qty(b(fixture)),p.vehicleCount);count+=p.vehicleCount;
}
console.log('Six owner snapshot replay: '+count+' vehicles unchanged');
let hidden=0;
for(const model of ['기아 엘란','현대 스쿠프'])for(const badge of ['⚡R','R⚡','R+','히든R','히든 R','R','', 'Ⓡ'])for(const opts of [{},{oneLine:true},{zeroWidth:true}]){
 const [v]=b(panel([card(badge,model,5,3,'5성×2\n2성×1','ERS +60%\nERS +80%',opts)],3));
 assert.equal(v?.model,model);assert.equal(v.grade,'R');assert.equal(v.hiddenR,true);assert.equal(v.variant,'hidden');assert.deepEqual(v.ersBonuses,[60,80]);assert.deepEqual(v.breakdown,[{stars:5,qty:2},{stars:2,qty:1}]);hidden++;
}
console.log('Hidden R: '+hidden+' variants');
let events=0;
for(const g of ['R','S','SR','SSR'])for(const label of [g+' 이벤트','이벤트'+g,g+' [EVENT]','🎁'+g,g+'+','한정 '+g,'LIMITED '+g,'히든'+g,'특수 '+g])for(const opts of [{},{oneLine:true},{zeroWidth:true}]){
 const [v]=b(panel([card(label,'모의차 신규 GT R',5,3,'5성×2\n1성×1','ERS +40%\nERS +50%',opts)],3));
 assert.equal(v?.grade,g,label);assert.equal(v.model,'모의차 신규 GT R');assert.equal(v.qty,3);assert.deepEqual(v.ersBonuses,[40,50]);if(/이벤트|EVENT|한정|LIMITED/.test(label))assert.equal(v.variant,'event');events++;
}
console.log('New model / badge permutations: '+events+' (all four grades)');
for(const g of ['R','S','SR','SSR']){
 const [v]=b(panel([card('', '모의차 신규 모델 S',1,1,'','',{attrs:{'data-grade':g,'data-event':'true'}})],1));assert.equal(v?.grade,g);assert.equal(v.variant,'event');
 const [i]=b(panel([card(g,'모의차 신규 GT R',1,1,'','',{inline:true})],1));assert.equal(i?.grade,g);assert.equal(i.model,'모의차 신규 GT R');
}
assert.equal(b(panel([card('', '모의차 모델 S')],1)).length,0);
assert.equal(b(panel([card('SSR','기아 엘란')],1)).length,0);
assert.equal(b(panel([card('R','모의차 모델 S',1,1,'','',{attrs:{'data-grade':'SSR'}})],1)).length,0);
assert.equal(b(panel([card('이벤트 S','테슬라 모델 S'),card('S','테슬라 모델 S')],2)).length,2);
assert.equal(qty(b(panel([card('SR','모의차 A',5,1,'','ERS +33%'),card('SSR','모의차 B',5,1,'','ERS +70%')],2))),2);
const after=new El('',[card('','모의차 A'),el('이벤트 SSR')]);
assert.equal(b(panel([after],1))[0].grade,'SSR');
assert.equal(b(panel([card('','모의차 A',1,1,'','',{attrs:{class:'vehicle-card rarity-sr'}})],1))[0].grade,'SR');
const outer=new El('',[card('SSR','모의차 A'),el('이벤트')]);
assert.equal(b(panel([outer],1))[0].variant,'event');
console.log('DOM attributes / inline grades / conflicts / variant identity / adjacent ERS tested');
function catalogFn(){return new Function('clean',get(next,'const CATALOG_BASELINE','function parseGarage')+';return mergeVehicleCatalog;')(clean);}
const merge=catalogFn();const now='2026-12-25T01:00:00Z',later='2026-12-25T02:00:00Z';
const payload=(at,vehicles)=>({generatedAt:at,participants:[{updatedAt:at,vehicles}]});
const newModel={grade:'SSR',model:'모의차 이벤트 GT R',variant:'event',gradeEvidence:['이벤트 SSR']};
const first=merge(snapshot,payload(now,[newModel]));assert.equal(first.officialBaseline.length,46);assert.equal(first.observedOnlyCount,1);assert.equal(first.newCount,1);
const second=merge({...payload(now,[newModel]),vehicleCatalog:first},payload(later,[]));assert.equal(second.observedOnlyCount,1);assert.equal(second.newCount,0);assert.equal(second.observed.find(v=>v.model===newModel.model).lastSeenAt,now);
const third=merge({...payload(later,[]),vehicleCatalog:second},payload(later,[newModel,{...newModel,grade:'SR'}]));assert.equal(third.observedOnlyCount,2);assert.equal(third.newCount,1);assert.equal(third.observed.find(v=>v.model===newModel.model&&v.grade==='SSR').firstSeenAt,now);assert.equal(third.observed.find(v=>v.model===newModel.model&&v.grade==='SSR').lastSeenAt,later);
assert.throws(()=>merge({vehicleCatalog:{schema:'invalid'}},payload(now,[])));
console.log('Catalog: 46 baseline, retained sold model, dedupe, timestamps, conflict separated, invalid prior rejected');
async function capture(p){
 const db={garages:{},snapshots:[],events:[]};let saves=0;
 const src=get(next,'function expectedTotal','let collecting')+get(next,'async function captureGarage','function resetGarageTest');
 const api=new Function('root','clean','p','db','saver', "let collecting=false,lastCaptureFailure=null,selected='영감';const activeGaragePanel=()=>p,currentGarageOwner=()=> '영감',render=()=>{},scrollContainer=()=>null,note=()=>{},date=()=> 'mock',toKst=x=>x,saveGarageOrDefer=saver;"+src+";return {captureGarage,getFailure:()=>lastCaptureFailure};")(root,clean,p,db,()=>saves++);
 const ok=await api.captureGarage(true,'영감');return{ok,saves,db,failure:api.getFailure()};
}
(async()=>{
 for(const p of [panel([card('R','모의차 A')],2),panel([card('R','모의차 A')],null),panel([card('','모의차 A')],1)]){
 const r=await capture(p);assert.equal(r.ok,false);assert.equal(r.saves,0);}
 const r=await capture(panel([card('이벤트 SR','모의차 A')],1));assert.equal(r.ok,true);assert.equal(r.saves,1);
 assert.ok(next.includes("if(successes!==6)return done('failed'"));
 const uploadSrc=get(next,'function base64Utf8','function downloadAiGarageJson')+get(next,'async function uploadAiGarageJson','function ensureGhToken');
 const calls=[];
 const remote={status:200,data:{sha:'old-sha',encoding:'base64',content:Buffer.from(JSON.stringify(snapshot)).toString('base64')}};
 const makeUpload=reply=>new Function('ghRequest','mergeVehicleCatalog',uploadSrc+';return uploadAiGarageJson;')(async(method,token,body)=>{calls.push({method,body});return method==='GET'?reply:{status:200,data:{content:{sha:'new-sha'}}};},merge);
 const u=payload(now,[newModel]);await makeUpload(remote)(u,'mock');assert.equal(calls.length,2);
 const request=JSON.parse(calls[1].body);assert.equal(request.sha,'old-sha');assert.deepEqual(JSON.parse(Buffer.from(request.content,'base64').toString()).vehicleCatalog,u.vehicleCatalog);
 for(const invalid of [{status:404,data:{}},{status:200,data:{sha:'old-sha',encoding:'base64',content:'invalid'}}]){
   const before=calls.length;await assert.rejects(makeUpload(invalid)(payload(now,[]),'mock'));assert.equal(calls.length,before+1);
 }
 console.log('Mock GitHub upload: atomic garage/catalog payload, SHA guard, missing/corrupt source prevents PUT');
 const auto=read('dopamine-race-auto.user.js'),prev=prior('dopamine-race-auto.user.js');assert.equal(auto.replace('@version      3.3.48','@version      3.3.47').replace("const VERSION='3.3.48'","const VERSION='3.3.47'"),prev);
 console.log('Count guard, no partial save, six-owner gate, AUTO byte-equivalence after version reversal');
})().catch(e=>{console.error(e);process.exitCode=1});
