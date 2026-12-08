# Hướng dẫn cài đặt và chạy dự án với MySQL trên XAMPP

Tài liệu này hướng dẫn từng bước cách cấu hình cơ sở dữ liệu MySQL bằng **XAMPP** trên máy cá nhân để chạy hệ thống thi trắc nghiệm trực tuyến (**database: `thi_trac_nghiem`**).

> **Lưu ý quan trọng về cấu trúc thư mục:** Toàn bộ mã nguồn website, server, cấu hình và tệp dữ liệu nằm trong thư mục **`DataBase/`**. Mọi câu lệnh cài đặt, chuyển dữ liệu và chạy server (`npm install`, `npm run migrate`, `npm run dev`, `npm run build`) đều phải chạy **bên trong thư mục `DataBase/`**.

---

## Bước 1: Cài đặt và khởi động XAMPP

1. Tải và cài đặt **XAMPP** (hỗ trợ Apache + MariaDB/MySQL + phpMyAdmin) nếu máy chưa có.
2. Mở **XAMPP Control Panel**.
3. Tại dòng **Apache**, bấm **Start** (cổng mặc định `80` / `443`) để mở giao diện quản trị phpMyAdmin.
4. Tại dòng **MySQL**, bấm **Start** (cổng mặc định `3306`) và chờ trạng thái chuyển sang nền xanh lá **Running**.

> **Lưu ý:** Nếu cổng `3306` bị phần mềm MySQL khác chiếm dụng, hãy tắt dịch vụ MySQL đó hoặc đổi cổng trong XAMPP và cập nhật lại `DB_PORT` trong tệp `DataBase/.env`.

---

## Bước 2: Mở phpMyAdmin

1. Trên **XAMPP Control Panel**, bấm nút **Admin** ở dòng **MySQL**, hoặc mở trình duyệt và truy cập:
   ```
   http://localhost/phpmyadmin
   ```
2. Bạn **không bắt buộc phải tạo database thủ công** vì khi chạy `npm run migrate` hoặc `npm run dev` bên trong thư mục `DataBase/`, server sẽ tự động tạo database `thi_trac_nghiem` (chuẩn `utf8mb4_unicode_ci`) cùng toàn bộ 33 bảng quan hệ.
3. *(Tùy chọn - Import thủ công)* Nếu muốn tạo bảng trước bằng tay qua phpMyAdmin:
   - Vào tab **Import** (Nhập) trong phpMyAdmin.
   - Chọn tệp **`DataBase/database.sql`**.
   - Bấm **Import** (Thực hiện) ở cuối trang để tạo toàn bộ bảng với bảng mã `utf8mb4_unicode_ci`.

---

## Bước 3: Di chuyển vào thư mục `DataBase` và cấu hình tệp `.env`

Mở Terminal / Command Prompt tại thư mục gốc dự án, di chuyển vào bên trong thư mục **`DataBase`**, sau đó tạo tệp `.env` từ tệp mẫu `.env.example`:

- **Windows (Command Prompt):**
  ```cmd
  cd DataBase
  copy .env.example .env
  ```
- **macOS / Linux / Git Bash:**
  ```bash
  cd DataBase
  cp .env.example .env
  ```

Kiểm tra nội dung phần MySQL trong tệp `DataBase/.env` (khớp mặc định XAMPP):
```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=thi_trac_nghiem
```
*(Mặc định tài khoản `root` trên XAMPP có mật khẩu để trống `DB_PASSWORD=`.)*

---

## Bước 4: Cài thư viện, chuyển dữ liệu và chạy server (bên trong `DataBase/`)

Hãy chắc chắn Terminal đang đứng **bên trong thư mục `DataBase/`** (`cd DataBase`), sau đó chạy lần lượt các lệnh sau:

1. **Cài đặt các gói phụ thuộc (bao gồm `mysql2`, `bcryptjs`, `dotenv`):**
   ```bash
   cd DataBase
   npm install
   ```
   *(Nếu bạn đã `cd DataBase` ở Bước 3 rồi thì không cần `cd DataBase` lại.)*

2. **Chuyển dữ liệu hiện có từ `DataBase/.data/realtime-store.json` sang MySQL:**
   ```bash
   npm run migrate
   ```
   - Lệnh này đọc `DataBase/.env`, kết nối MySQL trên `localhost:3306`, tự tạo database `thi_trac_nghiem` và toàn bộ bảng nếu chưa có.
   - Import toàn bộ dữ liệu mẫu & dữ liệu hiện có (tài khoản được băm mật khẩu an toàn bằng `bcrypt`, tệp đính kèm lớn được lưu vào thư mục `DataBase/uploads/`).
   - Các bản ghi đã tồn tại trong MySQL sẽ được tự động bỏ qua (chạy lại nhiều lần không gây trùng lặp).

3. **Khởi động server phát triển:**
   ```bash
   npm run dev
   ```
   - Truy cập ứng dụng tại: `http://localhost:3000`
   - Kiểm tra trạng thái kết nối DB qua endpoint: `http://localhost:3000/api/health` (trường `"storageMode": "mysql"` xác nhận hệ thống đang đọc/ghi trực tiếp từ MySQL).

4. *(Khi cần build bản production bên trong `DataBase/`)*:
   ```bash
   npm run build
   ```
   *(Tệp tĩnh sau khi build sẽ nằm trong `DataBase/dist/`.)*

---

## Bước 5: Kiểm tra dữ liệu trong phpMyAdmin

1. Mở lại `http://localhost/phpmyadmin`.
2. Ở cột danh sách bên trái, nhấp vào database **`thi_trac_nghiem`**.
3. Kiểm tra các bảng chính đã được tạo và có dữ liệu tiếng Việt hiển thị đúng dấu:
   - `users`: Danh sách tài khoản (cột `password_hash` được băm dạng `$2b$10$...`).
   - `private_classes`, `class_members`, `class_join_requests`, `class_materials`, `class_assignments`, `assignment_submissions`, `class_schedules`, `class_feed_posts`: Lớp học, thành viên lớp, tài liệu, bài tập, bài nộp, lịch học, bảng tin.
   - `questions`, `question_options`, `question_statements`, `question_accepted_answers`, `question_bank_files`: Ngân hàng câu hỏi & danh sách tệp đề/đáp án (file vật lý lưu trong `DataBase/uploads/`).
   - `exams`, `exam_target_classes`, `exam_questions`: Đề thi & cấu trúc câu hỏi từng phần.
   - `exam_submissions`, `submission_question_results`, `submission_violations`, `submission_action_logs`: Kết quả thi, chi tiết chấm điểm từng câu, nhật ký giám sát.
   - `system_config`, `system_logs`, `teacher_alerts`, `support_threads`, `support_messages`: Cài đặt hệ thống, nhật ký, cảnh báo và hỗ trợ trực tuyến.

---

## Khắc phục sự cố thường gặp

- **Thông báo `"Hãy bật MySQL trong XAMPP Control Panel"`:**
  - Mở XAMPP Control Panel và chắc chắn module **MySQL** đang ở trạng thái **Running** trên cổng `3306`.
  - Kiểm tra đúng thông số `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` trong tệp `DataBase/.env`.
- **Chế độ dự phòng (Fallback):**
  - Nếu `DB_HOST` chưa được khai báo trong `DataBase/.env` hoặc không kết nối được tới MySQL, server sẽ tự động dùng lại tệp `DataBase/.data/realtime-store.json` để bản xem thử vẫn hoạt động bình thường.
- **Lỗi font tiếng Việt:**
  - Database và toàn bộ 33 bảng đều thiết lập `CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`. Nếu tạo database trước bằng tay, hãy chọn collation `utf8mb4_unicode_ci`.
