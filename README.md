# Lịch học DTU

[Trang theo dõi](https://minhcopilot.github.io/dtu-lich-hoc/) hiển thị tất cả lớp của Văn Hóa Trung Hoa (CUL 379) và Tiếng Trung Thương Mại (CHI 231) trong học kỳ II năm học 2026–2027. Bấm từng môn để xem riêng. Hai số bên tên môn cho biết số lớp còn chỗ trên tổng số lớp.

**Đã lưu** mặc định gồm cả hai môn nếu trình duyệt chưa có danh sách riêng. Các mã đã lưu trước đây vẫn nằm trong trình duyệt. Bảng chỉ hiển thị lớp thuộc hai môn này. Nhập mã môn như `CUL379` để theo dõi cả lớp mở thêm. Mã thay thế ưu tiên cùng giảng viên rồi đến số chỗ còn lại.

**Thông báo trên trình duyệt** — Chọn **Bật thông báo** rồi **Cho phép**. Giữ tab mở để nhận tin khi lớp đang theo dõi vừa có chỗ, kể cả khi xem môn khác. Lần tải đầu không báo các chỗ đã có sẵn. Nếu trình duyệt chặn thông báo, mở cài đặt quyền của trang để cho phép. Chọn **Tắt thông báo** để tạm dừng mà vẫn giữ danh sách.

Bấm **✓ Đang theo dõi** để bỏ một lớp hoặc **+ Theo dõi** để thêm lại. Nếu đã có danh sách riêng, bấm **Theo dõi cả 2 môn** để thêm tất cả lớp. Khi bật VPS, web chỉ báo theo dữ liệu trực tiếp để tránh báo nhầm từ lịch dự phòng. Khi tắt VPS, web chỉ kiểm tra các bản lịch định kỳ.

Trình duyệt có thể tạm dừng tab nền. Để nhận tin ngay cả khi đóng trang, nhắn riêng [@tcdtu_bot](https://t.me/tcdtu_bot) lệnh `/start` để nhận thông báo của cả hai môn trên VPS, `/stop` để dừng. Danh sách riêng trên web không thay đổi đăng ký Telegram.

## Cập nhật trực tiếp

**VPS · 0,5 s** bật sẵn. Máy chủ đọc lịch từng môn độc lập với chu kỳ mục tiêu 500 ms. Lượt sau chờ lượt trước hoàn tất. Khi DTU giới hạn kết nối, máy chủ tạm dừng và thử lại. Mọi người dùng chung kết quả nên số người xem không làm tăng số lần đọc DTU.

Web nhận dữ liệu qua HTTPS bằng Server-Sent Events. Máy chủ gửi lịch khi có thay đổi và gửi thời điểm kiểm tra giữa các lần thay đổi. Khi mất kết nối, trang dùng lịch **Định kỳ** và tự thử kết nối lại. Máy Windows có thể tắt khi xem web. Tắt mục VPS để chỉ xem lịch định kỳ.

Chọn **Nhập / sửa mã** để dán mã hoặc nạp tệp văn bản rồi **Lưu danh sách**. Danh sách lưu riêng trong trình duyệt trên thiết bị, không gửi đến máy chủ. Xóa dữ liệu trang sẽ xóa danh sách. Có thể thêm hoặc bỏ từng mã ngay trên bảng.

Chọn môn để xem các lớp, số ĐVHT, phòng học và ngày bắt đầu – kết thúc theo tuần học DTU (tuần 21 bắt đầu ngày 28/12/2026). Mỗi trang hiển thị tối đa 20 lớp sau khi lọc.

Trang độc lập lấy thông tin từ [lịch học công khai của DTU](https://courses.duytan.edu.vn/Sites/Home_ChuongTrinhDaoTao.aspx?p=home_coursesearch). Tìm theo mã, lớp hoặc giảng viên có dấu hoặc không dấu. Bấm mã để sao chép và tên lớp để kiểm tra lịch, phòng học và tuần hủy.

GitHub Actions dự kiến đọc lịch mỗi 15 phút và khi cập nhật nhánh `main`. Tác vụ có thể chạy trễ. Nếu đọc lịch thất bại, trang giữ bản đã xuất trước đó. Mốc thời gian trên trang là giờ Việt Nam. Nút tải lại kiểm tra bản đã xuất và thử kết nối lại với VPS nếu đã bật. Xác nhận chỗ trống trên [MyDTU](https://mydtu.duytan.edu.vn/sites/index.aspx?p=home_registeredall&semesterid=96&yearid=94) khi đăng ký.

## Chạy cục bộ

Dùng Python 3.13 trong môi trường ảo.

```sh
python -m pip install -r requirements.txt
python -m unittest
python build.py
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

Mở [trang cục bộ](http://127.0.0.1:8000). Dữ liệu tạo ra trong `site/schedule.json` chỉ được đưa vào bản triển khai, không lưu trong lịch sử Git.

Chạy `node --test test_notifications.cjs` với Node.js 22, Playwright và Chromium đầy đủ để kiểm tra thông báo. Các kiểm thử dùng lịch giả lập và chặn bước gửi thông báo hệ thống.

## Dịch vụ VPS

Dịch vụ chỉ cần `build.py`, `live.py` và các thư viện trong `requirements.txt`. Mẫu `dtu-live.service` dùng đường dẫn `/opt/dtu-live`, thư viện nằm trong `lib` tại đó. Dịch vụ lắng nghe trên loopback. Đặt đường dẫn riêng trong cấu hình HTTPS hiện có của Caddy.

```caddy
handle /dtu-live/v1/events {
    reverse_proxy 127.0.0.1:48732
}
```

GitHub Pages chỉ xuất thư mục `site`. Triển khai thay đổi ở `live.py` hoặc bộ đọc lịch trên máy chủ riêng. Chỉ cho phép trình duyệt đọc luồng từ tên miền của trang thật. Khi phát triển cục bộ có thể tắt mục VPS để dùng lịch đã tạo.
