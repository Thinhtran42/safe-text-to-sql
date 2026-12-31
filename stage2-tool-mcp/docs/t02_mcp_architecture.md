# T02 — MCP Architecture (Host, Client, Server & Transports)

## 1. Kiến trúc tổng thể: Host — Client — Server

```text
+-------------------------------------------------------------------+
| MCP Host (AI App / Antigravity / Business Chat UI)                |
|  - Quản lý LLM, vòng lặp hội thoại, duyệt quyền người dùng (ask) |
|  +-------------------------------------------------------------+  |
|  | MCP Client (mcp-server/client_demo.mjs)                     |  |
|  |  - Giữ kết nối 1-1 tới MCP Server qua JSON-RPC 2.0          |  |
|  +-----------------------------+-------------------------------+  |
+--------------------------------|----------------------------------+
                                 | stdio (local) hoặc Streamable HTTP (remote)
+--------------------------------v----------------------------------+
| MCP Server (`safe-text-to-sql-mcp` — mcp-server/server.mjs)       |
|  - Cầu nối duy nhất giữa AI và Database                           |
|  - Enforce permissions.json (allow/ask/deny) + redact secrets     |
|  - Expose đủ 3 primitives: Tools, Resources, Prompts              |
+--------------------------------+----------------------------------+
                                 | readOnly: true (chỉ đọc)
+--------------------------------v----------------------------------+
| Retail Database (SQLite `retail_demo.db` / PostgreSQL read-only)  |
+-------------------------------------------------------------------+
```

## 2. Phân biệt 3 Primitives cốt lõi của MCP

| Primitive | Ai kiểm soát? | Vai trò trong dự án `safe-text-to-sql` | Đã cài đặt trong `server.mjs` |
| :--- | :--- | :--- | :--- |
| **Tools** | **Model-controlled** *(model đề xuất gọi, host/server duyệt & chạy)* | Thực thi hành động có tính toán/truy vấn: liệt kê bảng, xem cấu trúc bảng, chạy câu `SELECT` chỉ đọc. | `list_tables`, `describe_table`, `execute_readonly_sql` |
| **Resources** | **Application-controlled** *(host/app chủ động nạp làm ngữ cảnh)* | Dữ liệu tĩnh/chỉ đọc để cung cấp bối cảnh cho model trước khi hỏi (không gây tác dụng phụ). | `db://schema`, `db://business-glossary` |
| **Prompts** | **User-controlled** *(người dùng chọn như slash command / mẫu có sẵn)* | Khuôn mẫu hướng dẫn quy trình chuẩn để PM/user khởi chạy tác vụ phân tích nhanh. | `safe-sql-analysis` |

## 3. Khi nào dùng `stdio` vs khi nào dùng `Streamable HTTP`?

| Tiêu chí | `stdio` (Standard I/O) | `Streamable HTTP` |
| :--- | :--- | :--- |
| **Cách hoạt động** | Host spawn trực tiếp tiến trình MCP Server ở máy local, giao tiếp qua `stdin`/`stdout` (log ghi ra `stderr`). | MCP Server chạy như một web service độc lập (local hoặc cloud), client gọi qua HTTP POST + SSE streaming. |
| **Khi nào nên dùng** | Công cụ chạy **trên máy cá nhân** (IDE, CLI, desktop app), độ trễ cực thấp, không cần mở port mạng hay cấu hình OAuth phức tạp. | Triển khai **dùng chung cho cả team Business/PM** trên server công ty, cần xác thực OAuth/JWT, scale nhiều client cùng lúc, hoặc nối DB nằm trong VPC nội bộ. |
| **Trong dự án này** | Dùng `stdio` cho bản dev & Mock Project chạy local trên máy cá nhân. | Khi đưa lên production cho cả công ty, chuyển transport sang `Streamable HTTP` sau API Gateway + SSO. |

## 4. Log thực tế Client kết nối và gọi được MCP Server (`node stage2-tool-mcp/mcp-server/client_demo.mjs`)

```text
=== 1. MCP Handshake (initialize) ===
{
  "protocolVersion": "2025-03-26",
  "serverInfo": {
    "name": "safe-text-to-sql-mcp",
    "version": "1.0.0"
  },
  "capabilities": {
    "tools": {},
    "resources": {},
    "prompts": {}
  }
}

=== 2. Discovery: tools/list, resources/list, prompts/list ===
Tools    : [ 'list_tables', 'describe_table', 'execute_readonly_sql' ]
Resources: [ 'db://schema', 'db://business-glossary' ]
Prompts  : [ 'safe-sql-analysis' ]

=== 3. T01 Valid Call: execute_readonly_sql (Doanh thu theo nhóm sản phẩm) ===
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
