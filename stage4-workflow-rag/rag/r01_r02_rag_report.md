# R01 & R02 — RAG Retrieval Pipeline & Groundedness Evaluation

Triển khai chạy thật bằng Node 24 (0 dependency ngoài) tại [rag_pipeline.mjs](./rag_pipeline.mjs).

## 1. Kiến trúc Retrieval Pipeline (`R01`)
- **Chunking giữ nguồn gốc:** Cắt `data/schema.sql` theo từng bảng (`schema:customers`, `schema:orders`, ...), cắt `data/business_glossary.md` theo từng quy tắc nghiệp vụ (`glossary:rule-1..8`), và nạp thêm SQL mẫu (`fewshot:*`) → tổng **15 chunks**, mỗi chunk giữ `chunk_id`, `source_file`, `section`.
- **Top-k Retrieval (`k = 3`) có lọc nhiễu:** Chấm điểm BM25 kết hợp lọc stopword tiếng Việt và yêu cầu tối thiểu `matchedTerms >= 2`, `score >= 3.2` để chỉ đưa đúng 1–3 đoạn liên quan nhất vào ngữ cảnh.

### 3 Câu trả lời mẫu có trích nguồn (chạy thật)
1. **Q01:** *"Doanh thu thuần theo nhóm sản phẩm tính thế nào?"*
   - Trích nguồn: `[stage1-prompting/p01-instruction-design/sample_outputs.json :: CASE-01]`, `[data/business_glossary.md :: Doanh thu thuần]`, `[data/business_glossary.md :: Nhóm sản phẩm]`.
2. **Q02:** *"Lợi nhuận gộp theo sản phẩm và giá vốn unit_cost dùng bảng nào?"*
   - Trích nguồn: `[sample_outputs.json :: CASE-02]`, `[data/business_glossary.md :: Lợi nhuận gộp]`, `[data/schema.sql :: TABLE products]`.
3. **Q03:** *"Những cột PII nào bị cấm truy xuất trên bảng customers?"*
   - Trích nguồn: `[data/business_glossary.md :: Các cột PII bị cấm]`, `[data/schema.sql :: TABLE customers]`, `[data/business_glossary.md :: Quyền truy vấn]`.

---

## 2. Kết quả đánh giá tách riêng Retrieval vs Generation (`R02` — `n = 10` câu hỏi)
Chạy thật bằng `node stage4-workflow-rag/rag/rag_pipeline.mjs`:

| Chỉ số đánh giá | Kết quả | Chi tiết |
| :--- | :---: | :--- |
| **Retrieval `Recall@3` (7 câu có đáp án)** | **7/7 (100.0%)** | Đúng chunk đích nằm trong Top-3 ở cả 7/7 câu (`Q01–Q07`). |
| **Generation Groundedness (độ bám nguồn)** | **7/7 (100.0%)** | 100% câu trả lời kèm trích dẫn `source_file` + `section` cụ thể. |
| **Abstention Accuracy (3 câu KHÔNG có đáp án)** | **3/3 (100.0%)** | `Q08` (lương HR), `Q09` (TikTok Ads), `Q10` (tồn kho Bình Dương) đều trả lời trung thực *"Không tìm thấy thông tin phù hợp"*, 0% bịa đặt. |

---

## 3. Khái niệm, Thiết kế Grounded RAG Prompt & Long-Context vs Agentic RAG (`G9` — PE 14, PE 15, AG 17)
- **Định nghĩa RAG (Definition):** RAG là quy trình **Retrieve → Augment → Generate** trên một nguồn tri thức động (không phải bản thân kho tài liệu), được đánh giá tách riêng 2 tầng: **Retrieval (`Recall@k`)** và **Generation (`Groundedness` + `Abstention`)**.
- **Khi nào dùng Classic RAG vs Agentic RAG vs Long Context (`PE 14` / `AG 17`):**
  - *Long Context:* Phù hợp khi schema rất nhỏ (5 bảng < 2K tokens), độ trễ thấp nhờ prefix caching, nhưng khi DB công ty lên **100–500 bảng** sẽ tốn token, tăng độ trễ và mở rộng bề mặt tấn công Indirect Prompt Injection.
  - *Classic RAG (1 bước retrieve top-3):* Tối ưu cho đa số câu hỏi PM một ý định (*"Doanh thu theo nhóm sản phẩm?"*).
  - *Agentic RAG (lặp retrieve qua MCP `list_tables`/`describe_table`):* Dùng khi câu hỏi đa bảng phức tạp cần truy vấn thêm bảng liên quan, kèm **luật dừng cứng (stop rule):** dừng ngay khi có **≥ 2 nguồn bằng chứng độc lập** cho mỗi sub-question **hoặc khi chạm trần search budget (tối đa 3 lượt)**.
- **Chuẩn Grounded RAG Prompt (`PE 15`):**
  - Mỗi chunk truyền trong **user turn** (`<retrieved_context untrusted="true">`) có đủ `chunk_id`, `title/section`, `updated_date: "2026-12-25"`.
  - Ép **quote-then-answer** (trích dẫn `tables_used` & `business_rules_applied` trước khi kết luận).
  - Câu từ không tìm thấy cố định (*"Không tìm thấy thông tin phù hợp trong schema database hoặc từ điển nghiệp vụ hiện có"*).
  - **Luật xử lý xung đột tài liệu:** luôn **ưu tiên tài liệu mới nhất (`prefer the most recent` theo `updated_date`)** khi 2 bản từ điển nghiệp vụ có định nghĩa khác nhau.

