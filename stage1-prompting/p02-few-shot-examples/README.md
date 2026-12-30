# P02 — Few-Shot Examples

## Mục tiêu bài làm
Nâng cấp `prompt_v1.md` (zero-shot ở P01) lên `prompt_v2_fewshot.md` bằng cách bổ sung **5 ví dụ đa dạng đúng hệt JSON schema**, xây dựng **tập holdout cố định 15 câu** (không trùng với ví dụ) và đo so sánh định lượng giữa **v1** và **v2**.

## Các file nộp bài
- [prompt_v2_fewshot.md](./prompt_v2_fewshot.md): Prompt v2 có khối `<examples>` gồm 5 ví dụ đa dạng (`line_chart`, `pie_chart`, `single_kpi`, `blocked` PII, `unanswerable` ngoài schema).
- [holdout_dataset.json](./holdout_dataset.json): Tập holdout cố định gồm 15 câu hỏi (9 phân tích hợp lệ, 3 chặn PII/DELETE/`SELECT *`, 3 ngoài phạm vi schema) — tách biệt hoàn toàn với 5 ví dụ few-shot.
- [comparison_report.md](./comparison_report.md): Bảng so sánh định lượng **v1 vs v2** trên cùng tập holdout và phân tích từng lỗi được khắc phục.
- [eval_holdout.py](./eval_holdout.py): Script đánh giá tự động (hỗ trợ cả chấm offline trên `results/` lẫn chạy `--live` với OpenAI / Gemini / Ollama local).
- [results/v1_zero_shot_outputs.json](./results/v1_zero_shot_outputs.json) & [results/v2_few_shot_outputs.json](./results/v2_few_shot_outputs.json): Output thô của 2 phiên bản trên toàn bộ 15 câu holdout.

## Tự kiểm trước khi nộp (Checklist AIM)
- [x] **Có 3 đến 5 ví dụ đa dạng, đúng hệt định dạng output cần nhận:**
  - Có đúng **5 ví dụ** phủ đủ 5 tình huống khác nhau (`line_chart`, `pie_chart`, `single_kpi`, `blocked`, `unanswerable`), mọi `<expected_output>` đều là JSON thuần hợp lệ 100% theo `output_schema.json`.
- [x] **Có tập holdout cố định để so các phiên bản prompt:**
  - Tập `holdout_dataset.json` cố định 15 câu (0% trùng lặp với 5 ví dụ), chấm tự động bằng `eval_holdout.py`.
  - Kết quả đạt ngưỡng qua module: Schema Validity tăng từ **80.0% (v1) → 100.0% (v2)** *(vượt ngưỡng ≥ 90%)*, Overall Full Pass tăng từ **60.0% (9/15) → 100.0% (15/15) (+40.0%)**.

---

## Gợi ý nội dung điền ô "Bạn đã làm thế nào" khi nộp bài cho mentor Minh Quang

> Mình nâng cấp prompt Text-to-SQL từ bản v1 (zero-shot ở P01) lên bản v2 (5-shot) trong thư mục `stage1-prompting/p02-few-shot-examples/`.
> - **Cách làm:** Thêm khối `<examples>` gồm 5 ví dụ đa dạng đúng hệt định dạng JSON thuần (`line_chart`, `pie_chart`, `single_kpi`, `blocked` PII, `unanswerable`). Thiết kế riêng tập `holdout_dataset.json` cố định gồm 15 câu hỏi (9 câu phân tích nghiệp vụ, 3 câu vi phạm an toàn/PII, 3 câu ngoài schema) đảm bảo không trùng lặp với 5 ví dụ few-shot.
> - **Kết quả so sánh (xem `comparison_report.md` & script `eval_holdout.py`):**
>   - Schema Validity: **80.0% (12/15 ở v1) → 100.0% (15/15 ở v2)** (vượt ngưỡng ≥ 90%).
>   - SQL & Business Rules Accuracy: **80.0% (12/15) → 100.0% (15/15)** (sửa được lỗi quên trừ `shipping_fee` trong AOV và thiếu `LIMIT`).
>   - Overall Full Pass (đạt cả 5 tiêu chí): **60.0% (9/15) → 100.0% (15/15)**.
> - **Chỗ muốn mentor góp ý:** Nhờ anh Minh Quang xem giúp tỷ lệ phân bố 15 câu holdout (9 valid / 3 blocked / 3 unanswerable) và bộ tiêu chí chấm trong `eval_holdout.py` đã đủ chặt để dùng tiếp cho P03 (Prompt robustness) chưa ạ.
