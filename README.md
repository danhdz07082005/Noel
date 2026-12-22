# 🎄 Noel Atelier — Phòng Tranh Đêm Đông Tương Tác 3D

Món quà nghệ thuật tương tác 3D **100% xử lý tại máy người dùng** (không backend, không upload ảnh). Tải tối đa **5 tấm ảnh** (chọn `Fill` hoặc `Fit` nguyên ảnh) treo lên **dây đèn Giáng sinh Polaroid** giữa nền bokeh tuyết rơi, biến hóa thành **Tranh Vẽ XDoG 2 pha**, **Pixel Art Bayer 4×4**, hoặc **Color ASCII** siêu nhẹ — điều khiển bằng **3 cử chỉ bàn tay chắc tay** hoặc chuột/phím.

## Điểm nhấn nghệ thuật
- **Tranh Vẽ Tay XDoG + Tự vẽ 2 pha (Mặc định):** Nét biên khuôn mặt mọc ra tự nhiên trước → màu nước ấm loang từ tâm khuôn mặt ra giấy kem.
- **Pixel Art chuẩn Bayer 4×4 Dithering:** Chuyển sắc caro tinh tế, màu Noel ấm.
- **Color ASCII (~35 dòng):** Vẽ sẵn 1 lần ra texture, 0% tốn GPU mỗi frame, giữ rõ mặt và màu gốc.
- **Sân khấu Winter Atelier:** Dây đèn Giáng sinh 19 bóng ấm + khung Polaroid giấy kem + 40 đốm bokeh mờ + tuyết lượn hình số 8 dạt theo hướng tay vẫy.
- **3 cử chỉ bàn tay trực giao:**
  - `✋ Tay mở di chuyển` → Đốm sáng đom đóm + thổi dạt tuyết + lướt bộ tranh.
  - `🤏 Chụm ngón cái + trỏ` → Sợi dây ánh sáng đàn hồi kéo tấm ảnh ra giữa, làm dây đèn võng theo & ảnh kế bên đung đưa nhẹ.
  - `✊ → ✋ Nắm rồi xòe` → Bung tuyết & chạy lại màn tự vẽ 2 pha.
- **Dự phòng chuột & phím:** Kéo trực tiếp lên tranh để kéo dây, `← →` lướt tranh, `1 / 2 / 3` đổi `Tranh Vẽ / Pixel Art / ASCII Màu`, `Space` vẽ lại, `H` gợi ý, `Esc` thoát.

## Chạy trên máy (không cần cài Rust)
```bash
npm install
npm run dev
```
