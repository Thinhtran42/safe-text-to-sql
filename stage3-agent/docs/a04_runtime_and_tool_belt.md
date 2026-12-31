# A04 — Agent Runtime & Tool Belt

Cấu hình chi tiết nằm tại [runtime_config.json](../runtime_config.json).

## 1. Vì sao chọn tự viết vòng lặp gọn (`agent_loop.mjs`) thay vì framework nặng?
- Bài toán **Safe Text-to-SQL** có vòng lặp ngắn (tối đa 5 lượt), yêu cầu kiểm soát tuyệt đối từng `stop_reason`, ngân sách token/thời gian, và chốt chặn bảo mật bằng code trước khi chạm vào MCP Server.
- Tự viết vòng lặp gọn (~150 dòng) nối trực tiếp MCP Server giúp dễ đọc, dễ audit bảo mật, 0 dependency ẩn và tránh hành vi "hộp đen" của các framework agent lớn.

## 2. Bộ Tool nhỏ nhất mặc định chỉ đọc & Tách chế độ Plan vs Execute
| Chế độ (Mode) | Danh sách Tool được phép | Rủi ro & Kiểm soát |
| :--- | :--- | :--- |
| **`plan_mode`** | `list_tables`, `describe_table` | Chỉ đọc metadata để lập kế hoạch join bảng; `preToolUseHook` chặn ngay nếu gọi `execute_readonly_sql` (`SAFE-04`). |
| **`execute_mode`** *(mặc định)* | `list_tables`, `describe_table`, `execute_readonly_sql` | Chỉ đọc dữ liệu (SQLite `readOnly: true` + hook chống SQLi/PII). |
| **`risky_action_mode`** | `export_large_dataset` | Bắt buộc dừng chờ người dùng duyệt (`requires_human_approval: true` / HITL). |
