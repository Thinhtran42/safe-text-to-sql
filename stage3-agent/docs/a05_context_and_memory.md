# A05 — Context Engineering & Memory

Triển khai tại [context_compactor.mjs](../context_compactor.mjs) và file memory bền vững [state/memory_decisions.json](../state/memory_decisions.json).

## 1. Chiến lược quản lý ngữ cảnh
- **Chỉ nạp khi cần (On-demand loading):** Khám phá từng bảng bằng `describe_table` thay vì nhét toàn bộ DB lớn vào prompt.
- **Dọn kết quả tool cũ (Tool Result Pruning/Compaction):** Giữ nguyên `system`, `user_question` gốc và kết quả tool gần nhất; nén toàn bộ các `tool_result` cũ (schema dump, truy vấn nháp 50 dòng) thành 1 dòng tóm tắt.
- **Memory bền vững nằm trong file:** Mọi quyết định quan trọng (`selected_tables`, `business_rules`, `pii_columns_excluded`) được ghi ra `stage3-agent/state/memory_decisions.json` thay vì chỉ nằm trong lịch sử hội thoại dễ bị trôi.

## 2. Bản ghi số token thực tế trước & sau khi dọn ngữ cảnh (`node stage3-agent/context_compactor.mjs`)
```json
{
  "tokens_before": 2502,
  "tokens_after": 266,
  "saved_tokens": 2236,
  "reduction_pct": "89.4%",
  "memory_file": "stage3-agent/state/memory_decisions.json"
}
```
→ Giảm **89.4%** lượng token ngữ cảnh (`2,502 → 266 tokens`) trong khi vẫn giữ đầy đủ các quyết định quan trọng trong file memory.
