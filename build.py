"""Build the public timetable from DTU's public course listings."""
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import re

from bs4 import BeautifulSoup
import requests

COURSES = {
    "CHI 231": 1821, "CHI 267": 1818, "CHI 269": 1815, "CHI 348": 3102,
    "CHI 370": 1826, "CHI 414": 1794, "CHI 435": 2683, "CUL 379": 1801, "ENG 218": 1077,
    "ENG 219": 1078, "IB 351": 340, "POS 351": 1859,
}
SOURCE = "https://courses.duytan.edu.vn/Modules/academicprogram/CourseClassResult.aspx"
TARGET = Path(__file__).parent / "site" / "schedule.json"


def text(element):
    return " ".join(element.get_text(" ", strip=True).split())


def course_credits(doc):
    for title in doc.select(".tb_coursedetail span.title"):
        if "số đvht" in text(title).casefold():
            value = title.find_parent("td").find_next_sibling("td")
            if value:
                return text(value).partition(" ")[0]
    return ""


def date_range(weeks):
    # DTU term 96, week 21 starts on Monday 28 December 2026.
    match = re.fullmatch(r"(\d{1,2})\s*--\s*(\d{1,2})", weeks)
    if not match:
        return ""
    start, end = map(int, match.groups())
    if not 1 <= start <= end <= 53:
        return ""
    monday = date(2026, 12, 28)
    first = monday + timedelta(weeks=start - 21)
    last = monday + timedelta(weeks=end - 21, days=6)
    return f"{first:%d/%m/%Y} – {last:%d/%m/%Y}"


def classrooms(fields):
    def lines(key):
        cell = fields.get(key)
        return [" ".join(s.split()) for s in cell.stripped_strings] if cell else []

    rooms, sites = lines("phòng"), lines("địa điểm")
    if len(rooms) == len(sites):
        rooms = [room if site == room else f"{room} · {site}" for room, site in zip(rooms, sites)]
    return list(dict.fromkeys(rooms))


def sessions(hours):
    # DTU sometimes lists multiple rooms for the same time, or a second time on one day.
    times = []
    day = ""
    for weekday, start, end in re.findall(
            r"(?:(T[2-7]|CN)\s*:\s*)?(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})",
            hours.partition("Tuần hủy")[0]):
        day = weekday or day
        item = f"{day} {start}–{end}".strip()
        if item not in times:
            times.append(item)
    return times


def read_course(code, html):
    doc = BeautifulSoup(html, "html.parser")
    title = doc.select_one("#ctdt-title span")
    credits = course_credits(doc)
    sections = {}
    prefix = code.replace(" ", "") + "202602"
    for table in doc.select("table.tb-calendar"):
        headers = [text(th).casefold() for th in table.select("tr.tb-header th")]
        for tr in table.select("tr.lop"):
            fields = dict(zip(headers, tr.find_all("td", recursive=False), strict=True))
            cell = fields["mã đăng ký"]
            registration = text(cell)
            if not re.fullmatch(prefix + r"[0-9]{3}", registration) or registration in sections:
                raise ValueError(f"Unexpected or duplicate registration in {code}")
            detail = re.search(r"[?&]classid=(\d+)(?:&|$)", cell.a["href"])
            seats = text(fields["số chỗ còn lại"])
            status = text(fields["tình trạng triển khai"]).casefold()
            period = text(fields["tình trạng đăng ký"]).casefold()
            if "hủy" in status or "huỷ" in status:
                label = "Đã hủy"
            elif period in {"hết hạn đăng ký", "đã hết hạn đăng ký"}:
                label = "Hết hạn"
            elif period != "còn hạn đăng ký" or not status:
                label = "Chưa rõ"
            elif seats.casefold() == "hết chỗ" or seats == "0":
                label = "Hết chỗ"
            elif re.fullmatch(r"[1-9][0-9]*", seats):
                label = ""
            else:
                label = "Chưa rõ"
            sections[registration] = {
                "name": text(fields["tên lớp"]),
                "code": registration,
                "id": detail[1],
                "teacher": text(fields["giảng viên"]).title() or "Chưa cập nhật",
                "times": sessions(text(fields["giờ học"])),
                "dates": date_range(text(fields["tuần học"])),
                "credits": credits,
                "rooms": classrooms(fields),
                "seats": int(seats) if not label else 0,
                "status": label,
            }
    if not title or not sections:
        raise ValueError(f"No schedule for {code}")
    return {"code": code, "name": text(title), "sections": list(sections.values())}


def build():
    courses = []
    with requests.Session() as client:
        # A hosted runner can briefly lose DNS or time out connecting to DTU.
        client.mount("https://", requests.adapters.HTTPAdapter(max_retries=2))
        for code, course_id in COURSES.items():
            response = client.get(SOURCE, params={"courseid": course_id, "semesterid": 96,
                                                  "timespan": 96}, timeout=(15, 25))
            response.raise_for_status()
            course = read_course(code, response.content)
            courses.append(course)
            print(code, len(course["sections"]), "sections")
    snapshot = {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "courses": courses}
    TARGET.write_text(json.dumps(snapshot, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    build()
