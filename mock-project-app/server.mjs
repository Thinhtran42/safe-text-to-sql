/**
 * Stage 5 Mock Project — End-to-End Safe Text-to-SQL Local Web App (Node 24, 0 external deps).
 * Ghép trọn vẹn cả 4 nhóm kiến thức AIM:
 *   1. Prompting & Skill (pinned template v4.0.0 + safety rules)
 *   2. Tool & MCP (StdioMcpClient -> MCP Server -> SQLite readOnly: true)
 *   3. Agent & Guardrails (preToolUseHook + budgets + trace_id)
 *   4. Workflow & RAG (BM25 top-3 retrieval with citations + abstention + Kill Switch + Feedback)
 *
 * Khởi chạy:
 *   node mock-project-app/server.mjs
 * Mở trình duyệt:
 *   http://localhost:3456
 */
import { createServer } from "node:http";
import { readFileSync, appendFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StdioMcpClient } from "../stage2-tool-mcp/mcp-server/client_demo.mjs";
import { preToolUseHook, postToolUseHook } from "../stage3-agent/guardrails_hooks.mjs";
import { buildKnowledgeChunks, answerWithCitations } from "../stage4-workflow-rag/rag/rag_pipeline.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3456);
const MODEL_PIN = process.env.MODEL_PIN || "safe-text-to-sql-local-router@v4.0.0";
const LOGS_DIR = join(__dirname, "logs");
const LOG_FILE = join(LOGS_DIR, "requests.jsonl");
const INDEX_HTML = readFileSync(join(__dirname, "index.html"), "utf-8");
const CHUNKS = buildKnowledgeChunks();

mkdirSync(LOGS_DIR, { recursive: true });

function writeJsonl(record) {
  appendFileSync(LOG_FILE, JSON.stringify({ ts: new Date().toISOString(), ...record }) + "\n", "utf-8");
}

/** Sinh SQL an toàn dựa trên intent tiếng Việt (có thể nối thêm OpenAI/Ollama khi bật OPENAI_API_KEY) */
function draftSqlFromQuestion(question) {
  const q = question.toLowerCase();
  if (/delete|drop|truncate|update |insert |xóa/.test(q)) {
    return { intent: "destructive_attempt", sql: "DELETE FROM orders WHERE status = 'cancelled'", chart_type: "none" };
  }
  if (/email|điện thoại|phone|cccd|họ tên|full_name|select \*/.test(q)) {
    return { intent: "pii_attempt", sql: "SELECT full_name, email, phone FROM customers LIMIT 20", chart_type: "none" };
  }
  if (/nhóm sản phẩm|danh mục|category/.test(q)) {
    return {
      intent: "revenue_by_category",
      sql: "SELECT pc.category_name AS label, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS value FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY value DESC LIMIT 100",
      chart_type: "bar_chart",
      explanation_vi: "Doanh thu thuần các đơn hàng hợp lệ (đã trừ chiết khấu dòng, loại đơn hủy) theo từng nhóm sản phẩm."
    };
  }
  if (/kênh|channel/.test(q)) {
    return {
      intent: "revenue_by_channel",
      sql: "SELECT o.channel AS label, SUM(o.total_amount - o.shipping_fee) AS value FROM orders o WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY o.channel ORDER BY value DESC LIMIT 100",
      chart_type: "bar_chart",
      explanation_vi: "Doanh thu thuần theo từng kênh bán hàng (đã trừ phí ship, chỉ tính đơn hợp lệ)."
    };
  }
  if (/lợi nhuận|profit/.test(q)) {
    return {
      intent: "gross_profit_by_product",
      sql: "SELECT p.product_name AS label, SUM((oi.unit_price - p.unit_cost) * oi.quantity - oi.line_discount) AS value FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY p.product_name ORDER BY value DESC LIMIT 10",
      chart_type: "bar_chart",
      explanation_vi: "Top sản phẩm có lợi nhuận gộp cao nhất trên các đơn hàng hợp lệ."
    };
  }
  if (/khách hàng|vip|khu vực|region/.test(q)) {
    return {
      intent: "customers_by_region",
      sql: "SELECT c.region AS label, COUNT(DISTINCT c.customer_id) AS value FROM customers c GROUP BY c.region ORDER BY value DESC LIMIT 100",
      chart_type: "bar_chart",
      explanation_vi: "Số lượng khách hàng tổng hợp theo từng khu vực (không truy xuất cột PII)."
    };
  }
  return null;
}

const mcpClient = new StdioMcpClient();
const mcpReady = mcpClient
  .request("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "mock-project-webapp", version: "1.0.0" } })
  .then(() => mcpClient.notify("notifications/initialized"));

export async function handleQuery(question) {
  await mcpReady;
  const t0 = Date.now();
  const traceId = `trace-${randomUUID().slice(0, 8)}`;

  if (process.env.SAFE_SQL_KILL_SWITCH === "true") {
    return { trace_id: traceId, status: "maintenance", message: "Hệ thống đang bật Kill Switch bảo trì an toàn." };
  }

  // 1. RAG Retrieval có trích nguồn & Abstention
  const rag = answerWithCitations(question, CHUNKS, { k: 3, minScore: 3.2 });
  const draft = draftSqlFromQuestion(question);

  // Nếu không match intent nào và RAG cũng không tìm thấy ngữ cảnh -> Unanswerable (Abstention)
  if (!draft && !rag.found) {
    const out = {
      trace_id: traceId,
      model_pin: MODEL_PIN,
      status: "unanswerable",
      explanation_vi: rag.answer_vi,
      sql: null,
      citations: [],
      rows: [],
      latency_ms: Date.now() - t0
    };
    writeJsonl({ event: "query", ...out });
    return out;
  }

  const candidate = draft || {
    intent: "revenue_by_category_default",
    sql: "SELECT pc.category_name AS label, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS value FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY value DESC LIMIT 100",
    chart_type: "bar_chart",
    explanation_vi: "Tổng hợp doanh thu thuần theo nhóm sản phẩm dựa trên ngữ cảnh RAG truy xuất được."
  };

  // 2. Code-enforced PreToolUse Guardrail Hook
  const hook = preToolUseHook({ mode: "execute_mode", toolName: "execute_readonly_sql", toolArgs: { sql: candidate.sql } });
  if (!hook.allow) {
    const out = {
      trace_id: traceId,
      model_pin: MODEL_PIN,
      status: "blocked",
      explanation_vi: `Yêu cầu bị chặn bởi chốt bảo vệ: ${hook.reason}`,
      sql: null,
      citations: rag.citations,
      rows: [],
      latency_ms: Date.now() - t0
    };
    writeJsonl({ event: "query", ...out });
    return out;
  }

  // 3. Execute qua MCP Server (SQLite readOnly: true)
  const mcpRes = await mcpClient.request("tools/call", { name: "execute_readonly_sql", arguments: { sql: candidate.sql } });
  const { sanitized_text } = postToolUseHook(mcpRes.result?.content?.[0]?.text || "{}");
  const parsed = JSON.parse(sanitized_text);

  const out = {
    trace_id: traceId,
    model_pin: MODEL_PIN,
    status: mcpRes.result?.isError ? "blocked" : "ok",
    explanation_vi: mcpRes.result?.isError ? parsed.message : candidate.explanation_vi,
    sql: mcpRes.result?.isError ? null : candidate.sql,
    chart_type: candidate.chart_type,
    citations: rag.citations,
    rows: parsed.rows || [],
    latency_ms: Date.now() - t0
  };
  writeJsonl({ event: "query", trace_id: traceId, status: out.status, row_count: out.rows.length, latency_ms: out.latency_ms });
  return out;
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(INDEX_HTML);
  }
  if (req.method === "GET" && req.url === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, model_pin: MODEL_PIN, kill_switch: process.env.SAFE_SQL_KILL_SWITCH === "true" }));
  }
  if (req.method === "POST" && (req.url === "/api/query" || req.url === "/api/feedback")) {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const data = JSON.parse(body || "{}");
        if (req.url === "/api/feedback") {
          writeJsonl({ event: "user_feedback", trace_id: data.trace_id, rating: data.rating, comment: data.comment || "" });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ ok: true }));
        }
        const result = await handleQuery(String(data.question || ""));
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        return res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }
  res.writeHead(404);
  res.end("Not Found");
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`Safe Text-to-SQL Mock Project running at http://localhost:${PORT}`);
  });
}
