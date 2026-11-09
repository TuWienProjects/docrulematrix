#!/usr/bin/env python
"""
DocRuleMatrix - Comprehensive 13-Rule Deterministic Evaluation
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

Automated validation of all 13 deterministic rules across all 2,050 invoices.
Compares computed rule failures and triage routes with manifest.csv ground truth.
"""

import os
import sys

# Ensure project root is in path
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from backend.data_loader import InvoiceDataManager
from backend.engine import RULE_DEFINITIONS

def main():
    print("=" * 65)
    print("DocRuleMatrix: Comprehensive 13-Rule Deterministic Evaluation")
    print("Institute of Visual Computing & Human-Centered Technology, TU Wien")
    print("=" * 65)

    mgr = InvoiceDataManager.get_instance(ROOT_DIR)
    evals = mgr.evaluations
    total_docs = len(evals)

    rule_mismatches = 0
    route_mismatches = 0

    for ev in evals:
        if not ev["agreed"]:
            rule_mismatches += 1
        if ev["route"] != ev["expected_route"]:
            route_mismatches += 1

    summary = mgr.get_summary()

    print("-" * 65)
    print(f"Total Documents Evaluated: {total_docs:,}")
    print(f"Ground Truth Agreement:   {summary['agreement_rate']}%")
    print(f"Rule Mismatches:          {rule_mismatches} / {total_docs}")
    print(f"Route Mismatches:         {route_mismatches} / {total_docs}")
    print("-" * 65)
    print(f"Triage Classification Breakdown:")
    print(f"  * Pass (Green):          {summary['pass_count']:,} ({summary['pass_percentage']}%)")
    print(f"  * Human Review (Yellow): {summary['review_count']:,} ({summary['review_percentage']}%)")
    print(f"  * Invalid (Red):         {summary['invalid_count']:,} ({summary['invalid_percentage']}%)")
    print("-" * 65)
    print("Rule Failure Frequency:")
    for rule in RULE_DEFINITIONS:
        r_id = rule["id"]
        count = summary["rule_counts"].get(r_id, 0)
        pct = (count / total_docs * 100) if total_docs else 0
        print(f"  {r_id:<16} : {count:>4} invoices ({pct:>4.1f}%) | Target: {rule['route']}")
    print("=" * 65)

    if rule_mismatches == 0 and route_mismatches == 0:
        print(">> SUCCESS: ALL 2,050 INVOICES AND 13 RULES VERIFIED WITH 100% AGREEMENT.")
        return 0
    else:
        print(">> ERROR: Discrepancy detected between computed output and manifest ground truth.")
        return 1

if __name__ == "__main__":
    sys.exit(main())
