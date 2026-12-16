import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {termOf, formState, compare, addCode, inspectPage, registrationAddress, openRecovery} from '../extension/check.mjs';

const json = path=>JSON.parse(readFileSync(path,'utf8'));
const ref = json('extension/reference.json');
const term = {semester:'96',year:'94'};
const base = 'https://mydtu.duytan.edu.vn/sites/index.aspx?p=home_registeredall&semesterid=96&yearid=94';
const fixtures = () => ({status:structuredClone(ref.status),otherCount:0,
  resources:ref.resources.flatMap(({path,sizes})=>sizes.map(size=>({path,size,http:200})))});
test('only the official HTTPS registration page with a single numeric term passes',()=>{
  assert.deepEqual(termOf(base+'&fbclid=ignored'),term);
  assert.deepEqual(termOf(base.replace('sites','Sites')),term);
  for(const url of [undefined,'',base+'&yearid=94',base.replace('96','96,96'),base.replace('94',''),
    base.replace('https:','http:'),base.replace('.vn/','.vn.example/'),base.replace('registeredall','userinfor')]){
    assert.equal(termOf(url),null);
  }
});
test('healthy, denied, loading, missing captcha, missing input and column-header cases',()=>{
  const good=ref.status;
  assert.equal(formState(good),'ready');
  assert.equal(formState({...good,denied:true}),'denied');
  assert.equal(formState({...good,enabledInputs:0,loading:true}),'loading');
  assert.equal(formState({...good,verificationImage:false}),'image');
  assert.equal(formState({...good,enabledInputs:1}),'missing');
  assert.equal(formState({...good,enabledInputs:0,verificationLabel:false}),'missing');
});
test('manual recovery opens a new tab for the selected term only, with no tracking or action parameters',async()=>{
  const dirty=base+'&fbclid=abc&action=submit#extra';
  const page={id:5,url:dirty,status:'complete'}, opened=[];
  const tabs={query:async()=>[page],create:async args=>opened.push(args)};
  assert.equal(registrationAddress(dirty),base);
  assert.equal(registrationAddress(base+'&yearid=93'),null);
  assert.equal(registrationAddress('https://example.org/'),null);
  assert.equal(await openRecovery(tabs,5,dirty),true);
  assert.equal(await openRecovery(tabs,6,dirty),false);
  page.pendingUrl=base.replace('96','97');
  assert.equal(await openRecovery(tabs,5,dirty),false);
  delete page.pendingUrl;
  page.url=base.replace('96','97');
  assert.equal(await openRecovery(tabs,5,dirty),false);
  page.url='https://example.org/';
  assert.equal(await openRecovery(tabs,5,page.url),false);
  assert.deepEqual(opened,[{url:base}]);
});
test('comparison distinguishes absent, resized, unmeasured and HTTP failure',()=>{
  const s=fixtures();
  const r=compare(ref,term,s);
  assert.deepEqual(r.changes,[]);
  assert.equal(r.files.filter(f=>f.condition==='unknown-size').length,1);
  const [a,b,c]=s.resources;
  s.resources.shift();b.http=503;c.size++;
  s.status.denied=true;
  const report=compare(ref,{semester:'97',year:'94'},s);
  assert.equal(report.sameTerm,false);
  assert.deepEqual(report.changes,['denied']);
  assert.deepEqual(report.files.slice(0,3).map(f=>f.condition),['count','http-error','size']);
  assert.equal(report.files.find(f=>f.path==='/ScriptResource.axd').observed.length,2);
});
test('no class, URL query or user-controlled text in exported report',()=>{
  const s=fixtures();
  s.classes=[{code:'SENSITIVE',name:'SENSITIVE'}];
  s.resources.push({path:'/personal?code=SENSITIVE',size:10});
  assert(!JSON.stringify(compare(ref,term,s)).includes('SENSITIVE'));
  const source=inspectPage.toString();
  assert(!/\.value\b|localStorage|document.cookie|fetch\(|\.click\(|\.submit\(|\.reload\(|\.innerHTML\b/.test(source));
});
test('saved codes support copy lists without duplicates, invalid formats or HTML',()=>{
  const list=addCode([],' demo1234 ','Demo');
  assert.deepEqual(list,[{code:'DEMO1234',name:'Demo'}]);
  for(const bad of ['DEMO1234','1234','<img src=x>','MISSING SPACE',''])assert.throws(()=>addCode(list,bad));
});
test('MV3 package is local and does not ship archived scripts or host permissions',()=>{
  const m=json('extension/manifest.json');
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.permissions,['activeTab','scripting','storage','alarms','notifications']);
  assert.deepEqual(m.background,{service_worker:'worker.mjs',type:'module'});
  assert(!m.content_scripts&&!m.host_permissions);
  assert.deepEqual(readdirSync('extension').sort(),['check.mjs','form.js','icon.png','manifest.json',
    'popup.css','popup.html','popup.mjs','reference.json','watch-page.mjs','worker.mjs']);
  assert(!readFileSync('extension/reference.json','utf8').includes('?'));
});
