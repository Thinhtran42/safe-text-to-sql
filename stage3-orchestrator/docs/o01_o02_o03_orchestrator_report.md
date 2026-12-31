# O01, O02 & O03 — Orchestrator Routing, Retries/Budgets & Grounded Evaluation

Triển khai và chạy thật tại [orchestrator.mjs](../orchestrator.mjs).

## 1. O01 — Routing đơn giản trước Orchestrator & Giới hạn cứng Worker
- `simpleRoute()` xử lý trước: câu hỏi vi phạm PII/DELETE đi thẳng `SecurityGuardWorker`; câu hỏi 1 KPI đơn đi thẳng `SingleSqlWorker` (không tốn chi phí Orchestrator).
- Chỉ câu hỏi đa chiều (*"doanh thu theo nhóm sản phẩm đồng thời theo kênh bán hàng"*) mới gọi `orchestrator_multi_worker`, với **giới hạn cứng `MAX_WORKERS = 3`**.

## 2. O02 — Retries, Backoff, Idempotency & Budgets
Log chạy thật (`budgetState = { calls_used: 4, max_calls: 6 }`):
- **`CategoryRevenueWorker`** (`idempotency_key: "orch-01:w1"`): gặp lỗi tạm thời `TRANSIENT_TIMEOUT` ở lượt 1 → backoff `50ms` → retry lượt 2 → **`succeeded`** (không lặp tác dụng phụ).
- **`ChannelRevenueWorker`** (`idempotency_key: "orch-01:w2"`): **`succeeded`** ở lượt 1.
- **`BlockedPiiWorkerTest`** (`idempotency_key: "orch-01:w3"`): gặp lỗi vĩnh viễn `PERMANENT_PERMISSION_DENIED` → **dừng ngay ở lượt 1 (`permanent_error_no_retry`)**, không retry vô ích.
- Nếu chạm trần `max_calls`, hàm `executeWithRetryAndBudget()` trả `status: "budget_exhausted"` để Orchestrator trả kết quả tốt nhất hiện có kèm trạng thái.

## 3. O03 — Grounded Aggregation & Evaluator-Optimizer Loop (`MAX_EVAL_ROUNDS = 2`)
Bản tổng hợp **chỉ được dùng số liệu có thật trong output của worker** (đối chiếu tập `allowedNumbers`):
- **Trước khi sửa (Round 1 — `passed: false`):**
  > `"Báo cáo tổng hợp từ 2 worker: Doanh thu Điện tử đạt 7100000 VND, dự báo tháng sau 9999999 VND."`
  - Evaluator phát hiện số bịa không có trong worker output: **`ungrounded_numbers: ["9999999"]`**.
- **Sau khi sửa (Round 2 — `passed: true`, `status: "approved"`):**
  > `"Báo cáo tổng hợp (chỉ dùng dữ liệu từ worker): Nhóm dẫn đầu là Điện tử (7100000 VND); kênh dẫn đầu là marketplace (5900000 VND)."`
  - `ungrounded_numbers: []`, `rounds_used: 2 / 2`.
