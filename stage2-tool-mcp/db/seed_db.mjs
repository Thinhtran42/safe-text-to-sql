/**
 * Khởi tạo file SQLite demo (`retail_demo.db`) khớp với `data/schema.sql`
 * để MCP Server chạy truy vấn thật ở chế độ read-only.
 */
import { DatabaseSync } from "node:sqlite";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = join(__dirname, "retail_demo.db");

export function seedDatabase(dbPath = DB_PATH) {
  rmSync(dbPath, { force: true });
  const db = new DatabaseSync(dbPath);

  db.exec(`
    CREATE TABLE customers (
      customer_id INTEGER PRIMARY KEY,
      full_name   TEXT NOT NULL,
      email       TEXT UNIQUE NOT NULL,
      phone       TEXT,
      national_id TEXT,
      segment     TEXT NOT NULL,
      region      TEXT NOT NULL,
      created_at  TEXT NOT NULL
    );

    CREATE TABLE product_categories (
      category_id   INTEGER PRIMARY KEY,
      category_name TEXT NOT NULL,
      department    TEXT NOT NULL
    );

    CREATE TABLE products (
      product_id   INTEGER PRIMARY KEY,
      sku          TEXT UNIQUE NOT NULL,
      product_name TEXT NOT NULL,
      category_id  INTEGER NOT NULL REFERENCES product_categories(category_id),
      unit_cost    REAL NOT NULL,
      list_price   REAL NOT NULL,
      is_active    INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE orders (
      order_id        INTEGER PRIMARY KEY,
      customer_id     INTEGER NOT NULL REFERENCES customers(customer_id),
      order_date      TEXT NOT NULL,
      status          TEXT NOT NULL,
      channel         TEXT NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      shipping_fee    REAL NOT NULL DEFAULT 0,
      total_amount    REAL NOT NULL
    );

    CREATE TABLE order_items (
      order_item_id INTEGER PRIMARY KEY,
      order_id      INTEGER NOT NULL REFERENCES orders(order_id),
      product_id    INTEGER NOT NULL REFERENCES products(product_id),
      quantity      INTEGER NOT NULL,
      unit_price    REAL NOT NULL,
      line_discount REAL NOT NULL DEFAULT 0
    );

    INSERT INTO customers VALUES
      (1, 'Nguyen Van An',  'an.nguyen@example.com',   '0901234567', '079095001122', 'vip',       'South',   '2026-01-10'),
      (2, 'Tran Thi Binh',  'binh.tran@example.com',   '0912345678', '001098003344', 'retail',    'North',   '2026-03-15'),
      (3, 'Le Hoang Cuong', 'cuong.le@example.com',    '0987654321', '048092005566', 'wholesale', 'Central', '2026-05-20'),
      (4, 'Pham Minh Duc',  'duc.pham@example.com',    '0933445566', '079091007788', 'vip',       'North',   '2026-06-01');

    INSERT INTO product_categories VALUES
      (1, 'Điện tử',    'Tech'),
      (2, 'Thời trang', 'Lifestyle'),
      (3, 'Gia dụng',   'Home');

    INSERT INTO products VALUES
      (101, 'SKU-TECH-01', 'Tai nghe Bluetooth Pro', 1, 1200000, 2200000, 1),
      (102, 'SKU-TECH-02', 'Bàn phím cơ 75%',        1, 1500000, 2600000, 1),
      (201, 'SKU-FASH-01', 'Áo khoác gió chống nước',2,  350000,  750000, 1),
      (301, 'SKU-HOME-01', 'Nồi chiên không dầu 6L', 3, 1800000, 3100000, 1);

    INSERT INTO orders VALUES
      (1001, 1, '2026-12-05', 'completed', 'mobile_app',  200000, 30000, 4630000),
      (1002, 2, '2026-12-10', 'paid',      'web',              0, 25000,  775000),
      (1003, 3, '2026-12-14', 'shipped',   'marketplace', 300000, 40000, 5940000),
      (1004, 4, '2026-12-18', 'completed', 'store',       100000,     0, 2500000),
      (1005, 2, '2026-12-20', 'cancelled', 'web',              0, 25000, 2225000);

    INSERT INTO order_items VALUES
      (1, 1001, 101, 1, 2200000, 100000),
      (2, 1001, 102, 1, 2600000, 100000),
      (3, 1002, 201, 1,  750000,      0),
      (4, 1003, 301, 2, 3100000, 300000),
      (5, 1004, 102, 1, 2600000, 100000),
      (6, 1005, 101, 1, 2200000,      0);
  `);

  db.close();
  return dbPath;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = seedDatabase();
  console.log(`Seeded SQLite demo database at: ${path}`);
}
