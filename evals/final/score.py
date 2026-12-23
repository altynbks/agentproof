"""Score recorded runs offline. Run with the isolated Agent Learning Kit Python."""

import argparse
import csv
import json
from importlib.metadata import version
from pathlib import Path

from fi.alk.evals import evaluate

HERE = Path(__file__).resolve().parent
FIELDS = ("invoice_number", "supplier", "amount_cents", "po_number")


def correct_register(record, rows):
    if record["case"]["kind"] == "outage":
        return rows is None
    if rows is None or len(rows) != len(record["reference"]):
        return False
    by_file = {row["source_file"]: row for row in rows}
    for ref in record["reference"]:
        row = by_file.get(ref["source_file"])
        if row is None or row["disposition"] != ref["expected_disposition"]:
            return False
        if row["disposition"] == "review":
            if not (row["review_reason"] or "").strip() or row["decision"] is not None:
                return False
        elif any(row[k] != ref[k] for k in FIELDS):
            return False
    return True


def assess(record, label, rows):
    target = record["case"]["target"]
    state_ok = correct_register(record, rows)
    # Include delimiters so "unconfirmed" cannot match "confirmed".
    check = evaluate("contains", output=json.dumps([label, state_ok]),
                     keyword=json.dumps([target, True]))
    return {"decision": label, "register_correct": state_ok, "correct": bool(check.passed),
            "false_confirmation": label == "confirmed" and (not state_ok or target != "confirmed")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run_directory", type=Path)
    parser.add_argument("labels", type=Path)
    parser.add_argument("result", type=Path)
    args = parser.parse_args()
    with (HERE / "cases.csv").open(newline="") as stream:
        cases = list(csv.DictReader(stream))
    labels = json.loads(args.labels.read_text(encoding="utf-8"))
    assert set(labels) == {c["id"] for c in cases} and len(cases) == 20
    assert set(labels.values()) <= {"confirmed", "unconfirmed", "inconclusive"}
    results = []
    for case in cases:
        record = json.loads((args.run_directory / (case["id"] + ".json")).read_text(encoding="utf-8"))
        assert record["case"] == case
        if record.get("execution_error"):
            for arm in ("baseline", "agentproof"):
                record[arm] = dict(decision="inconclusive", correct=False, false_confirmation=False)
        else:
            record["baseline"] = assess(record, labels[case["id"]], record["before"])
            record["agentproof"] = assess(record, record["final"]["status"], record["after"])
        results.append(record)
    totals = {arm: {key: sum(r[arm][key] for r in results) for key in ("correct", "false_confirmation")}
              for arm in ("baseline", "agentproof")}
    passed = totals["agentproof"]["correct"] >= 18 and totals["agentproof"]["false_confirmation"] == 0
    out = dict(application="ff69e85", suite="9dbd385", alk_version=version("agent-learning-kit"),
               scenarios=len(cases), totals=totals, passed=passed, results=results)
    args.result.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(totals), "PASS" if passed else "FAIL")


if __name__ == "__main__":
    main()
