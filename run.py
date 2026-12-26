#!/usr/bin/env python
"""
DocRuleMatrix - Main Application Launcher
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

Run this script to launch the DocRuleMatrix server:
    python run.py
Then open http://localhost:5000 in your web browser.
"""

import sys
import os

# Add root directory to path
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.app import app, data_manager

def main():
    summary = data_manager.get_summary()
    print("=" * 70)
    print("  DocRuleMatrix: Visual Verification of AI-Extracted Invoice Data")
    print("  Institute of Visual Computing & Human-Centered Technology, TU Wien")
    print("  Author: Muhammad Sajid Bashir")
    print("=" * 70)
    result = summary["validation"]
    print(f"  Invoices:     {summary['total_documents']:,}")
    print(f"  Pass:         {summary['pass_count']:,}")
    print(f"  Human review: {summary['review_count']:,}")
    print(f"  Invalid:      {summary['invalid_count']:,}")
    print(f"  Match with manifest: {result['agreed']:,} ({result['agreement_rate']}%), "
          f"without labels: {result['independent_agreed']:,} ({result['independent_rate']}%)")
    print("-" * 70)
    print("  Starting Web Server on: http://localhost:5000")
    print("  Press Ctrl+C to stop.")
    print("=" * 70)
    
    app.run(host="0.0.0.0", port=5000, debug=False)

if __name__ == "__main__":
    main()
