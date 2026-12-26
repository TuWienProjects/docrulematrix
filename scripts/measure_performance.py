"""
Measures the server time of one filter change for growing datasets.

    python scripts/measure_performance.py

Larger datasets are made by repeating the benchmark. One filter change needs five
aggregations and one table page. The median of five changes is printed.
"""

import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.data_loader import InvoiceDataManager  # noqa: E402

VIEWS = ("get_summary", "get_matrix_data", "get_sankey_data", "get_support_data",
         "get_cooccurrence_data", "query_invoices")


def main():
    start = time.perf_counter()
    manager = InvoiceDataManager(str(ROOT))
    print(f"Load and check {len(manager.documents):,} invoices: {time.perf_counter() - start:.1f} s")

    documents, evaluations = manager.documents, manager.evaluations
    for factor in (1, 5, 10, 25):
        manager.documents, manager.evaluations = documents * factor, evaluations * factor
        times = []
        for rule in ("R_TOTAL", "R_SCHEMA", "R_VAT_CALC", "R_DUE_DATE", "R_SUBTOTAL"):
            manager._selections.clear()
            start = time.perf_counter()
            for view in VIEWS:
                getattr(manager, view)(disabled=[rule])
            times.append(time.perf_counter() - start)
        print(f"{len(manager.documents):>7,} invoices: {1000 * statistics.median(times):.0f} ms")


if __name__ == "__main__":
    main()
