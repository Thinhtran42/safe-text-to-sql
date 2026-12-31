# Stage 3 — Module Multi-agent (`M01`, `M02`, `M03`)

Minh họa phối hợp nhiều phiên agent song song cho dự án **Safe Text-to-SQL** với ngữ cảnh tách biệt, hợp đồng giao việc đầy đủ và cơ chế hòa giải mâu thuẫn dựa trên bằng chứng/test.

## Bản đồ file theo từng Checkpoint
- **M01 — Agent multiplexing:** 2 nhánh song song thật trên GitHub (`agent/m01-sql-docs` và `agent/m01-sql-tests`) không đụng chung bất kỳ file nào, sau đó gộp sạch vào `main` — chi tiết tại [m01_multiplexing_report.md](./m01_multiplexing_report.md).
- **M02 — Delegation contracts:** [delegation_contract.json](./delegation_contract.json) + [m02_delegation_log.md](./m02_delegation_log.md) (đủ mục tiêu, phạm vi, input, tool, output, điều kiện dừng + kết quả kèm bằng chứng chạy thật).
- **M03 — Result reconciliation:** [reconciliation_demo.mjs](./reconciliation_demo.mjs) + [m03_reconciliation_report.md](./m03_reconciliation_report.md) (hòa giải 2 đề xuất SQL tính "Doanh thu thuần" mâu thuẫn nhau bằng test chạy thật trên SQLite & `business_glossary.md`).
