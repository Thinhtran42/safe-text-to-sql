# Stage 2 — Tool Calling & MCP Server (`T01`, `T02`, `T03`)

Triển khai **MCP Server thật (JSON-RPC 2.0 over stdio)** làm cầu nối duy nhất giữa AI và Database bán lẻ (`SQLite readOnly: true`), chạy trực tiếp bằng **Node.js 24+** mà không cần cài thêm thư viện ngoài.

## Cấu trúc thư mục
- [db/seed_db.mjs](./db/seed_db.mjs): Khởi tạo SQLite demo DB (`retail_demo.db`) theo đúng `data/schema.sql`.
- [mcp-server/tool_schemas.mjs](./mcp-server/tool_schemas.mjs): Định nghĩa 3 tool schemas (`list_tables`, `describe_table`, `execute_readonly_sql`) và validator trả `is_error: true` kèm `how_to_fix` (**T01**).
- [mcp-server/server.mjs](./mcp-server/server.mjs): MCP Server đầy đủ 3 primitives (`tools`, `resources`, `prompts`), chạy SQLite `readOnly: true`, enforce quyền & redact secrets (**T02**, **T03**).
- [mcp-server/permissions.json](./mcp-server/permissions.json): Bảng cấu hình quyền tối thiểu `allow / ask / deny`, allowlist bảng & denylist cột PII (**T03**).
- [mcp-server/client_demo.mjs](./mcp-server/client_demo.mjs): MCP Client mẫu gọi thật `server.mjs` qua stdio.
- [tests/run_mcp_tests.mjs](./tests/run_mcp_tests.mjs) & [tests/tool_selection_eval.json](./tests/tool_selection_eval.json): Bộ 12 test tự động kiểm tra chọn tool, validate tham số, từ chối quyền và chống lộ credential (**12/12 PASS, 0 leaks**).
- Tài liệu & log nộp bài:
  - **T01:** [docs/t01_tool_schema_logs.md](./docs/t01_tool_schema_logs.md)
  - **T02:** [docs/t02_mcp_architecture.md](./docs/t02_mcp_architecture.md)
  - **T03:** [docs/t03_permissions_and_trace.md](./docs/t03_permissions_and_trace.md)

## Cách chạy kiểm chứng trên máy local (Node 24+)
```bash
node stage2-tool-mcp/db/seed_db.mjs
node stage2-tool-mcp/mcp-server/client_demo.mjs
node stage2-tool-mcp/tests/run_mcp_tests.mjs
```
