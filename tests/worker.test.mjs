import test from 'node:test';
import assert from 'node:assert/strict';
import {pageFixture,address} from './page-fixture.mjs';

let sequence=0;
async function browser(saved) {
  const event=()=>({addListener(fn){this.fire=fn;}});
  const tab={id:12,windowId:7,url:address,status:'complete'};
  const log={badge:'',alarms:new Map(),alerts:[],focused:[],saved,unavailable:false};
  const popup={url:'chrome-extension://test/popup.html',id:'test'};
  const sender={tab,frameId:0,id:'test'};
  const runtime={id:'test',getURL:path=>'chrome-extension://test/'+path,onMessage:event()};
  const session={
    get:async()=>({watch:structuredClone(log.saved)}),
    set:async({watch})=>{log.saved=structuredClone(watch);},
    remove:async()=>{log.saved=undefined;}
  };
  function load() {
    log.page=pageFixture(async message=>runtime.onMessage.fire(message,sender,()=>{}));
  }
  load();
  const api=globalThis.chrome={
    runtime,storage:{session},
    action:{setBadgeText:async({text})=>{log.badge=text;}},
    alarms:{onAlarm:event(),create:async(id,settings)=>log.alarms.set(id,settings),
      clear:async id=>log.alarms.delete(id)},
    tabs:{get:async()=>({...tab}),query:async()=>[{...tab}],onUpdated:event(),onRemoved:event(),
      update:async(id,options)=>log.focused.push([id,options])},
    windows:{update:async(id,options)=>log.focused.push([id,options])},
    notifications:{onClicked:event(),clear:async()=>{},
      create:async(id,options)=>{
        if(log.unavailable)throw Error('Notifications disabled');
        log.alerts.push({id,...options});
      }},
    scripting:{executeScript:async({target,func,args,files})=>{
      assert.equal(target.tabId,tab.id);
      if(files) {
        assert.deepEqual(files,['form.js']);
        log.page.install();
        return [{documentId:'active-document'}];
      }
      if(func.name!=='disconnectWatch')assert.deepEqual(target.documentIds,['active-document']);
      return [{result:log.page.run(func,...args)}];
    }}
  };
  await import('../extension/worker.mjs?test='+sequence++);
  const send=(type,extra={})=>new Promise(resolve=>runtime.onMessage.fire({type,...extra},popup,resolve));
  const flush=()=>send('sync');
  return {log,tab,api,sender,load,flush,
    start:()=>send('start',{tabId:tab.id}),stop:()=>send('stop',{id:log.saved.id}),
    async alarm(id=log.saved.id){api.alarms.onAlarm.fire({name:id});await flush();},
    async update(change,tabId=tab.id){api.tabs.onUpdated.fire(tabId,change);await flush();}
  };
}

test('watch survives popup closure, reattaches on navigation and alerts just once',async()=>{
  const b=await browser(),{log,tab,api}=b;
  assert.equal(await b.start(),true);
  const id=log.saved.id;
  assert.equal(log.badge,'ON');
  assert.deepEqual(log.alarms.get(id),{periodInMinutes:1});
  assert.equal(log.page.clicks,0);
  await b.alarm();
  assert.equal(log.page.clicks,1);
  assert.equal(log.saved.attempts,1);
  tab.status='loading';
  await b.alarm();
  assert.equal(log.page.clicks,1);
  log.page.listeners.pagehide();
  b.load();
  tab.status='complete';
  await b.update({status:'complete'});
  assert.equal(log.page.observers.size,1);
  log.page.field('Mã Đăng ký');
  log.page.mutate();
  await b.flush();
  assert.equal(log.alerts.length,0);
  log.page.field('Mã xác nhận');
  log.page.mutate();
  await b.flush();
  assert.equal(log.saved.running,false);
  assert.equal(log.saved.status,'ready');
  assert.equal(log.alarms.size,0);
  assert.equal(log.badge,'OK');
  assert.equal(log.page.observers.size,0);
  assert.equal(log.alerts[0].id,id);
  assert.match(log.alerts[0].message,/Mã Đăng ký và Mã xác nhận/);
  await b.update({status:'complete'});
  await b.alarm(id);
  assert.equal(log.alerts.length,1);
  assert.equal(log.page.clicks,0);
  api.notifications.onClicked.fire(id);
  await b.flush();
  assert.deepEqual(log.focused,[[12,{active:true}],[7,{focused:true}]]);
  assert.equal(log.badge,'');
  assert.equal(log.saved,undefined);
});

test('manual stop disarms the observer, stale alarms and old watch IDs',async()=>{
  const b=await browser(),{log,api,sender}=b;
  await b.start();
  const id=log.saved.id;
  await b.stop();
  assert.equal(log.saved,undefined);
  assert.equal(log.alarms.size,0);
  assert.equal(log.page.observers.size,0);
  await b.start();
  await b.alarm(id);
  assert.equal(log.page.clicks,0);
  log.page.field('Mã Đăng ký');
  log.page.field('Mã xác nhận');
  for (const [token,origin] of [[id,sender],[log.saved.id,{...sender,frameId:1}],
    [log.saved.id,{...sender,tab:{id:14}}]]) {
    api.runtime.onMessage.fire({type:'fields-ready',id:token},origin,()=>{});
  }
  await b.flush();
  assert.equal(log.alerts.length,0);
  await b.alarm();
  assert.equal(log.alerts.length,1);
  assert.equal(log.page.clicks,0);
});

test('wrong tab, changed term and closed tab never cause a retry',async()=>{
  const b=await browser(),{log,tab,api}=b;
  await b.start();
  await b.update({url:'https://example.org/'},99);
  assert.equal(log.saved.running,true);
  tab.url=address.replace('96','97');
  await b.update({url:tab.url});
  assert.equal(log.saved,undefined);
  assert.equal(log.page.observers.size,0);
  tab.url='https://example.org/';
  assert.equal(await b.start(),false);
  tab.url=address;
  await b.start();
  const id=log.saved.id;
  api.tabs.onRemoved.fire(tab.id);
  await b.alarm(id);
  assert.equal(log.alarms.size,0);
  assert.equal(log.saved,undefined);
  assert.equal(log.page.clicks,0);
});

test('a fresh worker resumes the session and handles a denied notification without retrying',async()=>{
  const before=await browser();
  await before.start();
  const b=await browser(before.log.saved),{log}=b;
  log.unavailable=true;
  log.page.field('Mã Đăng ký');
  log.page.field('Mã xác nhận');
  await b.alarm();
  assert.equal(log.badge,'OK');
  assert.equal(log.saved.status,'no-notification');
  assert.equal(log.saved.running,false);
  assert.equal(log.alarms.size,0);
  assert.equal(log.page.clicks,0);
});

test('ready at start needs no click, and an explicit server rate limit stops the watch',async()=>{
  const b=await browser(),{log}=b;
  log.page.field('Mã Đăng ký');
  log.page.field('Mã xác nhận');
  await b.start();
  assert.equal(log.alerts.length,1);
  assert.equal(log.saved.running,false);
  assert.equal(log.page.clicks,0);
  b.load();
  log.page.document.body.innerText='Too Many Requests';
  await b.start();
  assert.equal(log.saved.status,'blocked');
  assert.equal(log.saved.running,false);
  assert.equal(log.page.observers.size,0);
  assert.equal(log.page.clicks,0);
  assert.equal(log.alarms.size,0);
  assert.equal(log.badge,'!');
});

test('a broken page without a link recovers to a clean same-term GET and alerts on real fields',async()=>{
  const b=await browser(),{log,tab}=b;
  const page=log.page;
  tab.url=page.context.location.href=address+'&fbclid=tracking&action=submit#old';
  page.links=[];
  page.document.body.innerText="TypeError: Cannot set properties of null (setting 'value')";
  await b.start();
  assert.deepEqual(page.navigations,[]);
  await b.alarm();
  assert.deepEqual(page.navigations,[address]);
  assert.equal(page.clicks,0);
  assert.equal(log.saved.recoveries,1);
  assert.equal(log.alerts.length,0);
  page.listeners.pagehide();
  tab.url=address;
  b.load();
  log.page.document.body.innerText='';
  log.page.field('Mã Đăng ký');
  log.page.field('Mã xác nhận');
  await b.update({status:'complete',url:address});
  assert.equal(log.saved.status,'ready');
  assert.equal(log.saved.running,false);
  assert.equal(log.alerts.length,1);
  assert.equal(log.alarms.size,0);
});

test('blank and server error retries back off and stop navigating after three recoveries',async t=>{
  let now=1000000;
  t.mock.method(Date,'now',()=>now);
  const b=await browser(),{log}=b;
  const page=log.page;
  page.document.body.innerText='';
  page.links=[];
  await b.start();
  now+=60000;
  await b.alarm();
  assert.equal(page.navigations.length,1);
  page.http=503;
  page.document.body.innerText='Service Unavailable';
  page.link();
  for(const [minutes,total] of [[1,1],[1,2],[3,2],[1,3],[10,3]]) {
    now+=minutes*60000;
    await b.alarm();
    assert.equal(page.navigations.length,total);
  }
  assert.equal(page.clicks,0);
  assert.equal(log.saved.status,'paused');
  assert.equal(log.saved.running,true);
  assert.equal(log.alerts.length,0);
});

test('recovery waits for a stalled loader and never replaces a page while processing',async()=>{
  const b=await browser(),page=b.log.page;
  page.document.body.innerText='Đang xử lý...';
  await b.start();
  await b.alarm();
  await b.alarm();
  page.document.body.innerText='Đang tải dữ liệu...';
  await b.alarm();
  assert.deepEqual(page.navigations,[]);
  await b.alarm();
  assert.deepEqual(page.navigations,[address]);
  assert.equal(page.clicks,0);
});

test('recovery respects login, access restrictions, partial forms, ambiguous links and editing',async()=>{
  for(const reason of [401,403,429,'denied','partial','edited','ambiguous','login']) {
    const b=await browser(),page=b.log.page;
    if (reason!=='denied') page.document.body.innerText='Tìm kiếm Lớp để Đăng ký';
    if (reason==='ambiguous') page.link();
    else page.links=[];
    if(typeof reason==='number') page.http=reason;
    if(reason==='partial') page.field('Mã Đăng ký');
    if(reason==='login') page.document.body.innerText='Phiên đăng nhập đã hết hạn';
    await b.start();
    if(reason==='edited') page.listeners.input({isTrusted:true});
    await b.alarm();
    assert.deepEqual(page.navigations,[],String(reason));
    assert.equal(page.clicks,0);
    if(typeof reason==='number'||reason==='login')assert.equal(b.log.saved.status,'blocked');
  }
});
