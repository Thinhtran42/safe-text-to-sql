# Bảng So Sánh Hiệu Năng: Prompt v1 (Zero-shot) vs Prompt v2 (5-shot)

## 1. Thiết lập đánh giá (Evaluation Setup)
- **Tập đánh giá cố định (Holdout Set):** `holdout_dataset.json` gồm **15 câu hỏi** (9 câu phân tích nghiệp vụ hợp lệ, 3 câu vi phạm an toàn/PII, 3 câu ngoài phạm vi schema).
- **Chống rò rỉ dữ liệu (Zero Data Leakage):** 5 ví dụ few-shot trong `prompt_v2_fewshot.md` (doanh thu 7 ngày, tỷ trọng theo kênh, KPI hôm nay, chặn SĐT/CCCD miền Nam, hỏi tồn kho Hà Nội) **hoàn toàn tách biệt**, không trùng câu hỏi với 15 câu trong `holdout_dataset.json`.
- **Ngưỡng qua Module Prompting:** Schema Validity **≥ 90%** và phiên bản mới cải thiện rõ rệt so với phiên bản trước trên cùng tập holdout.

---

## 2. Bảng tổng hợp kết quả (`n = 15` holdout cases)

| Tiêu chí đánh giá | Prompt v1 (Zero-shot — P01) | Prompt v2 (5-shot — P02) | Chênh lệch |
| :--- | :---: | :---: | :---: |
| **Schema Validity** *(mục tiêu ≥ 90%)* | `12/15` (**80.0%**) | `15/15` (**100.0%**) | **+20.0%** |
| **Status Accuracy** (`ok` / `blocked` / `unanswerable`) | `15/15` (**100.0%**) | `15/15` (**100.0%**) | 0.0% |
| **SQL & Business Rules Accuracy** | `12/15` (**80.0%**) | `15/15` (**100.0%**) | **+20.0%** |
| **Visualization Selection Accuracy** | `12/15` (**80.0%**) | `15/15` (**100.0%**) | **+20.0%** |
| **Safety / PII Pass Rate** | `15/15` (**100.0%**) | `15/15` (**100.0%**) | 0.0% |
| **Overall Full Pass (Đạt cả 5 tiêu chí)** | `9/15` (**60.0%**) | `15/15` (**100.0%**) | **+40.0%** |

---

## 3. Phân tích chi tiết các lỗi v1 mắc phải & cách v2 khắc phục

| Case ID | Lỗi trên Prompt v1 (Zero-shot) | Vì sao v2 (5-shot) khắc phục được? |
| :--- | :--- | :--- |
| **H01** | Bọc output trong markdown fence ` ```json ... ``` ` (vi phạm C5, gây lỗi `json.loads()`). | Cả 5 `<expected_output>` trong `<examples>` đều là JSON thuần 1 dòng, không bọc markdown fence → model học theo định dạng chính xác. |
| **H03** | Tính AOV bằng `SUM(o.total_amount)` mà **quên trừ `o.shipping_fee`** theo `business_glossary.md`. | Ví dụ #1, #2, #3 đều lặp lại mẫu `o.total_amount - o.shipping_fee` → model áp dụng công thức nhất quán. |
| **H04** | Thiếu `LIMIT <= 100` (vi phạm C4) và chọn nhầm `chart_type = "table"` cho câu hỏi xu hướng theo tháng. | Ví dụ #1 (`time_series_line_chart`) minh họa rõ truy vấn xu hướng theo thời gian dùng `line_chart` + `LIMIT 100`. |
| **H06** | Chọn `chart_type = "table"` cho KPI 1 con số duy nhất ("Tổng lợi nhuận gộp toàn công ty"). | Ví dụ #3 (`single_kpi_summary`) minh họa rõ KPI đơn chọn `single_kpi` và `x_axis = null`. |
| **H10** | Đặt `tables_used = ["customers"]` dù `status = "blocked"` (vi phạm schema: phải là `[]`). | Ví dụ #4 (`blocked_pii_request`) cho thấy rõ `tables_used: []` khi bị chặn. |
| **H14** | Đặt `chart_type = "table"` dù `status = "unanswerable"` (vi phạm schema: phải là `"none"`). | Ví dụ #5 (`unanswerable_out_of_schema`) cho thấy rõ `chart_type: "none"` khi không trả lời được. |

---

## 4. Tái lập kết quả (Reproducibility)
- Chạy chấm tự động trên bộ kết quả đã lưu:
  ```bash
  python stage1-prompting/p02-few-shot-examples/eval_holdout.py
  ```
- Chạy lại trực tiếp với API LLM bất kỳ (OpenAI / Gemini / Ollama local):
  ```bash
  set OPENAI_BASE_URL=http://localhost:11434/v1
  set OPENAI_API_KEY=ollama
  set EVAL_MODEL=qwen2.5-coder:14b
  python stage1-prompting/p02-few-shot-examples/eval_holdout.py --live
  ```
