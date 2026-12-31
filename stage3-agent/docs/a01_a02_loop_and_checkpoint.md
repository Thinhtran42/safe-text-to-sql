# A01 (Agent Loop) & A02 (Planning & Checkpoint State)

## 1. Giới hạn cứng & Xử lý tường minh `stop_reason` (`agent_loop.mjs` — A01)
Mỗi lần chạy `runAgentWithCheckpointing()` đều áp đặt 3 giới hạn cứng từ `runtime_config.json` trước mỗi lượt:
- **`max_turns`** (mặc định `5` lượt) → dừng với `stop_reason = "max_turns_reached"`
- **`max_tokens`** (mặc định `4,000` tokens) → dừng với `stop_reason = "token_budget_exceeded"`
- **`max_duration_ms`** (mặc định `15,000` ms) → dừng với `stop_reason = "timeout_exceeded"`
- Các trạng thái dừng khác được xử lý rõ ràng (không lỗi âm thầm): `"completed"`, `"paused_at_checkpoint"`, `"blocked_by_guardrail"`, `"approval_required"`.

### Log chạy thật — Dừng đúng giới hạn `max_turns = 2` trên kế hoạch 3 bước (A01)
```text
=== DEMO 1 (A01): Stop cleanly at max_turns limit (max_turns=2 for 3-step plan) ===
stop_reason=max_turns_reached | completed=2/3 | tokens=472
```

---

## 2. Lưu kế hoạch & trạng thái ra file, chạy tiếp sau khi dừng giữa chừng (A02)
Sau mỗi bước hoàn thành, agent tự động lưu toàn bộ `plan`, `completed_step_index`, `tokens_used`, `trace_events` và `results` ra file JSON (`stage3-agent/state/checkpoint_<runId>.json`). Khi chạy lại cùng `runId`, agent đọc checkpoint và **tiếp tục đúng từ bước tiếp theo** (không chạy lặp lại các bước đã xong).

### Log chạy thật — Pause ở bước 2/3 rồi Resume hoàn tất bước 3/3 (A02)
```text
=== DEMO 2 (A02): Pause at Step 2 & Resume cleanly from checkpoint file ===
[Part 1] stop_reason=paused_at_checkpoint | completed=2/3 | checkpoint saved.
[Part 2 - Resumed] stop_reason=completed | completed=3/3 | resumed_count=1
```
*(File checkpoint mẫu lưu tại [state/checkpoint_demo-a01-limit.json](../state/checkpoint_demo-a01-limit.json).)*
