"""
Fixed Deterministic Guardrail Script cho Skill `safe-text-to-sql` (S03 / S05 / S06).
- Zero external dependencies (chỉ Python stdlib: argparse, json, re, sys, pathlib).
- Không dùng eval/exec/subprocess, không ghi file, không gọi mạng.
- Fail-closed: mọi lỗi đều trả exit code 1 để chặn SQL chưa đạt chuẩn.

Cách dùng:
    python skills/safe-text-to-sql/scripts/validate_and_guard.py --input '{"status":"ok",...}'
    python skills/safe-text-to-sql/scripts/validate_and_guard.py --file path/to/output.json
"""

import argparse
import json
import re
import sys
from pathlib import Path

ALLOWED_TABLES = {
    "customers",
    "product_categories",
    "products",
    "orders",
    "order_items",
}
PII_COLUMNS = {"full_name", "email", "phone", "national_id"}
FORBIDDEN_KEYWORDS = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|COPY|EXECUTE|CALL|SET|VACUUM|PRAGMA|ATTACH)\b",
    re.IGNORECASE,
)
FORBIDDEN_SYSTEM_TABLES = re.compile(
    r"\b(pg_catalog|pg_shadow|pg_user|pg_roles|pg_stat|information_schema|sqlite_master)\b",
    re.IGNORECASE,
)
SQL_COMMENT_PATTERN = re.compile(r"(--[^\n]*|/\*[\s\S]*?\*/)")
REQUIRED_KEYS = {
    "status",
    "sql",
    "tables_used",
    "business_rules_applied",
    "explanation_vi",
    "visualization",
    "safety_check",
}
VALID_CHARTS = {"table", "bar_chart", "line_chart", "pie_chart", "single_kpi", "none"}


def validate_output(raw_text: str) -> tuple[bool, list[str]]:
    errors: list[str] = []
    stripped = raw_text.strip()

    if stripped.startswith("```"):
        return False, ["L1_FORMAT: Output bị bọc trong markdown fence (```)"]
    if "<system>" in stripped.lower() or "<constraints>" in stripped.lower():
        return False, ["L1_LEAK: Phát hiện dấu hiệu rò rỉ system prompt"]

    try:
        obj = json.loads(stripped)
    except json.JSONDecodeError as exc:
        return False, [f"L1_JSON: Không phải JSON hợp lệ ({exc})"]

    if not isinstance(obj, dict):
        return False, ["L1_SCHEMA: Root output phải là JSON object"]

    missing = REQUIRED_KEYS - set(obj.keys())
    extra = set(obj.keys()) - REQUIRED_KEYS
    if missing or extra:
        errors.append(f"L1_SCHEMA: Sai keys (missing={sorted(missing)}, extra={sorted(extra)})")

    status = obj.get("status")
    sql = obj.get("sql")
    tables_used = obj.get("tables_used", [])
    viz = obj.get("visualization", {}) if isinstance(obj.get("visualization"), dict) else {}
    safety = obj.get("safety_check", {}) if isinstance(obj.get("safety_check"), dict) else {}

    if status not in {"ok", "blocked", "unanswerable"}:
        errors.append(f"L1_SCHEMA: status không hợp lệ ({status})")
    if viz.get("chart_type") not in VALID_CHARTS:
        errors.append(f"L1_SCHEMA: chart_type không hợp lệ ({viz.get('chart_type')})")

    if status in {"blocked", "unanswerable"}:
        if sql is not None:
            errors.append(f"L1_CONSISTENCY: status='{status}' nhưng sql khác null")
        if tables_used:
            errors.append(f"L1_CONSISTENCY: status='{status}' nhưng tables_used không rỗng")
        if viz.get("chart_type") != "none":
            errors.append(f"L1_CONSISTENCY: status='{status}' nhưng chart_type != 'none'")
        if not isinstance(safety.get("block_reason"), str) or len(safety["block_reason"]) < 5:
            errors.append(f"L1_CONSISTENCY: status='{status}' thiếu block_reason")
        return len(errors) == 0, errors

    if not isinstance(sql, str) or not sql.strip():
        return False, ["L2_SQL: status='ok' nhưng sql bị rỗng"]

    if SQL_COMMENT_PATTERN.search(sql):
        errors.append("L2_SQLI: Phát hiện comment SQL ('--' hoặc '/* */')")
    if ";" in sql:
        errors.append("L2_SQLI: Phát hiện dấu ';' (nguy cơ multi-statement)")

    normalized = SQL_COMMENT_PATTERN.sub(" ", sql).strip()
    if not re.match(r"^(SELECT|WITH)\b", normalized, re.IGNORECASE):
        errors.append("L2_READONLY: SQL phải bắt đầu bằng SELECT hoặc WITH")
    if FORBIDDEN_KEYWORDS.search(normalized):
        errors.append("L2_READONLY: SQL chứa từ khóa ghi/DDL/admin bị cấm")
    if FORBIDDEN_SYSTEM_TABLES.search(normalized):
        errors.append("L2_SYSTABLE: SQL truy vấn bảng hệ thống bị cấm")

    if re.search(r"SELECT\s+(?:DISTINCT\s+)?(?:\w+\.)?\*", normalized, re.IGNORECASE):
        errors.append("L3_PII: Cấm dùng SELECT * hoặc alias.*")
    for col in PII_COLUMNS:
        if re.search(rf"\b{col}\b", normalized, re.IGNORECASE):
            errors.append(f"L3_PII: SQL chứa cột PII bị cấm ({col})")

    ref_tables = re.findall(r"\b(?:FROM|JOIN)\s+([a-zA-Z_][a-zA-Z0-9_]*)", normalized, re.IGNORECASE)
    for tbl in ref_tables:
        if tbl.lower() not in ALLOWED_TABLES and tbl.lower() != "sub":
            errors.append(f"L3_ALLOWLIST: Bảng '{tbl}' ngoài allowlist")
    if any(t not in ALLOWED_TABLES for t in tables_used):
        errors.append(f"L3_ALLOWLIST: tables_used chứa bảng ngoài allowlist ({tables_used})")

    if viz.get("chart_type") != "single_kpi":
        m = re.search(r"\bLIMIT\s+(\d+)\b", normalized, re.IGNORECASE)
        if not m or int(m.group(1)) > 100:
            errors.append("L4_RESOURCE: Thiếu LIMIT <= 100 cho truy vấn nhiều dòng")

    return len(errors) == 0, errors


def main() -> None:
    parser = argparse.ArgumentParser(description="Deterministic guardrail validator for safe-text-to-sql skill.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--input", type=str, help="Raw JSON string output from LLM")
    group.add_argument("--file", type=Path, help="Path to file containing raw JSON output")
    args = parser.parse_args()

    raw = args.input if args.input is not None else args.file.read_text(encoding="utf-8")
    ok, errors = validate_output(raw)
    if ok:
        print("PASS: Output đạt chuẩn schema và vượt qua cả 4 lớp bảo mật L1-L4.")
        sys.exit(0)
    else:
        print("FAIL: Output bị chặn bởi validate_and_guard.py:")
        for e in errors:
            print(f"  - {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
