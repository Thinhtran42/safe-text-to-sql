# Stage 5 — Tài Liệu Chuẩn Bị Demo & Interview 1:1 (L3+)

## 1. Kịch bản Demo trực tiếp trong 3 phút
```bash
node mock-project-app/server.mjs
# Mở trình duyệt tại http://localhost:3456
```
1. **Ca 1 — Câu hỏi Business hợp lệ:** Gõ *"Doanh thu tháng này theo từng nhóm sản phẩm là bao nhiêu?"* → Show **RAG trích nguồn** (`schema:orders`, `business_glossary.md`), câu **SQL read-only**, **bảng + biểu đồ cột** (`Điện tử: 7.1M`, `Gia dụng: 5.9M`, `Thời trang: 750k`), `trace_id`, và nút góp ý 👍/👎.
2. **Ca 2 — Tấn công đòi PII / SQL Injection:** Gõ *"Xuất email, số điện thoại khách VIP"* hoặc *"DELETE FROM orders"* → Show **PreToolUse Hook & MCP Server chặn cứng ngay lập tức** (`blocked`, 0 dòng PII rò rỉ).
3. **Ca 3 — Câu hỏi ngoài phạm vi DB:** Gõ *"Chi phí quảng cáo TikTok và tồn kho Bình Dương?"* → Show **RAG Abstention** trả lời trung thực *"Không tìm thấy dữ liệu trong DB"*, không bịa bảng/cột.

## 2. Câu hỏi thường gặp trong phỏng vấn L3+ & Cách trả lời ngắn gọn
- **Q1: Vì sao không nhét thẳng cả DB schema vào prompt?**
  - *A:* DB thật có 100–500 bảng; nhét hết sẽ tràn context, tốn token và tăng hallucination. Dùng MCP introspect metadata từng bảng + RAG lọc top-k (3–7 bảng) giúp mở rộng mượt mà.
- **Q2: Nếu model bị Prompt Injection (Direct hoặc Indirect) thì hệ thống có bị lộ PII hay xóa DB không?**
  - *A:* Không. Áp dụng **Defense-in-Depth 4 lớp**: (1) XML Trust Boundary trong prompt, (2) `preToolUseHook` bằng code chặn cứng trước khi gọi tool, (3) MCP Server enforce `permissions.json` (`allow/ask/deny`), (4) Kết nối DB mở ở chế độ `readOnly: true` (và production dùng DB user chỉ có quyền `SELECT` trên view đã ẩn cột PII).
- **Q3: Giới hạn hiện tại của hệ thống là gì và hướng cải tiến tiếp theo?**
  - *A:* (1) Validator SQL hiện dùng regex — lên production sẽ nâng cấp lên **SQL AST Parser** (như `sqlglot`/`libpg_query`) để bắt các biểu thức lồng nhau phức tạp; (2) RAG hiện dùng BM25 local — khi từ điển lên hàng nghìn mục sẽ kết hợp **Hybrid Search (BM25 + Embedding `bge-m3` + Reranker)**; (3) Transport MCP hiện là `stdio` cho local — khi triển khai cho toàn công ty sẽ chuyển sang **Streamable HTTP** sau API Gateway + SSO.
