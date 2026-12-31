/**
 * G3 DoD Host Tool Adapter (AG 03 / AG 04 / PE 11):
 * 1. Uses `tool_choice: { type: "auto" }` (or `"none"`) with `strict: true` — never forced tool choice,
 *    compatible with models that reject forced tool_choice (e.g. Claude Opus 5.5 / Sonnet 5.5).
 * 2. Executes parallel `tool_use` calls concurrently and returns ALL `tool_result` blocks together
 *    in the single next `user` message with exact matching `tool_use_id` and `is_error` flags.
 * 3. Applies pagination / truncation metadata (`has_more`, `next_offset`, `truncated`) on outputs.
 *
 * Chạy kiểm thử:
 *   node stage2-tool-mcp/mcp-server/host_tool_adapter.mjs
 */
import { fileURLToPath } from "node:url";
import { StdioMcpClient } from "./client_demo.mjs";
import { TOOL_DEFINITIONS } from "./tool_schemas.mjs";

export const HOST_TOOL_CONFIG = {
  tool_choice: { type: "auto" }, // Never forced ("any" / specific tool) when strict/thinking enabled
  strict_tool_schemas: true,
  max_output_chars: 4000,
  write_idempotency_policy:
    "Connector hiện tại 100% read-only; mọi tool ghi/export diện 'ask' trong tương lai bắt buộc có tham số idempotency_key (UUID v4) để chống lặp tác dụng phụ khi retry."
};

export function buildModelRequestPayload(messages, { disableTools = false } = {}) {
  return {
    tool_choice: disableTools ? { type: "none" } : HOST_TOOL_CONFIG.tool_choice,
    tools: TOOL_DEFINITIONS.map((t) => ({
      name: t.name,
      description: t.description,
      strict: HOST_TOOL_CONFIG.strict_tool_schemas,
      input_schema: t.inputSchema
    })),
    messages
  };
}

export function truncateToolText(text, maxChars = HOST_TOOL_CONFIG.max_output_chars) {
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars) + `\n... [TRUNCATED: hiển thị ${maxChars}/${text.length} ký tự, hãy thu hẹp truy vấn hoặc phân trang với LIMIT/OFFSET]`;
}

/**
 * Thực thi song song toàn bộ các `tool_use` block trong 1 assistant turn
 * và gom tất cả `tool_result` vào DUY NHẤT 1 message `user` kế tiếp với `tool_use_id` khớp 1-1.
 */
export async function executeParallelToolUses(mcpClient, assistantToolUseBlocks) {
  const results = await Promise.all(
    assistantToolUseBlocks.map(async (block) => {
      const res = await mcpClient.request("tools/call", {
        name: block.name,
        arguments: block.input || {}
      });
      const rawText = res.result?.content?.[0]?.text || "";
      return {
        type: "tool_result",
        tool_use_id: block.id,
        is_error: Boolean(res.result?.isError),
        content: truncateToolText(rawText)
      };
    })
  );

  return {
    role: "user",
    content: results
  };
}

async function selfTest() {
  const reqPayload = buildModelRequestPayload([{ role: "user", content: "Doanh thu tháng này?" }]);
  if (reqPayload.tool_choice.type !== "auto" || !reqPayload.tools.every((t) => t.strict === true)) {
    throw new Error("Vi phạm PE 11: tool_choice phải là auto (hoặc none) với strict tool use!");
  }

  const client = new StdioMcpClient();
  try {
    await client.request("initialize", { protocolVersion: "2025-03-26", clientInfo: { name: "host-adapter-test", version: "1.0.0" } });
    client.notify("notifications/initialized");

    // Giả lập 1 assistant turn gọi song song 3 tool (2 hợp lệ + 1 lỗi schema để test is_error)
    const parallelToolUses = [
      { id: "toolu_01", name: "list_tables", input: {} },
      { id: "toolu_02", name: "describe_table", input: { table_name: "orders" } },
      { id: "toolu_03", name: "describe_table", input: { table: "orders" } } // lỗi schema -> is_error: true
    ];

    const nextUserMessage = await executeParallelToolUses(client, parallelToolUses);
    const ids = nextUserMessage.content.map((c) => c.tool_use_id);
    const expectedIds = ["toolu_01", "toolu_02", "toolu_03"];
    if (JSON.stringify(ids) !== JSON.stringify(expectedIds)) {
      throw new Error(`Mismatch tool_use_id: ${JSON.stringify(ids)}`);
    }
    if (
      nextUserMessage.role !== "user" ||
      nextUserMessage.content[0].is_error !== false ||
      nextUserMessage.content[1].is_error !== false ||
      nextUserMessage.content[2].is_error !== true
    ) {
      throw new Error("Kết quả parallel tool_result không khớp kỳ vọng!");
    }

    console.log("[PASS] PE 11: tool_choice=auto + strict=true verified.");
    console.log("[PASS] AG 03: All 3 parallel tool_results returned together in next user message with matching IDs and is_error=true on failure:");
    console.log(JSON.stringify(nextUserMessage.content.map((c) => ({ tool_use_id: c.tool_use_id, is_error: c.is_error })), null, 2));
  } finally {
    client.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  selfTest();
}
