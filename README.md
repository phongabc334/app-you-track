# YouTrack Desktop

Ứng dụng máy tính (Windows / macOS) giúp nhân sự kỹ thuật quản lý task trên YouTrack của công ty và **được nhắc kịp thời để tránh bị trừ lỗi KI**.

## ⬇️ Tải về

**➡️ [Trang tải bản mới nhất](https://github.com/phongabc334/app-you-track/releases/latest)**

| Hệ điều hành | File cần tải |
| --- | --- |
| Windows 10/11 | `YouTrack Desktop Setup x.y.z.exe` |
| macOS chip Apple (M1/M2/M3/M4) | `YouTrack Desktop-x.y.z-arm64.dmg` |
| macOS chip Intel | `YouTrack Desktop-x.y.z.dmg` |

## Tính năng

- Danh sách task của bạn, đổi trạng thái, đổi hạn, hoàn thành nhanh; bộ lọc đã lưu, lọc theo dự án.
- Tạo task đúng quy định công ty (form theo field của dự án, kiểm tra Estimation ≤ 6 giờ, hạn trong giờ làm việc, việc cha/con, đính kèm file).
- Mô tả và comment soạn thảo dạng rich-text (Visual/Markdown), thả emoji, sửa/xóa comment.
- Nhắc nhở: chưa có việc, việc sắp/đã quá hạn, thiếu thông tin KI, tóm tắt đầu/cuối ngày.
- Thông báo ngay khi được giao việc/bug mới, việc bị mở lại, đổi hạn, comment, @mention (cập nhật tức thì qua SSE như bản web).
- Chạy dưới khay hệ thống, tự khởi động cùng máy.

## Cập nhật

- **Windows:** app tự kiểm tra bản mới, tải ngầm; bạn chỉ cần bấm **Khởi động lại để cập nhật**.
- **macOS:** app báo khi có bản mới và mở trang tải (app chưa ký số nên chưa tự cài được).
- Có thể bấm **Kiểm tra cập nhật ngay** trong Cài đặt.

## Cài đặt & kết nối

1. Cài app, mở **Cài đặt**.
2. Nhập URL YouTrack của công ty và **Permanent token** (YouTrack → Hồ sơ → Account Security → New token).
3. Bấm **Kiểm tra kết nối** rồi **Lưu**. Token được mã hóa bằng kho khóa của hệ điều hành, không gửi đi đâu ngoài máy chủ YouTrack của bạn.

## Lưu ý khi mở lần đầu (app chưa ký số)

- **Windows:** SmartScreen báo cảnh báo → *More info* → *Run anyway*.
- **macOS:** bấm chuột phải vào app → *Open* → *Open*. Nếu báo "đã hỏng", chạy `xattr -cr "/Applications/YouTrack Desktop.app"` trong Terminal.
