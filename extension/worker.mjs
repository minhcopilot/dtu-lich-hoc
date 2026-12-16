import {termOf,runOnPage,registrationAddress} from './check.mjs';
import {watchPage,disconnectWatch} from './watch-page.mjs';

// Serialize alarm, tab and observer events, including after a worker restart.
let queue=Promise.resolve();
function enqueue(task) {
  const next=queue.then(async()=>task((await chrome.storage.session.get('watch')).watch));
  queue=next.catch(()=>{});
  return next;
}
const matches=(watch,tab)=>{
  const term=termOf(tab?.url);
  return tab?.id===watch.tabId && term?.semester===watch.semester && term?.year===watch.year;
};
const schedule=watch=>chrome.alarms.create(watch.id,{periodInMinutes:1});

async function save(watch,badge) {
  await chrome.storage.session.set({watch});
  if (badge!==undefined) await chrome.action.setBadgeText({text:badge});
}

async function finish(watch,status,detach=true) {
  await chrome.alarms.clear(watch.id);
  watch.running=false;
  watch.status=status;
  if (status==='ready') {
    await save(watch,'OK');
    try {
      await chrome.notifications.create(watch.id,{
        type:'basic',iconUrl:'icon.png',requireInteraction:true,
        title:'MyDTU · Đã có hai ô nhập',
        message:'Mã Đăng ký và Mã xác nhận đã sẵn sàng. Đã dừng theo dõi. Bấm để mở tab.'
      });
    } catch {
      watch.status='no-notification';
      await save(watch);
    }
    return;
  }
  if (detach) {
    await chrome.scripting.executeScript({target:{tabId:watch.tabId},func:disconnectWatch,
      args:[watch.id],injectImmediately:true}).catch(()=>{});
  }
  if (status==='stop') {
    await chrome.storage.session.remove('watch');
    await chrome.action.setBadgeText({text:''});
    await chrome.notifications.clear(watch.id);
  } else {
    await save(watch,'!');
  }
}

async function poll(watch,retry=false) {
  const tab=await chrome.tabs.get(watch.tabId).catch(()=>null);
  if (!matches(watch,tab)) return finish(watch,'stop',false);
  if (tab.discarded || tab.frozen) return;
  const mayClick=retry && tab.status==='complete' && !tab.pendingUrl;
  let status;
  try {
    status=await runOnPage(tab,watchPage,watch.id,mayClick,{
      url:registrationAddress(tab.url),count:watch.recoveries,waiting:Date.now()<watch.recoverAfter
    });
  } catch {
    // A navigation can destroy the old document between the two injections.
    const current=await chrome.tabs.get(watch.tabId).catch(()=>null);
    if (!matches(watch,current)) return finish(watch,'stop',false);
    if (current.status==='loading' || current.pendingUrl) return;
    return finish(watch,'failed');
  }
  if (status==='changed') return;
  if (status==='ready') return finish(watch,status,false);
  if (!status || status==='blocked' || status==='editing') return finish(watch,status || 'failed');
  if (status==='clicked') watch.attempts++;
  if (status==='recovering') {
    watch.recoveries++;
    watch.recoverAfter=Date.now()+60000*2**watch.recoveries;
  }
  if (status!==watch.status || status==='clicked' || status==='recovering') {
    watch.status=status;
    await save(watch);
  }
}

async function start(current,tabId) {
  if (current?.running) return;
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const term=termOf(tab?.url);
  if (!term || tab.id!==tabId) throw Error('Invalid registration tab');
  if (current) await finish(current,'stop',false);
  const watch={id:'mydtu-'+crypto.randomUUID(),tabId,...term,attempts:0,recoveries:0,
    recoverAfter:0,running:true,status:'waiting'};
  await save(watch,'ON');
  await schedule(watch);
  await poll(watch);
}

chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (sender.id!==chrome.runtime.id) return;
  if (message.type==='fields-ready') {
    enqueue(watch=>{
      if (watch?.running && watch.id===message.id && sender.frameId===0 &&
          sender.tab?.id===watch.tabId) return poll(watch);
    });
    return;
  }
  if (sender.url!==chrome.runtime.getURL('popup.html')) return;
  enqueue(async watch=>{
    if (message.type==='start') await start(watch,message.tabId);
    else if (message.type==='stop' && watch && watch.id===message.id) await finish(watch,'stop');
  }).then(()=>reply(true),()=>reply(false));
  return true;
});

chrome.alarms.onAlarm.addListener(alarm=>{
  if (!alarm.name.startsWith('mydtu-')) return;
  enqueue(watch=>{
    if (!watch?.running || alarm.name!==watch.id) return chrome.alarms.clear(alarm.name);
    return poll(watch,true);
  });
});

chrome.tabs.onUpdated.addListener((tabId,change)=>{
  if (!change.url && !change.status) return;
  enqueue(async watch=>{
    if (watch?.tabId!==tabId) return;
    if (!watch.running) {
      if (change.status==='loading' || (change.url && !matches(watch,{id:tabId,url:change.url})))
        return finish(watch,'stop',false);
      return;
    }
    if (change.url && !matches(watch,{id:tabId,url:change.url})) return finish(watch,'stop');
    if (change.status==='complete') await schedule(watch);
    await poll(watch);
  });
});

chrome.tabs.onRemoved.addListener(tabId=>enqueue(watch=>{
  if (watch?.tabId===tabId) return finish(watch,'stop',false);
}));

chrome.notifications.onClicked.addListener(id=>enqueue(async watch=>{
  if (!watch || watch.id!==id || watch.running) return;
  const tab=await chrome.tabs.get(watch.tabId).catch(()=>null);
  if (matches(watch,tab)) {
    await chrome.tabs.update(tab.id,{active:true});
    await chrome.windows.update(tab.windowId,{focused:true});
  }
  await finish(watch,'stop',false);
}));
