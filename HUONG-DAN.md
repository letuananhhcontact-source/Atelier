# Hướng dẫn sử dụng Atelier 1.14.11

[Giới thiệu](README.md) · [Cài đặt và kết nối](CAI-DAT.md)

## 1. Bắt đầu một công việc

Nhấn **Ctrl + N** để tạo phiên. Với công việc mới, hãy chọn một thư mục trống hoặc một bản sao dữ liệu. Kiểm tra tên mô hình, tài khoản và quyền thực thi trên thanh soạn tin. Nếu cần xem phương án trước, chọn **Plan**.

Ví dụ, bạn có thể bắt đầu bằng yêu cầu sau.

> Trong hai bảng đính kèm, hãy xác định cột nào là mã đơn, cột nào là doanh thu và cột nào cho biết đơn bị hủy. Báo cho tôi nếu thiếu cột hoặc có mã trùng. Chưa sửa dữ liệu.

Sau khi thống nhất cách tính, chuyển sang **Work** và chọn **Approve**.

> Tạo Bao-cao.xlsx với ba trang Tổng hợp, Đơn trùng và Thiếu dữ liệu. Loại đơn hủy khỏi doanh thu, ghi lại quy tắc tính ở đầu trang Tổng hợp. Giữ nguyên hai tệp gốc. Sau khi tạo, đối chiếu tổng với dữ liệu nguồn.

Theo dõi **Kế hoạch công việc** và các thao tác trong cuộc trò chuyện. Khi hộp duyệt hiện ra, đọc tên tệp, phần thay đổi hoặc câu lệnh. Có thể từ chối từng thao tác hoặc bấm **Dừng**. Nếu đã có thao tác hoàn thành trước khi dừng, hãy kiểm tra lại thư mục và lịch sử thay đổi.

## 2. Chọn dữ liệu cung cấp cho AI

Mở nút **+** cạnh ô nhập. Có thể kéo thả tệp, dán ảnh hoặc chọn một trong các mục sau.

| Mục | Cách dùng |
| --- | --- |
| **Thêm file** | Chọn ảnh, tài liệu Office, PDF, tệp văn bản, mã nguồn, ZIP, âm thanh hoặc video. Đợi trạng thái xử lý xong rồi gửi. |
| **Thêm thư mục** | Đính kèm nội dung thư mục. Để sửa trực tiếp một dự án, hãy dùng nút chọn thư mục làm việc và kiểm tra đường dẫn trước. |
| **Sketch** | Chọn màu, độ dày nét, vẽ, hoàn tác và đính kèm dưới dạng PNG. Chọn mô hình hỗ trợ ảnh nếu cần hiểu bố cục. |
| **Attach Atelier** | Bổ sung ngữ cảnh của thư mục đang làm việc. Rà soát tệp nhạy cảm trước khi gửi. |
| **Goal** | Ghi kết quả cần đạt, cập nhật hoặc đánh dấu hoàn thành. Để chạy tự động vào một thời điểm cụ thể, dùng Lịch công việc. |
| **Plan mode** | Đọc và lập kế hoạch. Chuyển quyền khi muốn ứng dụng thực hiện thay đổi. |

Nút **Ghi âm** dùng micro để tạo tệp đính kèm. Bấm lần nữa để dừng. Để chuyển lời nói thành văn bản cần bộ xử lý âm thanh trên máy. Với video, ứng dụng có thể lấy lời thoại và một số khung hình mẫu. Hãy chia tệp dài hơn một giờ thành các phần nhỏ.

Mỗi lượt thêm tối đa 30 mục, 200 MB mỗi tệp và tổng 500 MB. Thư mục hoặc ZIP có giới hạn riêng là 1.000 tệp và 100 MB nội dung sau giải nén. Văn bản trích xuất có thể bị rút gọn. Khi câu trả lời thiếu thông tin, kiểm tra cảnh báo ở thẻ đính kèm rồi thử lại với riêng trang, sheet hoặc đoạn cần đọc.

## 3. Tạo, kiểm tra và chỉnh sửa tệp

Trong menu **+**, nhóm Documents, PDF, Spreadsheets, Presentations, Template Creator và Pages giúp định hướng yêu cầu. Ghi rõ định dạng, đối tượng đọc, dữ liệu đầu vào và cách kiểm tra kết quả.

| Công việc | Yêu cầu gợi ý | Nên kiểm tra |
| --- | --- | --- |
| Word và PDF | “Tạo biên bản DOCX gồm quyết định, người phụ trách và hạn hoàn thành. Xuất thêm bản PDF để gửi.” | Mở cả hai tệp, kiểm tra dấu tiếng Việt và ngắt trang. |
| Excel | “Thêm công thức tính tổng và tô rõ dòng thiếu số lượng. Không thay đổi cột mã.” | So khớp vài dòng mẫu, tổng cộng, định dạng mã và ngày. |
| PowerPoint | “Tạo PPTX 5 trang cho cuộc họp tuần, mỗi trang một kết luận. Ghi nguồn của từng con số.” | Kiểm tra chữ tràn, bố cục và nguồn dữ liệu. |
| Mẫu dùng lại | “Dựa trên tài liệu mẫu, thay tên và số liệu bằng chỗ trống có nhãn.” | Xác nhận thông tin cũ đã được loại bỏ. |
| HTML | “Tạo trang giới thiệu sản phẩm chạy trên máy, kèm nút lọc theo danh mục.” | Mở trong Code và thử các nút. Trang vẫn nằm trên máy cho đến khi bạn triển khai riêng. |

Sau khi ghi thành công, dùng thẻ **File đầu ra** để xem trước, mở tệp, lưu bản sao hoặc mở thư mục. Bản xem nhanh có thể chỉ hiện một phần bảng, rút gọn ô dài hoặc chặn mã lệnh. Mở bằng ứng dụng tương ứng để duyệt bản cuối.

Khi chỉnh bảng tính, hãy chỉ rõ trang và ô. Công cụ sửa XLSX tích hợp từ chối workbook có macro, biểu đồ, pivot hoặc slicer để tránh mất thành phần. Một số công thức cần mở trong Excel để tính lại. Tạo bản sao trước khi thử với tệp quan trọng. Mục **Lịch sử thay đổi** giúp tra cứu phiên bản trước đối với thao tác có sao lưu. Lệnh ngoài ứng dụng có thể thay đổi tệp mà không tạo bản sao này.

## 4. Viết và chạy thử mã

1. Vào **Code** và chọn thư mục dự án. Yêu cầu đọc cấu trúc, xác định các tệp sẽ sửa và liệt kê cách chạy thử.
2. Mở **File đang sửa** để xem mã. Khi tự chỉnh, hãy lưu trước khi yêu cầu AI sửa tiếp cùng tệp.
3. Với trang tĩnh, chọn tệp HTML rồi bấm **Xem HTML**. Với dự án có máy chủ phát triển, nhập lệnh của dự án và URL cục bộ tương ứng trong **Chạy dev server trong nền**. Ví dụ, với dự án Vite đã cài thư viện và có script dev, dùng `npm run dev` và địa chỉ mà lệnh in ra.
4. Thử thao tác trong **Preview**, đọc **Log & lỗi ứng dụng** và mô tả lỗi cụ thể cho AI. Bấm **Dừng** trong bảng Preview khi xong.

Atelier có công cụ mở URL, đọc nội dung trang, nhập văn bản, bấm nút và chụp ảnh trong một trình duyệt riêng. Phiên này có thể yêu cầu đăng nhập lại. Tìm kiếm web tích hợp là tính năng riêng của một số mô hình Anthropic. Hãy kiểm tra đích đến trước khi gửi biểu mẫu.

## 5. Giữ công việc có tổ chức

- **Dự án** tập hợp chỉ dẫn và nhiều hội thoại. Tạo dự án, thêm quy ước trả lời, rồi chuyển hội thoại vào đó từ menu hoặc bằng thao tác kéo thả. Chỉ dẫn mới áp dụng từ lượt sau. Chọn **No project** khi muốn làm việc riêng lẻ.
- **Ctrl + K** tìm theo tiêu đề hoặc nội dung. Ghim phiên hay dùng, đổi tên theo kết quả cần tạo và dùng **Thư viện yêu cầu** để bắt đầu từ mẫu.
- **Sửa và tạo nhánh** giúp thử cách đặt câu hỏi khác và giữ phiên cũ. Xuất Markdown để đọc, hoặc xuất JSON để nhập lại qua mục tìm kiếm. Kiểm tra nội dung trước khi chia sẻ. Hãy sao lưu riêng tệp đầu ra.
- **Xóa dự án** giữ lại hội thoại và tệp. **Xóa cuộc trò chuyện** xóa lịch sử và lịch chạy gắn với phiên đó. Thao tác này không thể hoàn tác trong ứng dụng.
- **Lịch công việc** gắn với phiên hiện tại. Nhập yêu cầu, chọn một lần, mỗi giờ hoặc mỗi ngày và đặt thời điểm bắt đầu. Chạy thử bằng tay trước, kiểm tra quyền và tạm tắt lịch khi không dùng. Máy phải thức, Atelier phải chạy và kết nối phải còn hiệu lực. Thao tác cần duyệt có thể chờ bạn xác nhận.

## 6. Chọn quyền, mô hình và chi phí

| Quyền | Hành vi |
| --- | --- |
| **Plan** | Giới hạn ở việc đọc, kiểm tra và lập kế hoạch. |
| **Approve** | Hỏi trước khi ghi tệp, chạy lệnh hoặc gọi công cụ MCP. Kiểm tra riêng tùy chọn cho phép mở ứng dụng Windows. |
| **Accept edits** | Tự ghi và sửa tệp bằng công cụ tích hợp. Lệnh và công cụ MCP vẫn cần duyệt. |
| **Bypass permissions** | Bỏ bước duyệt trong Atelier. Chỉ dùng với công việc và công cụ bạn tin cậy. Quyền Windows vẫn áp dụng. |

Ở hồ sơ mới, mặc định thông thường là **Accept edits**, có cho phép mở ứng dụng, chạy nền và tự tạo thư mục. Vào **Cài đặt → Tự động & quyền** để đổi quyền mặc định, thư mục gốc, cách mở ứng dụng và hành vi khi đăng nhập. Khuyến nghị dùng **Approve** và tắt tự mở ứng dụng khi thử dự án lạ. Lệnh PowerShell và máy chủ MCP có thể truy cập tài nguyên ngoài thư mục bạn chọn theo quyền Windows.

Trong bộ chọn mô hình, tìm theo tên hoặc nền tảng rồi kiểm tra đúng tài khoản. **Effort** điều chỉnh mức suy luận khi kết nối hỗ trợ. **Speed** ưu tiên cách trả lời ngắn gọn. **Context** ước tính phần ngữ cảnh đã sử dụng. Nếu gần đầy, yêu cầu tóm tắt những quyết định và tệp cần giữ rồi bắt đầu phiên mới.

Mở **Usage · Số dư** để xem dữ liệu khả dụng theo tài khoản. Token lưu trong lịch sử máy có thể bị đếm lặp khi nhập hoặc tạo nhánh. Số liệu Snowflake có thể đến trễ và cần quyền đọc. Credit và tiền là các đơn vị khác nhau. Đối chiếu chi phí với trang thanh toán của dịch vụ.

## 7. Khi gặp sự cố

| Dấu hiệu | Cách xử lý |
| --- | --- |
| Không gửi được tin hoặc thiếu mô hình | Kiểm tra tài khoản, URL, khóa, quyền của mô hình và làm mới danh sách. Với Snowflake, kiểm tra thêm chế độ REST hoặc SQL, role và warehouse. |
| AI trả lời nhưng chưa có tệp | Kiểm tra quyền Plan, yêu cầu chờ duyệt, thư mục đích và khả năng gọi công cụ. Yêu cầu ghi tệp thật rồi xác nhận bằng thẻ đầu ra. |
| Ảnh hoặc PDF chỉ có chữ | Kết nối có thể chỉ nhận văn bản trích xuất. Dùng mô hình hỗ trợ ảnh hoặc PDF gốc nếu cần đọc bố cục. |
| Tác vụ theo lịch chưa chạy | Kiểm tra trạng thái máy, ứng dụng, giờ bắt đầu, lịch đã bật, kết nối và các bước cần duyệt. |
| Đóng cửa sổ nhưng ứng dụng vẫn chạy | Bấm đúp biểu tượng Atelier ở khay hệ thống để mở lại. Bấm chuột phải và chọn **Thoát hoàn toàn** để dừng. |
