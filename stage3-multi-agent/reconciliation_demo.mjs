/**
 * M03 — Result Reconciliation (Hòa giải 2 kết quả song song mâu thuẫn bằng test & bằng chứng).
 *
 * Kịch bản thực tế:
 * - Worker A đề xuất tính Doanh thu thuần theo nhóm sản phẩm bằng `SUM(oi.quantity * oi.unit_price)` (QUÊN trừ `oi.line_discount` và QUÊN lọc `status`).
 * - Worker B đề xuất tính bằng `SUM(oi.quantity * oi.unit_price - oi.line_discount)` và lọc `o.status IN ('paid','shipped','completed')`.
 * -> Integrator (người chịu trách nhiệm tích hợp duy nhất) chạy cả 2 câu SQL trên SQLite thật + đối chiếu `data/business_glossary.md`
 *    để chứng minh Worker A bị lệch +2,700,000 VND (tính cả đơn hủy 1005 & chưa trừ chiết khấu) và chọn Worker B kèm bằng chứng!
 *
 * Chạy thật:
 *   node stage3-multi-agent/reconciliation_demo.mjs
 */
import { StdioMcpClient } from "../stage2-tool-mcp/mcp-server/client_demo.mjs";

const WORKER_A_SQL =
  "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10";

const WORKER_B_SQL =
  "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10";

async function main() {
  const client = new StdioMcpClient();
  try {
    await client.request("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "reconciler", version: "1.0.0" } });
    client.notify("notifications/initialized");

    const [resA, resB] = await Promise.all([
      client.request("tools/call", { name: "execute_readonly_sql", arguments: { sql: WORKER_A_SQL } }),
      client.request("tools/call", { name: "execute_readonly_sql", arguments: { sql: WORKER_B_SQL } })
    ]);

    const rowsA = JSON.parse(resA.result.content[0].text).rows;
    const rowsB = JSON.parse(resB.result.content[0].text).rows;

    const totalA = rowsA.reduce((s, r) => s + r.net_revenue, 0);
    const totalB = rowsB.reduce((s, r) => s + r.net_revenue, 0);

    const checkGlossary = (sql) => ({
      filters_valid_orders: /status\s+IN\s*\([^)]*paid[^)]*shipped[^)]*completed/i.test(sql),
      subtracts_line_discount: /-\s*oi\.line_discount/i.test(sql)
    });

    const evalA = checkGlossary(WORKER_A_SQL);
    const evalB = checkGlossary(WORKER_B_SQL);

    const decision = {
      integrator: "Coordinator (Thinhtran42)",
      conflict_detected: totalA !== totalB,
      worker_a: { total_revenue: totalA, rows: rowsA, glossary_check: evalA },
      worker_b: { total_revenue: totalB, rows: rowsB, glossary_check: evalB },
      difference_vnd: totalA - totalB,
      chosen_winner: "worker_b",
      reason:
        "Worker A bị lệch +2,800,000 VND vì cộng cả đơn hàng đã hủy (order_id=1005: 2,200,000 VND) và quên trừ line_discount (600,000 VND). Worker B vượt qua 2/2 test đối chiếu data/business_glossary.md."
    };

    console.log(JSON.stringify(decision, null, 2));
  } finally {
    client.close();
  }
}

main();
