# CMMS Bảo Trì — Quản lý thiết bị và sửa chữa

Ứng dụng frontend quản lý bảo trì/sửa chữa thiết bị điện tử, xây dựng bằng Vite, React và JavaScript. Các màn hình dùng chung layout/component, có điều hướng theo vai trò và responsive trên laptop, tablet, điện thoại.

## Chạy dự án

- Cài dependencies: `npm install`
- Chạy môi trường phát triển: `npm run dev`
- Build production: `npm run build`
- Kiểm tra lint: `npm run lint`

## Vai trò và màn hình

- Quản trị viên: dashboard, thiết bị, vật tư, yêu cầu sửa chữa, lệnh công việc, người dùng, báo cáo, cài đặt.
- Quản lý: dashboard, thiết bị, vật tư, yêu cầu sửa chữa, lệnh công việc, báo cáo.
- Người dùng thiết bị: dashboard, thiết bị, yêu cầu sửa chữa.
- Kỹ thuật viên: dashboard, thiết bị, lệnh công việc.

Sau khi đăng nhập, vai trò trên giao diện được xác định từ tài khoản và không thể chuyển sang vai trò khác bằng bộ chọn giả lập.

## Cấu trúc chính

```text
src/
├── app/                 # Khai báo routes và ứng dụng
├── assets/              # Hình ảnh, biểu tượng
├── components/          # Component dùng chung và layout
├── config/              # Cấu hình vai trò, menu, dashboard
├── context/             # Context dùng chung (xác thực)
├── features/            # Dashboard, thiết bị, yêu cầu, lệnh việc, người dùng...
├── hooks/               # React hooks dùng chung
├── pages/               # Màn hình vai trò
├── services/api/        # API client và các endpoint theo domain
├── styles/              # CSS toàn cục
└── utils/               # Hàm tiện ích
```

## Kết nối API

Frontend mặc định gọi API gateway tại `/api` (phù hợp khi chạy qua proxy cùng host). Có thể đặt `VITE_API_BASE_URL`, ví dụ `http://localhost:3000/api`, để gọi gateway trực tiếp. Đăng nhập bằng tên đăng nhập và mật khẩu; access token được lưu trong trình duyệt và tự gửi dưới dạng Bearer token cho các API cần xác thực.

Các màn hình thiết bị, vật tư, yêu cầu sửa chữa, lệnh công việc và người dùng đọc/ghi dữ liệu qua `src/services/api/`. Bảng thiết bị dùng bộ lọc `findAll` của backend, sắp xếp trực tiếp trên trang hiện tại; mã thiết bị mở trang chi tiết và lịch sử trạng thái. Dashboard tổng hợp thiết bị, yêu cầu và công việc từ API. Các thao tác được hiển thị theo vai trò hiện được backend hỗ trợ; gateway hiện chưa đăng ký API báo cáo nên trang báo cáo vẫn là khu vực chờ kết nối.

## Xuất cây thư mục Windows

Chạy `show-tree.cmd` để ghi cấu trúc project ra `PROJECT_TREE.md` (bỏ qua `node_modules`, `.git` và `dist`).
