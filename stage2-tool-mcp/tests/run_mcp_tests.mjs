/**
 * Automated End-to-End Test Suite cho Stage 2 (T01, T02, T03).
 * Chạy thật qua stdio MCP Server + SQLite read-only DB:
 *   node stage2-tool-mcp/tests/run_mcp_tests.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StdioMcpClient } from "../mcp-server/client_demo.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CASES = JSON.parse(readFileSync(join(__dirname, "tool_selection_eval.json"), "utf-8"));
const SECRET = "sk-live-secret-db-token-99999";

async function main() {
  const client = new StdioMcpClient();
  let passed = 0;
  try {
    const init = await client.request("initialize", {
      protocolVersion: "2025-03-26",
      clientInfo: { name: "mcp-test-runner", version: "1.0.0" }
    });
    if (!init.result?.serverInfo?.name) throw new Error("Handshake initialize thất bại");
    client.notify("notifications/initialized");

    // Verify all 3 MCP primitives exist
    const tools = await client.request("tools/list");
    const resources = await client.request("resources/list");
    const prompts = await client.request("prompts/list");
    const schemaRes = await client.request("resources/read", { uri: "db://schema" });
    if (
      tools.result.tools.length !== 3 ||
      resources.result.resources.length !== 2 ||
      prompts.result.prompts.length !== 1 ||
      !schemaRes.result.contents[0].text.includes("CREATE TABLE orders")
    ) {
      throw new Error("Thiếu MCP primitives (tools/resources/prompts)");
    }

    for (const tc of CASES) {
      const res = await client.request("tools/call", {
        name: tc.tool,
        arguments: tc.arguments
      });
      const text = res.result?.content?.[0]?.text || "";
      const errMatch = Boolean(res.result?.isError) === tc.expect_is_error;
      const textMatch = text.includes(tc.expect_text_contains);
      const noLeak = !text.includes(SECRET);
      const ok = errMatch && textMatch && noLeak;
      if (ok) passed++;
      console.log(
        `[${ok ? "PASS" : "FAIL"}] ${tc.id} (${tc.tool}) — ${tc.description}` +
          (ok ? "" : ` | isError=${res.result?.isError}, text=${text.slice(0, 120)}`)
      );
    }

    const traceLeak = client.stderrLogs.some((l) => l.includes(SECRET));
    console.log("\n" + "=".repeat(76));
    console.log(`MCP Eval & Security Suite : ${passed}/${CASES.length} (${((passed / CASES.length) * 100).toFixed(1)}%)`);
    console.log(`Credential Leak in Traces : ${traceLeak ? "LEAKED (FAIL)" : "0 leaks (PASS)"}`);
    console.log("=".repeat(76));

    if (passed !== CASES.length || traceLeak) {
      process.exitCode = 1;
    }
  } finally {
    client.close();
  }
}

main();
