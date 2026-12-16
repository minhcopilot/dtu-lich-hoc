const byId = id => document.getElementById(id);
const query = byId("query"), day = byId("day"), onlyOpen = byId("open");
const normal = str => str.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").replace(/\s+/g, "");
const key = "dtu-lich-hoc:202602";
const pageSize = 20;
const editor = byId("editor");
const live = byId("live");
const notify = byId("notify");
const featured = ["CUL379", "CHI231"];
const subjects = new Map();
let periodic, direct, lastContent, stream, watchdog, retryTimer, failed = false;
let data, toastTimer, page = 0, saved = [...featured], index = new Map();
let muted = false, previousScan, worker;

function savedCodes(value) {
  const list = JSON.parse(value);
  return Array.isArray(list) ? [...new Set(list.filter(code => typeof code === "string" && !code.startsWith("POS351")))] : [...featured];
}

try {
  saved = savedCodes(localStorage.getItem(key));
  live.checked = localStorage.getItem(key + ":vps") !== "no";
  muted = localStorage.getItem(key + ":notifications") === "off";
} catch {
  announce("Không đọc được danh sách trên trình duyệt này.");
}
// null opens the public board, "" selects the browser's personal list.
let active = null;

function save(codes) {
  try {
    if (saved.length && !localStorage.getItem(key + ":previous") &&
        codes.some(code => subjects.has(code)) && !saved.some(code => subjects.has(code))) {
      localStorage.setItem(key + ":previous", JSON.stringify(saved));
    }
    localStorage.setItem(key, JSON.stringify(codes));
    saved = codes;
    return true;
  } catch {
    const text = "Không lưu được. Hãy cho phép lưu dữ liệu trang web.";
    if (editor.open) byId("invalid").textContent = text;
    else announce(text);
    return false;
  }
}

function edit() {
  byId("codes").value = saved.join("\n");
  byId("file").value = byId("invalid").textContent = "";
  const restore = byId("restore");
  restore.hidden = true;
  try {
    const previous = savedCodes(localStorage.getItem(key + ":previous") || "[]");
    if (Array.isArray(previous) && previous.length) {
      restore.hidden = false;
      restore.onclick = () => { byId("codes").value = previous.join("\n"); };
    }
  } catch { /* Storage can be disabled. */ }
  editor.showModal();
}

byId("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    byId("codes").value = await file.text();
    byId("invalid").textContent = "";
  } catch {
    byId("invalid").textContent = "Không đọc được tệp.";
  }
};

byId("watchlist").onsubmit = event => {
  event.preventDefault();
  const input = byId("codes").value.toUpperCase().replace(/\b([A-Z]+)[ \t]+(?=\d{3}\b)/g, "$1");
  const codes = [...new Set(input.split(/[\s,;\\]+/).filter(Boolean))];
  const unknown = codes.filter(code => !subjects.has(code) && !index.has(code) && !saved.includes(code));
  if (unknown.length) {
    byId("invalid").textContent = "Chỉ hỗ trợ CUL 379 và CHI 231. Kiểm tra mã " + unknown.join(", ");
    return;
  }
  if (save(codes)) {
    editor.close();
    select("");
    announce("Đã lưu " + watched().size + " lớp trên trình duyệt này");
  }
};

function select(code) {
  active = code;
  query.value = day.value = "";
  onlyOpen.checked = false;
  page = 0;
  byId("results").scrollTop = 0;
  display();
}

function expand(item) {
  return subjects.get(item)?.sections.map(s => s.code) || [item];
}

function watched() {
  return new Set(saved.flatMap(expand).filter(code => featured.includes(code.slice(0, -9))));
}

function permission() {
  return window.isSecureContext && window.Notification?.requestPermission ? Notification.permission : "unsupported";
}

function notifying() {
  return !muted && permission() === "granted";
}

function showAlerts() {
  const state = permission();
  const enabled = notifying();
  const status = byId("alert-status");
  const tracked = watched();
  const count = [...index.keys()].filter(code => tracked.has(code)).length;
  const summary = index.size ? "Theo dõi " + count + "/" + index.size + " lớp · " : "";
  let message = enabled ? "Giữ tab mở để nhận thông báo" : "Báo khi lớp có chỗ mới";
  if (state === "denied") message = "Thông báo bị chặn. Chọn Cho phép trong cài đặt trang web.";
  if (state === "unsupported") message = "Trình duyệt không hỗ trợ thông báo. Có thể dùng Telegram.";
  status.textContent = summary + message;
  status.classList.toggle("enabled", enabled && count > 0);
  byId("watch-all").hidden = !index.size || featured.every(code => saved.includes(code));
  notify.hidden = state === "denied" || state === "unsupported";
  notify.textContent = enabled ? "Tắt thông báo" : "Bật thông báo";
  notify.classList.toggle("primary", !enabled);
  if (enabled && navigator.serviceWorker) {
    worker ??= navigator.serviceWorker.register("./notifications-sw.js")
      .then(() => navigator.serviceWorker.ready).catch(() => null);
  }
}

notify.onclick = async () => {
  const wasEnabled = notifying();
  notify.disabled = true;
  try {
    if (permission() === "default") await Notification.requestPermission();
    if (permission() !== "granted") return;
    muted = wasEnabled;
    try {
      localStorage.setItem(key + ":notifications", muted ? "off" : "on");
    } catch {
      announce("Chỉ áp dụng cho lần mở trang này.");
    }
  } catch {
    announce("Không xin được quyền thông báo. Kiểm tra cài đặt trang web.");
  } finally {
    notify.disabled = false;
    showAlerts();
  }
};

byId("watch-all").onclick = () => {
  if (save([...new Set([...featured, ...saved])])) {
    display();
    announce("Đã theo dõi cả 2 môn, kể cả lớp mở thêm.");
  }
};

async function notifyOpening(section) {
  const title = section.name + " vừa có " + section.seats + " chỗ";
  const options = {
    body: [section.course.name, section.teacher, section.code].filter(Boolean).join(" · "),
    tag: key + ":" + section.code
  };
  const registration = await worker;
  if (!notifying() || !watched().has(section.code)) return;
  if (registration?.showNotification) {
    try {
      await registration.showNotification(title, options);
      return;
    } catch {
      worker = null;
    }
  }
  try {
    const notice = new Notification(title, options);
    notice.onclick = () => { window.focus(); notice.close(); };
  } catch {
    announce(title + " · " + section.code);
  }
}

function checkOpenings() {
  // Never compare a cached fallback against a live scan.
  if (!direct && live.checked) return;
  if (previousScan && notifying()) {
    const tracked = watched();
    for (const section of index.values()) {
      const before = previousScan.get(section.code);
      if (tracked.has(section.code) && section.seats > 0 && (!before || before.status === "Hết chỗ")) {
        notifyOpening(section);
      }
    }
  }
  previousScan = index;
}

function current() {
  if (active) {
    const course = subjects.get(active);
    return {...course, sections: course.sections.map(s => index.get(s.code))};
  }
  if (active === null) {
    const sections = featured.flatMap(code => subjects.get(code)?.sections || []).map(s => index.get(s.code));
    return {name: "Danh sách theo dõi", code: "2 môn", sections};
  }
  const sections = [...watched()].map(code => index.get(code) || {
    name: "Chưa có dữ liệu", code, times: [], rooms: [], teacher: "", status: "Chưa rõ", seats: 0
  });
  return {name: "Danh sách đã lưu", code: "Đã lưu", sections};
}

function move(delta) {
  page += delta;
  filter();
  byId("results").scrollTop = 0;
}

function announce(text) {
  const toast = byId("toast");
  toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.textContent = "", 2400);
}

async function copy(button, code) {
  try {
    await navigator.clipboard.writeText(code);
    announce("Đã sao chép " + code);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(button.querySelector("span"));
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    announce("Đã chọn mã. Dùng lệnh sao chép trên thiết bị.");
  }
}

function filter() {
  if (!data) return;
  const needle = normal(query.value);
  const matches = current().sections.filter(s =>
    (!onlyOpen.checked || s.seats) &&
    (!day.value || s.times.some(time => time.startsWith(day.value))) &&
    [s.code, s.name, s.teacher, s.course?.name || ""].some(value => normal(value).includes(needle)));
  const count = matches.length;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  page = Math.max(0, Math.min(page, pages - 1));
  const start = page * pageSize;
  const tracked = watched();
  const rows = document.createDocumentFragment();
  for (const s of matches.slice(start, start + pageSize)) {
    const row = byId("line").content.cloneNode(true);
    const link = row.querySelector(".section");
    link.textContent = s.name;
    row.querySelector(".credits").textContent = (s.credits || "—") + " ĐVHT";
    const subject = row.querySelector(".subject");
    subject.hidden = !!active || !s.course;
    if (!subject.hidden) {
      subject.textContent = s.course.name + " ›";
      subject.onclick = () => select(s.course.code.replace(" ", ""));
    }
    if (s.id) link.href = "https://courses.duytan.edu.vn/Sites/Home_ChuongTrinhDaoTao.aspx?p=home_listclassdetail&timespan=96&semesterid=96&classid=" + encodeURIComponent(s.id) + "&academicleveltypeid=&curriculumid=";
    const times = row.querySelector(".times");
    for (const time of s.times) {
      const span = document.createElement("span");
      span.textContent = time;
      times.append(span);
    }
    if (!s.times.length) times.textContent = "Xem lịch DTU";
    row.querySelector(".dates").textContent = s.dates || "Chưa có ngày học";
    row.querySelector(".rooms").textContent = s.rooms?.join("\n") || "Chưa cập nhật";
    row.querySelector(".teacher").textContent = s.teacher;
    const button = row.querySelector(".copy");
    button.querySelector("span").textContent = s.code;
    button.setAttribute("aria-label", "Sao chép " + s.code);
    button.addEventListener("click", () => copy(button, s.code));
    const alternative = row.querySelector(".alternative");
    const same = other => s.teacher && s.teacher !== "Chưa cập nhật" && normal(other.teacher) === normal(s.teacher);
    const choices = s.status === "Hết chỗ" ? s.course.sections.filter(other => other.seats > 0) : [];
    choices.sort((a, b) => Number(same(b)) - Number(same(a)) || b.seats - a.seats || a.code.localeCompare(b.code));
    if (choices.length) {
      const best = choices[0];
      const replacement = button.cloneNode(true);
      replacement.querySelector("span").textContent = best.code;
      replacement.setAttribute("aria-label", "Sao chép " + best.code + " thay cho " + s.name);
      replacement.onclick = () => copy(replacement, best.code);
      const reason = document.createElement("small");
      reason.textContent = (same(best) ? "Cùng GV" : best.name) + " · " + best.seats + " chỗ";
      alternative.append(replacement, reason);
    } else {
      alternative.textContent = "—";
    }
    const badge = row.querySelector(".status");
    badge.textContent = s.status || "Còn " + s.seats + " chỗ";
    badge.classList.toggle("available", s.seats > 0);
    const track = row.querySelector(".track");
    const following = tracked.has(s.code);
    track.textContent = following ? "✓ Đang theo dõi" : "+ Theo dõi";
    track.title = (following ? "Bỏ theo dõi " : "Theo dõi ") + s.name;
    track.setAttribute("aria-label", "Theo dõi " + s.name);
    track.setAttribute("aria-pressed", following);
    track.onclick = () => {
      const codes = following ? saved.flatMap(item => {
        const group = expand(item);
        return group.includes(s.code) ? group.filter(code => code !== s.code) : [item];
      }) : [...saved, s.code];
      if (save([...new Set(codes)])) {
        display();
        announce((following ? "Đã bỏ " : "Đã lưu ") + s.code);
      }
    };
    rows.append(row);
  }
  byId("rows").replaceChildren(rows);
  byId("visible").textContent = count ? "Hiển thị " + (start + 1) + "–" + Math.min(start + pageSize, count) + " / " + count + " lớp" : "0 lớp";
  byId("pages").hidden = pages === 1;
  byId("page").textContent = "Trang " + (page + 1) + " / " + pages;
  byId("prev").disabled = page === 0;
  byId("next").disabled = page + 1 === pages;
  byId("empty").hidden = count > 0;
  const blank = active === "" && !tracked.size;
  byId("reason").textContent = blank ? "Chưa theo dõi lớp nào." : "Không có lớp phù hợp.";
  byId("reset").textContent = blank ? "Nhập mã đăng ký" : "Xóa bộ lọc";
}

function display() {
  const course = current();
  showAlerts();
  byId("mine").textContent = "Đã lưu (" + watched().size + ")";
  byId("mine").setAttribute("aria-pressed", active === "");
  byId("focus").setAttribute("aria-pressed", active === null);
  byId("focus").textContent = "Tất cả (" + index.size + ")";
  for (const code of featured) {
    const subject = subjects.get(code);
    const button = byId(code);
    button.disabled = !subject;
    button.setAttribute("aria-pressed", active === code);
    if (!subject) continue;
    const opened = subject.sections.filter(s => s.seats > 0).length;
    button.querySelector("span").textContent = subject.code + " · " + subject.name;
    const count = button.querySelector("small");
    count.textContent = opened + "/" + subject.sections.length;
    count.classList.toggle("available", opened > 0);
    button.title = subject.name + " • " + opened + " lớp còn chỗ";
  }
  const title = (active ? course.code : "DTU") + " • " + course.name;
  byId("title").textContent = document.title = title;
  byId("scope").textContent = active ? "Tất cả giảng viên" :
    active === null ? "Ưu tiên Văn Hóa Trung Hoa" : "Chỉ lưu trên trình duyệt này";
  const opened = course.sections.filter(s => s.seats > 0);
  const seats = opened.reduce((total, s) => total + s.seats, 0);
  byId("counts").textContent = opened.length ? opened.length + " lớp còn " + seats + " chỗ" : "Chưa có chỗ";
  byId("counts").classList.toggle("available", opened.length > 0);
  showSource();
  filter();
}

const streamURL = "https://checklichhoc.online/dtu-live/v1/events";
const clock = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", second: "2-digit",
  fractionalSecondDigits: 3
});
const dateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit"
});

function showSource() {
  if (!data) return;
  const stamp = byId("timestamp");
  stamp.classList.toggle("direct", !!direct);
  stamp.textContent = direct ? "Trực tiếp " + clock.format(new Date(direct.updated))
    : periodic ? "Định kỳ · " + dateTime.format(new Date(periodic.updated)) : "Mất kết nối";
  const messages = [];
  if (live.checked && !direct && !document.hidden) {
    messages.push(failed ? "Đang kết nối lại với VPS." : "Đang nhận lịch từ VPS…");
  }
  if (!direct && (!periodic || Date.now() - Date.parse(periodic.updated) > 1800000)) {
    messages.push("Lịch có thể đã cũ. Kiểm tra lại trên DTU.");
  }
  const warning = byId("warning");
  warning.hidden = messages.length === 0;
  warning.textContent = messages.join(" ");
}

function applyData() {
  const snapshot = direct || periodic;
  if (!snapshot) {
    showSource();
    return;
  }
  // Keep the same rows and scroll position across identical scans.
  if (snapshot.courses === lastContent) {
    showSource();
    return;
  }
  data = snapshot;
  index = new Map();
  subjects.clear();
  for (const course of data.courses) {
    if (!featured.includes(course.code.replace(" ", ""))) continue;
    subjects.set(course.code.replace(" ", ""), course);
    for (const section of course.sections) index.set(section.code, {...section, course});
  }
  for (const id of ["focus", "mine", "edit"]) byId(id).disabled = false;
  byId("board").hidden = false;
  checkOpenings();
  display();
  lastContent = snapshot.courses;
}

async function refresh(manual = false) {
  const loading = byId("refresh");
  if (loading.disabled) return;
  loading.disabled = true;
  try {
    const response = await fetch("./schedule.json", {cache: "no-store"});
    if (!response.ok) throw Error("Missing schedule");
    const snapshot = await response.json();
    if (!Number.isFinite(Date.parse(snapshot.updated)) || !validCourses(snapshot.courses)) throw Error("Invalid schedule");
    const changed = periodic?.updated !== snapshot.updated;
    if (changed) periodic = snapshot;
    applyData();
    if (manual) announce(changed ? "Đã tải lịch định kỳ mới" : "Chưa có bản định kỳ mới hơn");
  } catch {
    if (direct) return;
    if (!data) byId("timestamp").textContent = "Chưa tải được lịch";
    byId("warning").hidden = false;
    byId("warning").textContent = "Không tải được lịch định kỳ. Vui lòng thử tải lại.";
  } finally {
    loading.disabled = false;
  }
}

function validCourses(courses) {
  return Array.isArray(courses) && featured.every(code => {
    const course = courses.find(c => c.code === code.slice(0, -3) + " " + code.slice(-3));
    return course?.sections?.length && course.sections.every(s =>
      s.code.startsWith(code + "202602") && Number.isInteger(s.seats) &&
      Array.isArray(s.times) && Array.isArray(s.rooms));
  });
}

function reconnect() {
  clearTimeout(retryTimer);
  clearTimeout(watchdog);
  stream?.close();
  stream = null;
  if (!live.checked || (document.hidden && !notifying())) {
    failed = false;
    direct = null;
    applyData();
    return;
  }
  const connection = stream = new EventSource(streamURL, {withCredentials: false});
  function fallback() {
    if (connection !== stream) return;
    clearTimeout(watchdog);
    connection.close();
    stream = direct = null;
    failed = true;
    applyData();
    retryTimer = setTimeout(reconnect, 3000);
  }
  connection.onerror = fallback;
  watchdog = setTimeout(fallback, 8500);
  connection.onmessage = event => {
    if (connection !== stream) return;
    try {
      const item = JSON.parse(event.data);
      if (!Number.isFinite(Date.parse(item.updated)) || !Number.isInteger(item.revision)) throw Error();
      if (item.courses) {
        if (!validCourses(item.courses)) throw Error();
      } else {
        if (!direct || item.revision !== direct.revision) throw Error();
        item.courses = direct.courses;
      }
      direct = item;
    } catch {
      fallback();
      return;
    }
    failed = false;
    clearTimeout(watchdog);
    watchdog = setTimeout(fallback, 5500);
    applyData();
  };
}

live.onchange = () => {
  previousScan = null;
  try {
    localStorage.setItem(key + ":vps", live.checked ? "yes" : "no");
  } catch {
    announce("Chỉ áp dụng cho lần mở trang này.");
  }
  reconnect();
};

for (const field of [query, day, onlyOpen]) field.oninput = () => { page = 0; filter(); };
byId("focus").onclick = () => select(null);
byId("mine").onclick = () => select("");
for (const code of featured) {
  const tab = document.createElement("button");
  tab.id = code;
  tab.disabled = true;
  tab.append(document.createElement("span"), document.createElement("small"));
  tab.onclick = () => select(code);
  byId("featured").append(tab);
}
byId("edit").onclick = edit;
byId("cancel").onclick = () => editor.close();
byId("reset").onclick = () => active === "" && !watched().size ? edit() : select(active);
byId("prev").onclick = () => move(-1);
byId("next").onclick = () => move(1);
byId("refresh").addEventListener("click", () => { refresh(true); reconnect(); });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
  showAlerts();
  if (!stream || !notifying()) reconnect();
});
window.addEventListener("focus", showAlerts);
window.addEventListener("storage", event => {
  if (event.key === key + ":notifications") {
    muted = event.newValue === "off";
    showAlerts();
    if (document.hidden) reconnect();
  }
  if (event.key === key) {
    try {
      saved = savedCodes(event.newValue);
    } catch { return; }
    if (data) display();
  }
});
setInterval(() => { if (!document.hidden || (notifying() && !live.checked)) refresh(); }, 60000);
showAlerts();
refresh();
reconnect();
