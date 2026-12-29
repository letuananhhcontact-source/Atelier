# Cài đặt Atelier trên Windows x64

[Giới thiệu](README.md) · [Hướng dẫn sử dụng](HUONG-DAN.md)

## Chạy từ bản phát hành

1. Mở [bản phát hành 1.14.11](https://github.com/letuananhhcontact-source/Atelier/releases/tag/v1.14.11). Bạn có thể tải ứng dụng mà không cần đăng nhập GitHub.
2. Tải [Atelier-1.14.11-Windows-x64.zip](https://github.com/letuananhhcontact-source/Atelier/releases/download/v1.14.11/Atelier-1.14.11-Windows-x64.zip) trong mục Assets. Hai mục Source code là mã nguồn. Gói ứng dụng chưa được ký số. Kiểm tra nguồn tải và đối chiếu SHA-256 với ghi chú phát hành trước khi mở. Trong PowerShell tại thư mục chứa tệp, chạy `Get-FileHash .\Atelier-1.14.11-Windows-x64.zip -Algorithm SHA256`.
3. Giải nén toàn bộ vào một thư mục riêng. Giữ `Atelier.exe`, `resources`, `locales` và các DLL cùng nhau. Nếu đã có Atelier, sao lưu dữ liệu rồi thoát hẳn bản đang chạy từ khay hệ thống trước khi dùng bản khác. Các bản có thể dùng chung hồ sơ người dùng.
4. Mở **Atelier.exe**. Chọn biểu tượng bánh răng, vào **Tự động & quyền**, kiểm tra quyền ghi tệp, tự khởi động, chạy nền và thư mục làm việc. Với hồ sơ mới, thư mục mặc định nằm trong **Documents → Atelier → Workspace**. Bạn có thể chọn thư mục khác.
5. Vào **Kết nối**, thiết lập một dịch vụ hoặc chọn mô hình cục bộ đã cài. Thử bằng câu hỏi ngắn, sau đó thử [tạo bảng chấm công](README.md#thử-tạo-bảng-chấm-công) với dữ liệu mẫu.

## Chọn kết nối

Chỉ cần thiết lập nguồn AI bạn muốn sử dụng. Trạng thái và danh sách mô hình phụ thuộc tài khoản, khu vực, hạn mức và dịch vụ tại thời điểm sử dụng.

| Kết nối có trong phiên bản này | Bạn cần chuẩn bị | Lưu ý |
| --- | --- | --- |
| Anthropic trực tiếp | API key có quyền truy cập mô hình | Tìm kiếm web, ảnh, PDF và mức suy luận phụ thuộc mô hình. |
| Snowflake | Account URL và PAT, role và warehouse nếu cần | Có chế độ tự động, SQL và Cortex REST. SQL dùng nội dung trích xuất cho ảnh và PDF. REST cần quyền riêng. |
| Databricks | Workspace URL và PAT của chính workspace | Chọn mô hình khả dụng cho tài khoản. Kiểm tra URL trước khi lưu. |
| NVIDIA NIM | NVIDIA API key | Cấu hình tích hợp cho Kimi K3.1 Pro. |
| Alibaba Model Studio | Workspace ID và API key khu vực Singapore | Cấu hình tích hợp cho Qwen3.7-Max. |
| Pollinations hoặc LLM7 | Xem nhóm **API miễn phí** | Cấu hình gọi không kèm khóa. Đây là dịch vụ bên ngoài, có thể đổi điều kiện sử dụng hoặc ngừng phản hồi. Chỉ thử với nội dung có thể chia sẻ. |
| Local Coding | Máy chủ llama.cpp, mô hình GGUF và GPU tương thích | Xem phần thiết lập bên dưới. Công cụ có thể kết nối mạng dù mô hình chạy trên máy. |

Nhập khóa vào trường kết nối, tránh dán vào tin nhắn. **Lưu & kiểm tra** có thể gửi yêu cầu tính phí. Với Snowflake, **Lưu hồ sơ · không gọi API** chỉ lưu thông tin. Hãy kiểm tra riêng từng mô hình cần dùng. Có thể thêm nhiều hồ sơ và chọn theo cuộc trò chuyện.

Atelier sử dụng cơ chế mã hóa của Windows cho thông tin đăng nhập. Hội thoại, thư mục làm việc, tệp xuất và bản sao trước khi sửa cần được bảo vệ riêng. Vào **Cài đặt → Mở thư mục dữ liệu** để xác định hồ sơ cần sao lưu. Không đưa hồ sơ, khóa, cấu hình MCP cá nhân hoặc thư mục làm việc vào Git.

## Thành phần tùy chọn

### Nhận dạng chữ, âm thanh và video

Để dùng bộ trích xuất cục bộ, chuẩn bị môi trường Python có các thư viện phù hợp với định dạng cần đọc. Bộ xử lý sử dụng Pillow, PyMuPDF, av, imageio-ffmpeg và faster-whisper. Nhận dạng chữ trong ảnh còn cần Windows OCR và gói ngôn ngữ tương ứng. Đặt hai biến môi trường trước khi mở ứng dụng. Thay đường dẫn ví dụ bằng vị trí trên máy.

```powershell
$env:ATELIER_MEDIA_PYTHON = 'C:\Tools\AtelierMedia\Scripts\python.exe'
$env:ATELIER_WHISPER_MODEL = 'C:\Models\whisper-base'
.\Atelier.exe
```

Thư mục Whisper cần chứa mô hình tương thích faster-whisper với tệp `model.bin`. Bản ZIP không chứa mô hình hay môi trường Python. Kiểm tra tài liệu nâng cao có thể cần thêm Microsoft Office, Python, python-docx, python-pptx và PyMuPDF.

### Mô hình chạy trên máy

Với bản đóng gói, đặt thư mục **LocalCoding** cạnh thư mục chứa `Atelier.exe`. Với bản chạy từ mã nguồn, đặt biến `ATELIER_LOCAL_CODING_DIR` trỏ đến thư mục **LocalCoding** trước khi chạy `npm start`.

```text
Atelier/
  App/
    Atelier.exe
    resources/
  LocalCoding/
    local-coding.json
    cuda/
      llama-server.exe
    models/
      qwen2.5-coder-3b-instruct-q4_k_m.gguf
      Qwen3.5-4B-Q4_K_M.gguf
```

Dùng `{"backend":"cuda"}` trong `local-coding.json` cho CUDA. Với Vulkan, đổi giá trị thành `vulkan` và đặt máy chủ trong thư mục `vulkan`. Giữ các thư viện đi kèm máy chủ. Chỉ cần một trong hai tệp mô hình đúng tên. Bản này đặt thiết bị là `CUDA0` hoặc `Vulkan1`, cửa sổ 8.192 token và tối đa 2.048 token đầu ra. Mô hình 4B được cấu hình gọi công cụ. Kiểm tra khả năng tương thích thiết bị nếu máy chủ không khởi động.

### Công cụ MCP và Claude Code

Trong **Cài đặt**, mở phần MCP để thêm cấu hình stdio, HTTP hoặc SSE, hoặc nhập cấu hình Claude Code trên máy. Xem lại lệnh khởi chạy, địa chỉ máy chủ và quyền trước khi bật. Kiểm tra từng kết nối. Các máy chủ và tài khoản dịch vụ cần được thiết lập riêng.

Nếu cần Claude Code, thiết lập Snowflake trước, kiểm tra PAT rồi mở **Cài đặt → Claude Code** để bật cầu nối cục bộ và mở CLI. Việc cài CLI có thể cần Internet. Công cụ này chạy trong terminal riêng và sử dụng quyền của tài khoản đã chọn.

## Dựng lại từ mã nguồn

Môi trường đã dùng để dựng là Windows x64, Node.js 24.14.0 và npm 11.14.1. Mở PowerShell trong thư mục cha dự kiến.

```powershell
git clone https://github.com/letuananhhcontact-source/Atelier.git
Set-Location Atelier
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Ứng dụng Electron mở giao diện trong `dist`. Chạy lại bước build sau khi sửa giao diện. Để kiểm thử và tạo thư mục ứng dụng Windows, thoát ứng dụng đang chạy từ bản mã nguồn rồi dùng các lệnh sau.

```powershell
New-Item -ItemType Directory -Force test-results | Out-Null
npm.cmd test
npm.cmd run package
```

Bản Windows nằm ở `release\win-unpacked\Atelier.exe`. Bộ kiểm thử mặc định dùng dữ liệu mô phỏng và có thao tác thực trên tệp, máy chủ cục bộ và tiến trình kiểm thử. Kiểm thử kết xuất Office là tùy chọn. Một số kịch bản giao diện cần dữ liệu mẫu và môi trường riêng, chẳng hạn biến `ATELIER_ATTACHMENT_FIXTURES` cho bài thử tệp đính kèm.

| Thư mục | Nội dung |
| --- | --- |
| `src/` | Giao diện React và TypeScript |
| `electron/` | Tiến trình chính, kết nối AI, lưu trữ, xử lý tệp, quyền, MCP và xem trước |
| `assets/` | Biểu tượng và ảnh giao diện |
| `tests/` | Kiểm thử, máy chủ giả lập và kịch bản giao diện |
