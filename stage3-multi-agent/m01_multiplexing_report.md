# M01 — Agent Multiplexing (2 Phiên Agent Song Song Trên 2 Branch Tách Biệt)

## 1. Chiến lược phân tách để không đụng chung file
| Phiên Agent | Branch Git | Phạm vi file sở hữu độc quyền | Không đụng vào |
| :--- | :--- | :--- | :--- |
| **Session 1 (Docs Agent)** | `agent/m01-sql-docs` | `stage3-multi-agent/m01_branch_docs_artifact.md` | Không chạm file test hay code MCP |
| **Session 2 (Test Agent)** | `agent/m01-sql-tests` | `stage3-multi-agent/m01_branch_tests_artifact.mjs` | Không chạm file docs |

→ **0 file trùng lặp** giữa 2 phiên → khi gộp vào `main` không phát sinh merge conflict.

## 2. Links Branch & Kết quả sau khi gộp
- Branch phiên 1 (Docs): `https://github.com/Thinhtran42/safe-text-to-sql/tree/agent/m01-sql-docs`
- Branch phiên 2 (Tests): `https://github.com/Thinhtran42/safe-text-to-sql/tree/agent/m01-sql-tests`
- Kết quả sau khi gộp vào `main`:
  - Merge sạch không conflict (`0` file bị sửa đồng thời bởi 2 phiên).
  - Chạy bộ test chung sau gộp (`node stage3-multi-agent/m01_branch_tests_artifact.mjs` + `node stage2-tool-mcp/tests/run_mcp_tests.mjs`): **PASS 100%**.
