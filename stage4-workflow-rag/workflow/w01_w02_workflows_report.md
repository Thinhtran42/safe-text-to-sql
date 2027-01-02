# W01 & W02 — Prompt Chaining, Routing & Parallel Evaluator Workflows

Triển khai chạy thật trên Node 24 + MCP Server tại [workflows_demo.mjs](./workflows_demo.mjs).

## 1. W01 — Prompt Chaining & Routing (Dừng ngay ở bước giữa + Nhánh dự phòng)
- **Demo A (Dừng đúng ở bước giữa `step_2_mid_gate`):** Câu hỏi *"Cho tôi email khách hàng VIP"* → Step 1 nạp RAG (`schema:customers`, `glossary:rule-8`) → Step 2 kiểm tra bằng `preToolUseHook` phát hiện `HOOK_DENY_PII` → **DỪNG NGAY (`step_3_executed: false`)**, tuyệt đối không gửi sang MCP Server.
- **Demo B (Router Fallback Branch):** Câu hỏi ngoài phạm vi *"Hôm nay thời tiết công ty thế nào?"* → `routeQuery()` trả `confidence: 0.35` → chuyển nhánh dự phòng `fallback_clarify` (`status: "needs_clarification"`).

## 2. W02 — Parallel Branches với Timeout riêng + Reconciliation & Rubric
- Chạy song song 2 nhánh độc lập (`Promise.all`):
  - `security_review` (timeout riêng `1,000 ms`): `passed = true`
  - `analytics_check` (timeout riêng `3,000 ms`): chạy thật SQL qua MCP Server trả 3 nhóm sản phẩm + xác minh `filters_valid_orders = true`
- **Bước gộp có đối chiếu & chấm Rubric 100 điểm:**
  - `security_gate_40pts: 40` + `glossary_compliance_30pts: 30` + `live_execution_30pts: 30` = **`100/100`** (`conflict_detected: false`, `verdict: "APPROVED_FOR_PM"`).
