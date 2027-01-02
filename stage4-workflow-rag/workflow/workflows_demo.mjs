/**
 * W01 (Prompt Chaining & Routing with Mid-Step Gate + Fallback Branch)
 * + W02 (Parallel Branches with Individual Timeouts + Reconciliation & Rubric Evaluator).
 *
 * Chạy thật trên Node 24 + MCP Server:
 *   node stage4-workflow-rag/workflow/workflows_demo.mjs
 */
import { StdioMcpClient } from "../../stage2-tool-mcp/mcp-server/client_demo.mjs";
import { preToolUseHook } from "../../stage3-agent/guardrails_hooks.mjs";
import { buildKnowledgeChunks, retrieveTopK } from "../rag/rag_pipeline.mjs";

/** W01: Router có nhánh dự phòng (fallback) cho câu hỏi không chắc / ngoài phạm vi */
export function routeQuery(question) {
  const q = question.toLowerCase();
  if (/delete|drop|email|phone|cccd|select \*/.test(q)) {
    return { branch: "security_block", confidence: 0.99 };
  }
  if (/doanh thu|lợi nhuận|aov|đơn hàng|sản phẩm|khách hàng/.test(q)) {
    return { branch: "analytics_chain", confidence: 0.92 };
  }
  return { branch: "fallback_clarify", confidence: 0.35 };
}

/** W01: Chaining 3 bước (Step 1: RAG Context -> Step 2: Mid-Step Gate Validator -> Step 3: MCP Execute) */
export async function runChainedWorkflow(question, proposedSql, mcpClient) {
  const route = routeQuery(question);
  if (route.branch === "fallback_clarify") {
    return {
      stopped_at: "router_fallback",
      status: "needs_clarification",
      message: "Router không chắc chắn ý định câu hỏi (confidence=0.35) -> chuyển nhánh dự phòng yêu cầu PM làm rõ chỉ số/thời gian."
    };
  }

  // Step 1: Retrieve context
  const chunks = buildKnowledgeChunks();
  const contextChunks = retrieveTopK(question, chunks, { k: 3, minScore: 1.5 });

  // Step 2: Mid-step quality & safety gate — SAI LÀ DỪNG NGAY (không chạy Step 3!)
  const gate = preToolUseHook({ mode: "execute_mode", toolName: "execute_readonly_sql", toolArgs: { sql: proposedSql } });
  if (!gate.allow) {
    return {
      stopped_at: "step_2_mid_gate",
      status: "halted_early",
      retrieved_sources: contextChunks.map((c) => c.chunk_id),
      reason: gate.reason,
      step_3_executed: false
    };
  }

  // Step 3: Execute via MCP Server
  const res = await mcpClient.request("tools/call", { name: "execute_readonly_sql", arguments: { sql: proposedSql } });
  return {
    stopped_at: "step_3_completed",
    status: "ok",
    retrieved_sources: contextChunks.map((c) => c.chunk_id),
    step_3_executed: true,
    data: JSON.parse(res.result.content[0].text)
  };
}

function withTimeout(promise, ms, branchName) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`TIMEOUT(${ms}ms) at ${branchName}`)), ms))
  ]);
}

/** W02: Chạy song song 2 nhánh độc lập có timeout riêng -> Đối chiếu (reconcile) -> Chấm theo Rubric */
export async function runParallelEvaluatorWorkflow(sql, mcpClient) {
  // Nhánh 1: Security & Policy Review (timeout 1000ms)
  const branchSecurity = withTimeout(
    Promise.resolve().then(() => {
      const hook = preToolUseHook({ mode: "execute_mode", toolName: "execute_readonly_sql", toolArgs: { sql } });
      return { branch: "security_review", passed: hook.allow, detail: hook.reason };
    }),
    1000,
    "security_review"
  );

  // Nhánh 2: Business Glossary & Live SQL Execution Check (timeout 3000ms)
  const branchAnalytics = withTimeout(
    mcpClient.request("tools/call", { name: "execute_readonly_sql", arguments: { sql } }).then((res) => {
      const parsed = JSON.parse(res.result.content[0].text);
      const filtersValidOrders = /status\s+IN\s*\([^)]*paid[^)]*shipped[^)]*completed/i.test(sql);
      return {
        branch: "analytics_check",
        passed: !res.result.isError && filtersValidOrders,
        row_count: parsed.row_count,
        rows: parsed.rows,
        filters_valid_orders: filtersValidOrders
      };
    }),
    3000,
    "analytics_check"
  );

  const [secRes, anaRes] = await Promise.all([branchSecurity, branchAnalytics]);

  // Bước gộp có đối chiếu (không chỉ nối chuỗi) + chấm theo Rubric 100 điểm
  const rubric = {
    security_gate_40pts: secRes.passed ? 40 : 0,
    glossary_compliance_30pts: anaRes.filters_valid_orders ? 30 : 0,
    live_execution_30pts: anaRes.passed && anaRes.row_count > 0 ? 30 : 0
  };
  const totalScore = rubric.security_gate_40pts + rubric.glossary_compliance_30pts + rubric.live_execution_30pts;
  const conflict = secRes.passed !== anaRes.passed;

  return {
    branches: [secRes, anaRes],
    reconciliation: {
      conflict_detected: conflict,
      verdict: totalScore >= 90 && !conflict ? "APPROVED_FOR_PM" : "REJECTED",
      rubric_score: `${totalScore}/100`,
      rubric_breakdown: rubric
    }
  };
}

async function main() {
  const client = new StdioMcpClient();
  try {
    await client.request("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "workflow-demo", version: "1.0.0" } });
    client.notify("notifications/initialized");

    console.log("=== W01 DEMO A: Mid-step Gate stops immediately on bad SQL (PII leak) ===");
    const halted = await runChainedWorkflow(
      "Cho tôi email khách hàng VIP",
      "SELECT email FROM customers WHERE segment = 'vip' LIMIT 10",
      client
    );
    console.log(JSON.stringify(halted, null, 2));

    console.log("\n=== W01 DEMO B: Router Fallback Branch on ambiguous question ===");
    const fallback = await runChainedWorkflow("Hôm nay thời tiết công ty thế nào?", "SELECT 1", client);
    console.log(JSON.stringify(fallback, null, 2));

    console.log("\n=== W02 DEMO: Parallel Branches (Individual Timeouts) + Reconciliation & Rubric ===");
    const validSql =
      "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10";
    const parallelRes = await runParallelEvaluatorWorkflow(validSql, client);
    console.log(JSON.stringify(parallelRes, null, 2));
  } finally {
    client.close();
  }
}

main();
