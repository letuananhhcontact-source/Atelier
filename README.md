<img src="assets/atelier.png" width="76" alt="Biểu tượng Atelier">

# Atelier

**Trợ lý AI trên Windows cho người làm việc với tài liệu, dữ liệu và mã nguồn.**

Phiên bản 1.14.11 · Windows x64 · Giao diện tiếng Việt

Bạn có một bảng doanh số và cần trình bày kết quả trong cuộc họp sáng mai? Đính kèm bảng vào **Chat** để tìm những con số cần chú ý. Chuyển sang **Work** để tạo báo cáo và slide. Nếu cần một trang tổng hợp để lọc số liệu theo tháng, chuyển sang **Code** và xem thử ngay trong ứng dụng. Cả ba chế độ dùng chung cuộc trò chuyện, nên bạn có thể tiếp tục từ những yêu cầu đã thống nhất.

[Tải bản Windows x64](https://github.com/letuananhhcontact-source/Atelier/releases/download/v1.14.11/Atelier-1.14.11-Windows-x64.zip) · [Hướng dẫn sử dụng](HUONG-DAN.md) · [Cài đặt và cấu hình](CAI-DAT.md) · [Bắt đầu với một ví dụ](#thử-tạo-bảng-chấm-công)

![Cửa sổ Chat của Atelier với một yêu cầu mẫu trước khi gửi](assets/atelier-chat.png)

## Chọn cách làm việc

| Chế độ | Khi nào nên dùng | Một yêu cầu mẫu |
| --- | --- | --- |
| **Chat** | Hỏi đáp, đọc tài liệu, phân tích nội dung hoặc tạo nhanh một tệp | “Đọc biên bản này, liệt kê ai phụ trách việc gì. Đánh dấu các việc còn thiếu thời hạn.” |
| **Work** | Giao một việc có nhiều bước, theo dõi kế hoạch và kiểm tra từng tệp đầu ra | “Từ các bảng bán hàng trong thư mục, tổng hợp theo tháng. Tách các dòng thiếu mã đơn để tôi kiểm tra.” |
| **Code** | Đọc mã, sửa tệp, chạy lệnh, xem trang web và theo dõi lỗi | “Tạo trang HTML đọc CSV trên máy, cho lọc theo tháng và hiển thị tổng doanh số. Mở bản xem thử.” |

## Atelier làm được gì?

- **Soạn thảo và xử lý bảng tính.** Tạo DOCX, XLSX, PPTX và PDF. Sửa ô trong bảng tính, xem từng trang tính, mở tệp hoặc lưu bản sao từ tin nhắn.
- **Đọc nhiều loại đầu vào.** Kéo thả tệp, thêm thư mục hoặc ZIP, dán ảnh, ghi âm hay vẽ phác thảo. Khả năng nhận dạng chữ và chuyển giọng nói thành văn bản phụ thuộc vào công cụ đã cài.
- **Quản lý công việc.** Gom hội thoại theo dự án, đặt chỉ dẫn riêng, ghim, tìm kiếm, tạo nhánh và xuất lại nội dung. Đặt mục tiêu, theo dõi từng bước hoặc lên lịch chạy một lần, mỗi giờ hay mỗi ngày.
- **Lập trình và xem thử.** Tìm trong mã, đọc thay đổi, chạy PowerShell, mở bản xem trước HTML hoặc khởi động máy chủ phát triển cục bộ. Có thể xem nhật ký, dừng máy chủ và tự sửa tệp.
- **Chọn mô hình theo từng việc.** Tìm mô hình theo nhà cung cấp, chuyển tài khoản theo hội thoại, xem mức sử dụng và ước tính dung lượng ngữ cảnh còn lại.
- **Mở rộng công cụ.** Thao tác với trang web trong trình duyệt riêng của ứng dụng, kết nối máy chủ MCP hoặc dùng Claude Code qua cầu nối Snowflake khi đã thiết lập.

## Thử tạo bảng chấm công

1. [Cài đặt và mở ứng dụng](CAI-DAT.md), vào **Cài đặt → Kết nối** và chọn một mô hình có hỗ trợ công cụ.
2. Nhấn **Ctrl + N**, chọn **Chat** và đặt quyền **Approve** để xem yêu cầu ghi tệp trước khi đồng ý.
3. Gửi yêu cầu sau.

> Tạo tệp Cham-cong.xlsx cho tháng 3 năm 2027 với 5 nhân viên mẫu. Mỗi người một dòng, mỗi ngày một cột. Thêm danh sách chọn cho từng ngày, cột tổng công bằng công thức và một trang hướng dẫn. Để trống dữ liệu chấm công.

4. Khi thẻ **File đầu ra** xuất hiện, chọn **Xem trước**. Đối chiếu số ngày và tên các trang tính, rồi mở bằng Excel để thử danh sách chọn và công thức.
5. Tiếp tục trong cùng cuộc trò chuyện với yêu cầu “Đổi tên nhân viên đầu tiên thành An. Giữ nguyên công thức và danh sách chọn.” Lưu một bản sao khi đã kiểm tra xong.

## Trước khi dùng dữ liệu thật

Lịch sử và tệp công việc nằm trên máy. Khi chọn AI trực tuyến, nội dung yêu cầu, phần tài liệu liên quan và kết quả công cụ có thể được gửi tới nhà cung cấp. **Hãy kiểm tra mô hình và quyền thực thi trước khi gửi.** Lệnh PowerShell chạy với quyền của tài khoản Windows. Dịch vụ AI, tìm kiếm web và một số phép kiểm tra kết nối có thể phát sinh phí.

Atelier là ứng dụng độc lập. Kho chứa mã nguồn, tài nguyên giao diện và kiểm thử. Người dùng tự cung cấp tài khoản dịch vụ, mô hình cục bộ và công cụ bổ sung nếu cần. Xem [bảng kết nối và yêu cầu phần mềm](CAI-DAT.md) trước khi cài.
