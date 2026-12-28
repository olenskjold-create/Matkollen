// Synktester för Matkollen: två klienter mot en simulerad delad databas med samma låsregler (acquire) som den riktiga.
// Kör: npm i playwright && npx playwright install chromium && node test/synk-test.js
const {chromium}=require('playwright');
const cl=o=>o==null?o:JSON.parse(JSON.stringify(o));
const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const mk=(id,name,e,q=1)=>({id,name,cat:'mejeri',loc:'kyl',qty:q,price:10*q,bought:day(-1),exp:day(e),st:'h',out:null,rid:null});
const srv={doc:{items:[mk('a','Mjölk',2),mk('b','Ost',20),mk('c','Ägg',10,3)],receipts:[],list:[]},lease:null,pages:[],log:[],lat:120,leases:true};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function call(page,op,a){
 await wait(srv.lat*(0.5+Math.random()));
 if(op==='acquire'){if(!srv.leases)throw{code:'capability_removed'};const now=Date.now();
  if(srv.lease&&srv.lease.exp>now&&srv.lease.h!==a.holder)return{acquired:false,expiresAt:new Date(srv.lease.exp).toISOString()};
  srv.lease={h:a.holder,exp:now+Math.max(1000,a.ttlMs||30000)};return{acquired:true,expiresAt:new Date(srv.lease.exp).toISOString()}}
 if(op==='get')return{exists:!!srv.doc,data:cl(srv.doc)};
 if(op==='set'){if(srv.failNext){const c=srv.failNext;srv.failNext=null;throw{code:c,message:c}}
  if(srv.setDelay&&srv.setDelay.p===page){const ms=srv.setDelay.ms;srv.setDelay=null;await wait(ms)}
  const ack=srv.ackDelay&&srv.ackDelay.p===page?srv.ackDelay.ms:0;if(ack)srv.ackDelay=null;
  srv.doc=cl(a);srv.log.push(a.rev);for(const p of srv.pages)p.evaluate(d=>T.emit(d),cl(srv.doc)).catch(()=>{});if(ack)await wait(ack);return null}
}
const init=()=>{const df=o=>{if(o&&typeof o==='object'){Object.freeze(o);Object.values(o).forEach(df)}return o};
 window.T={emit:(d,m={})=>T.cb&&T.cb({exists:true,data:()=>df(JSON.parse(JSON.stringify(d))),metadata:{fromCache:false,hasPendingWrites:false,...m}})};
 const ref={onSnapshot(cb){T.cb=cb;srvCall('get',null).then(r=>T.emit(r.data));return()=>{}},
  acquire:a=>srvCall('acquire',a),get:async()=>{const r=await srvCall('get',null);return{exists:r.exists,data:()=>df(r.data),metadata:{fromCache:false}}},set:b=>srvCall('set',b)};
 window.claude={use:async n=>n==='db'?{doc:()=>ref}:n==='user'?{can:async()=>true}:null}};
const ok=(c,m)=>{console.log((c?'OK  ':'FEL ')+m);if(!c)process.exitCode=1};
(async()=>{const b=await chromium.launch();const errs=[];
 const open=async()=>{const p=await b.newPage({viewport:{width:1200,height:900}});p.on('pageerror',e=>errs.push(e.message));await p.exposeFunction('srvCall',(op,a)=>call(p,op,a));await p.addInitScript(init);await p.goto('file://'+require('path').resolve(__dirname,'../index.html'));srv.pages.push(p);await wait(500);return p};
 const A=await open(),B=await open();
 const row=(p,n)=>p.locator('#list .row',{hasText:n});
 const item=id=>srv.doc.items.find(x=>x.id===id);
 const settle=async()=>{for(let i=0;i<60;i++){await wait(200);const s=await Promise.all([A,B].map(p=>p.textContent('#st')));if(s.every(x=>!/Sparar|Väntar/.test(x)))return}};

 console.log('--- Fall 1: samtidiga skrivningar från revision 0, olika varor');
 await Promise.all([row(A,'Mjölk').locator('[data-a=eat]').click(),
  (async()=>{await row(B,'Ost').locator('[data-a=ed]').click();await B.fill('#ee','2031-03-03');await B.click('form.edit button[type=submit]')})()]);
 await settle();
 ok(item('a').st==='e','A:s ändring (Mjölk uppäten) finns i databasen');
 ok(item('b').exp==='2031-03-03','B:s ändring (Ost nytt datum) finns i databasen');
 ok(JSON.stringify(srv.log)==='[1,2]','revisionerna blev 1 och 2, inte 1 och 1: '+JSON.stringify(srv.log));
 const lists=await Promise.all([A,B].map(p=>p.$$eval('#list .row .nm',r=>r.map(x=>x.textContent).join())));
 ok(lists[0]===lists[1],'båda enheterna visar samma lista: '+lists[0]);

 console.log('--- Fall 2: äldre cachad revision efter mottagen nyare');
 const r1={...cl(srv.doc),rev:1,items:srv.doc.items.map(x=>x.id==='a'?{...x,st:'h',out:null}:x)};
 await A.evaluate(d=>T.emit(d,{fromCache:true}),r1);
 ok(!(await A.$$eval('#list .row .nm',r=>r.map(x=>x.textContent))).includes('Mjölk'),'A ignorerar cachad revision 1 efter revision 2');
 await B.evaluate(d=>T.emit(d,{fromCache:true}),r1);
 ok(!(await B.$$eval('#list .row .nm',r=>r.map(x=>x.textContent))).includes('Mjölk'),'B (som själv skrev rev 1, mottog rev 2) ignorerar också rev 1');

 console.log('--- Fall 3: Ångra får inte skriva över någon annans antal');
 await row(A,'Ägg').locator('[data-a=eat]').click();await settle();
 ok(item('c').qty===2,'A åt ett ägg: antal 2');
 await row(B,'Ägg').locator('[data-a=ed]').click();await B.fill('#eq','5');await B.click('form.edit button[type=submit]');await settle();
 ok(item('c').qty===5,'B ändrade antal till 5');
 await A.evaluate(()=>document.getElementById('undo').click());await settle();
 ok(item('c').qty===5,'efter A:s Ångra är antalet fortfarande 5 (B:s värde)');
 ok((await A.textContent('#tmsg')).includes('Allt kunde inte ångras'),'A får besked: '+await A.textContent('#tmsg'));
 ok(srv.doc.items.filter(x=>x.name==='Ägg').length===1,'den uppätna äggposten från A togs bort av Ångra');

 console.log('--- Extra: olika fält på samma vara samtidigt');
 await Promise.all([(async()=>{await row(A,'Ägg').locator('[data-a=ed]').click();await A.fill('#ee','2031-05-05');await A.click('form.edit button[type=submit]')})(),
  row(B,'Ägg').locator('[data-a=frz]').click()]);
 await settle();
 ok(item('c').loc==='frys','B:s infrysning behölls');
 ok(item('c').exp==='2031-05-05'||item('c').frz,'fälten slogs ihop: exp='+item('c').exp+' loc='+item('c').loc);
 console.log('--- Extra: Ångra utan konflikt fungerar som vanligt');
 await row(A,'Ost').locator('[data-a=waste]').click();await settle();ok(item('b').st==='w','Ost slängd');
 await A.evaluate(()=>document.getElementById('undo').click());await settle();ok(item('b').st==='h','Ångra återställde Ost');
 console.log('--- Extra: utan lås-stöd (äldre körmiljö) sparas ändå fältvis');
 srv.leases=false;await row(B,'Mjölk').count();
 await row(A,'Ost').locator('[data-a=eat]').click();await settle();ok(item('b').st==='e','sparat utan lås');
 srv.leases=true;
console.log('--- Ny 1: set() fördröjs tills låset gått ut');
 srv.log=[];srv.setDelay={p:A,ms:3000};
 await Promise.all([A.fill('#ln','Från A1').then(()=>A.click('#lf button')),wait(400).then(()=>B.fill('#ln','Från B1')).then(()=>B.click('#lf button'))]);
 await wait(4500);await settle();
 const has=n=>srv.doc.list.some(l=>l.name===n);
 ok(has('Från A1')&&has('Från B1'),'båda ändringarna finns kvar trots utgånget lås');
 const lA=await A.$$eval('#shop .nm',r=>r.map(x=>x.textContent).join()),lB=await B.$$eval('#shop .nm',r=>r.map(x=>x.textContent).join());
 ok(lA===lB,'båda enheterna visar samma inköpslista');
 console.log('--- Ny 2: utan acquire(), samtidiga ändringar');
 srv.leases=false;srv.log=[];
 for(let k=0;k<3;k++){await Promise.all([A.fill('#ln','Utan lås A'+k).then(()=>A.click('#lf button')),B.fill('#ln','Utan lås B'+k).then(()=>B.click('#lf button'))]);await settle()}
 await wait(1500);await settle();
 const miss=[0,1,2].flatMap(k=>['A','B'].map(x=>'Utan lås '+x+k)).filter(n=>!has(n));
 ok(!miss.length,'inga ändringar försvann utan lås'+(miss.length?': saknas '+miss.join(', '):''));
 srv.leases=true;
 console.log('--- Ny 3: revision N+1 tas emot innan bekräftelsen av egen revision N');
 srv.ackDelay={p:A,ms:3500};
 await A.fill('#ln','Egen A3');await A.click('#lf button');await wait(2600);
 await B.fill('#ln','Nyare B3');await B.click('#lf button');
 await wait(3000);await settle();
 ok(has('Egen A3')&&has('Nyare B3'),'databasen har båda ändringarna');
 ok((await A.textContent('#shop')).includes('Nyare B3'),'A visar fortfarande den nyare ändringen från B');
 console.log('--- Lagring full för B');
 srv.failNext='quota_exceeded';await B.fill('#ln','Bröd');await B.click('#lf button');await B.waitForSelector('#retry',{timeout:8000}).catch(()=>{});
 ok((await B.textContent('#sync')).includes('Lagringen är full')&&await B.isVisible('#retry'),'B visar fel med Försök igen');
 await B.click('#retry');await settle();ok(srv.doc.list.some(l=>l.name==='Bröd'),'B:s ändring sparad efter Försök igen');
 console.log('--- Behörighetsfel för A');
 const before=JSON.stringify(srv.doc.items);srv.failNext='invalid_argument';
 await row(A,'Ägg').locator('[data-a=waste]').click();await A.waitForFunction(()=>/bara läsa/.test(document.getElementById('sync').textContent),null,{timeout:8000}).catch(()=>{});
 ok((await A.textContent('#sync')).includes('bara läsa'),'A visar läsläge');
 ok(JSON.stringify(srv.doc.items)===before,'inget skrevs till databasen');
 ok(await row(A,'Ägg').count()===1,'Ägg återställt i A:s lista');
 ok(await A.isHidden('#toast'),'Ångra-rutan dold efter avvisad ändring');
 await row(A,'Ägg').locator('[data-a=eat]').click();await wait(800);
 ok(JSON.stringify(srv.doc.items)===before&&await row(A,'Ägg').count()===1,'fler ändringar blockeras');
 console.log('revisioner:',JSON.stringify(srv.log),'fel:',errs);if(errs.length)process.exitCode=1;await b.close()})();
