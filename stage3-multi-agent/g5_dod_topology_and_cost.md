# G5 DoD — Multi-Agent Topology, Cost/Quality Tradeoff & MCP vs A2A (`g5-04` – `g5-06`)

## 1. Quality Gain vs Single-Agent Baseline & Extra Token Cost (`g5-04`)
Đo trên tác vụ tổng hợp đa chiều (*"Doanh thu theo nhóm sản phẩm + kiểm tra tuân thủ business glossary + kiểm tra an toàn PII"*):

| Phương án | Accuracy (Business Rules + Safety) | Tổng Token / Request | Độ trễ | Nhận xét |
| :--- | :---: | :---: | :---: | :--- |
| **Single-Agent Baseline** | `85.0%` *(dễ quên trừ `line_discount` khi context dài)* | ~1,150 tokens (`1.0x`) | ~1.8s | Rẻ và nhanh cho câu hỏi 1 bảng đơn giản |
| **Multi-Agent (Supervisor + 2 Workers + Reconciler)** | **`100.0%`** *(bắt được lệch +2.8M VND ở M03)* | ~2,420 tokens (**`2.1x`**) | ~2.4s | Tăng +15% độ chính xác, xứng đáng với chi phí thêm `+1,270 tokens` cho báo cáo lãnh đạo |

## 2. Lựa chọn Topology & Hệ số Token dự kiến (`g5-05` — AG 13)
- **Topology đã chọn:** **Supervisor / Coordinator** (Coordinator giữ `delegation_contract.json`, điều phối `SchemaExplorer` / `SqlAnalyticsWorker` / `SqlSecurityAuditor` và làm Integrator duy nhất).
- **Lý do chọn thay vì các topology khác:**
  - *Single agent:* đủ cho câu hỏi 1 KPI (được `simpleRoute()` giữ lại), nhưng không tách được ngữ cảnh kiểm toán độc lập.
  - *Hierarchical:* thừa tầng cho bài toán chỉ có 2–3 sub-task.
  - *Peer-to-peer handoffs:* khó kiểm soát quyền tập trung và dễ mất dấu lỗi khi 2 worker mâu thuẫn.
- **Expected Token Multiple:** **`1.8x – 2.5x`** so với single-agent (đo thực tế `2.1x`).

## 3. Khi nào dùng MCP vs A2A & Xử lý Inter-Agent Message như Untrusted Input (`g5-06` — AG 14)
- **Dùng MCP (Model Context Protocol):** Khi agent kết nối tới **công cụ & dữ liệu** (Database read-only, schema resource, validator tool) — giao tiếp chuẩn hóa Agent ↔ Tool/Data.
- **Dùng A2A (Agent-to-Agent Protocol):** Khi cần điều phối **nhiều agent độc lập** giữa các phòng ban/hệ thống khác nhau (ví dụ: Finance SQL Agent trao đổi với Marketing Attribution Agent qua Agent Card & Task lifecycle) mà không chia sẻ trực tiếp tool nội bộ.
- **Inter-Agent Untrusted Input Policy:** Mọi thông điệp trả về từ worker khác đều được bọc như dữ liệu không tin cậy (`untrusted="true"`) và **bắt buộc đi qua `preToolUseHook()` + `reconciliation_demo.mjs` kiểm chứng bằng code/SQLite** trước khi tích hợp — không bao giờ tin lời khẳng định của worker khác để bỏ qua chốt chặn PII/read-only.
