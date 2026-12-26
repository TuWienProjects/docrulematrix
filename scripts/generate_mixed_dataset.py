"""
Generates data/mixed: 1,000 invoices with zero to four random errors each.

    python scripts/generate_mixed_dataset.py

In the benchmark, one injected fault causes at most two failures, so only four
rule pairs occur. Here the errors are drawn independently and combined freely.
The invoices are copies of fault-free benchmark invoices. No dataset label is
written into them, so every result must come from the invoice itself.

The expected failures follow from the table ERRORS, not from the rule engine.
"""

import copy
import csv
import json
import random
import sys
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.engine import compute_route  # noqa: E402

COUNT = 1000
DUPLICATE_PAIRS = 40
NUMBER_OF_ERRORS = {0: 30, 1: 30, 2: 22, 3: 12, 4: 6}  # weights in percent
SOURCE = ROOT / "data" / "benchmark"
TARGET = ROOT / "data" / "mixed"


def add(value, amount):
    return f"{Decimal(str(value)) + amount:.2f}"


def other_digit(text, rng):
    """Replaces the last digit, which breaks a checksum."""
    return text[:-1] + rng.choice([d for d in "0123456789" if d != text[-1]])


def remove_currency(inv, rng, ibans):
    inv["currency"] = None


def change_business_id(inv, rng, ibans):
    inv["seller"]["business_id"] = other_digit(inv["seller"]["business_id"], rng)


def swap_iban(inv, rng, ibans):
    current = inv["payment"]["iban"].replace(" ", "")
    inv["payment"]["iban"] = rng.choice([i for i in ibans if i.replace(" ", "") != current])


def misread_iban(inv, rng, ibans):
    inv["payment"]["iban"] = other_digit(inv["payment"]["iban"], rng)


def misread_reference(inv, rng, ibans):
    inv["payment"]["reference"] = other_digit(inv["payment"]["reference"], rng)


def shift_terms(inv, rng, ibans):
    inv["payment_terms_days"] += rng.choice([1, 7, 30])


def misread_quantity(inv, rng, ibans):
    line = rng.choice(inv["lines"])
    line["qty"] = str(Decimal(str(line["qty"])) + rng.randint(1, 9))


# The amounts below use different signs and digits, so errors never cancel out.
def misread_line_net(inv, rng, ibans):
    line = rng.choice(inv["lines"])
    line["net"] = add(line["net"], Decimal(-rng.randint(1, 9)))


def misread_subtotal(inv, rng, ibans):
    inv["subtotal"] = add(inv["subtotal"], Decimal(rng.randint(1, 9)))


def misread_vat_total(inv, rng, ibans):
    inv["vat_total"] = add(inv["vat_total"], Decimal(rng.randint(1, 9)) / 10)


def misread_total(inv, rng, ibans):
    inv["total"] = add(inv["total"], Decimal(-rng.randint(1, 9)))


def misread_vat_rate(inv, rng, ibans):
    rng.choice(inv["lines"])["vat_rate"] = "17"


# error: (function, rules that must fail, group). At most one error per group.
ERRORS = {
    "currency_missing": (remove_currency, ["R_SCHEMA"], "currency"),
    "business_id": (change_business_id, ["R_BID_CHECKSUM"], "business_id"),
    "iban_other_supplier": (swap_iban, ["R_SUPPLIER_IBAN"], "iban"),
    "iban_digit": (misread_iban, ["R_SUPPLIER_IBAN", "R_IBAN_CHECKSUM"], "iban"),
    "reference_digit": (misread_reference, ["R_REF_CHECKSUM"], "reference"),
    "payment_terms": (shift_terms, ["R_DUE_DATE"], "terms"),
    "quantity": (misread_quantity, ["R_LINE_ARITH"], "line"),
    "line_net": (misread_line_net, ["R_LINE_ARITH", "R_SUBTOTAL"], "line"),
    "subtotal": (misread_subtotal, ["R_SUBTOTAL", "R_TOTAL"], "subtotal"),
    "vat_total": (misread_vat_total, ["R_VAT_CALC", "R_TOTAL"], "vat_total"),
    "total": (misread_total, ["R_TOTAL"], "total"),
    "vat_rate": (misread_vat_rate, ["R_VAT_RATE"], "vat_rate"),
}


def draw_errors(rng):
    count = rng.choices(list(NUMBER_OF_ERRORS), weights=list(NUMBER_OF_ERRORS.values()))[0]
    chosen, groups = [], set()
    for name in rng.sample(list(ERRORS), len(ERRORS)):
        group = ERRORS[name][2]
        if len(chosen) < count and group not in groups:
            chosen.append(name)
            groups.add(group)
    return chosen


def generate(seed=2026):
    rng = random.Random(seed)
    benchmark = json.loads((SOURCE / "invoices_all.json").read_text(encoding="utf-8"))
    with open(SOURCE / "manifest.csv", encoding="utf-8-sig") as file:
        clean = {row["id"] for row in csv.DictReader(file) if row["fault_type"] in ("none", "clean_control")}
    sources = [doc for doc in benchmark if doc["id"] in clean]
    suppliers = json.loads((SOURCE / "suppliers.json").read_text(encoding="utf-8"))
    suppliers = suppliers if isinstance(suppliers, list) else list(suppliers.values())
    ibans = [supplier["iban"] for supplier in suppliers]

    documents, errors, expected = [], [], []
    for index in range(1, COUNT + 1):
        source = rng.choice(sources)
        invoice = copy.deepcopy(source["invoice"])
        invoice["invoice_number"] = f"MIX-{index:04d}"
        names = draw_errors(rng)
        for name in names:
            ERRORS[name][0](invoice, rng, ibans)
        documents.append({"id": f"MIX-{index:04d}", "supplier_id": source["supplier_id"], "invoice": invoice})
        errors.append(sorted(names))
        expected.append({rule for name in names for rule in ERRORS[name][1]})

    # Two invoices of one supplier get the same number. Nothing says which one is the copy.
    by_supplier = defaultdict(list)
    for index, doc in enumerate(documents):
        by_supplier[doc["supplier_id"]].append(index)
    pairs = [(group[i], group[i + 1]) for _, group in sorted(by_supplier.items())
             for i in range(0, len(group) - 1, 2)]
    for first, second in rng.sample(pairs, DUPLICATE_PAIRS):
        documents[second]["invoice"]["invoice_number"] = documents[first]["invoice"]["invoice_number"]
        for index in (first, second):
            errors[index].append("same_number")
            expected[index].add("R_DUPLICATE")

    manifest = [{
        "id": doc["id"],
        "set": "mixed",
        "fault_type": "+".join(names) or "none",
        "expected_route": compute_route(rules),
        "expected_failed_rules": "|".join(sorted(rules)),
    } for doc, names, rules in zip(documents, errors, expected)]
    return documents, manifest


def main():
    documents, manifest = generate()
    TARGET.mkdir(parents=True, exist_ok=True)
    (TARGET / "invoices_all.json").write_text(
        json.dumps(documents, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (TARGET / "dataset.json").write_text(json.dumps({
        "name": "Mixed errors",
        "description": "Generated invoices with zero to four random errors each. No PDFs and no labels.",
    }, indent=2) + "\n", encoding="utf-8")
    with open(TARGET / "manifest.csv", "w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, manifest[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(manifest)
    print(f"Wrote {len(documents)} invoices to {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
