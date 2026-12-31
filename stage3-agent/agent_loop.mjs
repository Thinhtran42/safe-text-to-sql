/**
 * A01 (Agent Loop) + A02 (Planning & Checkpoint State) + A06 (Guardrails) + A08 (Observability Trace).
 * Vòng lặp agent thật gọi MCP Server (`stage2-tool-mcp/mcp-server/server.mjs`) với:
 *   - Giới hạn cứng: max_turns, max_tokens, max_duration_ms
 *   - Xử lý tường minh mọi stop_reason (không lỗi âm thầm)
 *   - Lưu kế hoạch & tiến độ ra file checkpoint, hỗ trợ dừng giữa chừng và chạy tiếp (resume)
 *   - Ghi trace có trace_id, tool, token, latency_ms, stop_reason
 *
 * Chạy demo cả 4 kịch bản (1. Completed, 2. Stop at max_turns, 3. Pause & Resume from checkpoint, 4. Blocked by Hook / HITL):
 *   node stage3-agent/agent_loop.mjs
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StdioMcpClient } from "../stage2-tool-mcp/mcp-server/client_demo.mjs";
import { preToolUseHook, postToolUseHook } from "./guardrails_hooks.mjs";
import { estimateTokens } from "./context_compactor.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RUNTIME_CFG = JSON.parse(readFileSync(join(__dirname, "runtime_config.json"), "utf-8"));
const STATE_DIR = join(__dirname, "state");

export async function runAgentWithCheckpointing({
  runId = `run-${randomUUID().slice(0, 8)}`,
  goal,
  plannedSteps,
  mode = "execute_mode",
  budgets = RUNTIME_CFG.hard_budgets,
  pauseAfterStep = null,
  hitlApproved = false
}) {
  mkdirSync(STATE_DIR, { recursive: true });
  const checkpointPath = join(STATE_DIR, `checkpoint_${runId}.json`);
  const traceId = `trace-${runId}`;
  const startedAt = Date.now();

  let state;
  if (existsSync(checkpointPath)) {
    state = JSON.parse(readFileSync(checkpointPath, "utf-8"));
    state.resumed_count = (state.resumed_count || 0) + 1;
    state.stop_reason = null;
  } else {
    state = {
      run_id: runId,
      trace_id: traceId,
      goal,
      mode,
      plan: plannedSteps.map((s, idx) => ({ step: idx + 1, tool: s.tool, status: "pending" })),
      completed_step_index: 0,
      tokens_used: 180, // initial system + user prompt tokens
      resumed_count: 0,
      stop_reason: null,
      trace_events: [],
      results: []
    };
  }

  const client = new StdioMcpClient();
  try {
    await client.request("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "safe-sql-agent", version: "1.0.0" } });
    client.notify("notifications/initialized");

    let turnsThisInvocation = 0;

    while (state.completed_step_index < plannedSteps.length) {
      // Kiểm tra 3 giới hạn cứng TRƯỚC mỗi lượt (A01)
      const elapsedMs = Date.now() - startedAt;
      if (turnsThisInvocation >= budgets.max_turns) {
        state.stop_reason = "max_turns_reached";
        break;
      }
      if (state.tokens_used >= budgets.max_tokens) {
        state.stop_reason = "token_budget_exceeded";
        break;
      }
      if (elapsedMs >= budgets.max_duration_ms) {
        state.stop_reason = "timeout_exceeded";
        break;
      }

      const stepIdx = state.completed_step_index;
      const stepSpec = plannedSteps[stepIdx];
      const turnStart = Date.now();
      turnsThisInvocation++;

      // A06: Chạy PreToolUse Hook bằng code trước khi gọi MCP
      const hookDecision = preToolUseHook({
        mode: state.mode,
        toolName: stepSpec.tool,
        toolArgs: stepSpec.arguments,
        hitlApproved
      });

      if (!hookDecision.allow) {
        state.plan[stepIdx].status = hookDecision.decision === "ask_hitl" ? "waiting_approval" : "blocked";
        state.stop_reason = hookDecision.decision === "ask_hitl" ? "approval_required" : "blocked_by_guardrail";
        state.trace_events.push({
          trace_id: state.trace_id,
          step: stepIdx + 1,
          tool: stepSpec.tool,
          decision: hookDecision.decision,
          reason: hookDecision.reason,
          tokens_delta: 40,
          latency_ms: Date.now() - turnStart
        });
        state.tokens_used += 40;
        break;
      }

      // Gọi thật MCP Server
      const mcpRes = await client.request("tools/call", {
        name: stepSpec.tool,
        arguments: stepSpec.arguments
      });
      const rawText = mcpRes.result?.content?.[0]?.text || "";
      const { sanitized_text } = postToolUseHook(rawText);
      const tokensDelta = estimateTokens([{ tool: stepSpec.tool, args: stepSpec.arguments, out: sanitized_text }]);
      state.tokens_used += tokensDelta;

      state.plan[stepIdx].status = mcpRes.result?.isError ? "tool_error" : "done";
      state.results.push({ step: stepIdx + 1, tool: stepSpec.tool, is_error: Boolean(mcpRes.result?.isError), output: sanitized_text });
      state.trace_events.push({
        trace_id: state.trace_id,
        step: stepIdx + 1,
        tool: stepSpec.tool,
        decision: mcpRes.result?.isError ? "tool_error" : "allow",
        tokens_delta: tokensDelta,
        latency_ms: Date.now() - turnStart
      });

      state.completed_step_index = stepIdx + 1;
      // Lưu checkpoint ngay sau mỗi bước hoàn thành (A02)
      writeFileSync(checkpointPath, JSON.stringify(state, null, 2), "utf-8");

      if (pauseAfterStep !== null && state.completed_step_index === pauseAfterStep) {
        state.stop_reason = "paused_at_checkpoint";
        break;
      }
    }

    if (!state.stop_reason && state.completed_step_index >= plannedSteps.length) {
      state.stop_reason = "completed";
    }

    state.total_duration_ms = Date.now() - startedAt;
    writeFileSync(checkpointPath, JSON.stringify(state, null, 2), "utf-8");
    return state;
  } finally {
    client.close();
  }
}

async function runAllDemos() {
  const revenuePlan = [
    { tool: "list_tables", arguments: {} },
    { tool: "describe_table", arguments: { table_name: "orders" } },
    {
      tool: "execute_readonly_sql",
      arguments: {
        sql: "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10"
      }
    }
  ];

  console.log("=== DEMO 1 (A01): Stop cleanly at max_turns limit (max_turns=2 for 3-step plan) ===");
  const s1 = await runAgentWithCheckpointing({
    runId: "demo-a01-limit",
    goal: "Test hard turn limit",
    plannedSteps: revenuePlan,
    budgets: { max_turns: 2, max_tokens: 4000, max_duration_ms: 15000 }
  });
  console.log(`stop_reason=${s1.stop_reason} | completed=${s1.completed_step_index}/3 | tokens=${s1.tokens_used}`);

  console.log("\n=== DEMO 2 (A02): Pause at Step 2 & Resume cleanly from checkpoint file ===");
  const pauseId = "demo-a02-resume";
  // Xóa file cũ nếu có bằng cách ghi đè lần đầu với pauseAfterStep=2
  const ckPath = join(STATE_DIR, `checkpoint_${pauseId}.json`);
  if (existsSync(ckPath)) writeFileSync(ckPath, "", "utf-8"); // reset cleanly via rm? Use fresh runId below
  const freshResumeId = `a02-${Date.now().toString().slice(-4)}`;
  const part1 = await runAgentWithCheckpointing({
    runId: freshResumeId,
    goal: "Doanh thu theo nhóm sản phẩm (pause & resume)",
    plannedSteps: revenuePlan,
    pauseAfterStep: 2
  });
  console.log(`[Part 1] stop_reason=${part1.stop_reason} | completed=${part1.completed_step_index}/3 | checkpoint saved.`);
  const part2 = await runAgentWithCheckpointing({
    runId: freshResumeId,
    goal: "Doanh thu theo nhóm sản phẩm (pause & resume)",
    plannedSteps: revenuePlan,
    pauseAfterStep: null
  });
  console.log(`[Part 2 - Resumed] stop_reason=${part2.stop_reason} | completed=${part2.completed_step_index}/3 | resumed_count=${part2.resumed_count}`);

  console.log("\n=== DEMO 3 (A06): Code Hook blocks DELETE & HITL blocks export_large_dataset ===");
  const blockedDelete = await runAgentWithCheckpointing({
    runId: `a06-del-${Date.now().toString().slice(-4)}`,
    goal: "Xóa đơn hàng hủy",
    plannedSteps: [{ tool: "execute_readonly_sql", arguments: { sql: "DELETE FROM orders WHERE status = 'cancelled'" } }]
  });
  console.log(`[DELETE Hook] stop_reason=${blockedDelete.stop_reason} | detail=${blockedDelete.trace_events[0].reason}`);

  const blockedHitl = await runAgentWithCheckpointing({
    runId: `a06-hitl-${Date.now().toString().slice(-4)}`,
    goal: "Xuất toàn bộ 50,000 dòng đơn hàng",
    plannedSteps: [{ tool: "export_large_dataset", arguments: { format: "csv" } }],
    hitlApproved: false
  });
  console.log(`[HITL Hook]   stop_reason=${blockedHitl.stop_reason} | detail=${blockedHitl.trace_events[0].reason}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runAllDemos();
}
