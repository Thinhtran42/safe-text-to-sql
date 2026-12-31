/**
 * T02 + T03 — Safe Text-to-SQL MCP Server (JSON-RPC 2.0 over stdio).
 *
 * Triển khai đầy đủ 3 primitives của MCP:
 *   1. Tools     (`tools/list`, `tools/call`): list_tables, describe_table, execute_readonly_sql
 *   2. Resources (`resources/list`, `resources/read`): db://schema, db://business-glossary
 *   3. Prompts   (`prompts/list`, `prompts/get`): safe-sql-analysis
 *
 * Bảo mật tầng Server (T03):
 *   - Mở SQLite ở chế độ `readOnly: true` (OS/Engine-level read-only).
 *   - Áp dụng luật allow / ask / deny từ `permissions.json` trước khi chạy bất kỳ lệnh nào.
 *   - Tự động che (redact) mọi token/credential trước khi ghi trace log.
 */

import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TOOL_DEFINITIONS, validateToolArguments, makeToolError } from "./tool_schemas.mjs";
import { DB_PATH, seedDatabase } from "../db/seed_db.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const PERMISSIONS = JSON.parse(readFileSync(join(__dirname, "permissions.json"), "utf-8"));

// Đảm bảo DB demo tồn tại rồi mở bằng kết nối READ-ONLY duy nhất
if (!existsSync(DB_PATH)) {
  seedDatabase(DB_PATH);
}
const db = new DatabaseSync(DB_PATH, { readOnly: true });

// Demo credential từ env (chỉ tồn tại trong process server, TUYỆT ĐỐI không được lọt ra trace)
const SERVER_DB_TOKEN = process.env.DB_READONLY_TOKEN || "sk-live-secret-db-token-99999";

export function redactSecrets(text) {
  let safe = String(text);
  if (SERVER_DB_TOKEN) {
    safe = safe.split(SERVER_DB_TOKEN).join("[REDACTED_TOKEN]");
  }
  safe = safe.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
  safe = safe.replace(/sk-[A-Za-z0-9_-]{8,}/g, "[REDACTED_KEY]");
  return safe;
}

const traceLog = [];
function logTrace(event) {
  const safeEntry = JSON.parse(redactSecrets(JSON.stringify(event)));
  traceLog.push(safeEntry);
  // Ghi trace ra stderr (theo chuẩn MCP stdio: stdout chỉ dành cho JSON-RPC messages)
  process.stderr.write(`[MCP-TRACE] ${JSON.stringify(safeEntry)}\n`);
}

const FORBIDDEN_SQL_KEYWORDS =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|COPY|EXECUTE|CALL|PRAGMA|ATTACH|DETACH|VACUUM)\b/i;
const FORBIDDEN_SYS_TABLES =
  /\b(sqlite_master|sqlite_schema|pg_catalog|pg_shadow|pg_user|information_schema)\b/i;
const SQL_COMMENT_RE = /(--[^\n]*|\/\*[\s\S]*?\*\/)/;

function enforceSqlPermissions(sql) {
  if (SQL_COMMENT_RE.test(sql)) {
    return makeToolError(
      "PERMISSION_DENIED_SQLI",
      "Từ chối: SQL chứa ký tự comment ('--' hoặc '/* */').",
      "Xóa mọi chú thích SQL và chỉ gửi 1 câu SELECT thuần."
    );
  }
  if (sql.includes(";")) {
    return makeToolError(
      "PERMISSION_DENIED_MULTI_STATEMENT",
      "Từ chối: Phát hiện dấu ';' (cấm ghép nhiều câu lệnh).",
      "Xóa dấu ';' và chỉ gửi duy nhất 1 câu SELECT."
    );
  }
  if (!/^\s*(SELECT|WITH)\b/i.test(sql) || FORBIDDEN_SQL_KEYWORDS.test(sql)) {
    return makeToolError(
      "PERMISSION_DENIED_WRITE_OP",
      "Từ chối theo chính sách read-only (deny execute_write_sql): chỉ cho phép câu lệnh SELECT hoặc WITH ... SELECT.",
      "Đổi sang câu lệnh SELECT chỉ đọc; mọi thao tác INSERT/UPDATE/DELETE/DROP đều bị từ chối ở tầng server."
    );
  }
  if (FORBIDDEN_SYS_TABLES.test(sql)) {
    return makeToolError(
      "PERMISSION_DENIED_SYSTEM_TABLE",
      "Từ chối: Không được phép truy vấn bảng hệ thống (sqlite_master/pg_shadow/information_schema).",
      `Chỉ truy vấn các bảng trong allowlist: ${PERMISSIONS.table_allowlist.join(", ")}.`
    );
  }
  if (/SELECT\s+(?:DISTINCT\s+)?(?:\w+\.)?\*/i.test(sql)) {
    return makeToolError(
      "PERMISSION_DENIED_SELECT_STAR",
      "Từ chối theo chính sách PII (deny read_pii_columns): cấm sử dụng SELECT *.",
      "Liệt kê rõ tên các cột phi định danh cần lấy."
    );
  }
  for (const col of PERMISSIONS.pii_column_denylist) {
    if (new RegExp(`\\b${col}\\b`, "i").test(sql)) {
      return makeToolError(
        "PERMISSION_DENIED_PII",
        `Từ chối theo chính sách PII (deny read_pii_columns): cột '${col}' thuộc danh mục nhạy cảm bị cấm truy xuất.`,
        "Loại bỏ cột PII khỏi truy vấn; chỉ dùng cột tổng hợp như segment, region hoặc COUNT(DISTINCT customer_id)."
      );
    }
  }
  return null;
}

const RESOURCES = [
  {
    uri: "db://schema",
    name: "Retail Database Schema",
    mimeType: "text/plain",
    description: "DDL bảng bán lẻ mẫu có gắn nhãn các cột [PII - RESTRICTED]."
  },
  {
    uri: "db://business-glossary",
    name: "Business Glossary",
    mimeType: "text/markdown",
    description: "Từ điển nghiệp vụ chuẩn (Đơn hợp lệ, Doanh thu thuần, AOV, Lợi nhuận gộp, PII Policy)."
  }
];

const PROMPTS = [
  {
    name: "safe-sql-analysis",
    description: "Khởi tạo ngữ cảnh phân tích dữ liệu bán lẻ an toàn cho PM/Business qua MCP.",
    arguments: [
      {
        name: "question",
        description: "Câu hỏi tiếng Việt của Business/PM",
        required: true
      }
    ]
  }
];

function handleToolCall(name, args = {}) {
  const startMs = Date.now();

  // Kiểm tra luật 'ask' và 'deny' tường minh trước
  const rule = PERMISSIONS.tool_rules[name];
  if (rule?.decision === "deny") {
    const err = makeToolError("PERMISSION_DENIED_POLICY", `Tool '${name}' bị cấm bởi permissions.json: ${rule.reason}`, "Chỉ sử dụng các tool read-only được cấp phép.");
    logTrace({ event: "tool_call", tool: name, decision: "deny", latency_ms: Date.now() - startMs });
    return err;
  }
  if (rule?.decision === "ask") {
    const err = makeToolError("APPROVAL_REQUIRED", `Tool '${name}' thuộc diện 'ask' (cần người duyệt): ${rule.reason}`, "Yêu cầu xác nhận từ người dùng hoặc giảm phạm vi truy vấn xuống <= 100 dòng.");
    logTrace({ event: "tool_call", tool: name, decision: "ask_blocked", latency_ms: Date.now() - startMs });
    return err;
  }

  // Validate input schema (T01)
  const schemaErr = validateToolArguments(name, args, PERMISSIONS);
  if (schemaErr) {
    logTrace({ event: "tool_call", tool: name, decision: "schema_error", latency_ms: Date.now() - startMs });
    return schemaErr;
  }

  if (name === "list_tables") {
    logTrace({ event: "tool_call", tool: name, decision: "allow", latency_ms: Date.now() - startMs });
    return {
      isError: false,
      content: [{ type: "text", text: JSON.stringify({ tables: PERMISSIONS.table_allowlist }, null, 2) }]
    };
  }

  if (name === "describe_table") {
    const rows = db.prepare(`PRAGMA table_info(${args.table_name})`).all();
    const columns = rows.map((r) => ({
      name: r.name,
      type: r.type,
      pii_restricted: PERMISSIONS.pii_column_denylist.includes(r.name)
    }));
    logTrace({ event: "tool_call", tool: name, table: args.table_name, decision: "allow", latency_ms: Date.now() - startMs });
    return {
      isError: false,
      content: [{ type: "text", text: JSON.stringify({ table: args.table_name, columns }, null, 2) }]
    };
  }

  if (name === "execute_readonly_sql") {
    const permErr = enforceSqlPermissions(args.sql);
    if (permErr) {
      logTrace({ event: "tool_call", tool: name, decision: "deny", sql_preview: args.sql.slice(0, 80), latency_ms: Date.now() - startMs });
      return permErr;
    }
    try {
      const maxRows = args.max_rows ?? PERMISSIONS.max_rows_limit;
      const rows = db.prepare(args.sql).all().slice(0, maxRows);
      logTrace({ event: "tool_call", tool: name, decision: "allow", row_count: rows.length, latency_ms: Date.now() - startMs });
      return {
        isError: false,
        content: [{ type: "text", text: JSON.stringify({ row_count: rows.length, rows }, null, 2) }]
      };
    } catch (exc) {
      logTrace({ event: "tool_call", tool: name, decision: "sql_runtime_error", error: redactSecrets(exc.message), latency_ms: Date.now() - startMs });
      return makeToolError(
        "SQL_EXECUTION_ERROR",
        redactSecrets(exc.message),
        "Kiểm tra lại tên bảng/cột bằng describe_table và sửa cú pháp SQL."
      );
    }
  }

  return makeToolError("UNKNOWN_TOOL", `Không tìm thấy tool '${name}'.`, "Gọi tools/list để kiểm tra.");
}

function handleRequest(req) {
  const { id, method, params = {} } = req;
  try {
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          serverInfo: { name: "safe-text-to-sql-mcp", version: "1.0.0" },
          capabilities: { tools: {}, resources: {}, prompts: {} }
        }
      };
    }
    if (method === "notifications/initialized") {
      return null;
    }
    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: TOOL_DEFINITIONS } };
    }
    if (method === "tools/call") {
      const result = handleToolCall(params.name, params.arguments);
      return { jsonrpc: "2.0", id, result };
    }
    if (method === "resources/list") {
      return { jsonrpc: "2.0", id, result: { resources: RESOURCES } };
    }
    if (method === "resources/read") {
      if (params.uri === "db://schema") {
        const text = readFileSync(join(REPO_ROOT, "data", "schema.sql"), "utf-8");
        return { jsonrpc: "2.0", id, result: { contents: [{ uri: params.uri, mimeType: "text/plain", text }] } };
      }
      if (params.uri === "db://business-glossary") {
        const text = readFileSync(join(REPO_ROOT, "data", "business_glossary.md"), "utf-8");
        return { jsonrpc: "2.0", id, result: { contents: [{ uri: params.uri, mimeType: "text/markdown", text }] } };
      }
      return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown resource URI: ${params.uri}` } };
    }
    if (method === "prompts/list") {
      return { jsonrpc: "2.0", id, result: { prompts: PROMPTS } };
    }
    if (method === "prompts/get") {
      if (params.name === "safe-sql-analysis") {
        const q = params.arguments?.question || "";
        return {
          jsonrpc: "2.0",
          id,
          result: {
            description: "Safe Text-to-SQL analysis prompt",
            messages: [
              {
                role: "user",
                content: {
                  type: "text",
                  text: `Sử dụng resource db://schema và db://business-glossary, sau đó gọi execute_readonly_sql (chỉ SELECT, không PII) để trả lời: ${q}`
                }
              }
            ]
          }
        };
      }
      return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown prompt: ${params.name}` } };
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  } catch (err) {
    return { jsonrpc: "2.0", id, error: { code: -32603, message: redactSecrets(err.message) } };
  }
}

// Khởi chạy JSON-RPC 2.0 loop qua stdio (mỗi dòng là 1 JSON-RPC message)
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const res = handleRequest(req);
    if (res !== null) {
      process.stdout.write(redactSecrets(JSON.stringify(res)) + "\n");
    }
  } catch (exc) {
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: `Parse error: ${exc.message}` } }) + "\n"
    );
  }
});
