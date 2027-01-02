# Stage 5 — Chốt Đề Bài Mock Project (One-Pager)

## 1. Tên dự án
**Safe Text-to-SQL cho Team Business / PM**

## 2. Ai dùng & Giải quyết nỗi đau (Pain Point) gì?
- **Người dùng mục tiêu:** Product Manager (PM), Business Analyst và Quản lý kinh doanh không rành SQL.
- **Vấn đề thực tế:** Trong công ty, team Business/PM liên tục phải nhắn nhờ Developer chạy query tay lấy số liệu doanh thu, AOV, lợi nhuận, tỷ trọng kênh... làm gián đoạn công việc của dev và chậm ra quyết định. Nếu cho PM tự dùng ChatGPT sinh SQL trực tiếp thì gặp 3 rủi ro lớn: **(1) AI bịa tên cột/sai công thức nghiệp vụ**, **(2) Lộ dữ liệu khách hàng nhạy cảm (PII)**, và **(3) Nguy cơ SQL Injection / chạy nhầm lệnh ghi xóa dữ liệu**.

## 3. Cách làm đơn giản nhất đủ dùng (Ghép trọn 4 nhóm kiến thức AIM)
Thay vì dựng kiến trúc phức tạp không cần thiết, dự án chọn giải pháp gọn nhẹ chạy được 100% trên máy local bằng **Node.js 24 + SQLite read-only (0 dependency ngoài)**:
1. **Prompting & Skill (Stage 1):** Prompt chuẩn XML tách ranh giới tin cậy (`prompt_v4_production.xml.tmpl`), JSON output schema có escape hatch (`unanswerable`/`blocked`), và Agent Skill `safe-text-to-sql` có vòng tự sửa tối đa 3 lượt.
2. **Tool Calling & MCP (Stage 2):** Một **MCP Server stdio duy nhất** (`server.mjs`) làm cầu nối giữa AI và SQLite `readOnly: true`, áp đặt quyền `allow/ask/deny` ở tầng server và che 100% credential trong trace.
3. **Agent & Guardrails (Stage 3):** Vòng lặp có giới hạn (`max_turns=5`, `max_tokens=4000`, timeout), chốt chặn bằng code (`preToolUseHook`) bất kể model quyết định gì, và cổng duyệt HITL cho thao tác rủi ro.
4. **Workflow & RAG (Stage 4):** RAG BM25 cắt theo từng bảng/quy tắc nghiệp vụ để nạp top-3 đoạn có trích nguồn (biết từ chối câu hỏi ngoài DB), kèm giao diện Web App local (`http://localhost:3456`) hiển thị bảng, biểu đồ cột, SQL, nguồn trích dẫn và nút góp ý 👍/👎.
