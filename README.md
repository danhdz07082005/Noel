# 🎄 Noel Orb — Quả Cầu Ký Ức Tương Tác 3D

Món quà nghệ thuật tương tác 3D **100% xử lý tại máy người dùng** (không backend, không upload ảnh cá nhân). Tự tải 2 ảnh riêng để biến thành một quả cầu sợi sáng **xoay 0° hiện ảnh 1, xoay 90° biến hình thành ảnh 2**, điều khiển bằng **cử chỉ bàn tay** hoặc chuột/phím.

## Tính năng chính
- **Hybrid Morphing 2 góc nhìn:** Xoay `0° / 180°` hiện rõ Ảnh 1, xoay `±90°` biến hình sắc nét thành Ảnh 2, ở giữa xoáy thành quả cầu tinh vân sợi sáng.
- **Nam châm khóa góc (Hysteresis):** Tự hút êm ở `±8°`, chỉ nhả khi vượt `±12°`, kèm tiếng chuông ngũ cung (Web Audio).
- **2 chế độ tách biệt:** `Create` (kéo ảnh, chỉnh độ nổi nét / viền tròn, bảng màu, lời nhắn ẩn tùy chọn — mặc định trống) và `Perform` (toàn màn hình, không chuột).
- **4 cử chỉ bàn tay trực giao (MediaPipe + One Euro Filter):**
  - `Bàn tay mở + di chuyển` → Xoay quả cầu & kéo sợi sáng sống
  - `Chụm ngón cái + trỏ` → Zoom / Focus
  - `Nắm tay → xòe mở` → Gom năng lượng rồi bung nổ tuyết / tái hợp
  - `2 tay tách xa` *(tùy chọn, tắt ở mức Thấp)* → Mở lớp bí mật & hộp nhạc
- **Xuất hộp quà `.html` nhẹ:** Nén ảnh + cấu hình vào 1 file duy nhất gửi người nhận. Offline chạy đủ ảnh + 3D + âm thanh + chuột/phím; webcam tải MediaPipe qua CDN khi có mạng.
- **Dự phòng đầy đủ:** Kéo chuột / mũi tên `← →` xoay, `Space` bung tuyết, `R` về giữa, `H` gợi ý, `Esc` thoát.

## Chạy trên máy (không cần cài Rust)
```bash
npm install
npm run dev
```

## Build & Phát hành (GitHub Actions)
- **GitHub Pages:** Tự deploy mỗi khi push lên `main` (vào *Settings → Pages → Source: GitHub Actions* lần đầu).
- **Windows `.exe` (Tauri v2):** Vào tab *Actions → Build Windows EXE (Tauri v2) → Run workflow* (hoặc đẩy tag `v1.0.0`).
  - *Lưu ý SmartScreen:* File `.exe` chưa ký số có thể hiện cảnh báo Windows lần đầu mở — bấm *More info → Run anyway*.
  - Hoặc gửi thẳng link GitHub Pages / file `.html` xuất ra để người nhận mở ngay không cần cài.
