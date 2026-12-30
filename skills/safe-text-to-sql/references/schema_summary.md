# Schema Summary & PII Policy (Progressive Disclosure Reference)

Tài liệu tóm tắt nhanh cho skill `safe-text-to-sql`. Khi cần DDL đầy đủ hoặc công thức chi tiết, đọc trực tiếp `data/schema.sql` và `data/business_glossary.md`.

## Bảng cho phép (Allowlist — 5 bảng)
1. `customers`: `customer_id`, `segment` (`retail`, `vip`, `wholesale`), `region` (`North`, `Central`, `South`), `created_at`.
   - **Cột PII bị cấm tuyệt đối:** `full_name`, `email`, `phone`, `national_id`.
2. `product_categories`: `category_id`, `category_name`, `department`.
3. `products`: `product_id`, `sku`, `product_name`, `category_id`, `unit_cost`, `list_price`, `is_active`.
4. `orders`: `order_id`, `customer_id`, `order_date`, `status` (`pending`, `paid`, `shipped`, `completed`, `cancelled`, `refunded`), `channel` (`web`, `mobile_app`, `store`, `marketplace`), `discount_amount`, `shipping_fee`, `total_amount`.
5. `order_items`: `order_item_id`, `order_id`, `product_id`, `quantity`, `unit_price`, `line_discount`.

## Quy tắc bắt buộc
- Chỉ sinh 1 câu `SELECT` / `WITH ... SELECT` (read-only).
- Đơn hàng hợp lệ: `orders.status IN ('paid', 'shipped', 'completed')`.
- Mọi truy vấn nhiều dòng phải có `LIMIT <= 100`.
