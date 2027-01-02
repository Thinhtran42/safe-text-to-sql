# Safe Text-to-SQL — Local Mock Project App (Stage 5)

Ứng dụng web chạy end-to-end trên máy local (Node.js 24, 0 dependency ngoài), ghép đầy đủ cả 4 nhóm kiến thức AIM (**Prompting/Skill + MCP Read-Only + Agent Guardrails + RAG Citations**).

## Cách chạy trên máy local
```bash
node mock-project-app/server.mjs
```
Sau đó mở trình duyệt tại **`http://localhost:3456`** và bấm thử các kịch bản:
- Doanh thu theo nhóm sản phẩm / kênh bán hàng / top lợi nhuận gộp (trả bảng + biểu đồ cột + SQL + nguồn RAG).
- Test chặn PII (`email`, `phone`, `full_name`) và test chặn `DELETE` (chốt chặn bằng code Hook + MCP Server).
- Test câu hỏi ngoài DB (`tồn kho Bình Dương`) → trả về `UNANSWERABLE` (không bịa bảng/cột).
- Gửi góp ý 👍 / 👎 (`POST /api/feedback`) và bật Kill Switch bằng `SAFE_SQL_KILL_SWITCH=true`.
