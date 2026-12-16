# Lịch học DTU

[Tra cứu lịch học](https://minhcopilot.github.io/dtu-lich-hoc/) của 12 môn học kỳ II năm học 2026–2027.

Trang mở ở mục **3 môn** theo thứ tự Văn Hóa Trung Hoa, Tiếng Trung Thương Mại và Chủ Nghĩa Xã Hội Khoa Học. Bấm tên môn để xem riêng. Mục **Theo dõi** giữ danh sách cá nhân đã lưu. Nhắn riêng [@tcdtu_bot](https://t.me/tcdtu_bot) lệnh `/start` để nhận thông báo của ba môn, `/stop` để dừng.

Nhập mã môn như `CUL379` để theo dõi mọi lớp của môn, kể cả lớp mới. Có thể kết hợp với mã đăng ký riêng. Khi chuyển lần đầu từ danh sách mã lớp sang mã môn, chọn **Nạp danh sách trước** trong cửa sổ chỉnh sửa để xem lại danh sách cũ rồi bấm lưu nếu muốn khôi phục.

## Cập nhật trên cùng máy

Bật **Windows · 0,5 s** khi đang chạy ứng dụng Windows theo dõi CHI 231, CUL 379 và POS 351. Cho phép kết nối mạng cục bộ nếu trình duyệt hỏi. Khi tab hiển thị, web kiểm tra kết quả quét gần nhất mỗi 500 ms qua `http://127.0.0.1:48731/v1/schedule`. Không gửi danh sách hay thông tin Telegram qua kết nối này.

**Trực tiếp** hiển thị thời điểm bot đọc dữ liệu. **Định kỳ** hiển thị thời điểm tạo bản lịch trên GitHub. Khi ứng dụng ngừng chạy, dữ liệu trễ quá 4 giây hoặc mất kết nối, trang quay về bản định kỳ và thử nối lại sau 10 giây. Những môn khác chỉ có bản định kỳ.

Chọn **Nhập / sửa mã** để dán mã hoặc nạp tệp văn bản rồi **Lưu danh sách**. Danh sách lưu riêng trong trình duyệt trên thiết bị, không gửi đến máy chủ. Xóa dữ liệu trang sẽ xóa danh sách. Có thể thêm hoặc bỏ từng mã ngay trên bảng.

Chọn môn để xem các lớp, số ĐVHT, phòng học và ngày bắt đầu – kết thúc theo tuần học DTU (tuần 21 bắt đầu ngày 28/12/2026). Mỗi trang hiển thị tối đa 20 lớp sau khi lọc.

Trang độc lập lấy thông tin từ [lịch học công khai của DTU](https://courses.duytan.edu.vn/Sites/Home_ChuongTrinhDaoTao.aspx?p=home_coursesearch). Tìm theo mã, lớp hoặc giảng viên có dấu hoặc không dấu. Bấm mã để sao chép và tên lớp để kiểm tra lịch, phòng học và tuần hủy.

GitHub Actions dự kiến đọc lịch mỗi 15 phút và khi cập nhật nhánh `main`. Tác vụ có thể chạy trễ. Nếu đọc lịch thất bại, trang giữ bản đã xuất trước đó. Mốc thời gian trên trang là giờ Việt Nam. Nút tải lại kiểm tra bản đã xuất và thử kết nối lại với Windows nếu đã bật. Xác nhận chỗ trống trên [MyDTU](https://mydtu.duytan.edu.vn/) khi đăng ký.

## Chạy cục bộ

Dùng Python 3.13 trong môi trường ảo.

```sh
python -m pip install -r requirements.txt
python -m unittest
python build.py
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

Mở [trang cục bộ](http://127.0.0.1:8000). Dữ liệu tạo ra trong `site/schedule.json` chỉ được đưa vào bản triển khai, không lưu trong lịch sử Git.
