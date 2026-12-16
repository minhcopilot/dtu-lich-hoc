const byId = id => document.getElementById(id);
const query = byId("query"), day = byId("day"), onlyOpen = byId("open");
const normal = str => str.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").replace(/\s+/g, "");
const key = "dtu-lich-hoc:202602";
const pageSize = 20;
const editor = byId("editor");
let data, toastTimer, page = 0, saved = [], index = new Map();

try {
  const list = JSON.parse(localStorage.getItem(key) || "[]");
  if (Array.isArray(list)) saved = [...new Set(list.filter(code => typeof code === "string"))];
} catch {
  announce("Không đọc được danh sách trên trình duyệt này.");
}
let active = saved.length ? "" : "CHI 231";

function save(codes) {
  try {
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
  const codes = [...new Set(byId("codes").value.toUpperCase().split(/[\s,;\\]+/).filter(Boolean))];
  const unknown = codes.filter(code => !index.has(code) && !saved.includes(code));
  if (unknown.length) {
    byId("invalid").textContent = "Không có trong lịch 11 môn kỳ này: " + unknown.join(", ");
    return;
  }
  if (save(codes)) {
    editor.close();
    select("");
    announce("Đã lưu " + saved.length + " mã trên trình duyệt này");
  }
};

function select(code) {
  active = code;
  query.value = day.value = "";
  onlyOpen.checked = false;
  page = 0;
  display();
}

function current() {
  if (active) return data.courses.find(c => c.code === active);
  const sections = saved.map(code => index.get(code) || {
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
    const watched = saved.includes(s.code);
    track.textContent = watched ? "Bỏ theo dõi" : "+ Theo dõi";
    track.setAttribute("aria-pressed", watched);
    track.onclick = () => {
      if (save(watched ? saved.filter(code => code !== s.code) : [...saved, s.code])) {
        display();
        announce((watched ? "Đã bỏ " : "Đã lưu ") + s.code);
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
  const blank = !active && saved.length === 0;
  byId("reason").textContent = blank ? "Chưa theo dõi lớp nào." : "Không có lớp phù hợp.";
  byId("reset").textContent = blank ? "Nhập mã đăng ký" : "Xóa bộ lọc";
}

function display() {
  const course = current();
  byId("course").value = active;
  byId("mine").textContent = "Theo dõi (" + saved.length + ")";
  byId("mine").setAttribute("aria-pressed", !active);
  byId("title").textContent = course.name;
  document.title = course.code + " · Lịch học DTU";
  const total = course.sections.length;
  const opened = course.sections.filter(s => s.seats > 0).length;
  byId("counts").textContent = opened + " / " + total + " lớp còn chỗ";
  byId("meter").style.setProperty("--progress", (total ? opened * 100 / total : 0) + "%");
  filter();
}

async function refresh(manual = false) {
  const loading = byId("refresh");
  if (loading.disabled) return;
  loading.disabled = true;
  const warning = byId("warning");
  const stamp = byId("timestamp");
  try {
    const response = await fetch("./schedule.json", {cache: "no-store"});
    if (!response.ok) throw Error("Missing schedule");
    const snapshot = await response.json();
    const updated = new Date(snapshot.updated);
    if (!Number.isFinite(+updated) || !snapshot.courses?.length) throw Error("Invalid schedule");
    const changed = data?.updated !== snapshot.updated;
    if (changed) {
      data = snapshot;
      index = new Map();
      byId("course").length = 1;
      for (const course of data.courses) {
        byId("course").add(new Option(course.code + " · " + course.name, course.code));
        for (const section of course.sections) index.set(section.code, {...section, course});
      }
      for (const id of ["mine", "course", "edit"]) byId(id).disabled = false;
      byId("board").hidden = false;
      display();
    }
    stamp.textContent = "Cập nhật " + updated.toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit"
    }) + " (VN)";
    warning.hidden = Date.now() - updated < 30 * 60000;
    warning.textContent = "Dữ liệu đã quá 30 phút. Hãy mở lịch DTU để kiểm tra chỗ mới nhất.";
    if (manual) announce(changed ? "Đã tải lịch mới" : "Chưa có bản cập nhật mới hơn");
  } catch {
    if (!data) stamp.textContent = "Chưa tải được lịch";
    warning.hidden = false;
    warning.textContent = data ? "Mất kết nối. Đang hiển thị bản đã tải trước đó." : "Không tải được dữ liệu. Vui lòng thử tải lại.";
  } finally {
    loading.disabled = false;
  }
}

for (const field of [query, day, onlyOpen]) field.oninput = () => { page = 0; filter(); };
byId("mine").onclick = () => select("");
byId("course").onchange = event => select(event.target.value);
byId("edit").onclick = edit;
byId("cancel").onclick = () => editor.close();
byId("reset").onclick = () => !active && !saved.length ? edit() : select(active);
byId("prev").onclick = () => move(-1);
byId("next").onclick = () => move(1);
byId("refresh").addEventListener("click", () => refresh(true));
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
refresh();
