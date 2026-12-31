# A07 — Subagents (Mô Tả Hẹp, Ít Tool & Chạy Song Song Độc Lập)

Triển khai tại [subagents.mjs](../subagents.mjs).

## 1. Thiết kế 3 Subagent chuyên biệt
| Subagent | Phạm vi hẹp | Bộ Tool tối thiểu | Output Contract |
| :--- | :--- | :--- | :--- |
| **`SchemaExplorer`** | Chỉ khám phá bảng và nhận diện cột PII | `list_tables`, `describe_table` | `{ tables[], pii_columns_detected[] }` |
| **`SqlSecurityAuditor`** | Chỉ thẩm định SQL theo luật read-only & PII (không đụng DB) | *(không có tool DB)* | `{ approved, decision, reason }` |
| **`BusinessSummarizer`** | Chỉ chạy SQL đã được duyệt và tóm tắt tiếng Việt cho PM | `execute_readonly_sql` | `{ row_count, chart_type, summary_vi, rows[] }` |

- **Nguyên tắc song song:** Chỉ chạy song song (`Promise.all`) 2 subagent **độc lập nhau** (`SchemaExplorer || SqlSecurityAuditor`); `BusinessSummarizer` phụ thuộc kết quả duyệt của `SqlSecurityAuditor` nên chạy tuần tự ở Stage B.

## 2. Log thực tế giao việc & kết quả trả về (`node stage3-agent/subagents.mjs`)
```json
// Stage A (Parallel): SchemaExplorer (2ms) || SqlSecurityAuditor (1ms)
{
  "schemaReport": {
    "subagent": "SchemaExplorer",
    "latency_ms": 2,
    "output": {
      "tables": ["customers", "product_categories", "products", "orders", "order_items"],
      "pii_columns_detected": ["full_name", "email", "phone", "national_id"]
    }
  },
  "auditReport": {
    "subagent": "SqlSecurityAuditor",
    "latency_ms": 1,
    "output": {
      "approved": true,
      "decision": "allow",
      "reason": "Passed PreToolUse guardrails."
    }
  }
}

// Stage B (Dependent): BusinessSummarizer (2ms)
{
  "subagent": "BusinessSummarizer",
  "latency_ms": 2,
  "output": {
    "row_count": 3,
    "chart_type": "bar_chart",
    "summary_vi": "Nhóm sản phẩm dẫn đầu doanh thu thuần là 'Điện tử' với 7.100.000 VND (tổng 3 nhóm sản phẩm hợp lệ).",
    "rows": [
      { "category_name": "Điện tử", "net_revenue": 7100000 },
      { "category_name": "Gia dụng", "net_revenue": 5900000 },
      { "category_name": "Thời trang", "net_revenue": 750000 }
    ]
  }
}
```
