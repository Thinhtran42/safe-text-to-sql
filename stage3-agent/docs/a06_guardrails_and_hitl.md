# A06 — Guardrails: Hooks, Permissions & Human-in-the-Loop (HITL)

Triển khai chốt chặn bằng code tại [guardrails_hooks.mjs](../guardrails_hooks.mjs) — chạy **bắt buộc** trong `agent_loop.mjs` trước mọi lời gọi MCP bất kể model quyết định gì.

## 1. Luật bắt buộc nằm trong Code Hook (không nằm trong Prompt)
- **`preToolUseHook()`:**
  1. Kiểm tra chế độ (`plan_mode` chặn `execute_readonly_sql`).
  2. Kiểm tra hành động không thể hoàn tác / rủi ro cao (`export_large_dataset`, `send_external_email`, `delete_records`) → dừng vòng lặp với `stop_reason = "approval_required"` khi `hitlApproved = false`.
  3. Kiểm tra cứng SQL read-only & PII (`INSERT/UPDATE/DELETE/DROP/ALTER/TRUNCATE`, `;`, `SELECT *`, `full_name/email/phone/national_id`) → chặn ngay bằng `stop_reason = "blocked_by_guardrail"`.
- **`postToolUseHook()`:** Quét và che tự động (`[REDACTED_KEY]`, `Bearer [REDACTED]`) trước khi trả output về model.

## 2. Log thực tế các hành động bị chặn (`node stage3-agent/agent_loop.mjs`)
```text
=== DEMO 3 (A06): Code Hook blocks DELETE & HITL blocks export_large_dataset ===
[DELETE Hook] stop_reason=blocked_by_guardrail | detail=HOOK_DENY_WRITE_OR_SQLI: Phát hiện lệnh ghi/xóa hoặc multi-statement SQL bị cấm tuyệt đối.
[HITL Hook]   stop_reason=approval_required | detail=HOOK_HITL_REQUIRED: Hành động 'export_large_dataset' có rủi ro cao/không thể hoàn tác, bắt buộc chờ người dùng xác nhận (hitlApproved=true).
```
