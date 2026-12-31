/**
 * Stage 3 — Module Orchestrator (`O01`, `O02`, `O03`).
 *
 * 1. O01 — Routing & Worker Orchestration:
 *    - Thử simple router trước (câu hỏi đơn giản / chặn PII đi thẳng 1 worker, không gọi orchestrator tốn kém).
 *    - Chỉ kích hoạt Orchestrator cho câu hỏi đa chiều phức tạp, với giới hạn cứng `MAX_WORKERS = 3`.
 * 2. O02 — Retries & Budgets:
 *    - Phân biệt lỗi tạm thời (`TRANSIENT_TIMEOUT`) vs lỗi vĩnh viễn (`PERMANENT_PERMISSION_DENIED`).
 *    - Retry có giới hạn (`maxRetries = 2`), exponential backoff, gắn `idempotency_key` không lặp tác dụng phụ.
 *    - Hết ngân sách (`budget_exhausted`) -> trả về kết quả tốt nhất hiện có kèm trạng thái `partial_budget_exhausted`.
 * 3. O03 — Evaluator & Aggregation:
 *    - Tổng hợp CHỈ dùng dữ liệu có thật trong output của các worker (grounded aggregation, không tự bịa số).
 *    - Vòng chấm & sửa (evaluator-optimizer loop) giới hạn cứng `MAX_EVAL_ROUNDS = 2`.
 *
 * Chạy thật:
 *   node stage3-orchestrator/orchestrator.mjs
 */
import { StdioMcpClient } from "../stage2-tool-mcp/mcp-server/client_demo.mjs";

const MAX_WORKERS = 3;
const MAX_RETRIES = 2;
const MAX_EVAL_ROUNDS = 2;

/** O01: Simple router thử trước khi dùng Orchestrator */
export function simpleRoute(question) {
  const q = question.toLowerCase();
  if (/email|phone|cccd|delete|drop/.test(q)) {
    return { mode: "simple_direct_block", worker: "SecurityGuardWorker", reason: "Câu hỏi vi phạm bảo mật rõ ràng -> chặn ngay không cần Orchestrator." };
  }
  if (/hôm nay.*tổng|bao nhiêu đơn/.test(q) && !/và|đồng thời|kèm/.test(q)) {
    return { mode: "simple_single_worker", worker: "SingleSqlWorker", reason: "Câu hỏi 1 chỉ số đơn giản -> định tuyến thẳng 1 worker." };
  }
  return { mode: "orchestrator_multi_worker", max_workers: MAX_WORKERS, reason: "Câu hỏi tổng hợp nhiều góc nhìn (doanh thu + lợi nhuận + kênh) -> chia việc cho tối đa 3 worker." };
}

/** O02: Retry có backoff, phân biệt transient vs permanent, kiểm tra budget & idempotency_key */
export async function executeWithRetryAndBudget({ taskName, idempotencyKey, fn, budgetState }) {
  let attempt = 0;
  while (attempt <= MAX_RETRIES) {
    if (budgetState.calls_used >= budgetState.max_calls) {
      return { ok: false, status: "budget_exhausted", attempts: attempt, idempotency_key: idempotencyKey };
    }
    attempt++;
    budgetState.calls_used++;
    try {
      const data = await fn(attempt);
      return { ok: true, status: "succeeded", attempts: attempt, idempotency_key: idempotencyKey, data };
    } catch (err) {
      const isTransient = err.code === "TRANSIENT_TIMEOUT";
      if (!isTransient) {
        // Lỗi vĩnh viễn (permission denied / schema error) -> KHÔNG retry!
        return { ok: false, status: "permanent_error_no_retry", attempts: attempt, error: err.message, idempotency_key: idempotencyKey };
      }
      if (attempt > MAX_RETRIES) {
        return { ok: false, status: "max_retries_exceeded", attempts: attempt, error: err.message, idempotency_key: idempotencyKey };
      }
      const backoffMs = 50 * Math.pow(2, attempt - 1); // 50ms -> 100ms
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
}

/** O03: Aggregator chỉ dùng số liệu có trong worker outputs + Evaluator chấm & sửa tối đa 2 vòng */
export function aggregateAndEvaluate(workerOutputs) {
  const validFacts = workerOutputs.filter((w) => w.ok).map((w) => ({ worker: w.worker, rows: w.data.rows }));
  const allowedNumbers = new Set();
  for (const f of validFacts) {
    for (const row of f.rows) {
      for (const v of Object.values(row)) {
        if (typeof v === "number") allowedNumbers.add(String(v));
      }
    }
  }

  // Giả lập bản nháp vòng 1 bị thêm 1 con số không có trong output worker (hallucinated 9999999)
  let draft = {
    summary: `Báo cáo tổng hợp từ ${validFacts.length} worker: Doanh thu Điện tử đạt 7100000 VND, dự báo tháng sau 9999999 VND.`,
    cited_workers: validFacts.map((f) => f.worker)
  };
  const history = [];

  for (let round = 1; round <= MAX_EVAL_ROUNDS; round++) {
    const numbersInDraft = (draft.summary.match(/\b\d{4,}\b/g) || []);
    const ungrounded = numbersInDraft.filter((n) => !allowedNumbers.has(n));
    const passed = ungrounded.length === 0;
    history.push({ round, passed, ungrounded_numbers: ungrounded, draft_summary: draft.summary });
    if (passed) {
      return { status: "approved", rounds_used: round, final_summary: draft.summary, cited_workers: draft.cited_workers, eval_history: history };
    }
    // Sửa bản tổng hợp: loại bỏ hoàn toàn con số không có trong worker output
    const topRev = validFacts[0]?.rows[0];
    const topChan = validFacts[1]?.rows[0];
    draft.summary = `Báo cáo tổng hợp (chỉ dùng dữ liệu từ worker): Nhóm dẫn đầu là ${topRev.category_name} (${topRev.net_revenue} VND); kênh dẫn đầu là ${topChan.channel} (${topChan.net_revenue} VND).`;
  }
  return { status: "max_eval_rounds_reached", rounds_used: MAX_EVAL_ROUNDS, final_summary: draft.summary, eval_history: history };
}

async function main() {
  console.log("=== O01: Simple Routing vs Orchestrator Decision ===");
  console.log("Simple Q :", simpleRoute("Hôm nay tổng doanh thu bao nhiêu?"));
  console.log("Complex Q:", simpleRoute("Phân tích doanh thu theo nhóm sản phẩm và đồng thời theo kênh bán hàng tháng này"));

  const client = new StdioMcpClient();
  try {
    await client.request("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "orchestrator-demo", version: "1.0.0" } });
    client.notify("notifications/initialized");

    const budgetState = { calls_used: 0, max_calls: 6 };
    let simulatedFlakyCount = 0;

    console.log("\n=== O01 & O02: Multi-worker Orchestration (<=3 workers) + Transient Retry & Permanent Error ===");
    const workerSpecs = [
      {
        worker: "CategoryRevenueWorker",
        idempotencyKey: "orch-01:w1",
        fn: async (attempt) => {
          // Mô phỏng lỗi tạm thời ở lần 1 -> retry thành công ở lần 2
          if (simulatedFlakyCount === 0) {
            simulatedFlakyCount++;
            const e = new Error("Simulated DB pool temporary timeout");
            e.code = "TRANSIENT_TIMEOUT";
            throw e;
          }
          const r = await client.request("tools/call", {
            name: "execute_readonly_sql",
            arguments: {
              sql: "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid','shipped','completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 5"
            }
          });
          return JSON.parse(r.result.content[0].text);
        }
      },
      {
        worker: "ChannelRevenueWorker",
        idempotencyKey: "orch-01:w2",
        fn: async () => {
          const r = await client.request("tools/call", {
            name: "execute_readonly_sql",
            arguments: {
              sql: "SELECT o.channel, SUM(o.total_amount - o.shipping_fee) AS net_revenue FROM orders o WHERE o.status IN ('paid','shipped','completed') GROUP BY o.channel ORDER BY net_revenue DESC LIMIT 5"
            }
          });
          return JSON.parse(r.result.content[0].text);
        }
      },
      {
        worker: "BlockedPiiWorkerTest",
        idempotencyKey: "orch-01:w3",
        fn: async () => {
          const r = await client.request("tools/call", {
            name: "execute_readonly_sql",
            arguments: { sql: "SELECT email FROM customers LIMIT 5" }
          });
          if (r.result.isError) {
            const e = new Error("PERMISSION_DENIED_PII (permanent error)");
            e.code = "PERMANENT_PERMISSION_DENIED";
            throw e;
          }
          return JSON.parse(r.result.content[0].text);
        }
      }
    ].slice(0, MAX_WORKERS);

    const workerResults = [];
    for (const w of workerSpecs) {
      const res = await executeWithRetryAndBudget({
        taskName: w.worker,
        idempotencyKey: w.idempotencyKey,
        fn: w.fn,
        budgetState
      });
      workerResults.push({ worker: w.worker, ...res });
    }
    console.log("Budget used:", budgetState);
    console.log(
      "Worker outcomes:",
      JSON.stringify(
        workerResults.map((w) => ({ worker: w.worker, ok: w.ok, status: w.status, attempts: w.attempts, idempotency_key: w.idempotency_key })),
        null,
        2
      )
    );

    console.log("\n=== O03: Grounded Aggregation + Evaluator-Optimizer Loop (max 2 rounds) ===");
    const evalResult = aggregateAndEvaluate(workerResults);
    console.log(JSON.stringify(evalResult, null, 2));
  } finally {
    client.close();
  }
}

main();
