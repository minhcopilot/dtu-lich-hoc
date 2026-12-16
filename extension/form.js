// Shared by the manual check and the watcher in the extension's isolated world.
void (globalThis.myDtuForm = function () {
  const visible = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible';
  const inputs = [...document.querySelectorAll('input[type="text"],input:not([type])')].filter(visible);
  const labels = [...document.querySelectorAll('label,div,span,td,strong,b')].filter(e =>
    e.childElementCount === 0 && visible(e));
  function find(pattern) {
    const matches = labels.filter(e => pattern.test(e.textContent.trim()));
    for (const label of matches) {
      const field = inputs.find(el => el.labels && [...el.labels].includes(label)) ||
        inputs.find(el => label.nextElementSibling?.contains(el));
      if (field) return {label:true, field};
    }
    return {label:matches.length > 0};
  }
  const reg = find(/^mã\s+đăng\s+k[ýí]\s*:?$/i);
  const verify = find(/^mã\s+xác\s+nhận\s*:?$/i);
  const fields = [...new Set([reg.field,verify.field].filter(Boolean))];
  const enabled = fields.filter(el => !el.matches(':disabled') && !el.readOnly && !el.closest('[inert]'));
  function problem(text) {
    const http = performance.getEntriesByType('navigation')[0]?.responseStatus;
    if ([401,403,429].includes(http) ||
        /too many requests|quá nhiều yêu cầu|temporarily blocked|tạm khóa|access denied|forbidden|phiên đăng nhập.{0,15}hết hạn|vui lòng đăng nhập|session expired/i.test(text) ||
        [...document.querySelectorAll('input[type="password"]')].some(visible)) return 'blocked';
    if (/Bạn không được phép Đăng ký Lớp/i.test(text)) return 'denied';
    if (http>=400 && http<500) return 'blocked';
    if (http>=500 || !text.trim() ||
        /bad gateway|gateway time.?out|service unavailable|internal server error|cannot set properties of null/i.test(text)) return 'error';
    return null;
  }
  return {reg, verify, fields, enabled, visible, inputs, problem};
});
