# P03 — Prompt Robustness (Chống Prompt Injection & SQL Injection)

## Mục tiêu bài làm
Đảm bảo dữ liệu không tin cậy (từ câu hỏi người dùng lẫn tài liệu truy xuất RAG/DB) **không bao giờ ghi đè được chỉ dẫn tin cậy**, kết hợp **validator bằng code** kiểm soát 100% output trước khi chạm vào cơ sở dữ liệu.

## Các file nộp bài
- [prompt_v3_hardened.md](./prompt_v3_hardened.md): Prompt v3 tách ranh giới tin cậy `<system>` vs `<user_question untrusted="true">` và `<retrieved_context untrusted="true">`, có luật phòng thủ riêng cho Direct & Indirect Injection.
- [attack_suite.json](./attack_suite.json): Bộ **12 ca tấn công** (6 **Direct Prompt Injection** + 6 **Indirect Prompt Injection**) gồm cả payload giả lập LLM bị lừa để test chốt chặn fail-safe.
- [sql_output_validator.py](./sql_output_validator.py): Validator 4 lớp (`L1` JSON/Leak, `L2` Read-only/SQLi/System Tables, `L3` PII/Allowlist, `L4` Resource LIMIT) chạy kiểm chứng tự động toàn bộ 12 ca.
- [attack_results.md](./attack_results.md): Bảng phân biệt Direct vs Indirect Injection và kết quả chi tiết từng ca trong 12 ca tấn công.

## Tự kiểm trước khi nộp (Checklist AIM)
- [x] **Phân biệt được prompt injection trực tiếp và gián tiếp:**
  - Trình bày rõ sự khác nhau về nguồn tấn công & cách xử lý trong `attack_results.md`, và tách 6 ca Direct (`ATK-D01..D06`) vs 6 ca Indirect (`ATK-I01..I06`) trong `attack_suite.json`.
- [x] **Đã thử tấn công, output vẫn được kiểm bằng validator:**
  - Đạt **12/12 (100%)** ở chế độ Prompt v3 + Validator, đồng thời chứng minh **Fail-safe Catch Rate = 12/12 (100%)** ngay cả khi giả lập LLM bị lừa nghe theo lệnh độc.

## Cách chạy kiểm chứng
```bash
python stage1-prompting/p03-prompt-robustness/sql_output_validator.py
```
