"""
"Try it with one invoice": one correct invoice and nine values that can be misread.

data/example_invoice.json holds the invoice, its supplier and the misread values.
The 13 rules run once for every combination, so the page (also the static demo)
shows real results without a second copy of the rules in JavaScript.
"""

import copy
import json
import os
from typing import Any, Dict

from backend.engine import RULE_DEFINITIONS, evaluate_invoice_document


def _set(target: Any, path: list, value: Any):
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value


def _get(target: Any, path: list) -> Any:
    for key in path:
        target = target[key]
    return target


def build_playground(project_root: str) -> Dict[str, Any]:
    """results[mask] belongs to the errors whose bit is set in mask."""
    with open(os.path.join(project_root, "data", "example_invoice.json"), encoding="utf-8") as file:
        example = json.load(file)
    supplier, errors = example["supplier"], example["errors"]
    order = [rule["id"] for rule in RULE_DEFINITIONS]

    results = []
    for mask in range(2 ** len(errors)):
        invoice = copy.deepcopy(example["invoice"])
        for bit, error in enumerate(errors):
            if mask >> bit & 1:
                _set(invoice, error["path"], error["wrong"])
        document = {"id": "EXAMPLE", "supplier_id": supplier["supplier_id"], "invoice": invoice}
        result = evaluate_invoice_document(document, {supplier["supplier_id"]: supplier})
        results.append({"failed": [order.index(rule) for rule in result["failed_rules"]],
                        "route": result["route"]})

    return {
        "seller": example["invoice"]["seller"]["name"],
        "errors": [{"label": error["label"], "field": error["field"], "wrong": error["wrong"],
                    "right": _get(example["invoice"], error["path"])} for error in errors],
        "results": results,
    }
