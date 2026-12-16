// Loopback-only UI test fixture. No extension installation and no requests to MyDTU.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync('extension/'+name,'utf8');
const address='https://mydtu.duytan.edu.vn/sites/index.aspx?p=home_registeredall&semesterid=96&yearid=94';
const fixture='<div>Mã Đăng ký</div><div><input type="text" aria-label="Mã Đăng ký"></div>'+
  '<div>Mã xác nhận</div><div><input type="text" aria-label="Mã xác nhận">'+
  '<img alt="" width="42" height="18" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="></div>';
const mock=`
const url = '${address}';
const storage = {}, session = {};
const mode = new URLSearchParams(location.search).get('case');
const frame = document.createElement('iframe');
frame.style.cssText='position:fixed;left:-2000px;top:0;width:1000px';
document.body.append(frame);
window.fixtureDocument=frame.contentDocument;
const test=window.fixtureDocument.body;
const completeForm=${JSON.stringify(fixture)};
test.innerHTML=(['denied','retry'].includes(mode)?'<div>Bạn không được phép Đăng ký Lớp</div>':completeForm)+
  '<div>Tìm kiếm Lớp để Đăng ký</div><table><tr><th>Tên lớp</th><th>Mã Đăng ký</th></tr><tr><td>DEMO A</td><td>DEMO0101</td></tr></table>';
if(mode==='image') test.querySelector('img').remove();
if(mode==='one') test.querySelector('input').remove();
if(mode==='broken') test.textContent='502 Bad Gateway';
if(mode==='blocked') test.textContent='Too Many Requests';
if(['denied','retry','one'].includes(mode)) {
  const link=window.fixtureDocument.createElement('a');
  link.textContent='Đăng ký Lớp';
  link.href='#preview';
  Object.defineProperty(link,'href',{value:url});
  link.addEventListener('click',event=>{
    event.preventDefault();
    if(mode==='retry') test.innerHTML=completeForm;
  });
  test.append(link);
}
const tab={id:1,status:'complete',url:mode==='outside'?'https://example.org/':url};
const event=()=>({addListener(fn){this.fire=fn;}});
const changed=event(), messages=event(), alarm=event();
let timer;
window.chrome=window.chrome||{};
window.chrome.tabs={query:async()=>[tab],get:async()=>tab,onUpdated:event(),onRemoved:event(),
  create:async({url:next})=>{
    if(next!==url) throw Error('Unexpected recovery URL');
    document.getElementById('help').textContent='Đã mô phỏng mở tab mới đúng học kỳ.';
  }};
window.simulateRecovery=next=>{
  if(next!==url) throw Error('Unexpected recovery URL');
  test.innerHTML=completeForm;
};
window.chrome.storage={local:{set:async d=>Object.assign(storage,d),get:async()=>storage},
  onChanged:changed,session:{get:async()=>structuredClone(session),
    set:async d=>{
      Object.assign(session,structuredClone(d));
      changed.fire({watch:{newValue:session.watch}},'session');
    },
    remove:async()=>{delete session.watch;changed.fire({watch:{}},'session');}
  }};
window.chrome.runtime={id:'preview',getURL:p=>p,onMessage:messages,
  sendMessage:m=>new Promise(resolve=>{
    const sender={id:'preview',url:'popup.html',frameId:0,tab};
    if(!messages.fire(m,sender,resolve))resolve();
  })};
window.chrome.action={setBadgeText:async({text})=>{document.title=text+' Sổ lớp';}};
window.chrome.alarms={onAlarm:alarm,clear:async()=>clearInterval(timer),
  create:async name=>{timer=setInterval(()=>alarm.fire({name}),['retry','broken'].includes(mode)?1500:60000);}};
window.chrome.notifications={onClicked:event(),create:async()=>{},clear:async()=>{}};
window.chrome.scripting={executeScript:async({func,args,files})=>{
  if(files)return [{documentId:'fixture'}];
  const sample=func(...args);
  if(!sample?.status)return [{result:sample}];
  const ref=await (await fetch('./reference.json')).json();
  sample.resources=ref.resources.flatMap(({path,sizes})=>sizes.map(size=>({path,size,http:200})));
  if(mode==='denied') sample.resources[0].http=503;
  return [{result:sample}];
}};
`;
// Isolate the page readers from the popup's own text and inputs, as Chrome does.
const pageScope='const document=window.fixtureDocument;\n';
const files={
  '/':['text/html',read('popup.html').replace('<script type="module" src="popup.mjs"></script>',
    '<script type="module" src="./form.js"></script><script type="module" src="worker.mjs"></script><script type="module" src="popup.mjs"></script>')
    .replace('</body>', '<script src="./mock.js"></script></body>')],
  '/form.js':['text/javascript',pageScope+read('form.js')],
  '/worker.mjs':['text/javascript',read('worker.mjs')],
  '/watch-page.mjs':['text/javascript',pageScope+"const location = Object.assign(new URL('"+address+"'),{replace:window.simulateRecovery});\n"+read('watch-page.mjs')],
  '/popup.css':['text/css',read('popup.css')],
  '/popup.mjs':['text/javascript',read('popup.mjs')],
  '/reference.json':['application/json',read('reference.json')],
  '/check.mjs':['text/javascript',pageScope+"const location = new URL('"+address+"');\n"+read('check.mjs')],
  '/mock.js':['text/javascript',mock]
};
const srv=createServer((req,res)=>{
  const route=req.url.split('?')[0];
  if (req.method!=='GET'|| !Object.hasOwn(files,route)) {res.writeHead(404).end();return;}
  const [type,content]=files[route];
  res.writeHead(200,{'content-type':type+'; charset=utf-8','Cache-Control':'no-store',
    'content-security-policy':"default-src 'self'; img-src data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; form-action 'none'"}).end(content);
});
srv.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+srv.address().port+'/'));
setTimeout(()=>srv.close(),300000).unref();
