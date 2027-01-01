// Run: node tests/fleet-options.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../dopamine-fleet-tracker.runtime.js'),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const root={contains:()=>false},clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const USERS=['ㅇ발','구레긔','피콜로','ㅇ샘','영감','톩끼'];
const who=s=>({GTR:'구레긔',참돔:'ㅇ샘',킹황:'영감',갱서:'톩끼','핔홀':'피콜로'}[s]||s);
let visibleOwner=null;
const api=new Function('root','clean','currentGarageOwner','pause','USERS','who',slice('function readStar5Ers','let collecting')+';return {parseGarage,collectGarageOptions,readOptionDetail,readOptionRow,buildOptionRankings,optionRankingText};')(root,clean,()=>visibleOwner,async()=>{},USERS,who);
let owner='ㅇ발';
class El {
 constructor(tag,text='',children=[],attrs={}){this.tagName=tag.toUpperCase();this._text=text;this.children=children;this.attrs=attrs;this.parentElement=null;this.isConnected=true;this.open=false;this.classList={contains:k=>(attrs.class||'').split(' ').includes(k)};children.forEach(c=>c.parentElement=this);}
 get innerText(){return [this._text,...this.children.map(c=>c.innerText)].filter(Boolean).join('\n');}
 get textContent(){return this.innerText;}
 getClientRects(){return this.isConnected&&!this.hidden?[{}]:[];}
 contains(n){return n===this||this.children.some(c=>c.contains(n));}
 getAttribute(n){return this.attrs[n]??null;}
 querySelectorAll(selector){const nodes=this.children.flatMap(c=>[c,...c.querySelectorAll('*')]);if(selector==='*')return nodes;
 return nodes.filter(n=>selector.split(',').some(s=>{s=s.trim();if(s.startsWith('['))return n.getAttribute(s.slice(1,-1))!=null;
 const token=s.split(' ').at(-1);if(token.startsWith('.'))return n.classList.contains(token.slice(1));const [tag,cls]=token.split('.');return n.tagName===tag.toUpperCase()&&(!cls||n.classList.contains(cls));}));}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
const el=(tag,t,c,a)=>new El(tag,t,c,a);
const span=(t,cls)=>el('span',t,[],cls?{class:cls}:{});
function ability(name,effect,value,label=name+' '+effect+' '+value){
 return el('span','',[span(name,'aero-card-name'),span(effect,'ability-effect'),span(value,'aero-card-value')],{class:'aero-card ability-info-row','aria-label':label});
}
const aero=(slot,type,val)=>ability('액티브에어로 '+slot,type,'+'+val+'%');
const gear=(name,val)=>ability(name,'가속도','+'+val+'%');
const row=(stars,quantity,abilities=[])=>el('div','',[el('p','★'+stars+' · \n8\n · '+quantity+'대\n정비 완료\n?'),el('section','',abilities,{class:'sprint-option-details'})]);
function card(grade,model,stars,qty,breakdown,rows){
 const summary=el('summary','',[span(grade),...model.split(' ').map((x,i,a)=>i===0?span(x):i===1?span(a.slice(1).join(' ')):null).filter(Boolean),span('최고 ★'+stars+' · '+qty+'대'),...(breakdown?[span(breakdown)]:[])],{'data-grade':grade});
 return el('details','',[summary,el('div','',rows,{class:'visit-car-detail'})],{class:'visit-car'});
}
const panel=(cards,total,title=owner)=>el('div','보유차량 · '+total+'대',[el('h3',title+'의 차고'),...cards]);
const v=(grade,model,stars,qty=1,breakdown=[])=>({grade,model,stars,qty,breakdown});
const a=(i,ii,g,n='시퀀셜기어',types=['코너속도','최고속도'])=>[aero('I',types[0],i),...(ii===null?[]:[aero('II',types[1],ii)]),...(g===null?[]:[gear(n,g)])];
(async()=>{
 // Captured live DOM shape and values (2027-01-01; 14 rows), not fabricated rolls.
 const fixtures=[
 ['ㅇ발','쉐보레 카마로 SS',5,a(.9,.9,.8,'듀얼클러치',['코너속도','코너속도']),2.6],
 ['ㅇ발','테슬라 모델 S',4,a(.5,.7,null,'',['최고속도','최고속도']),1.2],
 ['구레긔','쉐보레 카마로 SS',5,a(.8,1.3,.6,'토크컨버터',['최고속도','코너속도']),2.7],
 ['피콜로','벤츠 G바겐',5,a(.6,.9,.6,'토크컨버터',['최고속도','최고속도']),2.1],
 ['피콜로','현대 아이오닉 6 N',5,a(.9,.7,.5,'똥모터'),2.1],
 ['ㅇ샘','아우디 RS6 아반트',5,a(.7,.6,.6,'토크컨버터',['최고속도','최고속도']),1.9],
 ['영감','토요타 수프라',5,a(.9,.6,.7,'수동미션',['코너속도','코너속도']),2.2],
 ['영감','현대 제네시스 쿠페',3,a(.5,null,null),.5],
 ['영감','BMW M3',5,a(.5,.6,.5,'보령미션'),1.6],
 ['영감','BMW M4',4,a(.9,.7,null,'',['코너속도','코너속도']),1.6],
 ['톩끼','아우디 RS6 아반트',3,a(.8,null,null,'',['최고속도','코너속도']),.8],
 ['톩끼','포드 머스탱 GT',4,a(.5,.5,null,'',['최고속도','코너속도']),1.0],
 ['톩끼','현대 제네시스 쿠페',4,a(.5,.5,null,'',['최고속도','최고속도']),1.0],
 ['톩끼','BMW M4',5,a(.7,.9,.5,'보령미션',['최고속도','코너속도']),2.1],
 ];
 const participants=[];
 for(const who of [...new Set(fixtures.map(x=>x[0]))]){
   owner=who;const cars=[],cards=[];
   for(const [,model,stars,abilities,total] of fixtures.filter(x=>x[0]===who)){
     const qty=model==='현대 아이오닉 6 N'?4:who==='톩끼'&&model==='BMW M4'?3:1;
     const breakdown=qty>1?[{stars:5,qty:1},{stars:1,qty:qty-1}]:[];
     const vehicle=v('SR',model,stars,qty,breakdown),rows=[row(stars,1,abilities),...(qty>1?[row(1,qty-1)]:[])];
     cars.push(vehicle);cards.push(card('SR',model,stars,qty,breakdown.map(x=>x.stars+'성×'+x.qty).join('\n'),rows));
   }
   await api.collectGarageOptions(panel(cards,cars.reduce((n,x)=>n+x.qty,0)),cars,who);
   for(const car of cars){assert.equal(car.optionStatus,'collected',car.model);assert.equal(car.optionGroups[0].totalPercent,fixtures.find(x=>x[0]===who&&x[1]===car.model)[4]);}
   assert.ok(cards.every(c=>!c.open));participants.push({user:who,updatedAt:'mock-live-replay',vehicles:cars.map(c=>({...c,maxStars:c.stars,quantity:c.qty}))});
 }
 const r=api.buildOptionRankings(participants);
 assert.equal(r.rankedCount,14);assert.equal(r.expectedCount,14);assert.equal(r.byGradeStars['SR-5'].length,8);
 assert.deepEqual(r.byGradeStars['SR-5'].map(x=>x.rank),[1,2,3,4,4,4,7,8]);
 assert.equal(r.overall[0].user,'구레긔');assert.equal(r.overall[0].totalPercent,2.7);
 assert.equal(r.byGradeStars['SSR-5'].length,0);assert.equal(r.unranked.length,0);
 console.log('Live DOM replay: 6 owners, 14 cars, 8 SR5, exact options, sum and tied ranks');
 const sample=v('SSR','테스트 차량',5);
 const get=(abilities,qty=1,grade='SSR')=>api.readOptionRow(row(5,qty,abilities),grade,5,qty);
 assert.equal(get(a(2,2,1)).totalPercent,5);
 assert.equal(get(a(1.5,1.5,1),1,'SR').totalPercent,4);
 assert.equal(get(a(1.6,1.5,1),1,'SR').status,'ambiguous');
 assert.equal(get(a(2,2,1.1)).status,'ambiguous');
 assert.equal(get(a(.5,.7,null)).status,'incomplete');
 assert.equal(get([...a(.5,.7,.8),aero('I','최고속도',.6)]).status,'ambiguous');
 assert.equal(get([ability('액티브에어로 I','코너속도','+0.5~1.5%'),...a(.5,.7,.8).slice(1)]).status,'ambiguous');
 assert.equal(get([ability('액티브에어로 I','코너속도','+0.5%','액티브에어로 I 코너속도 +1.0%'),...a(.5,.7,.8).slice(1)]).status,'ambiguous');
 assert.equal(get(a(.5,.7,.8),2).status,'grouped-unverified');
 const mixed=v('SR','테스트 A',5,3,[{stars:5,qty:2},{stars:3,qty:1}]);
 const valid=card('SR',mixed.model,5,3,'5성×2\n3성×1',[row(5,1,a(.5,.6,.7)),row(5,1,a(1.5,1.5,1)),row(3,1,a(.8,null,null))]);
 const split=api.readOptionDetail(valid,mixed);assert.equal(split.optionStatus,'collected');assert.deepEqual(split.optionGroups.map(g=>g.totalPercent),[1.8,4,.8]);
 const wrong=card('SR',mixed.model,5,3,'',[row(5,1,a(.5,.6,.7)),row(3,1,a(.8,null,null))]);
 assert.equal(api.readOptionDetail(wrong,mixed).optionStatus,'detail-count-mismatch');
 const grouped=card('SR',mixed.model,5,3,'',[row(5,2,a(.5,.6,.7)),row(3,1,a(.8,null,null))]);
 const groupData=api.readOptionDetail(grouped,mixed);assert.equal(groupData.optionStatus,'partial');
 const groupRank=api.buildOptionRankings([{user:'test',vehicles:[{...mixed,...groupData,maxStars:5}]}]);assert.equal(groupRank.rankedCount,1);assert.equal(groupRank.unranked[0].quantity,2);
 assert.equal(api.buildOptionRankings([{user:'test',vehicles:[{...sample,maxStars:5}]}]).rankedCount,0);
 assert.equal(api.buildOptionRankings([{user:'test',vehicles:[v('SR','캐터필러 불도저',5)]}]).expectedCount,0);
 owner='ㅇ발';
 const car1=v('SR','테스트 A',5),car2=v('SR','테스트 B',5);
 const match=card('SR',car1.model,5,1,'',[row(5,1,a(.5,.6,.7))]);
 await api.collectGarageOptions(panel([match],1),[car1,car2],owner);assert.equal(car1.optionStatus,'collected');assert.equal(car2.optionStatus,'not-visible');
 await api.collectGarageOptions(panel([match],1),[car1],'영감');assert.equal(car1.optionStatus,'owner-changed');
 // Real regression: generic viewport-only lookup returns null after scrolling,
 // but the connected modal heading still identifies the correct owner.
 assert.equal(visibleOwner,null);
 await api.collectGarageOptions(panel([match],1),[car1],owner);assert.equal(car1.optionStatus,'collected');
 visibleOwner='영감';await api.collectGarageOptions(panel([match],1),[car1],owner);assert.equal(car1.optionStatus,'owner-changed');visibleOwner=null;
 await api.collectGarageOptions(panel([match],1,'영감'),[car1],owner);assert.equal(car1.optionStatus,'owner-changed');
 const hiddenPanel=panel([match],1);hiddenPanel.hidden=true;await api.collectGarageOptions(hiddenPanel,[car1],owner);assert.equal(car1.optionStatus,'owner-changed');
 const aliasPanel=panel([match],1,'킹황');await api.collectGarageOptions(aliasPanel,[car1],'영감');assert.equal(car1.optionStatus,'collected');
 console.log('Offscreen heading regression, scoped owner, alias, hidden modal and visible other owner passed');
 assert.ok(!match.open);
 console.log('Missing, duplicates, conflicts, mixed stars, multi-car ambiguity, bounds, owner and heavy exclusions passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
