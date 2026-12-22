# 📖 Noel Book — Cuốn Sách Thắp Nến Giáng Sinh 3D

Món quà Giáng sinh 3D **100% xử lý tại máy người dùng** (không backend, không upload ảnh, không gắn chữ cứng). Tải tối đa **5 tấm ảnh** vào một **Cuốn Sách Cổ Tích Bìa Nhung Viền Vàng** — dùng chính **5 đầu ngón tay làm 5 ngọn nến thật** soi sáng trang giấy, vuốt tay lật từng trang cong mềm, và mở trang cuối để **Cây Thông Ánh Sáng 3D** nở bừng lên từ gáy sách!

## Kịch bản 3 hồi
1. **Hồi I — Đánh thức cuốn sách:** Cuốn sách bìa nhung đóng kín giữa đêm tuyết rơi, ánh sáng vàng ấm len theo gáy sách. Vuốt tay hoặc bấm vào sách để mở bìa.
2. **Hồi II — Những trang ký ức sống:**
   * **5 đầu ngón tay = 5 ngọn nến ấm** (`MediaPipe landmarks 4, 8, 12, 16, 20`) chiếu sáng thực sự lên mặt giấy & bức ảnh; nắm tay tắt nến, mở tay bừng sáng.
   * **Lật trang cong 3D mượt bằng Vertex Shader** + âm thanh giấy sột soạt & chuông ngũ cung.
   * **3 phong cách nghệ thuật giữ rõ khuôn mặt:** `Tranh Vẽ XDoG 2 pha`, `Pixel Art Bayer 4×4`, `ASCII Màu`.
   * **Màu không gian tự chuyển mood** theo màu chủ đạo từng trang ảnh + tiểu cảnh pop-up giấy vàng bật đứng từ gáy sách.
3. **Hồi III — Trang cuối (Cây Thông Ánh Sáng):** Cây thông xoắn ốc 3D bằng hạt mang chính màu từ các bức ảnh + ngôi sao đỉnh phát sáng bằng **Selective HDR `UnrealBloomPass`** (chỉ nến, sao và cây tỏa hào quang — khuôn mặt trong ảnh không bao giờ cháy!).

## Điều khiển
* **Bằng tay:** Giơ 1–5 ngón thắp 1–5 ngọn nến · Vuốt ngang lật trang · `🤏` Chụm ngón cúi gần ngắm ảnh · `✊` Tắt nến.
* **Bằng chuột / phím:** Rê chuột soi nến · Bấm hoặc kéo ngang lật trang · `← →` lật trang · `Space` mở/đóng Cây Thông Ánh Sáng · `1/2/3` đổi phong cách · `H` gợi ý · `Esc` thoát.

## Chạy trên máy (không cần cài Rust)
```bash
npm install
npm run dev
```
