# H01 & H02 — Agent Harness Basics & Running Skills Inside a Harness

## 1. Kiến trúc Agent Harness (`H01`) — Phân tách Model đề xuất vs Harness thực thi

```text
+-------------------------------------------------------------------------+
| AGENT HARNESS (Host Runtime: agent_loop.mjs + guardrails_hooks.mjs)     |
|                                                                         |
|  [Model đề xuất]                   [Harness thực thi & kiểm soát]       |
|  - Chọn tool & tham số    =====>   - Validate JSON Schema (tool_schemas)|
|  - Đề xuất câu SQL        =====>   - Chạy PreToolUse Hook (chặn PII/DDL)|
|  - Yêu cầu bước tiếp      =====>   - Ép ngân sách max_turns/tokens/time |
|  - Đề xuất nạp Skill      =====>   - Tìm/Nạp SKILL.md theo 3 mức        |
|  - Trả kết quả cuối       =====>   - Redact secrets & ghi trace_id      |
+-------------------------------------------------------------------------+
```

| Thành phần Harness | Do Model quyết định? | Do Harness thực thi? | File cài đặt trong repo |
| :--- | :---: | :---: | :--- |
| Chọn tool + tham số (`tool_use`) | ✅ Đề xuất | ❌ Không | `stage2-tool-mcp/mcp-server/host_tool_adapter.mjs` |
| Kiểm tra quyền `allow / ask / deny` & chặn PII/DELETE | ❌ Không | ✅ **Cưỡng chế bằng code** | `stage2-tool-mcp/mcp-server/permissions.json`, `stage3-agent/guardrails_hooks.mjs` |
| Giới hạn vòng lặp (`max_turns`, `max_tokens`, `timeout`) | ❌ Không | ✅ **Cưỡng chế bằng code** | `stage3-agent/runtime_config.json`, `stage3-agent/agent_loop.mjs` |
| Ghi vết (`trace_id`) & che credential (`redactSecrets`) | ❌ Không | ✅ **Cưỡng chế bằng code** | `stage2-tool-mcp/mcp-server/server.mjs` |

---

## 2. Cơ chế Harness nạp Skill theo 3 mức & Log gỡ lỗi (`H02`)

### 3 mức nạp (Progressive Disclosure) của Skill trong Harness:
1. **Level 1 — Discovery (Metadata only):** Harness quét toàn bộ thư mục `skills/*/SKILL.md` và **chỉ nạp `name` + `description`** (~100 tokens/skill) vào danh sách skill khả dụng để tiết kiệm ngữ cảnh.
2. **Level 2 — Activation (Body `SKILL.md`):** Chỉ khi câu hỏi khớp với `description` trigger, Harness mới nạp phần thân quy trình 5 bước của `skills/safe-text-to-sql/SKILL.md` (~67 dòng).
3. **Level 3 — On-demand Resources & Scripts:** Chỉ khi bước thực thi cần đến, Harness mới đọc `references/schema_summary.md`, `references/permissions_matrix.md` và chạy script cố định `scripts/validate_and_guard.py`.

### Log thực tế cho thấy Skill được Tìm thấy → Được chọn → Được nạp (và cách lần vết khi chạy sai)
```text
[HARNESS-L1] discovery_scan: dir=skills/ -> found=['safe-text-to-sql'] (description_chars=565, status=active)
[HARNESS-L1] user_prompt: "Doanh thu thuần tháng này theo từng nhóm sản phẩm là bao nhiêu?"
[HARNESS-L1] trigger_match: skill='safe-text-to-sql' matched=true (reason="matches business revenue query; not DDL/theory")
[HARNESS-L2] skill_loaded: path='skills/safe-text-to-sql/SKILL.md' lines=67 tokens_added=420
[HARNESS-L3] resource_loaded: path='skills/safe-text-to-sql/references/schema_summary.md'
[HARNESS-L3] script_exec: cmd='python skills/safe-text-to-sql/scripts/validate_and_guard.py' exit_code=0 result='PASS'
```
- **Cách gỡ lỗi trong log nếu skill chạy sai:**
  1. Kiểm tra `[HARNESS-L1] discovery_scan`: skill có **được tìm thấy** không? *(Nếu không -> kiểm tra tên thư mục có trùng `name:` và frontmatter YAML hợp lệ không.)*
  2. Kiểm tra `[HARNESS-L1] trigger_match`: skill có **được chọn** không? *(Nếu không -> sửa trường `description` theo S04.)*
  3. Kiểm tra `[HARNESS-L2]` & `[HARNESS-L3]`: `SKILL.md`, `references/` và `validate_and_guard.py` có **được nạp/chạy** không hay bị lỗi đường dẫn/quyền?

---

## 3. Khái niệm, Khi nào áp dụng & So sánh Home-Made Loop vs Ready-Made Framework (`G8` — AG 18)
- **Định nghĩa (Definition):** Agent Harness là chương trình runtime bao quanh LLM để kiểm soát vòng lặp, nạp ngữ cảnh/skill theo 3 mức, thực thi tool, cưỡng chế quyền/sandbox, giới hạn ngân sách và ghi vết trace.
- **Khi nào cần Harness & đóng gói Skill:** Khi quy trình AI cần chạy lặp lại ổn định cho cả team, có rủi ro bảo mật/dữ liệu (như truy vấn DB thật) và cần tách rõ quy trình chuyên môn (`SKILL.md`) khỏi mã nguồn runtime.
- **So sánh Home-Made Loop vs Framework có sẵn (`Claude Agent SDK` / `LangGraph`):**

| Tiêu chí | Home-Made Loop (`agent_loop.mjs`) | Ready-Made Framework (`Claude Agent SDK` / `LangGraph`) |
| :--- | :--- | :--- |
| **Persistence / Checkpoint** | Tự lưu file JSON `checkpoint_<runId>.json` gọn nhẹ cho tác vụ ngắn (≤ 5 lượt). | Có sẵn Postgres/Redis checkpointer bền bỉ cho workflow chạy hàng giờ/ngày. |
| **Approvals (HITL)** | `preToolUseHook` trả `approval_required` rõ ràng, dễ audit từng dòng code. | Có sẵn interrupt/resume state machine nhưng cần học API riêng. |
| **Tracing & Observability** | Ghi JSONL `trace_id`, token, latency + `redactSecrets()` 0 dependency. | Tích hợp sẵn LangSmith / OpenTelemetry ở quy mô lớn. |
| **Sandbox & Security** | Kết nối trực tiếp MCP Server `readOnly: true`, diện tích tấn công cực nhỏ. | Tốt khi cần multi-tenant sandbox container phức tạp. |
| **Lựa chọn cho Safe Text-to-SQL** | **Chọn Home-Made Loop cho bản v1/Mock Project** (gọn ~150 dòng, kiểm soát 100% bảo mật, dễ giải thích); khi mở rộng lên hàng trăm user đồng thời mới chuyển sang LangGraph/Agent SDK. | |

