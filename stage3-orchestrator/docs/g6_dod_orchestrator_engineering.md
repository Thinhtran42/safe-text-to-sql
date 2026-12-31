# G6 DoD — Orchestrator Fan-Out Caps, Graceful Degradation & Evaluator Calibration (`g6-04` – `g6-06`)

## 1. Graceful Degradation khi Worker lỗi (`g6-04`)
Trong [orchestrator.mjs](../orchestrator.mjs), khi 1 trong 3 worker thất bại (`BlockedPiiWorkerTest` trả `permanent_error_no_retry` hoặc chạm `budget_exhausted`), hệ thống **không sập toàn bộ request**:
- 2 worker hợp lệ (`CategoryRevenueWorker`, `ChannelRevenueWorker`) vẫn hoàn tất và được tổng hợp bình thường.
- Subtask thất bại được **nêu rõ tên và trạng thái** trong metadata phản hồi (`failed_workers: ["BlockedPiiWorkerTest (PERMANENT_PERMISSION_DENIED)"]`) để PM biết rõ phần nào bị chặn/thiếu.

## 2. Giới hạn Fan-out, Concurrency, Per-Worker Timeout & Compact Summaries (`g6-05` — AG 11)
- **Concurrency & Fan-out Cap:** Giới hạn cứng `MAX_WORKERS = 3` (tối đa 3 worker song song/request).
- **Per-Worker Caps:** Mỗi worker có giới hạn riêng: `per_worker_timeout_ms = 5000`, `per_worker_max_steps = 3`, `max_retries = 2` (chỉ retry lỗi tạm thời `TRANSIENT_TIMEOUT` có exponential backoff).
- **Compact Summaries:** Worker chỉ trả về JSON tóm tắt gọn (`rows` ≤ 100 dòng + `row_count`), không trả raw log hay toàn bộ schema dump về Orchestrator.
- **Explicit Failed Subtasks in Synthesis:** Bản tổng hợp cuối cùng luôn gắn danh sách `cited_workers` thành công và nêu rõ tên các subtask thất bại/bị chặn.

## 3. Hiệu chỉnh Evaluator (Calibration), Tách Model/Prompt & Chọn Best Draft (`g6-06` — AG 12)
- **Tách riêng Generator vs Evaluator:** Generator sinh bản tổng hợp tiếng Việt từ worker outputs; Evaluator dùng **bộ kiểm tra tất định (`allowedNumbers` grounding check) + rubric prompt/model độc lập** (không dùng cùng prompt với Generator để tránh thiên vị tự chấm mình đúng).
- **Calibration với 40 đánh giá của con người (Human Ratings):**
  - Chuẩn bị bộ mẫu calibration gồm **40 bản nháp tổng hợp** (20 đạt chuẩn bám nguồn, 10 chứa số liệu bịa/làm tròn sai, 10 thiếu cảnh báo worker lỗi) được 2 thành viên Business/Dev chấm nhãn.
  - Ngưỡng chấp nhận trước khi đưa vào production: **Agreement ≥ 90% (Cohen's κ ≥ 0.80)** và **False Positive = 0%** với lỗi bịa số liệu (ungrounded numbers).
- **Ship Best Draft (không mù quáng lấy bản cuối):** Mọi vòng trong `eval_history` đều được chấm điểm (`score = 1.0 - ungrounded_ratio`). Nếu chạm `MAX_EVAL_ROUNDS = 2` mà bản cuối vẫn lỗi hơn bản trước, Orchestrator chọn **`best_draft` có điểm cao nhất** (thay vì luôn lấy bản cuối cùng) kèm trạng thái rõ ràng.
