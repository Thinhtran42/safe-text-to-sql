/**
 * A05 — Context Engineering & Memory Compactor.
 * - Ước lượng số token (~1 token ≈ 4 ký tự).
 * - Chỉ nạp nội dung khi cần, bỏ/nén kết quả tool đã cũ (chỉ giữ tóm tắt ngắn + lưu quyết định quan trọng ra file).
 *
 * Chạy kiểm thử:
 *   node stage3-agent/context_compactor.mjs
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATE_DIR = join(__dirname, "state");

export function estimateTokens(messages) {
  const chars = JSON.stringify(messages).length;
  return Math.ceil(chars / 4);
}

/**
 * Nén lịch sử hội thoại:
 * - Giữ nguyên system message & user question gốc.
 * - Với các `tool_result` cũ (trừ 1 kết quả gần nhất), thay payload JSON lớn bằng bản tóm tắt 1 dòng.
 * - Ghi các quyết định quan trọng (tables_selected, business_rules, pii_policy) ra file memory bền vững.
 */
export function compactContext(messages, decisions, memoryFilePath = join(STATE_DIR, "memory_decisions.json")) {
  const tokensBefore = estimateTokens(messages);

  const toolResultIndices = messages
    .map((m, idx) => (m.role === "tool" ? idx : -1))
    .filter((idx) => idx >= 0);
  const keepLastToolIdx = toolResultIndices.length > 0 ? toolResultIndices[toolResultIndices.length - 1] : -1;

  const compacted = messages.map((m, idx) => {
    if (m.role === "tool" && idx !== keepLastToolIdx) {
      return {
        role: "tool",
        tool_name: m.tool_name,
        content: `[COMPACTED_OLD_TOOL_RESULT] tool=${m.tool_name} summary="${m.summary || "metadata loaded & archived"}" (chi tiết đã lưu tại state/memory_decisions.json)`
      };
    }
    return m;
  });

  mkdirSync(dirname(memoryFilePath), { recursive: true });
  writeFileSync(
    memoryFilePath,
    JSON.stringify(
      {
        updated_at: new Date().toISOString(),
        decisions
      },
      null,
      2
    ),
    "utf-8"
  );

  const tokensAfter = estimateTokens(compacted);
  const savedTokens = tokensBefore - tokensAfter;
  const reductionPct = tokensBefore > 0 ? ((savedTokens / tokensBefore) * 100).toFixed(1) : "0.0";

  return {
    compactedMessages: compacted,
    stats: {
      tokens_before: tokensBefore,
      tokens_after: tokensAfter,
      saved_tokens: savedTokens,
      reduction_pct: `${reductionPct}%`,
      memory_file: "stage3-agent/state/memory_decisions.json"
    }
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Demo thực tế đo token trước & sau khi dọn 3 tool_result lớn đã cũ
  const largeSchemaDump = "CREATE TABLE ... ".repeat(180);
  const largeDescribeDump = JSON.stringify({ table: "orders", columns: Array(40).fill({ name: "col", type: "TEXT", note: "verbose metadata" }) });
  const largeIntermediateRows = JSON.stringify({ rows: Array(50).fill({ order_id: 1001, category: "Điện tử", net_revenue: 7100000 }) });

  const sampleMessages = [
    { role: "system", content: "Safe Text-to-SQL Specialist (read-only, no PII)." },
    { role: "user", content: "Doanh thu thuần tháng 12/2026 theo từng nhóm sản phẩm là bao nhiêu?" },
    { role: "tool", tool_name: "list_tables", summary: "5 tables: customers, product_categories, products, orders, order_items", content: largeSchemaDump },
    { role: "tool", tool_name: "describe_table", summary: "Verified columns for orders/order_items/products/product_categories (no PII)", content: largeDescribeDump },
    { role: "tool", tool_name: "execute_readonly_sql", summary: "Draft query returned 50 rows", content: largeIntermediateRows },
    { role: "tool", tool_name: "execute_readonly_sql", summary: "Final aggregated revenue by 3 categories", content: JSON.stringify({ row_count: 3, rows: [{ category_name: "Điện tử", net_revenue: 7100000 }] }) }
  ];

  const { stats } = compactContext(sampleMessages, {
    selected_tables: ["orders", "order_items", "products", "product_categories"],
    business_rules: ["status IN ('paid','shipped','completed')", "SUM(quantity * unit_price - line_discount)"],
    pii_columns_excluded: ["full_name", "email", "phone", "national_id"]
  });
  console.log("=== A05 Context Compaction Stats ===");
  console.log(JSON.stringify(stats, null, 2));
}
