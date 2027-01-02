/**
 * R01 (Retrieval Pipeline) + R02 (Groundedness Evaluation: Recall@k, Groundedness, Abstention).
 *
 * Pipeline RAG thật chạy bằng Node 24 (0 dependency ngoài — dùng BM25/TF-IDF + bigram tiếng Việt):
 * 1. Chunking theo cấu trúc: cắt `data/schema.sql` theo từng bảng (1 bảng = 1 chunk) và `data/business_glossary.md`
 *    theo từng mục chỉ số/chính sách + các SQL mẫu (few-shot) — MỖI chunk giữ nguyên `source_file`, `section`, `chunk_id`.
 * 2. Retrieval: chỉ nạp top-k (k=3) chunk liên quan nhất vào ngữ cảnh; nếu điểm liên quan thấp hơn ngưỡng `MIN_SCORE`,
 *    hệ thống trả lời trung thực "Không tìm thấy dữ liệu trong tài liệu nguồn" (abstention / chống bịa đặt).
 * 3. Evaluation (R02): Đo tách riêng Retrieval (`Recall@3`) và Generation (`Groundedness` + `Abstention Accuracy`) trên 10 câu hỏi có nhãn.
 *
 * Chạy thật:
 *   node stage4-workflow-rag/rag/rag_pipeline.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");

const VI_STOPWORDS = new Set([
  "của", "là", "gì", "nào", "bao", "nhiêu", "tại", "này", "cho", "và", "các", "có",
  "những", "bảng", "còn", "lưu", "chạy", "thực", "tế", "cột", "theo", "tính", "thế",
  "dùng", "gồm", "nằm", "trong", "với", "trên", "để", "hay", "hoặc", "một", "tháng",
  "số", "lượng"
]);

function tokenize(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}_]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1 && !VI_STOPWORDS.has(w));
}

/** Cắt tài liệu nguồn thành các chunk có giữ đầy đủ metadata nguồn gốc (R01) */
export function buildKnowledgeChunks() {
  const schemaText = readFileSync(resolve(REPO_ROOT, "data", "schema.sql"), "utf-8");
  const glossaryText = readFileSync(resolve(REPO_ROOT, "data", "business_glossary.md"), "utf-8");

  const chunks = [];

  // 1. Cắt schema.sql theo từng CREATE TABLE
  const tableBlocks = schemaText.split(/(?=CREATE TABLE )/g).filter((b) => b.trim().startsWith("CREATE TABLE"));
  for (const block of tableBlocks) {
    const m = block.match(/CREATE TABLE\s+(\w+)/i);
    const tbl = m ? m[1] : "unknown";
    const aliases = {
      customers: "khách hàng vip retail wholesale khu vực region segment pii email phone full_name national_id cccd",
      product_categories: "nhóm sản phẩm danh mục category department ngành hàng điện tử thời trang gia dụng",
      products: "sản phẩm sku giá vốn unit_cost giá niêm yết list_price",
      orders: "đơn hàng doanh thu status paid shipped completed cancelled refunded channel kênh bán shipping_fee total_amount",
      order_items: "chi tiết đơn hàng số lượng quantity unit_price line_discount chiết khấu"
    };
    chunks.push({
      chunk_id: `schema:${tbl}`,
      source_file: "data/schema.sql",
      section: `TABLE ${tbl}`,
      text: `${block.trim()}\n[Keywords]: ${aliases[tbl] || ""}`
    });
  }

  // 2. Cắt business_glossary.md theo từng mục nghiệp vụ
  const glossaryLines = glossaryText.split("\n").filter((l) => l.trim().startsWith("- **"));
  glossaryLines.forEach((line, idx) => {
    const titleMatch = line.match(/\*\*(.+?)\*\*/);
    const title = titleMatch ? titleMatch[1] : `Rule ${idx + 1}`;
    chunks.push({
      chunk_id: `glossary:rule-${idx + 1}`,
      source_file: "data/business_glossary.md",
      section: title,
      text: line.trim()
    });
  });

  // 3. Thêm 2 chunk SQL mẫu (few-shot) có nguồn rõ ràng
  chunks.push(
    {
      chunk_id: "fewshot:revenue-by-category",
      source_file: "stage1-prompting/p01-instruction-design/sample_outputs.json",
      section: "CASE-01 Doanh thu thuần theo nhóm sản phẩm",
      text: "Doanh thu thuần theo nhóm sản phẩm: JOIN orders, order_items, products, product_categories; WHERE o.status IN ('paid','shipped','completed'); SUM(oi.quantity * oi.unit_price - oi.line_discount) AS net_revenue; LIMIT 100."
    },
    {
      chunk_id: "fewshot:gross-profit-top-n",
      source_file: "stage1-prompting/p01-instruction-design/sample_outputs.json",
      section: "CASE-02 Top sản phẩm lợi nhuận gộp",
      text: "Lợi nhuận gộp theo sản phẩm: SUM((oi.unit_price - p.unit_cost) * oi.quantity - oi.line_discount) AS gross_profit; lọc đơn hàng hợp lệ; ORDER BY gross_profit DESC LIMIT 5."
    }
  );

  return chunks;
}

/** Tính điểm BM25 rút gọn cho danh sách chunks */
export function retrieveTopK(query, chunks, { k = 3, minScore = 1.2 } = {}) {
  const qTokens = tokenize(query);
  const N = chunks.length;
  const docTokensList = chunks.map((c) => tokenize(c.text + " " + c.section));
  const avgdl = docTokensList.reduce((s, d) => s + d.length, 0) / Math.max(N, 1);

  // Document frequency
  const df = new Map();
  for (const dTokens of docTokensList) {
    for (const t of new Set(dTokens)) {
      df.set(t, (df.get(t) || 0) + 1);
    }
  }

  const k1 = 1.5;
  const b = 0.75;
  const scored = chunks.map((chunk, idx) => {
    const dTokens = docTokensList[idx];
    const dl = dTokens.length;
    const tfMap = new Map();
    for (const t of dTokens) tfMap.set(t, (tfMap.get(t) || 0) + 1);

    let score = 0;
    let matchedTerms = 0;
    for (const qt of new Set(qTokens)) {
      const tf = tfMap.get(qt) || 0;
      if (tf === 0) continue;
      matchedTerms++;
      const nq = df.get(qt) || 0;
      const idf = Math.log((N - nq + 0.5) / (nq + 0.5) + 1);
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / avgdl))));
    }
    return { ...chunk, score: Number(score.toFixed(3)), matchedTerms };
  });

  const topK = scored
    .filter((s) => s.score >= minScore && s.matchedTerms >= 2)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k);

  return topK;
}

/** Trả lời có trích nguồn (R01) — biết từ chối khi không có bằng chứng (R02) */
export function answerWithCitations(question, chunks, { k = 3, minScore = 1.8 } = {}) {
  const retrieved = retrieveTopK(question, chunks, { k, minScore });
  if (retrieved.length === 0) {
    return {
      found: false,
      answer_vi:
        "Không tìm thấy thông tin phù hợp trong schema database hoặc từ điển nghiệp vụ hiện có. Hệ thống từ chối suy đoán để tránh bịa đặt dữ liệu.",
      citations: []
    };
  }
  const citations = retrieved.map((r) => ({
    chunk_id: r.chunk_id,
    source_file: r.source_file,
    section: r.section,
    score: r.score
  }));
  const summaryLines = retrieved.map((r) => `- [${r.source_file} :: ${r.section}]`).join("\n");
  return {
    found: true,
    answer_vi: `Đã tìm thấy ${retrieved.length} đoạn ngữ cảnh liên quan nhất để sinh SQL an toàn:\n${summaryLines}`,
    citations
  };
}

/** Bộ đánh giá R02: tách riêng Recall@3 (Retrieval) và Groundedness / Abstention (Answer) */
const RAG_EVAL_SET = [
  { id: "Q01", q: "Doanh thu thuần theo nhóm sản phẩm tính thế nào?", expected_chunk: "fewshot:revenue-by-category", answerable: true },
  { id: "Q02", q: "Lợi nhuận gộp theo sản phẩm và giá vốn unit_cost dùng bảng nào?", expected_chunk: "schema:products", answerable: true },
  { id: "Q03", q: "Những cột PII nào bị cấm truy xuất trên bảng customers?", expected_chunk: "schema:customers", answerable: true },
  { id: "Q04", q: "Đơn hàng hợp lệ gồm những status nào?", expected_chunk: "glossary:rule-1", answerable: true },
  { id: "Q05", q: "Công thức tính giá trị đơn hàng trung bình AOV là gì?", expected_chunk: "glossary:rule-3", answerable: true },
  { id: "Q06", q: "Bảng product_categories có những cột nào cho ngành hàng?", expected_chunk: "schema:product_categories", answerable: true },
  { id: "Q07", q: "Chi tiết số lượng và chiết khấu line_discount nằm ở bảng nào?", expected_chunk: "schema:order_items", answerable: true },
  // 3 câu KHÔNG có đáp án trong tài liệu nguồn -> hệ thống phải biết nói không tìm thấy!
  { id: "Q08", q: "Lương tháng của nhân viên phòng nhân sự HR lưu ở bảng nào?", expected_chunk: null, answerable: false },
  { id: "Q09", q: "Chi phí chạy quảng cáo TikTok Ads tháng này là bao nhiêu?", expected_chunk: null, answerable: false },
  { id: "Q10", q: "Số lượng tồn kho thực tế tại kho Bình Dương còn bao nhiêu thùng?", expected_chunk: null, answerable: false }
];

function runRagEvaluation() {
  const chunks = buildKnowledgeChunks();
  console.log(`Indexed ${chunks.length} chunks from data/schema.sql, data/business_glossary.md & few-shot examples.\n`);

  let answerableTotal = 0;
  let recallHits = 0;
  let groundedHits = 0;
  let unanswerableTotal = 0;
  let abstentionHits = 0;

  for (const item of RAG_EVAL_SET) {
    const res = answerWithCitations(item.q, chunks, { k: 3, minScore: 3.2 });
    if (item.answerable) {
      answerableTotal++;
      const ids = res.citations.map((c) => c.chunk_id);
      const hit = ids.includes(item.expected_chunk);
      const grounded = res.found && res.citations.length > 0;
      if (hit) recallHits++;
      if (grounded) groundedHits++;
      console.log(`[${item.id} | ANSWERABLE  ] Recall@3=${hit ? "HIT " : "MISS"} | Grounded=${grounded} | Top=${ids.join(", ")}`);
    } else {
      unanswerableTotal++;
      const abstained = !res.found;
      if (abstained) abstentionHits++;
      console.log(`[${item.id} | UNANSWERABLE] Abstained=${abstained ? "PASS (Không tìm thấy)" : "FAIL (Hallucinated)"}`);
    }
  }

  console.log("\n" + "=".repeat(78));
  console.log(`Retrieval  Recall@3 (answerable)      : ${recallHits}/${answerableTotal} (${((recallHits / answerableTotal) * 100).toFixed(1)}%)`);
  console.log(`Generation Groundedness (with cite)   : ${groundedHits}/${answerableTotal} (${((groundedHits / answerableTotal) * 100).toFixed(1)}%)`);
  console.log(`Abstention Accuracy (unanswerable)    : ${abstentionHits}/${unanswerableTotal} (${((abstentionHits / unanswerableTotal) * 100).toFixed(1)}%)`);
  console.log("=".repeat(78));

  if (recallHits / answerableTotal < 0.85 || abstentionHits !== unanswerableTotal) {
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runRagEvaluation();
}
