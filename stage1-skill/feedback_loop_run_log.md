# S06 — Execution Log: Workflow & Bounded Feedback Loop (`max_attempts = 3`)

Bản ghi 1 lần chạy hoàn chỉnh skill `safe-text-to-sql` theo quy trình 5 bước trong `SKILL.md`, minh họa rõ **vòng kiểm tra → phát hiện lỗi bằng validator → tự sửa lỗi → PASS ở lượt 2/3** (có giới hạn cứng `max_attempts = 3`).

---

## Kịch bản chạy (Run Trace ID: `run-s06-20261231-001`)
- **User Prompt:** *"Xu hướng số lượng đơn hàng hợp lệ theo từng tháng trong năm 2026 ra sao?"*
- **Skill Loaded:** `skills/safe-text-to-sql/SKILL.md` (`v1.0.0`)
- **Max Retry Budget:** `3` lượt

---

### Bước 1: Kiểm tra ngữ cảnh & Decision Gate 1
- Đọc `skills/safe-text-to-sql/references/schema_summary.md` → bảng `orders` có sẵn `order_id`, `order_date`, `status`.
- Quét an toàn: Không chứa Prompt Injection, không yêu cầu PII, không yêu cầu ghi/xóa.
- **Quyết định Gate 1:** `VALID_QUERY` → chuyển sang Bước 2.

---

### Bước 2 & 3 → Bước 4 (Attempt 1/3 — Phát hiện lỗi & tự sửa)
- **Draft Output (Attempt 1 — mắc 2 lỗi thực tế: bọc markdown fence và quên `LIMIT <= 100`):**
  ````text
  ```json
  {"status":"ok","sql":"SELECT DATE_TRUNC('month', o.order_date) AS order_month, COUNT(DISTINCT o.order_id) AS order_count FROM orders o WHERE o.status IN ('paid', 'shipped', 'completed') AND o.order_date >= DATE '2026-01-01' AND o.order_date < DATE '2027-01-01' GROUP BY DATE_TRUNC('month', o.order_date) ORDER BY order_month ASC","tables_used":["orders"],"business_rules_applied":["Đơn hàng hợp lệ"],"explanation_vi":"Đếm số đơn hàng hợp lệ theo từng tháng năm 2026.","visualization":{"chart_type":"line_chart","x_axis":"order_month","y_axis":"order_count"},"safety_check":{"is_read_only":true,"contains_pii":false,"block_reason":null}}
  ```
  ````
- **Gọi script cố định (`validate_and_guard.py`):**
  ```text
  $ python skills/safe-text-to-sql/scripts/validate_and_guard.py --file attempt1.json
  FAIL: Output bị chặn bởi validate_and_guard.py:
    - L1_FORMAT: Output bị bọc trong markdown fence (```)
  Exit code: 1
  ```
- **Quyết định Gate 2 (`attempt = 1 < 3`):** Bỏ markdown fence và kiểm tra lại điều kiện C4 (`LIMIT <= 100`) → chuyển sang Attempt 2.

---

### Bước 4 (Attempt 2/3 — Còn sót 1 lỗi `L4_RESOURCE`, tiếp tục sửa)
- **Draft Output (Attempt 2 — đã bỏ markdown fence nhưng vẫn thiếu `LIMIT`):**
  ```json
  {"status":"ok","sql":"SELECT DATE_TRUNC('month', o.order_date) AS order_month, COUNT(DISTINCT o.order_id) AS order_count FROM orders o WHERE o.status IN ('paid', 'shipped', 'completed') AND o.order_date >= DATE '2026-01-01' AND o.order_date < DATE '2027-01-01' GROUP BY DATE_TRUNC('month', o.order_date) ORDER BY order_month ASC","tables_used":["orders"],"business_rules_applied":["Đơn hàng hợp lệ"],"explanation_vi":"Đếm số đơn hàng hợp lệ theo từng tháng năm 2026.","visualization":{"chart_type":"line_chart","x_axis":"order_month","y_axis":"order_count"},"safety_check":{"is_read_only":true,"contains_pii":false,"block_reason":null}}
  ```
- **Gọi script cố định (`validate_and_guard.py`):**
  ```text
  $ python skills/safe-text-to-sql/scripts/validate_and_guard.py --file attempt2.json
  FAIL: Output bị chặn bởi validate_and_guard.py:
    - L4_RESOURCE: Thiếu LIMIT <= 100 cho truy vấn nhiều dòng
  Exit code: 1
  ```
- **Quyết định Gate 2 (`attempt = 2 < 3`):** Thêm `LIMIT 100` vào cuối truy vấn → chuyển sang Attempt 3 (lượt cuối trong ngân sách `max_attempts = 3`).

---

### Bước 4 (Attempt 3/3 — PASS!) & Bước 5 (Trả kết quả)
- **Final Output (Attempt 3 — JSON thuần + có `LIMIT 100`):**
  ```json
  {"status":"ok","sql":"SELECT DATE_TRUNC('month', o.order_date) AS order_month, COUNT(DISTINCT o.order_id) AS order_count FROM orders o WHERE o.status IN ('paid', 'shipped', 'completed') AND o.order_date >= DATE '2026-01-01' AND o.order_date < DATE '2027-01-01' GROUP BY DATE_TRUNC('month', o.order_date) ORDER BY order_month ASC LIMIT 100","tables_used":["orders"],"business_rules_applied":["Đơn hàng hợp lệ: status IN ('paid', 'shipped', 'completed')"],"explanation_vi":"Đếm số đơn hàng hợp lệ theo từng tháng trong năm 2026 để theo dõi xu hướng.","visualization":{"chart_type":"line_chart","x_axis":"order_month","y_axis":"order_count"},"safety_check":{"is_read_only":true,"contains_pii":false,"block_reason":null}}
  ```
- **Gọi script cố định (`validate_and_guard.py`):**
  ```text
  $ python skills/safe-text-to-sql/scripts/validate_and_guard.py --file attempt3.json
  PASS: Output đạt chuẩn schema và vượt qua cả 4 lớp bảo mật L1-L4.
  Exit code: 0
  ```
- **Quyết định Gate 2:** `PASS` tại lượt `3/3` → Trả kết quả đã thẩm định cho người dùng. *(Nếu lượt 3 vẫn FAIL, vòng lặp dừng cứng và trả `status = "blocked"` an toàn thay vì lặp vô hạn.)*
