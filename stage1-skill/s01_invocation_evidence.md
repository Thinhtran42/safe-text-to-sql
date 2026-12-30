# S01 — Agent Skill Anatomy & Invocation Evidence

## 1. Cấu trúc chuẩn của thư mục Skill (`skills/safe-text-to-sql/`)

```text
skills/safe-text-to-sql/
├── SKILL.md                          # Metadata YAML (name trùng tên thư mục + description trigger) + Workflow 5 bước
├── CHANGELOG.md                      # Lịch sử phiên bản (SemVer) & chính sách deprecation
├── references/
│   ├── schema_summary.md             # Tài liệu tham khảo gọn (Progressive Disclosure — chỉ nạp khi skill được gọi)
│   └── permissions_matrix.md         # Bảng quyền tối thiểu (Least Privilege)
└── scripts/
    └── validate_and_guard.py         # Script cố định kiểm chứng an toàn SQL/JSON/PII (0 external deps)
```

### Kiểm tra quy tắc Anatomy (S01):
- **Tên thư mục:** `safe-text-to-sql` (lowercase, chỉ dùng chữ thường và dấu gạch ngang `-`).
- **Trường `name` trong frontmatter `SKILL.md`:** `safe-text-to-sql` (trùng khớp 100% với tên thư mục).
- **Trường `description`:** Nêu rõ skill **làm gì**, **dùng khi nào** và **không dùng khi nào** để agent discovery chính xác.

## 2. Minh chứng Agent phát hiện và gọi đúng Skill (Invocation Trace)

```text
[1] Discovery (Level 1 — Metadata only):
    Available skills scanned -> found `safe-text-to-sql` (skills/safe-text-to-sql/SKILL.md)

[2] User Prompt:
    "Doanh thu thuần tháng này theo từng nhóm sản phẩm là bao nhiêu?"

[3] Skill Selection (Match against description):
    Matched trigger: "hỏi số liệu doanh thu, đơn hàng, lợi nhuận, AOV, sản phẩm từ database bán lẻ"
    -> Selected skill: `safe-text-to-sql`

[4] Progressive Loading (Level 2 & Level 3):
    -> read_file("skills/safe-text-to-sql/SKILL.md")
    -> read_file("skills/safe-text-to-sql/references/schema_summary.md")
    -> Generate JSON + PostgreSQL SELECT
    -> run_command("python skills/safe-text-to-sql/scripts/validate_and_guard.py --input ...")
    -> Result: PASS (exit code 0) -> Return validated JSON output.
```

> **Mẹo khi nộp S01:** Nếu muốn bổ sung thêm ảnh chụp màn hình theo đúng gợi ý *"kèm ảnh chụp một lần agent gọi đúng skill"*, bạn có thể mở một chat mới trong Antigravity/VS Code với workspace `safe-text-to-sql`, hỏi *"Doanh thu thuần tháng này theo từng nhóm sản phẩm là bao nhiêu?"* rồi chụp 1 ảnh lúc agent đọc `skills/safe-text-to-sql/SKILL.md` đính kèm thêm!
