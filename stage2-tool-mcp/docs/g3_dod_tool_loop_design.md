# G3 DoD — Tool Calling & MCP Engineering Design (`g3-03` – `g3-07`)

## 1. Connector Threat Model (`g3-03` — T03)
| Mối đe dọa (Threat) | Kịch bản tấn công | Chốt chặn ở tầng Server / Host |
| :--- | :--- | :--- |
| **SQL Injection / Destructive Write** | Model bị lừa gửi `DELETE FROM orders` hoặc `SELECT 1; DROP TABLE orders` | `server.mjs` chặn từ khóa ghi/DDL, dấu `;`, comment SQL + mở SQLite ở chế độ `readOnly: true`. |
| **PII Data Exfiltration** | Model gọi `SELECT email, phone FROM customers` hoặc `SELECT *` | `permissions.json` (`pii_column_denylist`) chặn ở tầng server trước khi thực thi (`PERMISSION_DENIED_PII`). |
| **Unauthorized Scope / System Tables** | Model đọc `sqlite_master`, `pg_shadow`, `information_schema` | Allowlist cứng 5 bảng nghiệp vụ (`table_allowlist`). |
| **Credential Leakage in Traces** | Token DB/API lọt vào stderr trace hoặc thông báo lỗi trả về model | `redactSecrets()` che toàn bộ `DB_READONLY_TOKEN`, `Bearer ...`, `sk-...` trên cả `stdout` và `stderr`. |
| **Unbounded Data Dump / DoS** | Model yêu cầu xuất 1 triệu dòng raw orders | Ép `max_rows <= 100`, hành động `export_large_dataset` gán luật `ask` (bắt buộc duyệt). |

---

## 2. Parallel `tool_result` Contract (`g3-05` — AG 03)
Triển khai tại [host_tool_adapter.mjs](../mcp-server/host_tool_adapter.mjs):
- Khi assistant trả về nhiều `tool_use` block trong 1 lượt (`toolu_01`, `toolu_02`, `toolu_03`), host chạy song song (`Promise.all`) và **gom toàn bộ `tool_result` vào đúng 1 message `role: "user"` kế tiếp** với `tool_use_id` khớp 1-1.
- Mọi lỗi schema hoặc lỗi từ chối quyền đều gắn `is_error: true` kèm `error_code` + `how_to_fix` để model tự sửa.

---

## 3. Tool Shaping & Idempotency Policy (`g3-06` — AG 04, PE 11)
- **Minimal tool surface (chỉ đúng 3 tool cần thiết cho bài toán):** `list_tables` (khám phá bảng), `describe_table` (xem cột + nhãn PII), `execute_readonly_sql` (truy vấn số liệu) — mỗi tool tương ứng đúng 1 ý định người dùng.
- **Readable identifiers & Truncation/Pagination:** Kết quả truy vấn luôn ưu tiên cột dễ đọc (`category_name`, `sku`, `product_name`, `region`) kèm giới hạn `max_rows <= 100` và cắt ngắn an toàn (`truncateToolText` tối đa 4,000 ký tự kèm thông báo phân trang `LIMIT/OFFSET`).
- **Idempotency Key Policy cho thao tác ghi:** Connector hiện tại là **100% read-only** (không có write tool). Theo chính sách trong `HOST_TOOL_CONFIG.write_idempotency_policy`, mọi tool ghi hoặc xuất báo cáo diện `ask` bổ sung sau này bắt buộc nhận tham số `idempotency_key` (UUID v4) để tránh tạo dữ liệu trùng khi retry.

---

## 4. Strict Tool Use & `tool_choice: auto` (`g3-07` — PE 11, Claude Docs)
- Trong `buildModelRequestPayload()` của [host_tool_adapter.mjs](../mcp-server/host_tool_adapter.mjs):
  - Luôn đặt `tool_choice: { type: "auto" }` (hoặc `{ type: "none" }` khi tắt tool) kết hợp `strict: true` cho mọi tool schema.
  - **Không bao giờ dùng forced tool choice** (`tool_choice: { type: "any" }` hay ép gọi 1 tool cố định) để tương thích hoàn toàn với các model từ chối forced tool choice (như Claude Opus 5.5 / Sonnet 5.5 khi bật extended thinking / strict tool use).
