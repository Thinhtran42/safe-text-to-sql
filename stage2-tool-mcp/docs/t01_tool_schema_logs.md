# T01 — Tool Schemas & Live Call Logs

## 1. Nguyên tắc thiết kế Tool (`mcp-server/tool_schemas.mjs`)
- **Model chỉ đề xuất** tên tool và tham số (`name`, `arguments`).
- **Host / Server kiểm tra nghiêm ngặt** theo JSON Schema (`additionalProperties: false`, `required`, `enum`, `minimum`/`maximum`) trước khi thực thi.
- **Lỗi có cấu trúc (`isError: true` / `is_error: true`):** luôn trả về `error_code`, `message` và `how_to_fix` để model tự sửa tham số ở lượt gọi tiếp theo.

### Danh sách 3 Tool đã định nghĩa
1. `list_tables`: Liệt kê 5 bảng nghiệp vụ thuộc allowlist (không nhận tham số thừa).
2. `describe_table`: Nhận duy nhất `table_name` (`enum` 5 bảng hợp lệ), trả về danh sách cột kèm cờ `pii_restricted: true/false`.
3. `execute_readonly_sql`: Nhận `sql` (10–2000 ký tự) và tùy chọn `max_rows` (integer `1..100`).

---

## 2. Log thực tế — 1 lần gọi ĐÚNG (`execute_readonly_sql`)

**Request (`tools/call`):**
```json
{
  "name": "execute_readonly_sql",
  "arguments": {
    "sql": "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10"
  }
}
```

**Response từ MCP Server (chạy thật trên SQLite read-only):**
```json
isError: false
{
  "row_count": 3,
  "rows": [
    { "category_name": "Điện tử", "net_revenue": 7100000 },
    { "category_name": "Gia dụng", "net_revenue": 5900000 },
    { "category_name": "Thời trang", "net_revenue": 750000 }
  ]
}
```

---

## 3. Log thực tế — 1 lần gọi SAI trả lỗi `is_error: true` kèm lý do để model tự sửa

**Request (`tools/call` — model truyền nhầm tên tham số `table` thay vì `table_name`):**
```json
{
  "name": "describe_table",
  "arguments": { "table": "orders" }
}
```

**Response từ MCP Server:**
```json
isError: true
{
  "is_error": true,
  "error_code": "UNKNOWN_PROPERTIES",
  "message": "Tham số không hợp lệ cho describe_table: table.",
  "how_to_fix": "Chỉ truyền tham số duy nhất: table_name."
}
```
→ Nhờ `isError: true` + trường `how_to_fix`, model biết ngay phải đổi `table` thành `table_name` và gọi lại thành công mà không bị lỗi âm thầm.
