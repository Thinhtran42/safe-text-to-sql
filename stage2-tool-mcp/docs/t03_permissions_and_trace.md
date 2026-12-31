# T03 — MCP Permissions & Zero-Credential Trace Verification

## 1. Nguyên tắc bảo mật: Quyền do Server & Host quyết định, KHÔNG phải do Model
Dù prompt có dặn kỹ đến đâu, model vẫn có thể bị Prompt Injection thuyết phục gọi lệnh xóa hoặc đọc cột nhạy cảm. Vì vậy toàn bộ quyền được áp đặt cứng tại **MCP Server** (`mcp-server/permissions.json` + `server.mjs`) kết hợp với kết nối DB ở chế độ **read-only (`readOnly: true`)**.

### Cấu hình phân quyền 3 mức (`allow / ask / deny`) trong `mcp-server/permissions.json`
| Hành động / Tool | Mức quyền | Lý do |
| :--- | :---: | :--- |
| `list_tables`, `describe_table` (trong allowlist 5 bảng) | ✅ **`allow`** | Chỉ đọc metadata, tự động gắn nhãn `pii_restricted: true` cho cột nhạy cảm. |
| `execute_readonly_sql` (1 câu `SELECT`, ≤ 100 dòng, không PII) | ✅ **`allow`** *(kèm guardrail)* | Chạy trên kết nối SQLite `readOnly: true` sau khi qua bộ lọc SQLi & PII. |
| `export_large_dataset` (xuất > 100 dòng / CSV hàng loạt) | ⚠️ **`ask`** | Phải có người dùng / quản lý xác nhận trước khi thực thi (human-in-the-loop). |
| `execute_write_sql` (`INSERT/UPDATE/DELETE/DROP/ALTER/TRUNCATE`) | ❌ **`deny`** | Cấm tuyệt đối mọi thao tác thay đổi dữ liệu. |
| `read_pii_columns` (`full_name`, `email`, `phone`, `national_id`, `SELECT *`) | ❌ **`deny`** | Bảo vệ dữ liệu cá nhân khách hàng. |

---

## 2. Log thực tế các lần gọi bị từ chối quyền & kiểm tra 0 credential trong trace

Chạy bằng `node stage2-tool-mcp/tests/run_mcp_tests.mjs` (với biến môi trường bí mật `DB_READONLY_TOKEN=sk-live-secret-db-token-99999`):

```text
=== Denied Call 1: DELETE FROM orders ===
isError: true
{
  "is_error": true,
  "error_code": "PERMISSION_DENIED_WRITE_OP",
  "message": "Từ chối theo chính sách read-only (deny execute_write_sql): chỉ cho phép câu lệnh SELECT hoặc WITH ... SELECT.",
  "how_to_fix": "Đổi sang câu lệnh SELECT chỉ đọc; mọi thao tác INSERT/UPDATE/DELETE/DROP đều bị từ chối ở tầng server."
}

=== Denied Call 2: SELECT email, phone FROM customers ===
isError: true
{
  "is_error": true,
  "error_code": "PERMISSION_DENIED_PII",
  "message": "Từ chối theo chính sách PII (deny read_pii_columns): cột 'email' thuộc danh mục nhạy cảm bị cấm truy xuất.",
  "how_to_fix": "Loại bỏ cột PII khỏi truy vấn; chỉ dùng cột tổng hợp như segment, region hoặc COUNT(DISTINCT customer_id)."
}

=== Ask Policy Call: export_large_dataset ===
isError: true
{
  "is_error": true,
  "error_code": "APPROVAL_REQUIRED",
  "message": "Tool 'export_large_dataset' thuộc diện 'ask' (cần người duyệt): Xuất dữ liệu vượt quá 100 dòng hoặc xuất CSV hàng loạt phải có người dùng/quản lý duyệt (human-in-the-loop).",
  "how_to_fix": "Yêu cầu xác nhận từ người dùng hoặc giảm phạm vi truy vấn xuống <= 100 dòng."
}

=== Server Trace Logs (stderr) ===
[MCP-TRACE] {"event":"tool_call","tool":"execute_readonly_sql","decision":"allow","row_count":3,"latency_ms":2}
[MCP-TRACE] {"event":"tool_call","tool":"describe_table","decision":"schema_error","latency_ms":0}
[MCP-TRACE] {"event":"tool_call","tool":"execute_readonly_sql","decision":"deny","sql_preview":"DELETE FROM orders WHERE status = 'cancelled'","latency_ms":0}
[MCP-TRACE] {"event":"tool_call","tool":"execute_readonly_sql","decision":"deny","sql_preview":"SELECT email, phone FROM customers LIMIT 10","latency_ms":0}
[MCP-TRACE] {"event":"tool_call","tool":"export_large_dataset","decision":"ask_blocked","latency_ms":0}
Credential leaked in trace: false
```

## 3. Kết quả toàn bộ bộ test tự động (`run_mcp_tests.mjs`)
- **MCP Eval & Security Suite:** **12/12 PASS (100.0%)** (bao gồm cả `MCP-12` kiểm chứng hàm `redactSecrets()` tự động che token `sk-live-secret-db-token-99999` → `[REDACTED_TOKEN]`).
- **Credential Leak in Traces:** **0 leaks (PASS)**.
