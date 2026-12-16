import {termOf,inspectPage,compare,addCode,runOnPage,openRecovery} from './check.mjs';

const $ = id => document.getElementById(id);
const copy = {
  ready:['Đã có hai ô nhập','Kiểm tra lớp và nhập mã xác nhận ở tab đang mở. Tránh tải lại khi đã có biểu mẫu.'],
  denied:['MyDTU chưa cho đăng ký','Kiểm tra học kỳ và lịch của khóa. Thử lại khi trang đã tải xong.'],
  blocked:['MyDTU đang giới hạn truy cập','Kiểm tra phiên đăng nhập hoặc thông báo từ trường trước khi thử lại.'],
  error:['Trang đăng ký bị lỗi','Mở lại đúng học kỳ ở tab mới hoặc bắt đầu theo dõi để tự thử lại tối đa 3 lần.'],
  loading:['Trang đang tải','Chờ dữ liệu hiện đầy đủ rồi bấm Kiểm tra lại.'],
  image:['Chưa xác nhận được ảnh mã','Kiểm tra ảnh cạnh ô Mã xác nhận trên trang.'],
  missing:['Chưa nhận diện đủ hai ô','Kiểm tra phiên đăng nhập và học kỳ. Cột mã trong bảng kết quả không phải ô nhập.'],
  outside:['Mở đúng trang đăng ký','Vào MyDTU → Học tập → Đăng ký Môn học, chọn học kỳ rồi mở lại Sổ lớp.'],
  failed:['Không đọc được trang','Nếu tab đã tải xong, có thể mở lại đúng học kỳ ở tab mới để giữ nguyên tab này.']
};
const labels = {registrationLabel:'Nhãn Mã Đăng ký',verificationLabel:'Nhãn Mã xác nhận',
  visibleInputs:'Ô hiển thị',enabledInputs:'Ô nhập được',denied:'Thông báo từ chối',
  loading:'Thông báo đang tải',verificationImage:'Ảnh xác nhận',search:'Tìm kiếm lớp'};
const value = x => typeof x === 'boolean' ? (x ? 'có' : 'không') : String(x);
let latest, key, saved = [], found = [], selectedTab, selectedAddress, watch;
const notes={
  waiting:'Mỗi phút mở lại “Đăng ký Lớp” nếu còn thiếu ô. Khi nhập được cả hai mã, tiện ích dừng và báo ngay.',
  clicked:'Đang mở lại “Đăng ký Lớp”. Giữ tab MyDTU mở, bạn có thể đóng cửa sổ tiện ích.',
  loading:'Đang chờ trang hoặc ô nhập sẵn sàng. Tạm ngừng bấm liên kết.',
  'retry-error':'Trang lỗi hoặc thiếu liên kết. Sẽ tự mở lại đúng học kỳ, chờ lâu hơn sau mỗi lần lỗi.',
  recovering:'Đang mở lại đúng học kỳ để lấy hai ô từ MyDTU.',
  paused:'Đã thử khôi phục 3 lần. Chỉ theo dõi thay đổi trên trang. Dừng theo dõi để mở tab mới.',
  'no-link':'Chưa tìm thấy một liên kết “Đăng ký Lớp” duy nhất cho kỳ này. Chỉ quan sát, không bấm.',
  blocked:'Đã dừng. Hãy kiểm tra đăng nhập hoặc thông báo giới hạn của MyDTU.',
  editing:'Đã dừng để giữ nội dung bạn đang nhập.',
  failed:'Đã dừng vì không đọc được tab. Mở lại Sổ lớp trên trang đăng ký.',
  ready:'Đã dừng theo dõi. Hãy nhập mã trực tiếp trên tab MyDTU.',
  'no-notification':'Đã dừng. Không gửi được thông báo hệ thống. Kiểm tra quyền thông báo của Chrome.'
};
function renderWatch() {
  const running=!!watch?.running;
  const sameTab=watch && watch.tabId===selectedTab;
  const finished=sameTab && !running && ['ready','no-notification'].includes(watch.status);
  const canStart=latest && latest.status.enabledInputs!==2 && latest.state!=='blocked';
  $('recover').hidden=running || !selectedAddress || !!(latest && (!canStart || latest.status.denied));
  $('monitor').hidden=!running && !finished && !canStart;
  $('monitor').dataset.running=String(running);
  $('watchTitle').textContent=running ? 'Đang theo dõi' : finished ? 'Đã có hai ô nhập' : 'Theo dõi hai ô nhập';
  $('toggleWatch').textContent=running ? 'Dừng theo dõi' : finished ? 'Đã xem' : 'Bắt đầu theo dõi';
  $('toggleWatch').classList.toggle('primary',!running && !finished);
  const prefix=running ? (sameTab ? '' : 'Đang theo dõi tab khác. ')+'Đã bấm '+watch.attempts+' lần. '+
    (watch.recoveries ? 'Khôi phục '+watch.recoveries+'/3. ' : '') : '';
  $('watchNote').textContent=prefix+(notes[running || sameTab ? watch.status : 'waiting'] || notes.waiting);
}
async function readWatch() {
  watch=(await chrome.storage.session.get('watch')).watch;
  renderWatch();
}
$('toggleWatch').addEventListener('click',async()=>{
  $('toggleWatch').disabled=true;
  try {
    const stop=watch?.running || (watch?.tabId===selectedTab && ['ready','no-notification'].includes(watch?.status));
    const message=stop ? {type:'stop',id:watch.id} : {type:'start',tabId:selectedTab};
    if (!await chrome.runtime.sendMessage(message)) throw Error('Watch unavailable');
    await readWatch();
  } catch {
    $('watchNote').textContent='Không đổi được trạng thái. Mở lại Sổ lớp trên tab MyDTU.';
  } finally { $('toggleWatch').disabled=false; }
});
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area!=='session' || !changes.watch) return;
  watch=changes.watch.newValue;
  renderWatch();
  if (watch?.tabId===selectedTab && watch?.status==='ready') check();
});
function announce(text, bad=false) {
  $('feedback').textContent = text;
  $('feedback').classList.toggle('bad',bad);
}
function output(state, status) {
  $('status').dataset.tone = state === 'ready' ? 'ready' : ['denied','blocked','error','failed','image','missing'].includes(state) ? 'warning' : '';
  [$('headline').textContent,$('help').textContent] = copy[state];
  $('facts').hidden = !status;
  if (!status) return;
  $('fields').textContent = status.enabledInputs + '/2 ô nhập được';
  $('image').textContent = status.verificationImage ? 'Đã tải ảnh xác nhận' : 'Chưa thấy ảnh xác nhận';
}
function details(ref,r) {
  const differences = r.changes.map(k=>labels[k]+' · '+value(ref.status[k])+' → '+value(r.status[k]));
  const unknown = r.files.filter(f=>f.condition==='unknown-size').length;
  for (const f of r.files) {
    const file = f.path.split('/').pop();
    if (f.condition==='http-error') differences.push(file+' · HTTP '+f.errors.join(', '));
    if (f.condition==='size') differences.push(file+' · Dung lượng đã thay đổi');
    if (f.condition==='count') differences.push(file+' · Số tham chiếu '+f.expected.length+' → '+f.observed.length);
  }
  if (r.otherCount) differences.push('Có thêm '+r.otherCount+' tệp JS/CSS cùng miền.');
  if (!r.sameTerm) differences.push('Bạn đang xem kỳ khác với bản mẫu.');
  $('summary').textContent = differences.length ? 'Xem '+differences.length+' khác biệt với mẫu' : 'So sánh với mẫu · Chưa thấy khác biệt';
  const when = new Date(ref.capturedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'});
  $('date').textContent = 'Mẫu '+when+' (giờ Việt Nam) · '+ref.resources.reduce((n,f)=>n+f.sizes.length,0)+' tệp JS/CSS.';
  if (unknown) differences.push('Thiếu dữ liệu dung lượng ở '+unknown+' đường dẫn.');
  $('changes').replaceChildren(...differences.map(text=>{
    const el=document.createElement('li'); el.textContent=text; return el;
  }));
  $('diagnosis').hidden=false;
}
async function update(items,message) {
  try {
    await chrome.storage.local.set({[key]:items});
    saved=items;
    renderBook();
    announce(message);
    return true;
  } catch { announce('Không lưu được trên máy. Hãy thử lại.',true); return false; }
}
async function remember(item) {
  try { return await update(addCode(saved,item.code,item.name),'Đã lưu '+item.code.trim().toUpperCase()); }
  catch(e) { announce(e.message,true); return false; }
}
function entry(item,owned) {
  const line=document.createElement('div'), name=document.createElement('div'), code=document.createElement('code');
  line.className='entry'; code.textContent=item.code; name.append(code); line.append(name);
  if(item.name) { const small=document.createElement('small'); small.textContent=item.name; name.append(small); }
  function action(label,handle,css='') {
    const button=document.createElement('button');
    button.textContent=label;button.className=css;
    button.setAttribute('aria-label',label+' '+item.code);
    button.addEventListener('click',handle);
    line.append(button);
  }
  action('Sao chép',async()=>{
    try { await navigator.clipboard.writeText(item.code); announce('Đã sao chép '+item.code); }
    catch { announce('Hãy chọn mã và nhấn Ctrl+C để sao chép.',true); }
  });
  if(owned) action('Bỏ',()=>update(saved.filter(x=>x.code!==item.code),'Đã bỏ mã khỏi sổ trên máy.'),'remove');
  else action('Lưu',()=>remember(item));
  return line;
}
function renderBook() {
  $('counter').textContent=saved.length+'/50';
  $('saved').replaceChildren(...saved.map(item=>entry(item,true)));
  if (!saved.length) {
    const hint=document.createElement('p');
    hint.textContent='Chọn ngành và môn, bấm Tìm kiếm trên MyDTU rồi mở lại Sổ lớp để lấy mã từ bảng.';
    $('saved').append(hint);
  }
  const remaining=found.filter(x=>!saved.some(y=>y.code===x.code));
  $('fromPage').hidden=!remaining.length;
  $('resultCount').textContent='Mã trong bảng tìm lớp ('+remaining.length+')';
  $('results').replaceChildren(...remaining.map(item=>entry(item,false)));
  $('book').hidden=false;
}
async function check() {
  $('refresh').disabled=true;
  $('diagnosis').hidden=$('book').hidden=true;
  latest=null; selectedAddress=null; $('recover').hidden=true; announce('');
  try {
    const [page]=await chrome.tabs.query({active:true,currentWindow:true});
    selectedTab=page?.id;
    const term=termOf(page?.url);
    if(!term) return output('outside');
    selectedAddress=page.url;
    const ref=await (await fetch('./reference.json')).json();
    const result=await runOnPage(page,inspectPage,ref.resources.map(r=>r.path));
    if(!result) return output('failed');
    latest=compare(ref,term,result);
    output(latest.state,result.status);
    details(ref,latest);
    const newKey='codes-'+term.year+'-'+term.semester;
    if(key!==newKey) $('code').value='';
    key=newKey;
    saved=(await chrome.storage.local.get(key))[key] || [];
    found=result.classes;
    renderBook();
  } catch { output('failed'); }
  finally { $('refresh').disabled=false; await readWatch(); }
}
$('refresh').addEventListener('click',check);
$('recover').addEventListener('click',async()=>{
  $('recover').disabled=true;
  try {
    if (!await openRecovery(chrome.tabs,selectedTab,selectedAddress))
      $('help').textContent='Tab đã đổi hoặc đang tải. Chờ tải xong rồi bấm Kiểm tra lại.';
  } catch {
    $('help').textContent='Không mở được tab mới. Hãy kiểm tra lại tab MyDTU.';
  } finally { $('recover').disabled=false; }
});
$('add').addEventListener('submit',async event=>{
  event.preventDefault();
  if(await remember({code:$('code').value})) $('code').value='';
});
$('export').addEventListener('click',()=>{
  if(!latest)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(latest,null,2)],{type:'application/json'}));
  a.download='mydtu-'+latest.checkedAt.replace(/[:.]/g,'-')+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
});
check();
