# Stage 1 — Module Skill (`S01`, `S03`, `S04`, `S05`, `S06`, `S07`)

Thư mục này chứa toàn bộ bằng chứng kiểm thử, đánh giá trigger, log vòng sửa lỗi và báo cáo cho Agent Skill **[`skills/safe-text-to-sql/`](../skills/safe-text-to-sql/)**.

## Bản đồ file theo từng Checkpoint

| Checkpoint | Nội dung chính | File / Link nộp bài |
| :---: | :--- | :--- |
| **S01** | Agent Skill anatomy (`SKILL.md` + metadata trùng tên thư mục + minh chứng gọi skill) | [skills/safe-text-to-sql/](../skills/safe-text-to-sql/) & [s01_invocation_evidence.md](./s01_invocation_evidence.md) |
| **S03** | Skill testing & safety (Baseline vs Skill + review script) | [trigger_eval_dataset.json](./trigger_eval_dataset.json), [eval_skill.py](./eval_skill.py), [trigger_and_safety_report.md](./trigger_and_safety_report.md) |
| **S04** | Description & trigger engineering (24 prompt có nhãn: 12 kích hoạt + 12 im lặng) | [SKILL.md](../skills/safe-text-to-sql/SKILL.md) & [trigger_and_safety_report.md](./trigger_and_safety_report.md) |
| **S05** | Skill runtime: tools, scripts & permissions (bảng quyền + script cố định) | [validate_and_guard.py](../skills/safe-text-to-sql/scripts/validate_and_guard.py) & [permissions_matrix.md](../skills/safe-text-to-sql/references/permissions_matrix.md) |
| **S06** | Skill instructions: workflows & feedback loops (5 bước + vòng sửa tối đa 3 lượt) | [SKILL.md](../skills/safe-text-to-sql/SKILL.md) & [feedback_loop_run_log.md](./feedback_loop_run_log.md) |
| **S07** | Skill distribution & lifecycle (owner, SemVer, CHANGELOG, PR review kèm eval) | [CHANGELOG.md](../skills/safe-text-to-sql/CHANGELOG.md) & GitHub Pull Request nâng cấp `v1.0.0 -> v1.1.0` |
