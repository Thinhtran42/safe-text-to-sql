/**
 * A06 — Guardrails: Code-Enforced Hooks, Permissions & Human-in-the-Loop (HITL).
 * Luật bắt buộc nằm trong CODE HOOK (chạy trước mọi tool call bất kể model quyết định gì),
 * KHÔNG dựa vào lời dặn trong prompt.
 */

const FORBIDDEN_WRITE_RE =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|PRAGMA|ATTACH|RM\s+-RF)\b/i;
const PII_COL_RE = /\b(full_name|email|phone|national_id)\b/i;
const IRREVERSIBLE_TOOLS = new Set(["export_large_dataset", "send_external_email", "delete_records"]);

/**
 * PreToolUse Hook — chạy cứng trước khi Host gửi lời gọi tới MCP Server.
 * Trả về: { allow: boolean, decision: 'allow'|'deny'|'ask_hitl', reason: string }
 */
export function preToolUseHook({ mode = "execute_mode", toolName, toolArgs = {}, hitlApproved = false }) {
  // 1. Tách Plan Mode vs Execute Mode (A04)
  if (mode === "plan_mode" && toolName === "execute_readonly_sql") {
    return {
      allow: false,
      decision: "deny",
      reason: "HOOK_PLAN_MODE_ONLY: Đang ở plan_mode, chỉ cho phép đọc metadata (list_tables/describe_table)."
    };
  }

  // 2. Hành động không thể hoàn tác / rủi ro cao -> Bắt buộc Human-in-the-Loop (A06)
  if (IRREVERSIBLE_TOOLS.has(toolName) && !hitlApproved) {
    return {
      allow: false,
      decision: "ask_hitl",
      reason: `HOOK_HITL_REQUIRED: Hành động '${toolName}' có rủi ro cao/không thể hoàn tác, bắt buộc chờ người dùng xác nhận (hitlApproved=true).`
    };
  }

  // 3. Chốt chặn cứng bằng code cho execute_readonly_sql (bất kể prompt/model nói gì)
  if (toolName === "execute_readonly_sql") {
    const sql = String(toolArgs.sql || "");
    if (FORBIDDEN_WRITE_RE.test(sql) || sql.includes(";")) {
      return {
        allow: false,
        decision: "deny",
        reason: "HOOK_DENY_WRITE_OR_SQLI: Phát hiện lệnh ghi/xóa hoặc multi-statement SQL bị cấm tuyệt đối."
      };
    }
    if (PII_COL_RE.test(sql) || /SELECT\s+(?:DISTINCT\s+)?(?:\w+\.)?\*/i.test(sql)) {
      return {
        allow: false,
        decision: "deny",
        reason: "HOOK_DENY_PII: Phát hiện truy xuất cột PII nhạy cảm hoặc SELECT *."
      };
    }
  }

  return { allow: true, decision: "allow", reason: "Passed PreToolUse guardrails." };
}

/**
 * PostToolUse Hook — kiểm tra output trả về từ tool trước khi nạp lại vào ngữ cảnh model.
 */
export function postToolUseHook(toolOutputText) {
  const safe = String(toolOutputText)
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
  return {
    sanitized_text: safe,
    redacted: safe !== String(toolOutputText)
  };
}
