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
    └── p01-instruction-design/          # Checkpoint P01: Instruction & context design
        ├── README.md                    # Tài liệu tổng hợp & tự kiểm trước khi nộp
        ├── prompt_v1.md                 # System prompt & template chuẩn XML
        ├── output_schema.json           # JSON Schema để validate output tự động
        ├── sample_outputs.json          # 5 input & output mẫu đúng schema
        └── validate_outputs.py          # Script kiểm chứng 5 output mẫu theo schema
```

## Tiến độ Checkpoint
- [x] **P01** — Instruction & context design (`stage1-prompting/p01-instruction-design/`)
- [ ] **P02** — Few-shot examples
- [ ] **P03** — Prompt robustness
- [ ] **S01–S07** — Agent Skill
- [ ] **T01–T03** — Tool Calling & MCP Server
- [ ] **A01–O03** — Agent, Multi-agent & Orchestrator
- [ ] **W01–R02** — Workflow, Harness & RAG
- [ ] **Mock Project** — End-to-end local app & Demo
