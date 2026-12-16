import test from 'node:test';
import assert from 'node:assert/strict';
import {watchPage,disconnectWatch} from '../extension/watch-page.mjs';
import {inspectPage} from '../extension/check.mjs';
import {pageFixture,address} from './page-fixture.mjs';

const check=(page,retry=true)=>page.run(watchPage,address,'watch-1',retry);
test('only a retry can click the selected navigation link while fewer than two fields exist',()=>{
  const page=pageFixture();
  assert.equal(check(page,false),'waiting');
  assert.equal(page.clicks,0);
  assert.equal(check(page),'clicked');
  page.field('Mã Đăng ký');
  assert.equal(check(page),'clicked');
  assert.equal(page.clicks,2);
  assert.equal(page.observers.size,1);
  page.listeners.input({isTrusted:true});
  assert.equal(check(page),'editing');
  assert.equal(page.clicks,2);
  page.run(disconnectWatch,'old-watch');
  assert.equal(page.observers.size,1);
  page.run(disconnectWatch,'watch-1');
  assert.equal(page.observers.size,0);
  assert.deepEqual(page.listeners,{});
});
test('late fields stop immediately, even without an image, and produce only one signal',()=>{
  const messages=[];
  const page=pageFixture(async m=>messages.push(m));
  page.document.body.innerText='';
  page.labels.push({childElementCount:0,getClientRects:()=>[{}],textContent:'Mã Đăng ký'});
  page.field('Mã Đăng ký');
  check(page,false);
  const confirm=page.field('Mã xác nhận',{hidden:true});
  page.mutate();
  confirm.hidden=false;
  confirm.disabled=true;
  page.mutate();
  assert.equal(check(page),'loading');
  confirm.disabled=false;
  confirm.readOnly=true;
  page.mutate();
  assert.equal(messages.length,0);
  confirm.readOnly=false;
  page.mutate();
  page.mutate();
  assert.equal(messages.length,1);
  assert.equal(messages[0].type,'fields-ready');
  assert.equal(messages[0].id,'watch-1');
  assert.equal(page.observers.size,0);
  assert.equal(check(page),'ready');
  assert.equal(page.clicks,0);
  const {status}=page.run(inspectPage,address,[]);
  assert.equal(status.enabledInputs,2);
  assert.equal(status.verificationImage,false);
});
test('column headings and two labels pointing to one input cannot trigger readiness',()=>{
  const page=pageFixture();
  const only=page.field('Mã Đăng ký');
  page.labels.push({...page.labels[0],textContent:'Mã xác nhận',nextElementSibling:null});
  only.labels=page.labels;
  assert.equal(check(page,false),'waiting');
  assert.equal(page.run(inspectPage,address,[]).status.enabledInputs,1);
});
test('ambiguous, hidden, cross-term, wrong-route, non-navigation and submit links are ignored',()=>{
  for(const extra of [{hidden:true},{target:'_blank'},{innerText:'ĐĂNG KÝ'},{hasAttribute:()=>true},
    {href:address.replace('96','97')},{href:address.replace('94','95')},{href:address+'&yearid=94'},
    {href:address.replace('registeredall','other')},{href:address.replace('.vn/','.vn.example/')},
    {href:'javascript:void(0)'},{href:address+'&action=submit'}]) {
    const page=pageFixture();
    Object.assign(page.links[0],extra);
    assert.equal(check(page),'no-link');
    assert.equal(page.clicks,0);
  }
  const page=pageFixture();
  page.link();
  assert.equal(check(page),'no-link');
  assert.equal(page.clicks,0);
});
test('never retries while busy, redirected, throttled, signed out or editing',()=>{
  const page=pageFixture();
  page.document.readyState='loading';
  assert.equal(check(page),'loading');
  page.document.readyState='complete';
  page.document.body.innerText='Đang tải dữ liệu...';
  assert.equal(check(page),'loading');
  page.document.body.innerText='Too Many Requests';
  assert.equal(check(page),'blocked');
  page.document.body.innerText='';
  page.document.passwords.push({getClientRects:()=>[{}]});
  assert.equal(check(page),'blocked');
  page.context.location=new URL(address.replace('96','97'));
  assert.equal(check(page),'changed');
  assert.equal(page.clicks,0);
});
