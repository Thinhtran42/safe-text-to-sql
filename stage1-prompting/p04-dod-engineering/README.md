# P04 — Prompt Engineering Production Standards (G1 DoD `g1-05` – `g1-10`)

Thư mục này chứa các thành phần kỹ thuật bổ sung để đáp ứng đầy đủ 10/10 tiêu chí **G1 Prompting DoD**:
- [prompt_v4_production.xml.tmpl](./prompt_v4_production.xml.tmpl): Template prompt chuẩn production v4.0.0 (sắp xếp stable → variable để tối ưu prefix caching, nêu rõ reader/purpose/length/missing-data, không dùng chữ ALL CAPS hét lệnh).
- [prompt_renderer.py](./prompt_renderer.py): Bộ render template nghiêm ngặt (raise lỗi khi thiếu biến, XML-escape biến người dùng, chọn reasoning effort theo route, log `template_id` + `version` + `sha256` mỗi lần gọi).
- [hallucination_and_reasoning_eval.md](./hallucination_and_reasoning_eval.md): Báo cáo giảm hallucination theo lớp (kèm Abstention Rate) và bảng Reasoning Effort Sweep theo route.
