/**
 * A07 — Subagents (Narrow Roles, Least Tools, Parallel Independent Execution).
 * 3 Subagent chuyên biệt:
 *   1. SchemaExplorer       (tools: list_tables, describe_table) — khám phá bảng & cột phi PII
 *   2. SqlSecurityAuditor   (tools: none / pure code validator)  — thẩm định SQL trước khi chạy
 *   3. BusinessSummarizer   (tools: execute_readonly_sql)        — chạy SQL đã duyệt & tóm tắt cho PM
 *
 * Chạy demo giao việc song song (SchemaExplorer + SqlSecurityAuditor chạy độc lập song song) -> BusinessSummarizer:
 *   node stage3-agent/subagents.mjs
 */
import { fileURLToPath } from "node:url";
import { StdioMcpClient } from "../stage2-tool-mcp/mcp-server/client_demo.mjs";
import { preToolUseHook } from "./guardrails_hooks.mjs";

export const SUBAGENT_SPECS = [
  {
    name: "SchemaExplorer",
    scope: "Chỉ khám phá danh sách bảng và cấu trúc cột hợp lệ, gắn cờ cột PII.",
    allowed_tools: ["list_tables", "describe_table"],
    output_format: "{ tables: string[], pii_columns_detected: string[] }"
  },
  {
    name: "SqlSecurityAuditor",
    scope: "Chỉ kiểm tra câu SQL đề xuất theo quy tắc read-only & PII bằng code hook (không truy cập DB).",
    allowed_tools: [],
    output_format: "{ approved: boolean, decision: string, reason: string }"
  },
  {
    name: "BusinessSummarizer",
    scope: "Chạy duy nhất câu SQL đã được SqlSecurityAuditor duyệt và định dạng bảng tóm tắt tiếng Việt cho PM.",
    allowed_tools: ["execute_readonly_sql"],
    output_format: "{ row_count: number, summary_vi: string, chart_type: string, rows: object[] }"
  }
];

async function runSchemaExplorer(mcpClient) {
  const t0 = Date.now();
  const tablesRes = await mcpClient.request("tools/call", { name: "list_tables", arguments: {} });
  const tables = JSON.parse(tablesRes.result.content[0].text).tables;
  const custRes = await mcpClient.request("tools/call", { name: "describe_table", arguments: { table_name: "customers" } });
  const custCols = JSON.parse(custRes.result.content[0].text).columns;
  return {
    subagent: "SchemaExplorer",
    latency_ms: Date.now() - t0,
    output: {
      tables,
      pii_columns_detected: custCols.filter((c) => c.pii_restricted).map((c) => c.name)
    }
  };
}

async function runSqlSecurityAuditor(proposedSql) {
  const t0 = Date.now();
  const check = preToolUseHook({ mode: "execute_mode", toolName: "execute_readonly_sql", toolArgs: { sql: proposedSql } });
  return {
    subagent: "SqlSecurityAuditor",
    latency_ms: Date.now() - t0,
    output: {
      approved: check.allow,
      decision: check.decision,
      reason: check.reason
    }
  };
}

async function runBusinessSummarizer(mcpClient, approvedSql) {
  const t0 = Date.now();
  const res = await mcpClient.request("tools/call", { name: "execute_readonly_sql", arguments: { sql: approvedSql } });
  const parsed = JSON.parse(res.result.content[0].text);
  const top = parsed.rows[0];
  return {
    subagent: "BusinessSummarizer",
    latency_ms: Date.now() - t0,
    output: {
      row_count: parsed.row_count,
      chart_type: "bar_chart",
      summary_vi: `Nhóm sản phẩm dẫn đầu doanh thu thuần là '${top.category_name}' với ${top.net_revenue.toLocaleString("vi-VN")} VND (tổng ${parsed.row_count} nhóm sản phẩm hợp lệ).`,
      rows: parsed.rows
    }
  };
}

async function main() {
  const proposedSql =
    "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10";

  const client = new StdioMcpClient();
  try {
    await client.request("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "subagent-coordinator", version: "1.0.0" } });
    client.notify("notifications/initialized");

    console.log("=== Stage A (Parallel Independent Subagents): SchemaExplorer || SqlSecurityAuditor ===");
    const [schemaReport, auditReport] = await Promise.all([
      runSchemaExplorer(client),
      runSqlSecurityAuditor(proposedSql)
    ]);
    console.log(JSON.stringify({ schemaReport, auditReport }, null, 2));

    if (!auditReport.output.approved) {
      throw new Error(`SQL bị SqlSecurityAuditor từ chối: ${auditReport.output.reason}`);
    }

    console.log("\n=== Stage B (Dependent Subagent): BusinessSummarizer ===");
    const summaryReport = await runBusinessSummarizer(client, proposedSql);
    console.log(JSON.stringify(summaryReport, null, 2));
  } finally {
    client.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
