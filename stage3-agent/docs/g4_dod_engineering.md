# G4 DoD — Advanced Agent Engineering Standards (`g4-08` – `g4-14`)

Tài liệu bổ sung bằng chứng chi tiết cho 7 tiêu chí nâng cao (`AG 01`–`AG 09`) của **G4 Agent DoD**, gắn trực tiếp với hệ thống `stage3-agent/`.

## 1. Mức tự chủ (Autonomy Level) & Lý do chọn Agent (`g4-08` — AG 01)
- **Mức tự chủ chọn:** **L2 — Supervised Execution (Read-only autonomous, Risky actions require HITL)**.
  - Agent tự chủ khám phá schema, sinh SQL chỉ đọc, chạy qua MCP và tự sửa lỗi cú pháp/validator (tối đa 3 lượt).
  - Mọi hành động không thể hoàn tác (`export_large_dataset`, ghi/xóa) đều bị khóa bởi hook HITL (`approval_required`), không nâng lên L3/L4 tự chạy ngầm vì dữ liệu kinh doanh yêu cầu độ chính xác và bảo mật tuyệt đối.
- **Vì sao Agent thắng Fixed Workflow cho bài toán Text-to-SQL:** Câu hỏi tiếng Việt của PM rất đa dạng (có câu chỉ cần 1 bảng `orders`, có câu cần join 4 bảng, có câu cần `describe_table` thêm hoặc tự sửa lỗi SQL khi lần đầu sai tên cột/thiếu `LIMIT`). Fixed workflow không xử lý được vòng khám phá động & tự sửa lỗi theo thông báo lỗi thực tế từ MCP.

## 2. Đầy đủ lối thoát bằng code (`g4-09` — AG 02)
Trong `stage3-agent/agent_loop.mjs`, vòng lặp áp đặt đủ **6 lối thoát tường minh bằng code**:
1. `completed`: Hoàn tất toàn bộ kế hoạch.
2. `max_turns_reached`: Chạm trần số lượt (`max_turns = 5`).
3. `token_budget_exceeded`: Chạm trần ngân sách token (`max_tokens = 4000`).
4. `timeout_exceeded`: Chạm trần thời gian thực (`max_duration_ms = 15000`).
5. `no_progress_detected`: Phát hiện lặp lại cùng một `(tool, args)` hoặc không tăng `completed_step_index` sau 2 lượt liên tiếp → dừng tránh vòng lặp vô ích.
6. `approval_required` / `blocked_by_guardrail`: Chuyển giao người duyệt (HITL) hoặc chặn bảo mật.

## 3. Context Budget, Compaction tại 70–80% & Cacheable Prefix (`g4-10` — AG 05)
- Ngưỡng kích hoạt nén ngữ cảnh tự động trong `context_compactor.mjs`: khi `tokens_used >= 0.75 * max_tokens` (70–80% context budget).
- Dọn sạch các `tool_result` cũ (giảm **89.4%** từ `2,502 → 266 tokens`), đồng thời giữ nguyên **stable prefix** (`<system>` + tool schemas + `<static_context>`) ở đầu prompt để tận dụng Prompt Caching.

## 4. Typed Plan với `done_when` & Replan khi lỗi (`g4-11` — AG 06)
Mỗi bước trong kế hoạch (`state.plan`) được định nghĩa dạng typed object có điều kiện hoàn tất kiểm chứng được:
```json
{
  "step": 1,
  "tool": "execute_readonly_sql",
  "idempotency_key": "run-demo-01:step-1",
  "done_when": "is_error == false AND row_count <= 100 AND validator_pass == true",
  "status": "done"
}
```
Khi một bước không đạt `done_when` (ví dụ `describe_table` báo thiếu cột hoặc `SQL_EXECUTION_ERROR`), agent đọc `how_to_fix` để **replan** bước kế tiếp (tối đa 3 vòng).

## 5. Kiểm chứng tất định trước LLM Judge & Giới hạn Reflection ≤ 3 vòng (`g4-12` — AG 07)
- **Deterministic-first:** Mọi output đều đi qua kiểm tra bằng code tất định (`output_schema.json` + `sql_output_validator.py` + `validate_and_guard.py` + `preToolUseHook`) **trước** bất kỳ đánh giá ngữ nghĩa nào.
- **Bounded Reflection:** Vòng sửa lỗi giới hạn cứng `max_attempts = 3` với feedback cụ thể (`error_code` + `how_to_fix`, xem `stage1-skill/feedback_loop_run_log.md`).

## 6. Long-Term Memory có phạm vi Tenant, Upsert, Nguồn/Ngày & Không lưu Credential (`g4-13` — AG 08)
File [state/memory_decisions.json](../state/memory_decisions.json) lưu memory theo chuẩn:
- **Scoped theo `tenant_id` / `user_id`:** tách biệt quy ước nghiệp vụ giữa các team.
- **Upsert (cập nhật theo key) thay vì append vô hạn**, kèm trường `source` và `updated_at`.
- **Zero credentials:** Qua `postToolUseHook` / `redactSecrets()`, tuyệt đối không lưu mật khẩu, token hay dữ liệu PII vào memory.

## 7. Checkpoint sau mỗi bước & Idempotency Key (`g4-14` — AG 09)
- `agent_loop.mjs` lưu checkpoint ra file `state/checkpoint_<runId>.json` ngay sau từng bước hoàn thành.
- Mỗi bước gắn **`idempotency_key = "<run_id>:step-<index>"`** — khi resume sau sự cố, agent kiểm tra `completed_step_index` và `completed_idempotency_keys` nên **không bao giờ lặp lại tác dụng phụ** của bước đã chạy.
