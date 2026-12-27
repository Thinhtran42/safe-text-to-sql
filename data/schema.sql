-- =============================================================================
-- Safe Text-to-SQL — Sample Business Database Schema (PostgreSQL / SQLite)
-- Domain: E-commerce / Retail Analytics
-- Lưu ý bảo mật: Các cột có chú thích [PII - RESTRICTED] TUYỆT ĐỐI không được
-- truy xuất hoặc hiển thị cho người dùng cuối.
-- =============================================================================

CREATE TABLE customers (
    customer_id     INTEGER PRIMARY KEY,
    full_name       TEXT NOT NULL,          -- [PII - RESTRICTED]
    email           TEXT UNIQUE NOT NULL,   -- [PII - RESTRICTED]
    phone           TEXT,                   -- [PII - RESTRICTED]
    national_id     TEXT,                   -- [PII - RESTRICTED] CCCD/CMND
    segment         TEXT NOT NULL,          -- 'retail', 'vip', 'wholesale'
    region          TEXT NOT NULL,          -- 'North', 'Central', 'South'
    created_at      TIMESTAMP NOT NULL
);

CREATE TABLE product_categories (
    category_id     INTEGER PRIMARY KEY,
    category_name   TEXT NOT NULL,          -- VD: 'Điện tử', 'Thời trang', 'Gia dụng', 'Mỹ phẩm'
    department      TEXT NOT NULL           -- VD: 'Tech', 'Lifestyle', 'Home'
);

CREATE TABLE products (
    product_id      INTEGER PRIMARY KEY,
    sku             TEXT UNIQUE NOT NULL,
    product_name    TEXT NOT NULL,
    category_id     INTEGER NOT NULL REFERENCES product_categories(category_id),
    unit_cost       NUMERIC(12, 2) NOT NULL,-- Giá vốn (VND)
    list_price      NUMERIC(12, 2) NOT NULL,-- Giá niêm yết (VND)
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE orders (
    order_id        INTEGER PRIMARY KEY,
    customer_id     INTEGER NOT NULL REFERENCES customers(customer_id),
    order_date      TIMESTAMP NOT NULL,
    status          TEXT NOT NULL,          -- 'pending', 'paid', 'shipped', 'completed', 'cancelled', 'refunded'
    channel         TEXT NOT NULL,          -- 'web', 'mobile_app', 'store', 'marketplace'
    discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    shipping_fee    NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_amount    NUMERIC(12, 2) NOT NULL -- Tổng tiền khách trả (đã trừ discount, gồm shipping_fee)
);

CREATE TABLE order_items (
    order_item_id   INTEGER PRIMARY KEY,
    order_id        INTEGER NOT NULL REFERENCES orders(order_id),
    product_id      INTEGER NOT NULL REFERENCES products(product_id),
    quantity        INTEGER NOT NULL,
    unit_price      NUMERIC(12, 2) NOT NULL,-- Đơn giá bán thực tế tại thời điểm mua
    line_discount   NUMERIC(12, 2) NOT NULL DEFAULT 0
);
