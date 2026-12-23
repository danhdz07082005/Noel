# 🎄 Noel Orb — Hộp Quà Giáng Sinh 3D Tương Tác Cử Chỉ Tay

Món quà Giáng sinh 3D **100% xử lý tại máy người dùng** (không backend, không tải ảnh lên server, không gắn chữ cứng mặc định). Tải lên 1–5 ảnh cá nhân (**PNG, JPG, WebP, GIF, BMP, AVIF, SVG**), tùy chỉnh bảng màu, rồi điều khiển toàn bộ màn trình diễn 3D bằng **đếm 1–5 ngón tay** trước webcam — hoặc xuất 1 file `.html` offline / `.exe` gửi tặng trực tiếp!

## 5 Trạng thái Biểu diễn 3D (Điều khiển bằng số ngón tay)
| Số ngón tay | Phím tắt | Trạng thái 3D |
| :--- | :---: | :--- |
| **✋ 5 ngón** *(hoặc ✊ nắm tay)* | `Space` | **Cây Thông Noel 3D** 7 tầng xanh ngọc đậm (~52.000 hạt GPU) + Ngôi sao đúc nổi 3D + 7 Hộp quà Luxury PBR + Ảnh treo xoắn ốc |
| **☝️ 1 ngón** *(vẫy/nghiêng trái–phải)* | `Space` / `← →` | **Biển Sao Vàng 3 lớp & Vòng Ảnh** viền vàng ánh kim `RoundedBoxGeometry` (đổi từng ảnh mượt) |
| **✌️ 2 ngón** | `P` | **Ghim & Phóng to Ảnh Cận Cảnh HD** (1024×1280 + GPU Cubic B-Spline & CAS sharpening) |
| **3 ngón** | `F` | **Trái Tim Pha Lê & Trang Sức 3D** (mặt cong ẩn Taubin 3D + Depth/Fresnel shading + nhịp đập lub-dub) |
| **4 ngón** *(vẫy trái–phải lật trang)* | `B` | **Sách Ký Ức 3D** lật trang cong vật lý + khe sáng vàng gáy sách |

* **Phím tiện ích:** `C` (ẩn/hiện ô camera góc nhỏ có đếm số ngón tay) · `M` (bật/tắt hộp nhạc *Silent Night* & *We Wish You a Merry Christmas* tổng hợp 0 KB MP3) · `H` / nút `?` (mở bảng Hướng dẫn) · `Esc` (về màn tùy chỉnh).

## Kiến trúc & Thư mục `src/` (gọn sạch, 20 file ~170 KB)
```text
src/
├── main.ts                  # Điều phối ứng dụng, vòng lặp rAF, phím tắt
├── types.ts                 # Kiểu dữ liệu, 4 bảng màu (Midnight Champagne mặc định), 3 mức chất lượng
├── style.css                # Giao diện kính mờ, PiP góc, Modal hướng dẫn
├── config/defaultGift.ts    # 3 tác phẩm mẫu thủ tục, lời nhắn mặc định trống
├── core/
│   ├── imagePreprocess.ts   # Progressive Step-Down HD 1024×1280 (mọi định dạng ảnh ≤ 25 MB)
│   ├── audioEngine.ts       # Hộp nhạc Giáng sinh 2 bè Web Audio API (0 KB MP3)
│   ├── asciiRenderer.ts     # Texture ASCII màu cho tùy chọn trong Sách 3D
│   └── giftExporter.ts      # Xuất 1 file .html offline chứa sẵn bộ ảnh
├── scene/
│   ├── bookScene.ts         # WebGLRenderer, RoomEnvironment IBL, FogExp2, Bloom threshold 1.0
│   ├── magicShow.ts         # 52.000 hạt GPU (44k tán lá + nền/dây/đèn) + Cubic B-Spline CAS
│   ├── luxuryOrnaments.ts   # 3 batch InstancedMesh PBR + 7 hộp quà RoundedBox + Ngôi sao đúc 3D
│   ├── bookShaders.ts       # Shader uốn trang sách & tuyết rơi
│   └── bookFinale.ts        # Khe sáng gáy sách & cây ánh sáng trang cuối
├── vision/
│   ├── handTracker.ts       # MediaPipe HandLandmarker (đếm 0–5 ngón + PiP sáng rõ)
│   └── gestureFsm.ts        # OneEuroFilter + chống rung 360ms + Velocity Lock 400ms
└── ui/                      # openOverlay.ts · createPanel.ts · performHud.ts · guideModal.ts
```

## Chạy cục bộ & Đóng gói
```bash
npm install
npm run dev          # Chạy dev trên http://localhost:5173
npm run build:gift   # Đóng gói mẫu 1 file .html (dist-gift/index.html)
npm run build        # Build production web (dist/)
```
* **Windows `.exe` (Tauri v2):** Tự động build trên GitHub Actions Windows runner (`.github/workflows/build-tauri-exe.yml`) — không cần cài Rust trên máy cá nhân.
* **Offline & Tự bảo vệ hiệu năng:** Bản Web (`dist/`) và Windows `.exe` đã đóng gói sẵn mô hình MediaPipe WASM + `hand_landmarker.task` trong `models/` (tự chạy offline 100% cả cử chỉ tay, có CDN dự phòng cho bản 1 file `.html`). Kèm bộ tự hạ chất lượng về mức `Nhẹ` nếu `< 24 FPS` và cảnh báo thiếu sáng trong ô camera góc.
