export function termOf(address) {
  try {
    const url = new URL(address);
    const take = key => url.searchParams.getAll(key).length === 1 && url.searchParams.get(key);
    if (url.origin !== 'https://mydtu.duytan.edu.vn' || url.username || url.password ||
        url.pathname.toLowerCase() !== '/sites/index.aspx' || take('p') !== 'home_registeredall') return null;
    const semester = take('semesterid'), year = take('yearid');
    return /^\d{1,6}$/.test(semester) && /^\d{1,6}$/.test(year) ? {semester, year} : null;
  } catch {
    return null;
  }
}

// Only reconstruct a normal registration GET, never replay a previous form or query.
export function registrationAddress(address) {
  const term=termOf(address);
  if (!term) return null;
  const url=new URL('/sites/index.aspx','https://mydtu.duytan.edu.vn');
  url.search=new URLSearchParams({p:'home_registeredall',semesterid:term.semester,yearid:term.year});
  return url.href;
}

export async function openRecovery(tabs,tabId,address) {
  const url=registrationAddress(address);
  const [tab]=await tabs.query({active:true,currentWindow:true});
  if (!url || tab?.id!==tabId || tab.url!==address || tab.pendingUrl || tab.status!=='complete') return false;
  await tabs.create({url});
  return true;
}

// Pin both injections to the same main-frame document, even during navigation.
export async function runOnPage(tab, func, ...args) {
  const [{documentId}] = await chrome.scripting.executeScript({
    target:{tabId:tab.id},files:['form.js'],injectImmediately:true
  });
  const [{result}] = await chrome.scripting.executeScript({
    target:{tabId:tab.id,documentIds:[documentId]},func,args:[tab.url,...args],injectImmediately:true
  });
  return result;
}

// Executed only in the isolated world of the selected main frame. Never read field values.
export function inspectPage(expectedAddress, knownPaths) {
  if (location.href !== expectedAddress || location.origin !== 'https://mydtu.duytan.edu.vn') return null;
  if (!document.body) return null;
  const {reg,verify,fields,enabled,visible,problem} = globalThis.myDtuForm();
  const verifyField = verify.field;
  const verificationImage = !!verifyField && [...document.images].some(image => {
    if (!visible(image) || !image.complete || !image.naturalWidth) return false;
    const a = verifyField.getBoundingClientRect(), b = image.getBoundingClientRect();
    return image.compareDocumentPosition(verifyField) & Node.DOCUMENT_POSITION_PRECEDING &&
      b.left >= a.right - 12 && b.left - a.right < 180 && Math.abs(a.top - b.top) < 50;
  });
  const text = document.body.innerText;
  const status = {
    registrationLabel: reg.label, verificationLabel: verify.label,
    visibleInputs: fields.length, enabledInputs: enabled.length,
    denied: /Bạn không được phép Đăng ký Lớp/i.test(text), problem:problem(text),
    loading: /Đang tải dữ liệu|Đang xử lý/i.test(text),
    verificationImage, search: /Tìm kiếm Lớp để Đăng ký/i.test(text)
  };

  // Only return measurements for known static paths. Queries, cookies and headers stay out.
  const seen = new Set();
  const resources = [];
  let otherCount = 0;
  for (const elem of document.querySelectorAll('script[src],link[rel~="stylesheet"][href]')) {
    const url = new URL(elem.src || elem.href, location.href);
    if (url.origin !== location.origin || seen.has(url.href)) continue;
    seen.add(url.href);
    const path = knownPaths.find(p => p === url.pathname);
    if (!path) { otherCount++; continue; }
    const timing = performance.getEntriesByName(url.href, 'resource').at(-1);
    resources.push({path, size:timing?.decodedBodySize || null, http:timing?.responseStatus || null});
  }
  // Only inspect named columns of visible search results. Keep them separate from the export.
  const classes = [];
  for (const table of document.querySelectorAll('table')) {
    if (!visible(table)) continue;
    const rows = [...table.rows];
    const head = rows.find(row => [...row.cells].some(c => /^Mã Đăng ký$/i.test(c.innerText.trim())));
    if (!head) continue;
    const columns = [...head.cells].map(c => c.innerText.trim().toLowerCase());
    const a = columns.indexOf('tên lớp'), b = columns.indexOf('mã đăng ký');
    if (a < 0 || b < 0) continue;
    for (const row of rows) {
      if (!visible(row)) continue;
      const name = row.cells[a]?.innerText.trim() || '';
      const code = row.cells[b]?.innerText.trim() || '';
      if (/^[A-Z][A-Z\d ._-]{1,35}$/i.test(name) && /^[A-Z][A-Z\d._-]{3,39}$/i.test(code)
          && !classes.some(item => item.code === code)) classes.push({name, code});
      if (classes.length >= 50) break;
    }
  }
  return {status, resources, otherCount, classes};
}

export function formState(s) {
  if (s.problem==='blocked') return 'blocked';
  if (s.denied) return 'denied';
  if (s.registrationLabel && s.verificationLabel && s.enabledInputs === 2 && s.verificationImage) return 'ready';
  if (s.problem==='error' && s.visibleInputs===0) return 'error';
  if (s.loading) return 'loading';
  if (s.enabledInputs === 2 && !s.verificationImage) return 'image';
  return 'missing';
}

export function compare(reference, term, snapshot) {
  const {status, resources, otherCount} = snapshot;
  const changes = Object.keys(reference.status).filter(key => reference.status[key] !== status[key]);
  const files = reference.resources.map(({path,kind,sizes}) => {
    const found = resources.filter(r => r.path === path);
    const errors = found.map(f => f.http).filter(http => http >= 400);
    const bytes = found.map(f => f.size);
    let condition = 'same-size';
    if (errors.length) condition = 'http-error';
    else if (found.length !== sizes.length) condition = 'count';
    else if (sizes.includes(null) || bytes.includes(null)) condition = 'unknown-size';
    else if (bytes.slice().sort().join() !== sizes.slice().sort().join()) condition = 'size';
    return {path,kind,condition,expected:sizes,observed:bytes,errors};
  });
  return {schema:1,checkedAt:new Date().toISOString(),referenceAt:reference.capturedAt,
    ...term, sameTerm:term.year === reference.year && term.semester === reference.semester,
    state:formState(status),status,changes,files,otherCount};
}

export function addCode(list, raw, name = '') {
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9._-]{3,39}$/.test(code)) throw Error('Mã lớp cần bắt đầu bằng chữ và có 4–40 ký tự, không có dấu cách.');
  if (list.some(item => item.code === code)) throw Error('Mã này đã có trong sổ.');
  if (list.length >= 50) throw Error('Sổ đã có 50 mã. Hãy bỏ bớt trước khi thêm.');
  return [...list,{code,name:name.trim().slice(0,36)}];
}
