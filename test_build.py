import unittest

from build import COURSES, read_course, sessions


def listing(seats="5", period="Còn hạn đăng ký", state="Đang mở", code="CHI231202602001"):
    return f"""
      <div id="ctdt-title"><span>Khóa học</span></div>
        <table class="tb_coursedetail"><tr><td><span class="title">- Số ĐVHT:</span></td>
          <td>3 (3 LEC)</td></tr></table>
      <table class="tb-calendar">
        <tr class="tb-header">
          <th>Tên lớp</th><th>Mã đăng ký</th><th>Số chỗ còn lại</th><th>Giờ học</th>
          <th>Giảng viên</th><th>Tình trạng đăng ký</th><th>Tình trạng triển khai</th>
          <th>Tuần học</th><th>Phòng</th><th>Địa điểm</th>
        </tr>
        <tr class="lop">
          <td>CHI 231 A</td><td><a href="?classid=123">{code}</a></td><td>{seats}</td>
          <td>T2: 07:00 -09:00</td><td></td><td>{period}</td><td>{state}</td>
          <td>21--40</td><td>301<br>203</td><td>Khu A<br>Khu B</td>
        </tr>
      </table>"""


class PublicScheduleTests(unittest.TestCase):
    def test_focus_courses(self):
        self.assertEqual(list(COURSES), ["CUL 379", "CHI 231", "POS 351"])
        self.assertEqual([COURSES[c] for c in ("CHI 231", "CUL 379", "POS 351")], [1821, 1801, 1859])
        result = read_course("CUL 379", listing(code="CUL379202602001"))
        self.assertEqual(result["sections"][0]["code"], "CUL379202602001")

    def test_section_details(self):
        section = read_course("CHI 231", listing())["sections"][0]
        self.assertEqual(section["credits"], "3")
        self.assertEqual(section["dates"], "28/12/2026 – 16/05/2027")
        self.assertEqual(section["rooms"], ["301 · Khu A", "203 · Khu B"])
        unknown = read_course("CHI 231", listing().replace("21--40", "?"))
        self.assertEqual(unknown["sections"][0]["dates"], "")

    def test_status(self):
        for options, count, label in [
            ({}, 5, ""),
            ({"state": "Đã hủy lớp"}, 0, "Đã hủy"),
            ({"period": "Hết hạn đăng ký"}, 0, "Hết hạn"),
            ({"seats": "Hết chỗ"}, 0, "Hết chỗ"),
            ({"seats": "?"}, 0, "Chưa rõ"),
        ]:
            with self.subTest(options):
                section = read_course("CHI 231", listing(**options))["sections"][0]
                self.assertEqual((section["seats"], section["status"]), (count, label))
                self.assertEqual(section["id"], "123")

    def test_wrong_term_or_missing_schedule_stops_build(self):
        for markup in ["", listing(code="CHI231202502001"), listing() * 2]:
            with self.assertRaises(ValueError):
                read_course("CHI 231", markup)

    def test_times(self):
        hours = "T2: 07:00 -09:00 07:00 -09:00 13:00 -15:00 CN: 07:00 -09:00 Tuần hủy: T2"
        self.assertEqual(sessions(hours), ["T2 07:00–09:00", "T2 13:00–15:00", "CN 07:00–09:00"])
