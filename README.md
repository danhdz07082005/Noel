# 🎄 Noel Sketch — Bộ Tranh Ký Ức Tương Tác 3D

Món quà nghệ thuật tương tác 3D **100% xử lý tại máy người dùng** (không backend, không upload ảnh). Tải lên tối đa **5 tấm ảnh**, biến hóa tức thì thành **Tranh Vẽ Sáng (tự vẽ từng nét)**, **Sơn Dầu** hoặc **Pixel Art** vẫn giữ nguyên 100% chi tiết khuôn mặt — điều khiển bằng **cử chỉ tay như cầm sợi dây kéo ảnh & vẽ cọ ánh sáng**, hoặc chuột/phím.

## Tính năng chính
- **3 phong cách nghệ thuật chạy 100% trên GPU (GLSL Shader, nhẹ máy yếu):**
  - `Tranh Vẽ` *(Mặc định)*: Sobel ink + gạch nét chéo + hiệu ứng tự vẽ dần từ phác thảo lên tranh đầy đủ.
  - `Sơn Dầu`: Bộ lọc Kuwahara 4 góc siêu nhẹ giữ sắc nét mắt/môi.
  - `Pixel Art`: Khối pixel lung linh phong cách retro.
- **Tối đa 5 tấm ảnh cá nhân hóa:** Tự cắt tỉ lệ 4:5 ưu tiên khuôn mặt, mặc định **không có chữ cứng**.
- **Cử chỉ tay trực quan (MediaPipe + One Euro Filter):**
  - `☝️ Ngón trỏ` → Vẽ vệt cọ ánh sáng trong không gian & chiếu sáng bức tranh.
  - `🤏 Chụm ngón cái + trỏ` → Nối **sợi dây ánh sáng đàn hồi** vào tấm ảnh gần nhất để kéo đi / kéo gần xem chi tiết.
  - `✋ Xòe tay lướt ngang` → Cuộn dải tranh trái / phải.
  - `✊ → 🖐️ Nắm rồi xòe` → Bung tuyết & chạy lại hiệu ứng tự vẽ tranh.
- **Dự phòng chuột & phím giống hệt tay:** Rê chuột vẽ cọ sáng, giữ chuột kéo ảnh bằng sợi dây sáng, `← →` chuyển ảnh, `1 / 2 / 3` đổi phong cách, `Space` vẽ lại, `H` gợi ý, `Esc` thoát.
- **Xuất hộp quà `.html` nhẹ** + tự deploy **GitHub Pages** + build **Windows `.exe` (Tauri v2)** trên GitHub Actions.

## Chạy trên máy (không cần cài Rust)
```bash
npm install
npm run dev
```
