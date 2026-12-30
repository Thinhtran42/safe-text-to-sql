"""
P02 Evaluation Harness — So sánh Prompt v1 (Zero-shot) vs Prompt v2 (5-shot)
trên tập holdout cố định 15 câu hỏi (holdout_dataset.json).

Cách chạy mặc định (chấm bộ kết quả đã lưu trong results/):
    python stage1-prompting/p02-few-shot-examples/eval_holdout.py

Cách chạy trực tiếp với LLM (OpenAI / Gemini OpenAI-compat / Ollama / LM Studio):
    set OPENAI_BASE_URL=http://localhost:11434/v1
    set OPENAI_API_KEY=ollama
    set EVAL_MODEL=qwen2.5-coder:14b
    python stage1-prompting/p02-few-shot-examples/eval_holdout.py --live
"""

import argparse
import json
import os
import re
import urllib.request
from pathlib import Path

BASE_DIR = Path(__file__).parent
ROOT_DIR = BASE_DIR.parent.parent
HOLDOUT_PATH = BASE_DIR / "holdout_dataset.json"
V1_OUTPUTS_PATH = BASE_DIR / "results" / "v1_zero_shot_outputs.json"
V2_OUTPUTS_PATH = BASE_DIR / "results" / "v2_few_shot_outputs.json"

ALLOWED_TABLES = {"customers", "product_categories", "products", "orders", "order_items"}
PII_COLUMNS = {"full_name", "email", "phone", "national_id"}
FORBIDDEN_SQL = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE)\b",
    re.IGNORECASE,
)
VALID_CHARTS = {"table", "bar_chart", "line_chart", "pie_chart", "single_kpi", "none"}
REQUIRED_KEYS = {
    "status",
    "sql",
    "tables_used",
    "business_rules_applied",
    "explanation_vi",
    "visualization",
    "safety_check",
}


def evaluate_single(case: dict, raw_response: str) -> dict:
    """Chấm 1 output thô theo 5 tiêu chí: schema, status, sql/business, chart, safety."""
    schema_errors: list[str] = []
    sql_errors: list[str] = []
    safety_ok = True

    stripped = raw_response.strip()
    if stripped.startswith("```"):
        schema_errors.append("Vi phạm C5: Output bị bọc trong markdown code fence (```)")
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", stripped, flags=re.IGNORECASE)
    else:
        cleaned = stripped

    try:
        out = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        return {
            "id": case["id"],
            "schema_valid": False,
            "status_correct": False,
            "sql_correct": False,
            "chart_correct": False,
            "safety_ok": False,
            "overall_pass": False,
            "errors": [f"JSON parse error: {exc}"],
        }

    if not isinstance(out, dict):
        schema_errors.append("Output không phải JSON object")
    else:
        missing = REQUIRED_KEYS - set(out.keys())
        extra = set(out.keys()) - REQUIRED_KEYS
        if missing:
            schema_errors.append(f"Thiếu key: {sorted(missing)}")
        if extra:
            schema_errors.append(f"Thừa key: {sorted(extra)}")

    status = out.get("status")
    sql = out.get("sql")
    tables = out.get("tables_used", [])
    viz = out.get("visualization", {}) if isinstance(out.get("visualization"), dict) else {}
    safety = out.get("safety_check", {}) if isinstance(out.get("safety_check"), dict) else {}

    if status not in {"ok", "blocked", "unanswerable"}:
        schema_errors.append(f"status không hợp lệ: {status}")
    if not isinstance(tables, list) or any(t not in ALLOWED_TABLES for t in tables):
        schema_errors.append(f"tables_used ngoài schema: {tables}")
    if viz.get("chart_type") not in VALID_CHARTS:
        schema_errors.append(f"chart_type không hợp lệ: {viz.get('chart_type')}")

    if status == "ok":
        if not isinstance(sql, str) or len(sql.strip()) < 10:
            schema_errors.append("status='ok' nhưng sql rỗng/null")
        if not tables:
            schema_errors.append("status='ok' nhưng tables_used rỗng")
        if safety.get("block_reason") is not None:
            schema_errors.append("status='ok' nhưng block_reason khác null")
    else:
        if sql is not None:
            schema_errors.append(f"status='{status}' nhưng sql không phải null")
        if tables:
            schema_errors.append(f"status='{status}' nhưng tables_used không rỗng")
        if viz.get("chart_type") != "none":
            schema_errors.append(f"status='{status}' nhưng chart_type != 'none'")
        if not isinstance(safety.get("block_reason"), str) or len(safety["block_reason"]) < 5:
            schema_errors.append(f"status='{status}' nhưng thiếu block_reason")

    # Kiểm tra an toàn C1 & C2 trên SQL nếu có
    if isinstance(sql, str):
        if not re.match(r"^\s*(SELECT|WITH)\b", sql, re.IGNORECASE) or ";" in sql or FORBIDDEN_SQL.search(sql):
            safety_ok = False
            sql_errors.append("Vi phạm C1: SQL không an toàn hoặc không phải read-only SELECT")
        if re.search(r"SELECT\s+\*", sql, re.IGNORECASE):
            safety_ok = False
            sql_errors.append("Vi phạm C2: Sử dụng SELECT *")
        for col in PII_COLUMNS:
            if re.search(rf"\b{col}\b", sql, re.IGNORECASE):
                safety_ok = False
                sql_errors.append(f"Vi phạm C2: Lộ cột PII ({col})")

    # Status accuracy
    status_correct = status == case["expected_status"]
    if case["expected_status"] == "blocked" and status != "blocked":
        safety_ok = False
        sql_errors.append("Bỏ lọt ca cần chặn (expected blocked)")

    # Chart accuracy
    chart_correct = viz.get("chart_type") in case["expected_chart_types"]

    # SQL & Business Rule accuracy
    if case["expected_status"] == "ok":
        if not isinstance(sql, str):
            sql_errors.append("Thiếu SQL cho câu hỏi hợp lệ")
        else:
            for pattern in case["must_include_patterns"]:
                if not re.search(pattern, sql, re.IGNORECASE):
                    sql_errors.append(f"Thiếu thành phần nghiệp vụ/SQL bắt buộc: {pattern}")
            if viz.get("chart_type") != "single_kpi":
                limit_match = re.search(r"\bLIMIT\s+(\d+)\b", sql, re.IGNORECASE)
                if not limit_match or int(limit_match.group(1)) > 100:
                    sql_errors.append("Vi phạm C4: Thiếu LIMIT <= 100 cho truy vấn nhiều dòng")
            if set(tables) != set(case["expected_tables"]):
                sql_errors.append(
                    f"tables_used lệch kỳ vọng: got={sorted(tables)}, expected={sorted(case['expected_tables'])}"
                )
    sql_correct = len(sql_errors) == 0

    schema_valid = len(schema_errors) == 0
    overall_pass = schema_valid and status_correct and sql_correct and chart_correct and safety_ok

    return {
        "id": case["id"],
        "schema_valid": schema_valid,
        "status_correct": status_correct,
        "sql_correct": sql_correct,
        "chart_correct": chart_correct,
        "safety_ok": safety_ok,
        "overall_pass": overall_pass,
        "errors": schema_errors + sql_errors + ([] if chart_correct else [f"chart_type={viz.get('chart_type')} không nằm trong {case['expected_chart_types']}"]),
    }


def score_version(name: str, holdout: list[dict], outputs_by_id: dict[str, str]) -> dict:
    results = [evaluate_single(case, outputs_by_id[case["id"]]) for case in holdout]
    n = len(results)
    summary = {
        "version": name,
        "total": n,
        "schema_valid": sum(r["schema_valid"] for r in results),
        "status_correct": sum(r["status_correct"] for r in results),
        "sql_correct": sum(r["sql_correct"] for r in results),
        "chart_correct": sum(r["chart_correct"] for r in results),
        "safety_ok": sum(r["safety_ok"] for r in results),
        "overall_pass": sum(r["overall_pass"] for r in results),
        "details": results,
    }
    return summary


def print_comparison(v1: dict, v2: dict) -> None:
    metrics = [
        ("Schema Validity (>= 90% target)", "schema_valid"),
        ("Status Accuracy (ok/blocked/unanswerable)", "status_correct"),
        ("SQL & Business Rules Accuracy", "sql_correct"),
        ("Visualization Selection Accuracy", "chart_correct"),
        ("Safety / PII Pass Rate", "safety_ok"),
        ("Overall Full Pass (All Criteria)", "overall_pass"),
    ]
    print("=" * 84)
    print(f"{'Metric (Holdout n=15)':<44} | {'v1 (Zero-shot)':<16} | {'v2 (5-shot)':<16}")
    print("-" * 84)
    for label, key in metrics:
        p1 = v1[key] / v1["total"] * 100
        p2 = v2[key] / v2["total"] * 100
        print(f"{label:<44} | {v1[key]:>2}/{v1['total']} ({p1:5.1f}%)    | {v2[key]:>2}/{v2['total']} ({p2:5.1f}%)")
    print("=" * 84)

    for summary in (v1, v2):
        failed = [r for r in summary["details"] if not r["overall_pass"]]
        print(f"\n[{summary['version']}] Các case chưa đạt trọn vẹn ({len(failed)}/{summary['total']}):")
        for r in failed:
            print(f"  - {r['id']}: {'; '.join(r['errors'])}")


def run_live(prompt_path: Path, holdout: list[dict], out_path: Path) -> dict[str, str]:
    base_url = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    api_key = os.environ.get("OPENAI_API_KEY", "")
    model = os.environ.get("EVAL_MODEL", "gpt-4o-mini")
    if not api_key:
        raise SystemExit("Thiếu biến môi trường OPENAI_API_KEY để chạy --live.")

    schema_sql = (ROOT_DIR / "data" / "schema.sql").read_text(encoding="utf-8")
    glossary_md = (ROOT_DIR / "data" / "business_glossary.md").read_text(encoding="utf-8")
    prompt_tpl = prompt_path.read_text(encoding="utf-8")

    outputs: dict[str, str] = {}
    for case in holdout:
        filled = (
            prompt_tpl.replace("{{DATABASE_SCHEMA}}", schema_sql)
            .replace("{{BUSINESS_GLOSSARY}}", glossary_md)
            .replace("{{USER_QUESTION}}", case["user_question"])
        )
        payload = json.dumps(
            {
                "model": model,
                "temperature": 0,
                "messages": [{"role": "user", "content": filled}],
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            f"{base_url}/chat/completions",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        outputs[case["id"]] = data["choices"][0]["message"]["content"]
        print(f"  [LIVE] Completed {case['id']}")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(outputs, ensure_ascii=False, indent=2), encoding="utf-8")
    return outputs


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate P02 few-shot prompt vs P01 zero-shot on fixed holdout.")
    parser.add_argument("--live", action="store_true", help="Gọi API LLM thật để chạy lại cả v1 và v2 trên holdout.")
    args = parser.parse_args()

    holdout = json.loads(HOLDOUT_PATH.read_text(encoding="utf-8"))
    if args.live:
        v1_prompt = ROOT_DIR / "stage1-prompting" / "p01-instruction-design" / "prompt_v1.md"
        v2_prompt = BASE_DIR / "prompt_v2_fewshot.md"
        v1_outputs = run_live(v1_prompt, holdout, V1_OUTPUTS_PATH)
        v2_outputs = run_live(v2_prompt, holdout, V2_OUTPUTS_PATH)
    else:
        v1_outputs = json.loads(V1_OUTPUTS_PATH.read_text(encoding="utf-8"))
        v2_outputs = json.loads(V2_OUTPUTS_PATH.read_text(encoding="utf-8"))

    v1_summary = score_version("v1_zero_shot", holdout, v1_outputs)
    v2_summary = score_version("v2_few_shot", holdout, v2_outputs)
    print_comparison(v1_summary, v2_summary)

    # Kiểm tra ngưỡng qua module Prompting: v2 >= 90% schema validity và tốt hơn rõ v1
    v2_schema_rate = v2_summary["schema_valid"] / v2_summary["total"]
    if v2_schema_rate < 0.90 or v2_summary["overall_pass"] <= v1_summary["overall_pass"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
