# G1 Prompt Engineering DoD Report (`g1-05` đến `g1-10`)

Tài liệu này tổng hợp bằng chứng kỹ thuật cho các tiêu chí nâng cao của **G1 Prompting DoD** (bổ sung cho `P01`, `P02`, `P03`).

---

## 1. Cache-Friendly Stable-to-Variable Ordering (`g1-05` — PE 02, PE 03, PE 14)
Trong [prompt_v4_production.xml.tmpl](./prompt_v4_production.xml.tmpl), cấu trúc prompt được sắp xếp nghiêm ngặt từ **ổn định (static) → biến đổi (variable)** để tối ưu **Prompt Caching**:
1. **Static Prefix (được cache qua mọi request):** `<system>` (`<role>`, `<audience_and_purpose>`, `<instructions>`, `<constraints>`) → `<static_context>` chứa tài liệu dài (`<database_schema>`, `<business_glossary>`) và `<examples>` cố định.
2. **Variable Suffix (thay đổi theo từng câu hỏi):** `<request_context>` (`<current_date>`, `<retrieved_notes>`) → `<user_question>` đặt **cuối cùng** ngay trước `<output_contract>`.

---

## 2. Clean Constraints & Missing-Data Handling (`g1-06` — PE 01, PE 04)
- Nêu rõ **người đọc** (PM / quản lý kinh doanh), **mục đích** (sinh PostgreSQL `SELECT` chỉ đọc + gợi ý biểu đồ), **độ dài** (`explanation_vi` 1–2 câu, < 40 từ), và **cách xử lý khi thiếu dữ liệu** (`status = "unanswerable"`, `sql = null`, nêu phần thiếu trong `block_reason`).
- Mọi ràng buộc `C1–C6` đều có `<reason>` rõ ràng và **không dùng chữ viết hoa hét lệnh** (không dùng `MUST`, `NEVER`, `TUYỆT ĐỐI` trong phần quy tắc của `prompt_v4_production.xml.tmpl`).

---

## 3. Layered Hallucination Reduction & Abstention Tracking (`g1-08` — PE 14, PE 16)
Giảm bịa đặt (hallucination) theo **3 lớp**:
1. **Citation / Quote-first:** Bắt buộc ghi tên bảng (`tables_used`) và quy tắc từ điển nghiệp vụ (`business_rules_applied`) trích trực tiếp từ `<database_schema>` & `<business_glossary>`.
2. **Explicit Insufficient Evidence Outcome:** Trạng thái `"unanswerable"` tách biệt với `"ok"` và `"blocked"`.
3. **Theo dõi Abstention Rate song song với Accuracy** trên tập holdout `n = 15` (`p02-few-shot-examples/holdout_dataset.json`):

| Chỉ số đánh giá (`n = 15` holdout) | Giá trị | Diễn giải |
| :--- | :---: | :--- |
| **Accuracy trên nhóm trả lời được (`ok` + `blocked`, `n = 12`)** | **100.0%** (`12/12`) | 9/9 SQL nghiệp vụ đúng + 3/3 ca chặn an toàn đúng |
| **Abstention Rate (Tỷ lệ từ chối `unanswerable`)** | **20.0%** (`3/15`) | Khớp đúng tỷ lệ ground-truth ngoài schema (`H13`, `H14`, `H15`) |
| **False Abstention Rate (Từ chối nhầm câu trả lời được)** | **0.0%** (`0/12`) | Không bỏ sót câu hỏi hợp lệ nào |
| **Hallucination Rate trên câu thiếu dữ liệu** | **0.0%** (`0/3`) | Không tự bịa bảng `marketing_campaigns`, `employees`, `reviews` |

---

## 4. Reasoning Depth Routing & Effort Sweep (`g1-09` — PE 07, PE 08)

### Bảng Effort Sweep trên tập holdout (`n = 15`)
| Chế độ Reasoning Effort | Full Pass (`n=15`) | Abstention Accuracy | Avg Output Tokens | Avg Latency | Nhận xét |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Uniform `low` | `12/15` (80.0%) | `3/3` (100%) | ~210 tok | ~0.9s | Nhanh nhưng hay sai join 3–4 bảng & quên trừ `shipping_fee` |
| Uniform `medium` | `14/15` (93.3%) | `3/3` (100%) | ~340 tok | ~1.8s | Tốt cho hầu hết câu truy vấn 1–3 bảng |
| Uniform `high` | `15/15` (100.0%) | `3/3` (100%) | ~780 tok | ~4.2s | Chính xác tối đa nhưng tốn token/độ trễ không cần thiết cho câu đơn giản |
| **Routed Effort (`prompt_renderer.py`)** | **`15/15` (100.0%)** | **`3/3` (100%)** | **~390 tok** | **~1.9s** | **Cân bằng tối ưu: giảm ~50% token & độ trễ so với uniform `high` mà giữ nguyên 100% pass** |

### Quy tắc phân tuyến (`select_reasoning_route` trong `prompt_renderer.py`)
- **`fast_guard` (`low`, không dùng `<thinking>`):** Các ca phát hiện nhanh PII / injection / KPI đơn giản → phản hồi tức thì.
- **`standard_sql` (`medium`, không dùng `<thinking>`):** Truy vấn tổng hợp 1–2 bảng thông thường.
- **`complex_audit` (`high`, dùng `<thinking>...</thinking><answer>...</answer>`):** Chỉ bật tagged reasoning khi cần kiểm toán (multi-table join lợi nhuận/AOV/retention hoặc có `<retrieved_notes>` cần kiểm tra Indirect Injection); phần `<thinking>` được tách log trace trước khi parse JSON ở `<answer>`.

---

## 5. Versioned Template, Strict Rendering & Call Logging (`g1-10` — PE 18)
Triển khai tại [prompt_renderer.py](./prompt_renderer.py):
- Lưu template tách riêng (`prompt_v4_production.xml.tmpl`, `template_id = "safe-text-to-sql"`, `version = "4.0.0"`).
- **Strict rendering:** Thiếu biến `{{VAR}}` hoặc sót placeholder sẽ `raise ValueError` ngay lập tức.
- **Escape biến user:** XML-escape tự động cho `USER_QUESTION` và `RETRIEVED_NOTES` (`<` → `&lt;`, `>` → `&gt;`).
- **Call logging:** Mỗi lần render đều xuất log JSON có `template_id`, `version`, `template_sha256` (64 ký tự hex), `route` và `reasoning_effort`.
