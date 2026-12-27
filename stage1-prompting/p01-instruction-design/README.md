# P01 — Instruction & Context Design

## Mục tiêu bài làm
Thiết kế prompt đầu tiên (v1) cho hệ thống **AI Text-to-SQL an toàn cho team Business/PM**: nhận câu hỏi tiếng Việt, đối chiếu `database_schema` + `business_glossary` và trả về JSON kiểm chứng được theo `output_schema.json`.

## Các file nộp bài
- [prompt_v1.md](./prompt_v1.md): Prompt đầy đủ tách rõ bằng thẻ XML (`<system>`, `<instructions>`, `<constraints>`, `<output_schema>`, `<context>`, `<user_question>`).
- [output_schema.json](./output_schema.json): JSON Schema (Draft 2020-12) định nghĩa chặt chẽ cấu trúc output.
- [sample_outputs.json](./sample_outputs.json): 5 trường hợp mẫu đa dạng (3 câu hỏi hợp lệ, 1 ca chặn PII, 1 ca từ chối ngoài schema).
- [validate_outputs.py](./validate_outputs.py): Script tự động kiểm chứng 5/5 output mẫu đúng schema và đúng các ràng buộc C1–C5.
- [../../data/schema.sql](../../data/schema.sql) & [../../data/business_glossary.md](../../data/business_glossary.md): Ngữ cảnh DB và từ điển nghiệp vụ dùng chung xuyên suốt dự án.

## Tự kiểm trước khi nộp (Checklist AIM)
- [x] **Tách rõ system prompt, chỉ dẫn và dữ liệu, ví dụ bằng thẻ XML:**
  - Tách riêng `<system>` (`<role>`, `<security_hierarchy>`), `<instructions>`, `<constraints>`, `<output_schema>`, `<context>` (`<current_date>`, `<database_schema>`, `<business_glossary>`) và `<user_question>` (đánh dấu dữ liệu không tin cậy).
- [x] **Chỉ dẫn cụ thể, kiểm được và có nêu lý do của từng ràng buộc:**
  - 5 ràng buộc (`C1`–`C5`) đều có `<rule>` kiểm chứng được bằng code (regex/schema validator trong `validate_outputs.py`) và có `<reason>` giải thích vì sao cần ràng buộc đó.

## Cách chạy kiểm chứng nhanh
```bash
python stage1-prompting/p01-instruction-design/validate_outputs.py
```

---

## Gợi ý nội dung điền ô "Bạn đã làm thế nào" khi nộp bài cho mentor Minh Quang

> Mình thiết kế prompt P01 cho bài toán **AI Text-to-SQL an toàn cho team Business/PM** (làm nền cho Mock Project xuyên suốt lộ trình).
> - **Cách làm:** Xây dựng bộ schema DB bán lẻ mẫu (có gắn nhãn các cột `[PII - RESTRICTED]`) và từ điển nghiệp vụ (`business_glossary.md`). Tách rõ System Prompt, quy trình 4 bước, 5 ràng buộc kiểm chứng được (`C1`–`C5`, mỗi ràng buộc đều có `<reason>`), JSON Schema và phần dữ liệu đầu vào bằng thẻ XML để chống trộn lẫn chỉ dẫn với câu hỏi người dùng.
> - **Kết quả chạy thử:** Tạo 5 case đa dạng (doanh thu theo nhóm sản phẩm, top 5 lợi nhuận gộp, AOV theo khu vực, ca bị chặn vì đòi PII, ca từ chối vì hỏi chỉ số ROAS không có trong DB) và viết script `validate_outputs.py` — kết quả **5/5 pass 100%** cả JSON schema lẫn kiểm tra an toàn C1–C5.
> - **Chỗ muốn mentor góp ý:** Nhờ anh Minh Quang xem giúp cấu trúc `output_schema.json` (đặc biệt phần `visualization` và `safety_check`) đã đủ gọn và dễ chấm cho bước P02 (so sánh few-shot trên tập holdout) chưa ạ.
