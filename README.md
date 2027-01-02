# Safe Text-to-SQL cho Team Business / PM

Dự án **AI Text-to-SQL an toàn** cho phép PM / Business / Ban lãnh đạo đặt câu hỏi bằng tiếng Việt (ví dụ: *"Doanh thu tháng này theo từng nhóm sản phẩm là bao nhiêu?"*), AI tự động sinh câu lệnh SQL an toàn, chạy qua kết nối chỉ đọc (read-only) và trả về bảng/biểu đồ tóm tắt.

## Kiến trúc kỹ thuật cốt lõi
1. **Prompting & Robustness (Stage 1):** Thiết kế prompt chuẩn XML, JSON output schema kiểm chứng được, few-shot examples và chống Prompt Injection / SQL Injection.
2. **Agent Skill (Stage 1):** Đóng gói quy trình thành Skill tái sử dụng có trigger chuẩn, validator cố định và vòng tự sửa lỗi có giới hạn.
3. **MCP Server (Stage 2):** MCP Server làm cầu nối duy nhất giữa AI và Database (user read-only, phân quyền `allow / ask / deny`, không lộ credential).
4. **Agent & Guardrails (Stage 3):** Vòng lặp agent có giới hạn, guardrails bằng code/hooks, observability trace và đánh giá `pass@k` / `pass^k`.
5. **RAG (Stage 4):** Lưu schema database + từ điển nghiệp vụ (business glossary) + SQL mẫu (few-shot) có trích nguồn để AI không bịa tên bảng/cột.

## Cấu trúc thư mục theo lộ trình AIM

```text
safe-text-to-sql/
├── data/
│   ├── schema.sql                       # Schema DB mẫu (bán lẻ / e-commerce, có gắn nhãn cột PII)
│   └── business_glossary.md             # Từ điển nghiệp vụ chuẩn cho team Business/PM
└── stage1-prompting/
    ├── p01-instruction-design/          # Checkpoint P01: Instruction & context design
    │   ├── README.md
    │   ├── prompt_v1.md
    │   ├── output_schema.json
    │   ├── sample_outputs.json
    │   └── validate_outputs.py
    ├── p02-few-shot-examples/           # Checkpoint P02: Few-shot examples & holdout eval
    │   ├── README.md
    │   ├── prompt_v2_fewshot.md
    │   ├── holdout_dataset.json
    │   ├── eval_holdout.py
    │   ├── comparison_report.md
    │   └── results/
    └── p03-prompt-robustness/           # Checkpoint P03: Prompt & SQL Injection defense
        ├── README.md
        ├── prompt_v3_hardened.md
        ├── attack_suite.json
        ├── sql_output_validator.py
        └── attack_results.md
├── skills/
│   └── safe-text-to-sql/                # Agent Skill chuẩn (S01, S04, S05, S06, S07)
│       ├── SKILL.md
│       ├── CHANGELOG.md
│       ├── references/
│       └── scripts/validate_and_guard.py
└── stage1-skill/                        # Đánh giá trigger, baseline, feedback loop (S01–S07)
    ├── README.md
    ├── trigger_eval_dataset.json
    ├── eval_skill.py
    ├── trigger_and_safety_report.md
    ├── feedback_loop_run_log.md
    └── s01_invocation_evidence.md
├── stage2-tool-mcp/                     # Stage 2: Tool Schemas & MCP Server read-only (T01–T03)
│   ├── README.md
│   ├── db/seed_db.mjs
│   ├── mcp-server/
│   ├── tests/
│   └── docs/
└── stage3-agent/                        # Stage 3: Agent Loop, Hooks, Compactor, Subagents & Eval (A01–A08)
    ├── README.md
    ├── runtime_config.json
    ├── agent_loop.mjs
    ├── guardrails_hooks.mjs
    ├── context_compactor.mjs
    ├── subagents.mjs
    ├── eval_agent.mjs
    └── docs/
```

## Tiến độ Checkpoint
- [x] **P01** — Instruction & context design (`stage1-prompting/p01-instruction-design/`)
- [x] **P02** — Few-shot examples (`stage1-prompting/p02-few-shot-examples/`)
- [x] **P03** — Prompt robustness (`stage1-prompting/p03-prompt-robustness/`)
- [x] **S01, S03–S07** — Agent Skill (`skills/safe-text-to-sql/` & `stage1-skill/`)
- [x] **T01–T03** — Tool Calling & MCP Server (`stage2-tool-mcp/`)
- [x] **A01–A08** — Agent Loop, Hooks, Compactor, Subagents & Eval (`stage3-agent/`)
- [x] **M01–M03** — Multi-agent Multiplexing, Delegation & Reconciliation (`stage3-multi-agent/`)
- [x] **O01–O03** — Orchestrator Routing, Retries/Budgets & Evaluator (`stage3-orchestrator/`)
- [x] **W01–R02** — Workflow, Harness & RAG (`stage4-workflow-rag/`)
- [x] **Mock Project** — End-to-end local app & Demo (`mock-project-app/` & `stage5-mock-project/`)
