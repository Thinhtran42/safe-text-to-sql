# M03 — Result Reconciliation (Hòa Giải Kết Quả Song Song Mâu Thuẫn)

Chạy kiểm chứng thật bằng [reconciliation_demo.mjs](./reconciliation_demo.mjs).

## 1. Hai kết quả mâu thuẫn từ 2 Worker chạy song song
- **Worker A:** Dùng `SUM(oi.quantity * oi.unit_price)` và không lọc `orders.status` → tổng doanh thu **16,550,000 VND** (`Điện tử: 9,600,000`, `Gia dụng: 6,200,000`, `Thời trang: 750,000`).
- **Worker B:** Dùng `SUM(oi.quantity * oi.unit_price - oi.line_discount)` và lọc `o.status IN ('paid', 'shipped', 'completed')` → tổng doanh thu **13,750,000 VND** (`Điện tử: 7,100,000`, `Gia dụng: 5,900,000`, `Thời trang: 750,000`).
- **Chênh lệch:** **+2,800,000 VND**.

## 2. Quyết định cuối cùng của Integrator (`Coordinator — Thinhtran42`) & Bằng chứng
- **Người chịu trách nhiệm tích hợp duy nhất:** `Coordinator (Thinhtran42)`.
- **Kết quả đối chiếu bằng test (`business_glossary.md`):**
  - `worker_a`: `filters_valid_orders = false`, `subtracts_line_discount = false` (tính nhầm cả đơn hủy `order_id = 1005` trị giá 2,200,000 VND và quên trừ 600,000 VND chiết khấu).
  - `worker_b`: `filters_valid_orders = true`, `subtracts_line_discount = true`.
- **Quyết định cuối:** **Chọn `worker_b` (`13,750,000 VND`)** và loại bỏ đề xuất của `worker_a`.
