# Stage 3 — Module Orchestrator (`O01`, `O02`, `O03`)

Triển khai bộ điều phối chạy thật trên Node 24 nối MCP Server tại [orchestrator.mjs](./orchestrator.mjs):
- **O01 — Routing & worker orchestration:** [docs/o01_o02_o03_orchestrator_report.md](./docs/o01_o02_o03_orchestrator_report.md) — thử `simpleRoute()` trước, chỉ kích hoạt Orchestrator cho câu hỏi đa chiều với giới hạn cứng `MAX_WORKERS = 3`.
- **O02 — Retries & budgets:** Phân biệt `TRANSIENT_TIMEOUT` (retry có backoff + `idempotency_key`) vs `PERMANENT_PERMISSION_DENIED` (dừng ngay không retry) + giới hạn ngân sách `max_calls`.
- **O03 — Evaluator & aggregation:** Tổng hợp chỉ bám dữ liệu từ worker outputs + vòng chấm & sửa giới hạn cứng `MAX_EVAL_ROUNDS = 2` (phát hiện & loại bỏ số liệu bịa `9999999` ở vòng 1 → `approved` ở vòng 2).
