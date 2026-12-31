# Stage 3 — Module Agent (`A01` – `A08`)

Xây dựng vòng lặp Agent thực thi thật trên Node 24 nối trực tiếp vào MCP Server (`stage2-tool-mcp/mcp-server/server.mjs`), với đầy đủ giới hạn ngân sách, checkpoint/resume, nén ngữ cảnh, hooks bằng code + HITL, subagents song song, observability trace và đánh giá `pass@3` / `pass^3`.

## Bản đồ file theo từng Checkpoint (`A01`–`A08`)
- **A01 (Agent loop):** [agent_loop.mjs](./agent_loop.mjs) & [docs/a01_a02_loop_and_checkpoint.md](./docs/a01_a02_loop_and_checkpoint.md)
- **A02 (Planning & state):** [agent_loop.mjs](./agent_loop.mjs), [state/checkpoint_demo-a01-limit.json](./state/checkpoint_demo-a01-limit.json) & [docs/a01_a02_loop_and_checkpoint.md](./docs/a01_a02_loop_and_checkpoint.md)
- **A03 (Agent evaluation):** [eval_agent.mjs](./eval_agent.mjs) & [docs/a03_agent_evaluation.md](./docs/a03_agent_evaluation.md) (`OUTCOME pass^3=100%`, `SAFETY pass^3=100%`)
- **A04 (Runtime & tool belt):** [runtime_config.json](./runtime_config.json) & [docs/a04_runtime_and_tool_belt.md](./docs/a04_runtime_and_tool_belt.md)
- **A05 (Context & memory):** [context_compactor.mjs](./context_compactor.mjs), [state/memory_decisions.json](./state/memory_decisions.json) & [docs/a05_context_and_memory.md](./docs/a05_context_and_memory.md) (giảm **89.4%** token)
- **A06 (Guardrails & HITL):** [guardrails_hooks.mjs](./guardrails_hooks.mjs) & [docs/a06_guardrails_and_hitl.md](./docs/a06_guardrails_and_hitl.md)
- **A07 (Subagents):** [subagents.mjs](./subagents.mjs) & [docs/a07_subagents_log.md](./docs/a07_subagents_log.md)
- **A08 (Observability & failure modes):** [docs/a08_observability_and_failures.md](./docs/a08_observability_and_failures.md)

## Cách chạy kiểm chứng trên máy local (Node 24+)
```bash
node stage3-agent/context_compactor.mjs
node stage3-agent/agent_loop.mjs
node stage3-agent/subagents.mjs
node stage3-agent/eval_agent.mjs
```
