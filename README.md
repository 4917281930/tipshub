# Tips Hub — Lưu Trữ Kiến Thức Cá Nhân

Một trang web nhỏ gọn, tối giản và cao cấp (premium dark theme) để lưu trữ nhanh các tips hữu ích học được về bất kỳ chủ đề gì (Crypto, AI, Code, Đời sống...).

## 🌟 Tính Năng
- **Trang chủ công khai**: Ai cũng có thể truy cập để xem danh sách tips, tìm kiếm theo từ khóa và lọc theo chủ đề (category).
- **Đa ngôn ngữ (VI/EN)**: Cho phép chuyển đổi linh hoạt giữa Tiếng Việt và Tiếng Anh qua nút chuyển đổi ở thanh menu.
- **Tự động dịch thuật (OpenAI API)**: Tự động dịch tiêu đề và nội dung sang Tiếng Anh khi tạo mới hoặc sửa bài (nếu nội dung Tiếng Việt thay đổi) bằng model `gpt-5.4-mini` (hoặc cấu hình tùy chọn trong `.env`).
- **Cho phép sửa tay bản dịch**: Hỗ trợ admin tinh chỉnh trực tiếp tiêu đề và nội dung bản dịch tiếng Anh thông qua tab English trong modal để đảm bảo độ chính xác.
- **Dịch hàng loạt & Chạy lại**: Cung cấp nút "Dịch tất cả chưa dịch" tại admin panel và một script dòng lệnh để dịch nhanh tất cả các tip cũ chưa có bản dịch.
- **Bảo mật và tin cậy**: Nếu quá trình gọi OpenAI API gặp sự cố (timeout, sai key...), hệ thống vẫn lưu bài bình thường với trạng thái `failed`, không gây gián đoạn công việc đăng bài.
- **Trang quản trị (Ẩn tại `/admin`)**: Được bảo mật nghiêm ngặt qua **2 lớp xác thực**: Xác thực mã bảo mật TOTP (Google Authenticator) + Mật khẩu quản trị.
- **Bảo mật chuyên sâu (Harden Security)**:
  - **Cookie Session HttpOnly/Secure/Strict**: Các cookie session chỉ được truyền qua giao thức HTTPS bảo mật, ngăn chặn tối đa mã độc Javascript truy cập (XSS) và ngăn chặn giả mạo liên kết chéo.
  - **Session Timeout theo Inactivity (Sliding Expiration)**: Phiên làm việc của Admin tự động hết hạn nếu không có hoạt động trong 2 giờ liên tục. Mọi hành động tương tác (gọi API, tải trang, CRUD...) sẽ tự động gia hạn thêm 2 giờ. Phiên làm việc bị hủy lập tức trên server khi bấm Đăng xuất.
  - **CSRF Protection**: Tự động bảo vệ chống tấn công giả mạo yêu cầu chéo trang cho toàn bộ API thêm/sửa/xoá tip bằng mã CSRF Token duy nhất liên kết với session, tự động gửi kèm ở frontend và xác thực nghiêm ngặt ở backend.
  - **Production Error Masking**: Khi xảy ra lỗi server (500), hệ thống ẩn toàn bộ stack trace chi tiết đối với client (chỉ hiển thị thông báo chung để bảo mật thông tin nội bộ), đồng thời ghi nhận nhật ký lỗi đầy đủ (request context + stack trace) trên máy chủ để hỗ trợ debug.
- **Tốc độ tối đa & siêu nhẹ**: Không dùng framework nặng, không cần build step, backend sử dụng Express và SQLite built-in (`node:sqlite`) có sẵn của Node.js giúp chạy cực kỳ nhanh và dễ bảo trì.

---

## 📂 Cấu Trúc Thư Mục
```text
personal-tips-hub/
├── public/                 # Các tài nguyên tĩnh (Client-side)
│   ├── style.css           # CSS giao diện Premium Dark Theme & Translation Badge
│   ├── app.js              # Xử lý trang chủ (Search, Filter, Language swap)
│   ├── detail.js           # Xử lý trang chi tiết (Language swap)
│   ├── login.js            # Xử lý trang login admin (Flow TOTP + Password)
│   └── admin.js            # Xử lý trang quản lý (CRUD, CSRF & Dịch thuật)
├── views/                  # Giao diện trang HTML
│   ├── index.html          # Trang chủ công khai
│   ├── login.html          # Trang đăng nhập admin (2 bước)
│   ├── tip-detail.html     # Trang chi tiết tip
│   └── admin.html          # Bảng điều khiển quản lý tips
├── .env                    # Lưu cấu hình môi trường (Mật khẩu, Port, JWT Secret, TOTP Secret, OpenAI Key)
├── .env.example            # Bản mẫu cấu hình môi trường
├── server.js               # Mã nguồn backend chính Express, SQLite DB logic, Sliding Sessions & APIs
├── generate-totp-secret.js # Script tạo mã secret key để thiết lập TOTP 2FA
├── translate-legacy-tips.js# Script chạy một lần để dịch hàng loạt các tips cũ
├── package.json            # Các thư viện phụ thuộc và scripts
└── database.db             # File SQLite Database (tự động khởi tạo khi chạy)
```

---

## 🚀 Hướng Dẫn Chạy Dự Án (Chạy Local)

### 1. Cài đặt dependencies
Truy cập thư mục dự án và chạy lệnh sau để cài đặt các thư viện cần thiết:
```bash
npm install
```

### 2. Thiết lập cấu hình trong `.env`
Nhập các giá trị cấu hình của bạn trong file `.env`. Nếu chưa có file `.env`, bạn có thể sao chép từ `.env.example`:
```bash
cp .env.example .env
```
Mở file `.env` lên và điều chỉnh các biến sau:
- **`PORT`**: Port chạy server (mặc định là `3000`).
- **`ADMIN_PASSWORD`**: Mật khẩu để bạn đăng nhập vào trang `/admin` (mặc định ban đầu là `admin123`).
- **`JWT_SECRET`**: Một chuỗi ký tự ngẫu nhiên bất kỳ dùng để mã hóa phiên đăng nhập. Bạn nên đổi thành một chuỗi bảo mật hơn.
- **`ADMIN_TOTP_SECRET`**: Khóa bí mật (Secret Key) để xác thực mã TOTP từ Google Authenticator (xem hướng dẫn tạo ở Bước 3).
- **`OPENAI_API_KEY`**: API key của tài khoản OpenAI của bạn để thực hiện tự động dịch.
- **`OPENAI_MODEL`**: Model sử dụng để dịch (mặc định ban đầu là `gpt-5.4-mini`).

### 3. Thiết lập xác thực 2 lớp TOTP (Cổng chặn số 1)
Bạn cần chạy script một lần để khởi tạo khóa bí mật:
```bash
node generate-totp-secret.js
```
Terminal sẽ in ra chuỗi có định dạng như: `ADMIN_TOTP_SECRET=KL3X4FB24VBWZESHO7L36ISHEMOQYIW4`.
1. Sao chép chuỗi khóa bí mật này và dán vào biến `ADMIN_TOTP_SECRET` trong file `.env`.
2. Mở ứng dụng **Google Authenticator** trên điện thoại, thêm tài khoản mới bằng cách chọn **"Nhập khóa thiết lập"** (Enter setup key) với khóa là chuỗi bí mật trên.
3. Khi bạn truy cập trang `/admin`, hệ thống sẽ yêu cầu nhập mã xác thực 6 số trên ứng dụng trước khi hiện form nhập mật khẩu.

### 4. Dịch tất cả tips cũ chưa có bản dịch (Nếu có)
Nếu bạn có sẵn các tips cũ trước khi tích hợp hệ thống dịch, hãy chạy script sau một lần để dịch tự động tất cả các bài đó sang Tiếng Anh:
```bash
node translate-legacy-tips.js
```

### 5. Chạy thử nghiệm môi trường Phát triển (Dev)
Để chạy dự án ở chế độ phát triển (tự động khởi động lại server khi bạn lưu file nhờ tính năng `--watch` mặc định của Node.js):
```bash
npm run dev
```

Server sẽ khởi động và thông báo:
```text
=================================================
🚀 Tips Hub Server đang chạy tại: http://localhost:3000
🛡️  Trang admin (ẩn): http://localhost:3000/admin
📂 Database SQLite: /home/vity/test/database.db
=================================================
```

---

## 💡 Thông Tin Sử Dụng
- **Trang chủ công khai**: [http://localhost:3000](http://localhost:3000)
- **Trang Admin quản trị**: [http://localhost:3000/admin](http://localhost:3000/admin) (Hoặc click vào chữ `Admin Panel` nhỏ dưới cùng footer trang chủ).
- **Quy trình đăng nhập Admin**: Nhập mã TOTP từ điện thoại hợp lệ -> Hiện form mật khẩu -> Nhập mật khẩu thành công -> Vào bảng quản trị.
- **Database**: File database SQLite được tạo ngay tại thư mục gốc với tên `database.db`. Dự án sẽ tự động nạp sẵn 3 tips mẫu ban đầu nếu phát hiện database trống để bạn tiện quan sát giao diện.
- **Nút chuyển đổi ngôn ngữ**: Được tích hợp ở góc trên bên phải trang chủ, cho phép chuyển đổi tức thì giao diện và nội dung các tips sang Tiếng Anh. Bài nào chưa dịch xong sẽ hiển thị bản gốc kèm nhãn `Translation pending`.
