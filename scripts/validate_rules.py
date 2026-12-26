#!/usr/bin/env python
"""
DocRuleMatrix - Conformance test of the 13 rules against each manifest.csv
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

The manifests were written together with the synthetic data, so this checks that
the code implements the specification. It is not an accuracy estimate for unseen
invoices. The second figure repeats the test without any dataset annotation.
"""

import os
import sys

# Ensure project root is in path
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from backend.data_loader import load_datasets
from backend.engine import RULE_DEFINITIONS

def check(name, mgr):
    evals = mgr.evaluations
    total = len(evals)
    result = mgr.validation
    summary = mgr.get_summary()

    rule_mismatches = [e for e in evals if set(e["failed_rules"]) != set(e["expected_failed_rules"])]
    route_mismatches = [e for e in evals if e["route"] != e["expected_route"]]

    print("=" * 72)
    print(f"DocRuleMatrix: conformance test, dataset {name}")
    print("=" * 72)
    print(f"Invoices:                     {total:,}")
    print(f"Match (rules and route):      {result['agreed']:,} ({result['agreement_rate']}%)")
    print(f"Match without annotations:    {result['independent_agreed']:,} ({result['independent_rate']}%)")
    print(f"Rule / route mismatches:      {len(rule_mismatches)} / {len(route_mismatches)}")
    print("-" * 72)
    for label, key in (("Pass", "pass"), ("Human review", "review"), ("Invalid", "invalid")):
        print(f"{label:<14} {summary[key + '_count']:>6,} ({summary[key + '_percentage']}%)")
    print("-" * 72)
    print(f"{'Rule':<16} {'Fails':>6} {'computed':>9} {'assisted':>9} {'annotated':>10} {'not checkable':>14}")
    for rule in RULE_DEFINITIONS:
        basis = result["basis"][rule["id"]]
        print(f"{rule['id']:<16} {summary['rule_counts'][rule['id']]:>6} "
              f"{basis['computed']['failed']:>9} {basis['assisted']['failed']:>9} "
              f"{basis['annotation']['failed']:>10} {basis['not_checkable']['passed']:>14}")
    print("=" * 72)

    for e in (rule_mismatches + route_mismatches)[:10]:
        print(f"MISMATCH {e['id']}: got {e['failed_rules']} / {e['route']}, "
              f"expected {e['expected_failed_rules']} / {e['expected_route']}")
    if rule_mismatches or route_mismatches:
        return 1
    print("OK: every invoice matches the manifest.")
    return 0


def main():
    return max([check(name, mgr) for name, mgr in load_datasets(ROOT_DIR).items() if mgr.validation["total"]])


if __name__ == "__main__":
    sys.exit(main())
