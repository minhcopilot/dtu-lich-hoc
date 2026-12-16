const byId = id => document.getElementById(id);
const query = byId("query"), day = byId("day"), onlyOpen = byId("open");
const normal = str => str.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").replace(/\s+/g, "");
const key = "dtu-lich-hoc:202602";
const pageSize = 20;
const editor = byId("editor");
const live = byId("live");
const featured = ["CUL379", "CHI231", "POS351"];
const subjects = new Map();
let periodic, direct, lastContent, pollTimer, inFlight, failed = false;
let data, toastTimer, page = 0, saved = [], index = new Map();

try {
  const list = JSON.parse(localStorage.getItem(key) || "[]");
  if (Array.isArray(list)) saved = [...new Set(list.filter(code => typeof code === "string"))];
  live.checked = localStorage.getItem(key + ":live") === "yes";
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
    const previous = JSON.parse(localStorage.getItem(key + ":previous") || "[]");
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
    byId("invalid").textContent = "Không có trong lịch 12 môn kỳ này: " + unknown.join(", ");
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
  display();
}

function expand(item) {
  return subjects.get(item)?.sections.map(s => s.code) || [item];
}

function watched() {
  return new Set(saved.flatMap(expand));
}

function current() {
  if (active) return data.courses.find(c => c.code === active);
  if (active === null) {
    const sections = featured.flatMap(code => subjects.get(code)?.sections || []).map(s => index.get(s.code));
    return {name: "Ba môn ưu tiên", code: "3 môn", sections};
  }
  const sections = [...watched()].map(code => index.get(code) || {
    name: "Chưa có dữ liệu", code, times: [], rooms: [], teacher: "", status: "Chưa rõ", seats: 0
  });
  return {name: "Danh sách theo dõi", code: "Theo dõi", sections};
}

function move(delta) {
  page += delta;
  filter();
  byId("board").scrollIntoView();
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
      subject.onclick = () => select(s.course.code);
    }
    if (s.id) link.href = "https://courses.duytan.edu.vn/Sites/Home_ChuongTrinhDaoTao.aspx?p=home_listclassdetail&timespan=96&semesterid=96&classid=" + encodeURIComponent(s.id) + "&academicleveltypeid=&curriculumid=";
    const times = row.querySelector(".times");
    for (const time of s.times) {
      const span = document.createElement("span");
      span.textContent = time;
      times.append(span);
    }
    if (!s.times.length) times.textContent = "Xem lịch DTU";
    const dates = document.createElement("small");
    dates.className = "dates";
    dates.textContent = s.dates || "Chưa có ngày học";
    times.append(dates);
    row.querySelector(".rooms").textContent = s.rooms?.join("\n") || "Chưa cập nhật";
    row.querySelector(".teacher").textContent = s.teacher;
    const button = row.querySelector(".copy");
    button.querySelector("span").textContent = s.code;
    button.setAttribute("aria-label", "Sao chép " + s.code);
    button.addEventListener("click", () => copy(button, s.code));
    const badge = row.querySelector(".status");
    badge.textContent = s.status || "Còn " + s.seats + " chỗ";
    badge.classList.toggle("available", s.seats > 0);
    const track = row.querySelector(".track");
    const following = tracked.has(s.code);
    track.textContent = following ? "Bỏ theo dõi" : "+ Theo dõi";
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
  const blank = active === "" && saved.length === 0;
  byId("reason").textContent = blank ? "Chưa theo dõi lớp nào." : "Không có lớp phù hợp.";
  byId("reset").textContent = blank ? "Nhập mã đăng ký" : "Xóa bộ lọc";
}

function display() {
  const course = current();
  byId("course").value = active || "";
  byId("mine").textContent = "Theo dõi (" + watched().size + ")";
  byId("mine").setAttribute("aria-pressed", active === "");
  byId("focus").setAttribute("aria-pressed", active === null);
  const shortcuts = byId("featured");
  shortcuts.hidden = active !== null;
  if (!shortcuts.hidden) {
    shortcuts.replaceChildren(...featured.map(code => {
      const subject = subjects.get(code);
      const button = document.createElement("button");
      button.disabled = !subject;
      button.textContent = subject?.name || code;
      const count = document.createElement("span");
      count.textContent = subject ? subject.sections.filter(s => s.seats > 0).length + " / " +
        subject.sections.length + " lớp còn chỗ" : "Chưa có lịch";
      button.append(count);
      button.onclick = () => select(subject.code);
      return button;
    }));
  }
  byId("title").textContent = course.name;
  document.title = course.code + " · Lịch học DTU";
  const total = course.sections.length;
  const opened = course.sections.filter(s => s.seats > 0).length;
  byId("counts").textContent = opened + " / " + total + " lớp còn chỗ";
  byId("meter").style.setProperty("--progress", (total ? opened * 100 / total : 0) + "%");
  showSource();
  filter();
}

const localURL = "http://127.0.0.1:48731/v1/schedule";
const liveSubjects = ["CHI 231", "CUL 379", "POS 351"];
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
  const codes = active === null ? liveSubjects : active ? [active] :
    saved.map(c => subjects.get(c)?.code || index.get(c)?.course.code);
  const liveCount = direct ? codes.filter(c => liveSubjects.includes(c)).length : 0;
  const allLive = liveCount > 0 && liveCount === codes.length;
  stamp.classList.toggle("direct", allLive);
  stamp.textContent = allLive ? "Trực tiếp " + clock.format(new Date(direct.updated))
    : (liveCount ? "Hỗn hợp · " : "Định kỳ · ") + dateTime.format(new Date(periodic.updated));
  const messages = [];
  if (live.checked && !direct) {
    messages.push(failed ? "Chưa kết nối được Windows. Đang dùng lịch định kỳ. Mở bot trên cùng máy và cho phép truy cập mạng cục bộ."
                         : "Đang kết nối với Windows…");
  }
  if (liveCount && !allLive) messages.push("Chỉ CHI 231, CUL 379 và POS 351 nhận dữ liệu trực tiếp. Các môn còn lại dùng lịch định kỳ.");
  if (!allLive && Date.now() - Date.parse(periodic.updated) > 1800000) {
    messages.push("Bản định kỳ đã quá 30 phút. Kiểm tra lại trên DTU.");
  }
  const warning = byId("warning");
  warning.hidden = messages.length === 0;
  warning.textContent = messages.join(" ");
}

function applyData() {
  if (!periodic) return;
  // Preserve the current page, keyboard focus and selection between identical scans.
  const signature = periodic.updated + JSON.stringify(direct?.courses);
  if (signature === lastContent) {
    showSource();
    return;
  }
  const fresh = new Map(direct?.courses.map(course => [course.code, course]));
  data = {courses: periodic.courses.map(course => fresh.get(course.code) || course)};
  index = new Map();
  subjects.clear();
  byId("course").length = 1;
  for (const course of data.courses) {
    byId("course").add(new Option(course.code + " · " + course.name, course.code));
    subjects.set(course.code.replace(" ", ""), course);
    for (const section of course.sections) index.set(section.code, {...section, course});
  }
  for (const id of ["focus", "mine", "course", "edit"]) byId(id).disabled = false;
  byId("board").hidden = false;
  display();
  lastContent = signature;
}

async function refresh(manual = false) {
  const loading = byId("refresh");
  if (loading.disabled) return;
  loading.disabled = true;
  try {
    const response = await fetch("./schedule.json", {cache: "no-store"});
    if (!response.ok) throw Error("Missing schedule");
    const snapshot = await response.json();
    if (!Number.isFinite(Date.parse(snapshot.updated)) || !snapshot.courses?.length) throw Error("Invalid schedule");
    const changed = periodic?.updated !== snapshot.updated;
    periodic = snapshot;
    applyData();
    if (manual) announce(changed ? "Đã tải lịch định kỳ mới" : "Chưa có bản định kỳ mới hơn");
  } catch {
    if (!data) byId("timestamp").textContent = "Chưa tải được lịch";
    byId("warning").hidden = false;
    byId("warning").textContent = "Không tải được lịch định kỳ. Vui lòng thử tải lại.";
  } finally {
    loading.disabled = false;
  }
}

async function poll() {
  if (!live.checked || document.hidden || inFlight) return;
  const start = performance.now();
  const controller = new AbortController();
  inFlight = controller;
  const timeout = setTimeout(() => controller.abort(), direct ? 1800 : 15000);
  try {
    const response = await fetch(localURL, {cache: "no-store", credentials: "omit", redirect: "error",
      referrerPolicy: "no-referrer", signal: controller.signal});
    if (!response.ok) throw Error("Feed offline");
    const snapshot = await response.json();
    const age = Date.now() - Date.parse(snapshot.updated);
    if (!(Math.abs(age) <= 4000) || snapshot.courses?.length !== liveSubjects.length ||
        !liveSubjects.every((code, i) => {
          const course = snapshot.courses[i];
          return course.code === code && course.sections?.length && course.sections.every(s =>
            s.code.startsWith(code.replace(" ", "") + "202602") && Number.isInteger(s.seats) &&
            Array.isArray(s.times) && Array.isArray(s.rooms));
        })) throw Error("Incomplete feed");
    if (controller !== inFlight) return;
    direct = snapshot;
    failed = false;
  } catch {
    if (controller !== inFlight) return;
    direct = null;
    failed = true;
  } finally {
    clearTimeout(timeout);
  }
  inFlight = null;
  applyData();
  pollTimer = setTimeout(poll, failed ? 10000 : Math.max(0, 500 - (performance.now() - start)));
}

function reconnect() {
  clearTimeout(pollTimer);
  inFlight?.abort();
  inFlight = null;
  failed = false;
  if (!live.checked || document.hidden) direct = null;
  applyData();
  poll();
}

live.onchange = () => {
  try {
    localStorage.setItem(key + ":live", live.checked ? "yes" : "no");
  } catch {
    announce("Chỉ áp dụng cho lần mở trang này.");
  }
  reconnect();
};

for (const field of [query, day, onlyOpen]) field.oninput = () => { page = 0; filter(); };
byId("focus").onclick = () => select(null);
byId("mine").onclick = () => select("");
byId("course").onchange = event => select(event.target.value);
byId("edit").onclick = edit;
byId("cancel").onclick = () => editor.close();
byId("reset").onclick = () => active === "" && !saved.length ? edit() : select(active);
byId("prev").onclick = () => move(-1);
byId("next").onclick = () => move(1);
byId("refresh").addEventListener("click", () => { refresh(true); reconnect(); });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
  reconnect();
});
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
refresh();
poll();
