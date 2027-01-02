# W03 — Shipped GenAI Solution & Production Readiness Checklist

Giải pháp hoàn chỉnh chạy thực tế trên máy local nằm tại [../../mock-project-app/](../../mock-project-app/) (`node mock-project-app/server.mjs` → mở `http://localhost:3456`).

## 1. Production Readiness Review (PRR)
| Hạng mục | Cấu hình thực tế trong giải pháp |
| :--- | :--- |
| **Owner / Người phụ trách** | `Thinhtran42` (on-call & bảo trì repo `safe-text-to-sql`) |
| **Model Version Pinning (Ghim phiên bản)** | `MODEL_PIN = "qwen2.5-coder:14b-instruct-q4_K_M"` (hoặc `gemini-2.5-flash-2026-06` qua OpenAI-compat API), `PROMPT_TEMPLATE = "safe-text-to-sql@4.0.0"` kèm `sha256` hash |
| **SLO Độ trễ & Chi phí** | p95 latency ≤ `3,000 ms` (local MCP + SQLite < `50 ms`), tối đa `4,000 tokens/request`, `max_turns = 5` |
| **Monitoring & Observability** | Ghi vết JSON có `trace_id`, `template_version`, `rag_sources`, `tool_decision`, `latency_ms`, `feedback_rating` ra `mock-project-app/logs/requests.jsonl` |
| **Kill Switch** | Biến môi trường `SAFE_SQL_KILL_SWITCH=true` (hoặc nút cấu hình) lập tức khóa mọi thực thi SQL và trả thông báo bảo trì an toàn |
| **Rollback Plan** | Rollback prompt bằng đổi `PROMPT_VERSION` (`4.0.0 -> 3.0.0`), rollback skill bằng `git revert` theo SemVer tag trong `CHANGELOG.md` (< 2 phút) |
| **Kênh nhận góp ý người dùng** | Nút 👍 / 👎 + ô nhập góp ý ngay trên giao diện kết quả Web App (`POST /api/feedback`), lưu kèm `trace_id` để đưa vào bộ regression eval |
| **Security Review** | 4 lớp bảo vệ: Hardened Prompt → PreToolUse Code Hook → MCP Server `permissions.json` → SQLite `readOnly: true` + `redactSecrets()` |
