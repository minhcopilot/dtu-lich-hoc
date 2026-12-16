const byId = id => document.getElementById(id);
const query = byId("query"), day = byId("day"), onlyOpen = byId("open");
const normal = str => str.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").replace(/\s+/g, "");
let data, active = 0, toastTimer;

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
  const sections = data.courses[active].sections;
  let count = 0;
  const rows = document.createDocumentFragment();
  for (const s of sections) {
    if (onlyOpen.checked && !s.seats) continue;
    if (day.value && !s.times.some(time => time.startsWith(day.value))) continue;
    if (![s.code, s.name, s.teacher].some(value => normal(value).includes(needle))) continue;
    const row = byId("line").content.cloneNode(true);
    const link = row.querySelector(".section");
    link.textContent = s.name;
    link.href = "https://courses.duytan.edu.vn/Sites/Home_ChuongTrinhDaoTao.aspx?p=home_listclassdetail&timespan=96&semesterid=96&classid=" + encodeURIComponent(s.id) + "&academicleveltypeid=&curriculumid=";
    const times = row.querySelector(".times");
    for (const time of s.times) {
      const span = document.createElement("span");
      span.textContent = time;
      times.append(span);
    }
    if (!s.times.length) times.textContent = "Xem lịch DTU";
    row.querySelector(".teacher").textContent = s.teacher;
    const button = row.querySelector(".copy");
    button.querySelector("span").textContent = s.code;
    button.setAttribute("aria-label", "Sao chép " + s.code);
    button.addEventListener("click", () => copy(button, s.code));
    const badge = row.querySelector(".status");
    badge.textContent = s.status || "Còn " + s.seats + " chỗ";
    badge.classList.toggle("available", s.seats > 0);
    rows.append(row);
    count++;
  }
  byId("rows").replaceChildren(rows);
  byId("visible").textContent = "Hiển thị " + count + " / " + sections.length + " lớp";
  byId("empty").hidden = count > 0;
}

function reset() {
  query.value = day.value = "";
  onlyOpen.checked = false;
  filter();
}

function display() {
  const course = data.courses[active];
  for (const [i, tab] of [...byId("courses").children].entries()) {
    tab.setAttribute("aria-pressed", i === active);
  }
  byId("title").textContent = course.name;
  document.title = course.code + " · Lịch học DTU";
  const total = course.sections.length;
  const opened = course.sections.filter(s => s.seats > 0).length;
  byId("counts").textContent = opened + " / " + total + " lớp còn chỗ";
  byId("meter").replaceChildren(...Array.from({length: total}, (_, i) => {
    const bar = document.createElement("i");
    if (i < opened) bar.className = "filled";
    return bar;
  }));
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
    if (!data) {
      snapshot.courses.forEach((course, i) => {
        const tab = document.createElement("button");
        tab.textContent = course.code;
        tab.addEventListener("click", () => {
          if (active !== i) {
            active = i;
            query.value = day.value = "";
            onlyOpen.checked = false;
            display();
          }
        });
        byId("courses").append(tab);
      });
    }
    if (changed) {
      data = snapshot;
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

for (const field of [query, day, onlyOpen]) field.addEventListener("input", filter);
byId("reset").addEventListener("click", reset);
byId("refresh").addEventListener("click", () => refresh(true));
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
refresh();
