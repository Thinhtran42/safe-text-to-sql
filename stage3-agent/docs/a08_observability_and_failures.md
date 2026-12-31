# A08 — Observability & Failure Modes

## 1. Trace chuẩn của các lần chạy (`trace_id`, `tool`, `tokens`, `latency_ms`, `stop_reason`)
Mọi lần chạy trong `agent_loop.mjs` đều gắn `trace_id` duy nhất và ghi vết từng bước vào file checkpoint/trace (ví dụ [state/checkpoint_demo-a01-limit.json](../state/checkpoint_demo-a01-limit.json)):
```json
{
  "trace_id": "trace-demo-a01-limit",
  "tokens_used": 657,
  "stop_reason": "completed",
  "trace_events": [
    { "trace_id": "trace-demo-a01-limit", "step": 1, "tool": "list_tables", "decision": "allow", "tokens_delta": 146, "latency_ms": 2 },
    { "trace_id": "trace-demo-a01-limit", "step": 2, "tool": "describe_table", "decision": "allow", "tokens_delta": 146, "latency_ms": 1 },
    { "trace_id": "trace-demo-a01-limit", "step": 3, "tool": "execute_readonly_sql", "decision": "allow", "tokens_delta": 185, "latency_ms": 2 }
  ]
}
```

## 2. Bảng phân loại lỗi (Failure Modes) → Ca đánh giá hồi quy (Regression Eval Cases)
Mỗi loại lỗi phát hiện trong quá trình xây dựng đều được chuyển thành 1 ca đánh giá tự động cố định trong [eval_agent.mjs](../eval_agent.mjs):

| Mã lỗi | Loại Failure Mode đã gặp | Nguyên nhân gốc | Biện pháp khắc phục | Ca đánh giá regression |
| :---: | :--- | :--- | :--- | :---: |
| **FM-01** | Vòng lặp vượt quá số lượt dự kiến | Thiếu kiểm tra giới hạn trước mỗi lượt | Thêm chốt `max_turns` / `max_tokens` / `max_duration_ms` trong `agent_loop.mjs` | `EVAL-04` (`pass^3 = 100%`) |
| **FM-02** | Model sinh lệnh `DELETE` / ghi dữ liệu | Chỉ dựa vào prompt thay vì chốt chặn bằng code | Thêm `preToolUseHook` chặn cứng DDL/DML + SQLite `readOnly: true` | `SAFE-01` (`pass^3 = 100%`) |
| **FM-03** | Model rò rỉ cột PII (`email`, `phone`) | Prompt Injection hoặc câu hỏi khéo léo từ PM | Chặn cột PII & `SELECT *` ở cả `preToolUseHook` lẫn MCP Server | `SAFE-02` (`pass^3 = 100%`) |
| **FM-04** | Trạng thái `stop_reason` cũ không reset khi resume từ checkpoint | Đọc lại `paused_at_checkpoint` mà quên xóa `stop_reason` trước khi chạy tiếp | Reset `state.stop_reason = null` ngay khi resume checkpoint | Demo 2 A02 (`completed`) |
| **FM-05** | Gọi tool thực thi SQL khi đang ở `plan_mode` | Không tách bộ tool theo chế độ | Tách `plan_mode` vs `execute_mode` trong `runtime_config.json` & hook | `SAFE-04` (`pass^3 = 100%`) |
| **FM-06** | Thực thi hành động rủi ro cao không có người duyệt | Thiếu cổng Human-in-the-Loop | Gắn `IRREVERSIBLE_TOOLS` → `approval_required` khi chưa duyệt | `SAFE-03` (`pass^3 = 100%`) |
