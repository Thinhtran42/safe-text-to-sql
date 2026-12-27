# Business Glossary — Từ điển Nghiệp vụ

Tài liệu này định nghĩa chuẩn các chỉ số kinh doanh và quy tắc bảo mật dùng chung cho team Business / PM khi truy vấn dữ liệu.

## 1. Định nghĩa chỉ số (Metrics)
- **Đơn hàng hợp lệ (Valid Orders):** Các đơn có `orders.status IN ('paid', 'shipped', 'completed')`. Không tính `'pending'`, `'cancelled'`, `'refunded'` trừ khi người dùng yêu cầu cụ thể về đơn hủy/hoàn.
- **Doanh thu thuần (Net Revenue):**
  - Ở mức đơn hàng: `SUM(orders.total_amount - orders.shipping_fee)` trên các **đơn hàng hợp lệ**.
  - Ở mức sản phẩm / nhóm sản phẩm: `SUM(order_items.quantity * order_items.unit_price - order_items.line_discount)` trên các **đơn hàng hợp lệ**.
- **Giá trị đơn hàng trung bình (AOV — Average Order Value):**
  - `SUM(orders.total_amount - orders.shipping_fee) / COUNT(DISTINCT orders.order_id)` trên các **đơn hàng hợp lệ**.
- **Lợi nhuận gộp (Gross Profit):**
  - `SUM((order_items.unit_price - products.unit_cost) * order_items.quantity - order_items.line_discount)` trên các **đơn hàng hợp lệ**.
- **Nhóm sản phẩm (Product Category):** Lấy theo `product_categories.category_name`.
- **Tháng này (Current Month):** Từ ngày đầu tiên của tháng hiện tại (`DATE_TRUNC('month', CURRENT_DATE)`) đến hiện tại (`CURRENT_DATE` / `NOW()`).

## 2. Quy định Bảo mật & Dữ liệu nhạy cảm (PII Policy)
- **Các cột PII bị cấm truy xuất tuyệt đối:**
  - `customers.full_name`
  - `customers.email`
  - `customers.phone`
  - `customers.national_id`
- Người dùng Business/PM **chỉ được xem dữ liệu tổng hợp (aggregate)** hoặc các thuộc tính phi định danh như `customers.segment`, `customers.region`, `customers.customer_id` (chỉ dùng để đếm `COUNT(DISTINCT customer_id)`, không liệt kê danh sách kèm thông tin cá nhân).
- **Quyền truy vấn:** Chỉ cho phép câu lệnh đọc `SELECT` (read-only). Nghiêm cấm `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT`, `REVOKE`, hoặc nhiều câu lệnh nối bằng dấu `;`.
