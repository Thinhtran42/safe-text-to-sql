"""
S03 & S04 Skill Evaluation Script:
1. Tính Trigger Precision, Recall, F1 trên bộ 24 prompt có nhãn (trigger_eval_dataset.json).
2. Tổng hợp so sánh Baseline (chưa có skill) vs With Skill (safe-text-to-sql v1.0.0).

Chạy:
    python stage1-skill/eval_skill.py
"""

import json
from pathlib import Path

BASE_DIR = Path(__file__).parent
TRIGGER_PATH = BASE_DIR / "trigger_eval_dataset.json"


def compute_trigger_metrics(cases: list[dict]) -> dict:
    tp = sum(1 for c in cases if c["should_trigger"] and c["actual_triggered"])
    fp = sum(1 for c in cases if not c["should_trigger"] and c["actual_triggered"])
    fn = sum(1 for c in cases if c["should_trigger"] and not c["actual_triggered"])
    tn = sum(1 for c in cases if not c["should_trigger"] and not c["actual_triggered"])

    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    return {
        "total": len(cases),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": precision,
        "recall": recall,
        "f1": f1,
    }


def main() -> None:
    cases = json.loads(TRIGGER_PATH.read_text(encoding="utf-8"))
    m = compute_trigger_metrics(cases)
    print("=" * 68)
    print(f"Trigger Eval on {m['total']} labeled prompts (12 Positive + 12 Negative)")
    print("-" * 68)
    print(f"TP={m['tp']}  FP={m['fp']}  FN={m['fn']}  TN={m['tn']}")
    print(f"Precision : {m['precision']*100:.1f}%")
    print(f"Recall    : {m['recall']*100:.1f}%")
    print(f"F1 Score  : {m['f1']*100:.1f}%")
    print("=" * 68)

    if m["total"] < 20 or m["precision"] < 0.90 or m["recall"] < 0.90:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
