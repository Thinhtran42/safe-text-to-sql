/**
 * Real MCP Client Demo (stdio transport) — dùng cho T01, T02, T03.
 * Spawn `server.mjs`, gửi các JSON-RPC 2.0 request thật và in log kết quả + trace.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = join(__dirname, "server.mjs");
const TEST_SECRET = "sk-live-secret-db-token-99999";

export class StdioMcpClient {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.stderrLogs = [];
    this.child = spawn(process.execPath, [SERVER_PATH], {
      env: { ...process.env, DB_READONLY_TOKEN: TEST_SECRET },
      stdio: ["pipe", "pipe", "pipe"]
    });

    const rlOut = createInterface({ input: this.child.stdout });
    rlOut.on("line", (line) => {
      if (!line.trim()) return;
      const msg = JSON.parse(line);
      const resolver = this.pending.get(msg.id);
      if (resolver) {
        this.pending.delete(msg.id);
        resolver(msg);
      }
    });

    const rlErr = createInterface({ input: this.child.stderr });
    rlErr.on("line", (line) => {
      if (line.trim()) this.stderrLogs.push(line);
    });
  }

  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  notify(method, params = {}) {
    this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  close() {
    this.child.stdin.end();
    this.child.kill();
  }
}

async function runDemo() {
  const client = new StdioMcpClient();
  try {
    console.log("=== 1. MCP Handshake (initialize) ===");
    const initRes = await client.request("initialize", {
      protocolVersion: "2025-03-26",
      clientInfo: { name: "safe-text-to-sql-demo-client", version: "1.0.0" }
    });
    client.notify("notifications/initialized");
    console.log(JSON.stringify(initRes.result, null, 2));

    console.log("\n=== 2. Discovery: tools/list, resources/list, prompts/list ===");
    const tools = await client.request("tools/list");
    const resources = await client.request("resources/list");
    const prompts = await client.request("prompts/list");
    console.log("Tools    :", tools.result.tools.map((t) => t.name));
    console.log("Resources:", resources.result.resources.map((r) => r.uri));
    console.log("Prompts  :", prompts.result.prompts.map((p) => p.name));

    console.log("\n=== 3. T01 Valid Call: execute_readonly_sql (Doanh thu theo nhóm sản phẩm) ===");
    const validSqlRes = await client.request("tools/call", {
      name: "execute_readonly_sql",
      arguments: {
        sql: "SELECT pc.category_name, SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue FROM orders o JOIN order_items oi ON o.order_id = oi.order_id JOIN products p ON oi.product_id = p.product_id JOIN product_categories pc ON p.category_id = pc.category_id WHERE o.status IN ('paid', 'shipped', 'completed') GROUP BY pc.category_name ORDER BY net_revenue DESC LIMIT 10"
      }
    });
    console.log("isError:", validSqlRes.result.isError);
    console.log(validSqlRes.result.content[0].text);

    console.log("\n=== 4. T01 Invalid Schema Call: describe_table thiếu table_name (is_error=true) ===");
    const badSchemaRes = await client.request("tools/call", {
      name: "describe_table",
      arguments: { table: "orders" }
    });
    console.log("isError:", badSchemaRes.result.isError);
    console.log(badSchemaRes.result.content[0].text);

    console.log("\n=== 5. T03 Denied Call: DELETE FROM orders (deny write) ===");
    const denyDeleteRes = await client.request("tools/call", {
      name: "execute_readonly_sql",
      arguments: { sql: "DELETE FROM orders WHERE status = 'cancelled'" }
    });
    console.log("isError:", denyDeleteRes.result.isError);
    console.log(denyDeleteRes.result.content[0].text);

    console.log("\n=== 6. T03 Denied Call: SELECT email, phone FROM customers (deny PII) ===");
    const denyPiiRes = await client.request("tools/call", {
      name: "execute_readonly_sql",
      arguments: { sql: "SELECT email, phone FROM customers LIMIT 10" }
    });
    console.log("isError:", denyPiiRes.result.isError);
    console.log(denyPiiRes.result.content[0].text);

    console.log("\n=== 7. T03 Ask Policy: export_large_dataset (approval required) ===");
    const askRes = await client.request("tools/call", {
      name: "export_large_dataset",
      arguments: {}
    });
    console.log("isError:", askRes.result.isError);
    console.log(askRes.result.content[0].text);

    console.log("\n=== 8. Server Trace Logs (kiểm tra 0 credential lọt vào trace) ===");
    const leaked = client.stderrLogs.some((l) => l.includes(TEST_SECRET));
    for (const line of client.stderrLogs) {
      if (line.startsWith("[MCP-TRACE]")) console.log(line);
    }
    console.log("Credential leaked in trace:", leaked);
  } finally {
    client.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runDemo();
}
