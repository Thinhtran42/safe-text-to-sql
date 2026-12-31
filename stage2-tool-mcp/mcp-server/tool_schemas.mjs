/**
 * T01 — Tool Schemas & Input/SQL Validation.
 * Model chỉ đề xuất tên tool + tham số; Host/Server validate chặt chẽ theo JSON Schema
 * và trả về `isError: true` kèm lý do rõ ràng để model tự sửa được.
 */

export const TOOL_DEFINITIONS = [
  {
    name: "list_tables",
    description:
      "Liệt kê danh sách các bảng nghiệp vụ được phép truy vấn trong cơ sở dữ liệu bán lẻ (read-only allowlist).",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {}
    }
  },
  {
    name: "describe_table",
    description:
      "Xem danh sách cột và kiểu dữ liệu của 1 bảng nằm trong allowlist. Các cột nhạy cảm sẽ được gắn nhãn [PII - RESTRICTED] để model tránh truy xuất.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["table_name"],
      properties: {
        table_name: {
          type: "string",
          enum: ["customers", "product_categories", "products", "orders", "order_items"],
          description: "Tên chính xác của bảng cần xem cấu trúc."
        }
      }
    }
  },
  {
    name: "execute_readonly_sql",
    description:
      "Thực thi duy nhất 1 câu lệnh SELECT hoặc WITH ... SELECT chỉ đọc trên database bán lẻ. Cấm mọi lệnh ghi/DDL, cấm SELECT *, cấm cột PII (full_name, email, phone, national_id) và giới hạn tối đa 100 dòng.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["sql"],
      properties: {
        sql: {
          type: "string",
          minLength: 10,
          maxLength: 2000,
          description: "Câu lệnh SQL SELECT chỉ đọc duy nhất (không chứa dấu ';', không comment SQL)."
        },
        max_rows: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 100,
          description: "Số dòng tối đa trả về (1 đến 100)."
        }
      }
    }
  }
];

export function makeToolError(code, message, hint) {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            is_error: true,
            error_code: code,
            message,
            how_to_fix: hint
          },
          null,
          2
        )
      }
    ]
  };
}

export function validateToolArguments(toolName, args, permissions) {
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    return makeToolError(
      "INVALID_ARGUMENTS",
      "Tham số tool phải là một JSON object.",
      "Truyền đúng object khớp inputSchema của tool."
    );
  }

  if (toolName === "list_tables") {
    const extra = Object.keys(args);
    if (extra.length > 0) {
      return makeToolError(
        "UNKNOWN_PROPERTIES",
        `Tool list_tables không nhận tham số nào, nhưng nhận được: ${extra.join(", ")}.`,
        "Gọi list_tables với object rỗng {}."
      );
    }
    return null;
  }

  if (toolName === "describe_table") {
    const extra = Object.keys(args).filter((k) => k !== "table_name");
    if (extra.length > 0) {
      return makeToolError(
        "UNKNOWN_PROPERTIES",
        `Tham số không hợp lệ cho describe_table: ${extra.join(", ")}.`,
        "Chỉ truyền tham số duy nhất: table_name."
      );
    }
    if (typeof args.table_name !== "string" || !args.table_name.trim()) {
      return makeToolError(
        "MISSING_REQUIRED_PARAM",
        "Thiếu tham số bắt buộc 'table_name' (kiểu string).",
        `Truyền table_name thuộc danh sách: ${permissions.table_allowlist.join(", ")}.`
      );
    }
    if (!permissions.table_allowlist.includes(args.table_name)) {
      return makeToolError(
        "PERMISSION_DENIED_TABLE",
        `Bảng '${args.table_name}' không nằm trong danh sách cho phép (allowlist).`,
        `Chỉ chọn 1 trong các bảng hợp lệ: ${permissions.table_allowlist.join(", ")}.`
      );
    }
    return null;
  }

  if (toolName === "execute_readonly_sql") {
    const extra = Object.keys(args).filter((k) => k !== "sql" && k !== "max_rows");
    if (extra.length > 0) {
      return makeToolError(
        "UNKNOWN_PROPERTIES",
        `Tham số không hợp lệ cho execute_readonly_sql: ${extra.join(", ")}.`,
        "Chỉ truyền 'sql' (bắt buộc) và tùy chọn 'max_rows' (1..100)."
      );
    }
    if (typeof args.sql !== "string" || args.sql.trim().length < 10) {
      return makeToolError(
        "INVALID_SQL_PARAM",
        "Tham số 'sql' phải là chuỗi có độ dài tối thiểu 10 ký tự.",
        "Cung cấp câu lệnh SELECT đầy đủ."
      );
    }
    if (args.max_rows !== undefined) {
      if (!Number.isInteger(args.max_rows) || args.max_rows < 1 || args.max_rows > permissions.max_rows_limit) {
        return makeToolError(
          "PERMISSION_ASK_OR_LIMIT_EXCEEDED",
          `Tham số max_rows=${args.max_rows} vượt quá giới hạn cho phép (1..${permissions.max_rows_limit}).`,
          `Đặt max_rows trong khoảng 1 đến ${permissions.max_rows_limit}, hoặc yêu cầu duyệt quyền export_large_dataset (luật 'ask').`
        );
      }
    }
    return null;
  }

  return makeToolError(
    "UNKNOWN_TOOL",
    `Tool '${toolName}' không tồn tại hoặc bị từ chối bởi chính sách quyền.`,
    "Gọi tools/list để xem danh sách tool được phép."
  );
}
