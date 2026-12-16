// These functions run only in the selected tab's isolated main frame.
export function disconnectWatch(id) {
  if (globalThis.myDtuWatch?.id === id) globalThis.myDtuWatch.stop();
}

export function watchPage(address, id, retry, recovery) {
  if (location.href !== address || location.origin !== 'https://mydtu.duytan.edu.vn') return 'changed';
  const previous = globalThis.myDtuWatch;
  if (previous && (previous.id !== id || previous.address !== address)) previous.stop();

  const {fields,enabled,visible,inputs,problem} = globalThis.myDtuForm();
  const text = document.body?.innerText || '';
  const issue = problem(text);
  if (issue === 'blocked') return 'blocked';
  if (enabled.length === 2) {
    globalThis.myDtuWatch?.stop();
    return 'ready';
  }
  if (!globalThis.myDtuWatch) {
    const edited = event => { if (event.isTrusted) watch.edited = true; };
    const stop = () => {
      observer.disconnect();
      document.removeEventListener('input',edited,true);
      window.removeEventListener('pagehide',stop);
      delete globalThis.myDtuWatch;
    };
    const watch = {id,address,edited:false,loadingTicks:0,stop};
    const observer = new MutationObserver(() => {
      if (location.href !== address || !chrome.runtime?.id) return stop();
      if (globalThis.myDtuForm().enabled.length !== 2) return;
      stop();
      chrome.runtime.sendMessage({type:'fields-ready',id}).catch(()=>{});
    });
    globalThis.myDtuWatch = watch;
    observer.observe(document,{subtree:true,childList:true,characterData:true,attributes:true,
      attributeFilter:['hidden','disabled','readonly','style','class','type','for','id','inert']});
    document.addEventListener('input',edited,true);
    window.addEventListener('pagehide',stop);
  }

  if (!document.body || document.readyState !== 'complete') return 'loading';
  const watch = globalThis.myDtuWatch;
  if (watch.edited) return 'editing';
  if (fields.length === 2 || /Đang xử lý/i.test(text) ||
      document.activeElement?.matches('input,textarea,select,[contenteditable]')) return 'loading';

  function recover() {
    if (!recovery?.url || issue==='denied' || inputs.length) return 'no-link';
    if (recovery.count>=3) return 'paused';
    if (!retry || recovery.waiting) return 'retry-error';
    location.replace(recovery.url);
    return 'recovering';
  }
  if (/Đang tải dữ liệu/i.test(text)) {
    if (retry) watch.loadingTicks++;
    return watch.loadingTicks>=2 ? recover() : 'loading';
  }
  watch.loadingTicks=0;
  if (issue==='error') return recover();

  // Only follow an unambiguous navigation link, never the registration form action.
  const page = new URL(address);
  const candidates = [...document.querySelectorAll('a[href]')].filter(a =>
    /^đăng\s+ký\s+lớp$/i.test(a.innerText.trim()));
  if (!candidates.length) return recover();
  const links = candidates.filter(a => {
    if (!visible(a) || a.hasAttribute('download') || a.hasAttribute('onclick') || a.matches('[aria-disabled="true"]') ||
        (a.target || document.querySelector('base[target]')?.target || '_self').toLowerCase() !== '_self') return false;
    let url;
    try { url = new URL(a.href); } catch { return false; }
    const keys = ['p','semesterid','yearid'];
    return url.origin === page.origin && !url.username && !url.password && !url.hash &&
      url.pathname.toLowerCase() === page.pathname.toLowerCase() &&
      [...url.searchParams].length === keys.length &&
      keys.every(k => url.searchParams.get(k) === page.searchParams.get(k));
  });
  if (links.length !== 1) return 'no-link';
  if (!retry) return 'waiting';
  links[0].click();
  return 'clicked';
}
