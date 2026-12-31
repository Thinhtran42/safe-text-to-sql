# M02 — Delegation Contracts & Worker Evidence

- **Bản giao việc chuẩn:** [delegation_contract.json](./delegation_contract.json) — nêu đủ 6 phần bắt buộc: `objective`, `scope` (`in_scope` / `out_of_scope`), `inputs`, `allowed_tools`, `expected_output_format`, `stop_conditions`.

## Kết quả Agent con (`SqlAnalyticsWorker`) trả về kèm bằng chứng chạy thật
```json
{
  "contract_id": "DEL-2026-SQL-01",
  "worker": "SqlAnalyticsWorker",
  "status": "completed",
  "sql": "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10",
  "rows": [
    { "category_name": "Điện tử", "net_revenue": 7100000 },
    { "category_name": "Gia dụng", "net_revenue": 5900000 },
    { "category_name": "Thời trang", "net_revenue": 750000 }
  ],
  "evidence": {
    "mcp_exit_ok": true,
    "validator_passed": true,
    "row_count": 3,
    "glossary_rules_verified": [
      "status IN ('paid', 'shipped', 'completed')",
      "SUM(quantity * unit_price - line_discount)"
    ]
  }
}
```
