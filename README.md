# Lịch học DTU

[Trang theo dõi](https://minhcopilot.github.io/dtu-lich-hoc/) hiển thị tất cả lớp của Văn Hóa Trung Hoa (CUL 379), Tiếng Trung Thương Mại (CHI 231) và Chủ Nghĩa Xã Hội Khoa Học (POS 351) trong học kỳ II năm học 2026–2027. Bấm từng môn để xem riêng. Hai số bên tên môn cho biết số lớp còn chỗ trên tổng số lớp.

**Đã lưu** mặc định gồm cả ba môn nếu trình duyệt chưa có danh sách riêng. Các mã đã lưu trước đây vẫn nằm trong trình duyệt. Bảng chỉ hiển thị lớp thuộc ba môn này. Nhập mã môn như `CUL379` để theo dõi cả lớp mở thêm. Mã thay thế ưu tiên cùng giảng viên rồi đến số chỗ còn lại.

**Thông báo trên trình duyệt** — Chọn **Bật thông báo** rồi **Cho phép**. Giữ tab mở để nhận tin khi lớp đang theo dõi vừa có chỗ, kể cả khi xem môn khác. Lần tải đầu không báo các chỗ đã có sẵn. Nếu trình duyệt chặn thông báo, mở cài đặt quyền của trang để cho phép. Chọn **Tắt thông báo** để tạm dừng mà vẫn giữ danh sách.

Bấm **✓ Đang theo dõi** để bỏ một lớp hoặc **+ Theo dõi** để thêm lại. Nếu đã có danh sách riêng, bấm **Theo dõi cả 3 môn** để thêm tất cả lớp. Khi bật VPS, web chỉ báo theo dữ liệu trực tiếp để tránh báo nhầm từ lịch dự phòng. Khi tắt VPS, web chỉ kiểm tra các bản lịch định kỳ.

Trình duyệt có thể tạm dừng tab nền. Để nhận tin ngay cả khi đóng trang, nhắn riêng [@tcdtu_bot](https://t.me/tcdtu_bot) lệnh `/start` để nhận thông báo của cả ba môn trên VPS, `/stop` để dừng. Danh sách riêng trên web không thay đổi đăng ký Telegram.

## Sổ lớp · MyDTU 1.2.0

[Tiện ích Chrome](extension/) kiểm tra hai ô **Mã Đăng ký** và **Mã xác nhận** trên trang đăng ký học phần. Thông báo của Sổ lớp cho biết cả hai ô đã nhập được. Để biết lớp còn chỗ hay không, xem bảng lịch học.

1. Tải mã nguồn và giải nén. Trên Chrome 106 trở lên, mở `chrome://extensions`, bật **Chế độ dành cho nhà phát triển**, bấm **Tải tiện ích đã giải nén** rồi chọn thư mục `extension` chứa `manifest.json`.
2. Mở trang đăng ký đúng học kỳ trên MyDTU rồi mở Sổ lớp. Nếu thiếu ô, bấm **Bắt đầu theo dõi** và giữ tab mở. Tiện ích kiểm tra thay đổi trên trang, thử bấm lại liên kết **Đăng ký Lớp** cùng kỳ khoảng mỗi phút và tự dừng khi đủ hai ô. Bấm **Dừng theo dõi** để dừng sớm.
3. Khi trang lỗi hoặc mất liên kết, tiện ích có thể mở lại cùng học kỳ tối đa ba lần, với khoảng chờ 1, 2 và 4 phút. Chọn **Khôi phục ở tab mới** để giữ nguyên tab cũ khi chưa bật theo dõi.

Tiện ích lưu mã lớp trên máy. Người dùng tự đăng nhập, nhập CAPTCHA và gửi đăng ký trực tiếp trên MyDTU. [Thông báo của ĐH Duy Tân, trang 3](https://files01.duytan.edu.vn/svruploads/set-duytan/639328374030696271-kehoachdangkitinchihk22627.pdf#page=3) quy định chỉ dùng công cụ được trường cho phép để đăng nhập hoặc đăng ký học phần.

Để kiểm thử ngoại tuyến bằng Node.js 22, chạy từ thư mục gốc của repo.

```sh
node --test tests/check.test.mjs tests/watch-page.test.mjs tests/worker.test.mjs
node tests/preview.mjs
```

Mở địa chỉ cục bộ in ra, thêm `?case=broken` để mô phỏng lỗi 502 hoặc `?case=retry` để thử liên kết. Bấm **Bắt đầu theo dõi** để xem chuyển từ 0/2 sang 2/2. Trang thử dùng dữ liệu giả, mô phỏng API Chrome và không gửi yêu cầu đến MyDTU.

## Cập nhật trực tiếp

**VPS · 0,5 s** bật sẵn. Khi có người xem, máy chủ đọc lịch từng môn độc lập với chu kỳ mục tiêu 500 ms. Lượt sau chờ lượt trước hoàn tất. Khi DTU giới hạn kết nối, máy chủ tạm dừng và thử lại. Mọi người dùng chung kết quả nên số người xem không làm tăng số lần đọc DTU.

Web nhận dữ liệu qua HTTPS bằng Server-Sent Events. Máy chủ gửi lịch khi có thay đổi và gửi thời điểm kiểm tra giữa các lần thay đổi. Khi mất kết nối, trang dùng lịch **Định kỳ** và tự thử kết nối lại. Máy Windows có thể tắt khi xem web. Tắt mục VPS để chỉ xem lịch định kỳ.

Chọn **Nhập / sửa mã** để dán mã hoặc nạp tệp văn bản rồi **Lưu danh sách**. Danh sách lưu riêng trong trình duyệt trên thiết bị, không gửi đến máy chủ. Xóa dữ liệu trang sẽ xóa danh sách. Có thể thêm hoặc bỏ từng mã ngay trên bảng.

Chọn môn để xem các lớp, số ĐVHT, phòng học và ngày bắt đầu – kết thúc theo tuần học DTU (tuần 21 bắt đầu ngày 28/12/2026). Mỗi trang hiển thị tối đa 20 lớp sau khi lọc.

Trang độc lập lấy thông tin từ [lịch học công khai của DTU](https://courses.duytan.edu.vn/Sites/Home_ChuongTrinhDaoTao.aspx?p=home_coursesearch). Tìm theo mã, lớp hoặc giảng viên có dấu hoặc không dấu. Bấm mã để sao chép và tên lớp để kiểm tra lịch, phòng học và tuần hủy.

GitHub Actions dự kiến đọc lịch mỗi 15 phút và khi cập nhật nhánh `main`. Tác vụ có thể chạy trễ. Nếu đọc lịch thất bại, trang giữ bản đã xuất trước đó. Mốc thời gian trên trang là giờ Việt Nam. Nút tải lại kiểm tra bản đã xuất và thử kết nối lại với VPS nếu đã bật. Xác nhận chỗ trống trên [MyDTU](https://mydtu.duytan.edu.vn/) khi đăng ký.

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
