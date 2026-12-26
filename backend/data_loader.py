"""
DocRuleMatrix - Data Loader and Aggregator Service
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

This service loads one invoice dataset, executes the deterministic
validation rules, and prepares structured payloads for the D3/SVG visual idioms:
1. Rule matrix
2. Sankey data flow
3. Triage support bars
4. Rule co-occurrence and what-if counts
5. Invoice table

All five accept the same filters, so the linked views always describe the same
set of invoices (see _select).
"""

import os
import json
import csv
import threading
from collections import Counter
from typing import List, Dict, Any, Iterable, Optional

from backend.engine import (
    INVOICE_FIELDS,
    RULE_DEFINITIONS,
    RULE_FIELDS,
    COMPUTED,
    ASSISTED,
    ANNOTATION,
    NOT_CHECKABLE,
    as_dict,
    compute_route,
    evaluate_invoice_document
)

RULE_IDS = [rule["id"] for rule in RULE_DEFINITIONS]
BENCHMARK = "benchmark"


def load_datasets(project_root: str) -> Dict[str, "InvoiceDataManager"]:
    """
    Loads data/benchmark first and then every other folder in data/ that contains
    an invoices_all.json. A folder that cannot be read is reported and skipped.
    """
    managers = {BENCHMARK: InvoiceDataManager.get_instance(project_root)}
    folder = os.path.join(project_root, "data")
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if name == BENCHMARK or not os.path.isfile(os.path.join(path, "invoices_all.json")):
            continue
        try:
            managers[name] = InvoiceDataManager(project_root, path)
        except (ValueError, KeyError, TypeError, AttributeError) as error:
            print(f"[DataLoader] Skipped data/{name}: {type(error).__name__}: {error}")
    return managers


class InvoiceDataManager:
    """
    Loads the invoices of one folder, runs the rules, and formats data for the
    interactive views. get_instance() returns the shared benchmark dataset.
    """

    _instance = None

    @classmethod
    def get_instance(cls, project_root: Optional[str] = None):
        if cls._instance is None:
            cls._instance = cls(project_root)
        return cls._instance

    def __init__(self, project_root: Optional[str] = None, data_dir: Optional[str] = None):
        if project_root is None:
            # Determine root directory (one level up from backend/)
            project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
        self.project_root = project_root
        self.data_dir = data_dir or os.path.join(project_root, "data", BENCHMARK)
        self._selections: Dict[tuple, List[Dict[str, Any]]] = {}
        self._selection_lock = threading.Lock()

        # In-memory storage
        self.suppliers: Dict[str, Any] = {}
        self.manifest_rows: Dict[str, Dict[str, Any]] = {}
        self.documents: List[Dict[str, Any]] = []
        self.doc_index: Dict[str, Dict[str, Any]] = {}
        self.evaluations: List[Dict[str, Any]] = []
        self.pdf_texts: Dict[str, Optional[str]] = {}
        self.validation: Dict[str, Any] = {}
        self.dataset: Dict[str, Any] = {}

        # Load datasets and compute evaluations
        self._load_suppliers()
        self._load_manifest()
        self._load_invoices()
        self._load_pdf_texts()
        self._evaluate_all()

    @staticmethod
    def _normalize_split(doc: Dict[str, Any], manifest_row: Dict[str, Any]) -> str:
        """Resolves the invoice split tag.

        Reads manifest_row['set'] first (the authoritative source), falls back to
        doc['split'], then doc['set'], defaulting to 'invoices'. Maps 'fixture'
        to 'fixtures' for consistency across datasets.
        """
        value = manifest_row.get("set") or doc.get("split") or doc.get("set") or "invoices"
        return "fixtures" if value == "fixture" else value

    def _load_suppliers(self):
        """Loads the supplier registry. A dataset without its own uses the one of the benchmark."""
        supp_path = os.path.join(self.data_dir, "suppliers.json")
        if not os.path.exists(supp_path):
            supp_path = os.path.join(self.project_root, "data", BENCHMARK, "suppliers.json")
        if os.path.exists(supp_path):
            with open(supp_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    self.suppliers = {s.get("supplier_id") or s.get("id"): s for s in data}
                elif isinstance(data, dict):
                    self.suppliers = data
        print(f"[DataLoader] Loaded {len(self.suppliers)} suppliers from registry.")

    def _load_manifest(self):
        """Loads manifest.csv containing ground truth metadata."""
        man_path = os.path.join(self.data_dir, "manifest.csv")
        if os.path.exists(man_path):
            with open(man_path, "r", encoding="utf-8-sig") as f:
                reader = csv.DictReader(f)
                for row in reader:
                    self.manifest_rows[row["id"]] = row
        print(f"[DataLoader] Loaded {len(self.manifest_rows)} manifest entries.")

    def _load_invoices(self):
        """Loads all invoices of the dataset."""
        all_path = os.path.join(self.data_dir, "invoices_all.json")
        if os.path.exists(all_path):
            with open(all_path, "r", encoding="utf-8") as f:
                self.documents = json.load(f)
        else:
            raise FileNotFoundError(f"Consolidated invoice dataset not found at {all_path}")

        # Index by document ID
        for doc in self.documents:
            self.doc_index[doc["id"]] = doc
        print(f"[DataLoader] Loaded {len(self.documents)} invoices into memory.")

    def _load_pdf_texts(self):
        """Loads the stored PDF text layers (null for scans), see scripts/build_pdf_text.py."""
        path = os.path.join(self.data_dir, "pdf_text.json")
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                self.pdf_texts = json.load(f)

    @staticmethod
    def _invoice_key(doc: Dict[str, Any]) -> Optional[tuple]:
        number = as_dict(doc.get("invoice")).get("invoice_number")
        supplier = doc.get("supplier_id")
        return (supplier, str(number).strip()) if number and supplier else None

    def _evaluate_all(self):
        """Runs all rules and compares the results with the manifest."""
        groups: Dict[tuple, List[Dict[str, Any]]] = {}
        for doc in self.documents:
            key = self._invoice_key(doc)
            if key:
                groups.setdefault(key, []).append(doc)

        self.evaluations = []
        independent_agreed = 0

        for doc in self.documents:
            doc_id = doc["id"]
            twins = {d["id"]: d.get("duplicate_of")
                     for d in groups.get(self._invoice_key(doc), []) if d["id"] != doc_id}
            pdf = {"pdf_text": self.pdf_texts.get(doc_id), "has_pdf": doc_id in self.pdf_texts}
            res = evaluate_invoice_document(doc, self.suppliers, twins, **pdf)

            manifest_row = self.manifest_rows.get(doc_id, {})
            expected_route = manifest_row.get("expected_route") or doc.get("expected_route")
            expected_failed = set(filter(None, manifest_row.get("expected_failed_rules", "").split("|")))

            def agrees(result):
                if expected_route is None:
                    return None  # the dataset states no expected result
                return result["route"] == expected_route and set(result["failed_rules"]) == expected_failed

            # Second run without any dataset annotation: what the rules find on their own.
            bare_doc = {k: doc.get(k) for k in ("id", "supplier_id", "invoice")}
            bare = evaluate_invoice_document(bare_doc, self.suppliers, dict.fromkeys(twins), **pdf)
            independent_agreed += bool(agrees(bare))

            self.evaluations.append({
                "id": doc_id,
                "split": self._normalize_split(doc, manifest_row),
                "failed_rules": res["failed_rules"],
                "route": res["route"],
                "expected_route": expected_route,
                "expected_failed_rules": sorted(expected_failed),
                "agreed": agrees(res),
                "traces": res["traces"],
                "basis": {t["rule_id"]: t["basis"] for t in res["traces"]},
                "fault_type": (doc.get("fault") or {}).get("type") or manifest_row.get("fault_type") or None,
            })

        total = sum(e["agreed"] is not None for e in self.evaluations)
        agreed = sum(bool(e["agreed"]) for e in self.evaluations)
        self.validation = {
            "total": total,
            "agreed": agreed,
            # 100.0 only if every invoice matches, never through rounding
            "agreement_rate": 100.0 if total and agreed == total else min(99.9, self._pct(agreed, total)),
            "independent_agreed": independent_agreed,
            "independent_rate": self._pct(independent_agreed, total),
            "basis": {
                rule_id: {
                    basis: {
                        "passed": sum(1 for e in self.evaluations
                                      if e["basis"][rule_id] == basis and rule_id not in e["failed_rules"]),
                        "failed": sum(1 for e in self.evaluations
                                      if e["basis"][rule_id] == basis and rule_id in e["failed_rules"]),
                    }
                    for basis in (COMPUTED, ASSISTED, ANNOTATION, NOT_CHECKABLE)
                }
                for rule_id in RULE_IDS
            },
        }
        failures = Counter(r for e in self.evaluations for r in e["failed_rules"])
        info_path = os.path.join(self.data_dir, "dataset.json")
        info = {}
        if os.path.exists(info_path):
            with open(info_path, "r", encoding="utf-8") as f:
                info = json.load(f)
        self.dataset = {
            "name": info.get("name") or os.path.basename(self.data_dir),
            "description": info.get("description") or "",
            "split_sizes": dict(Counter(e["split"] for e in self.evaluations)),
            "max_rule_failures": max(failures.values(), default=0),
        }
        if not total:
            print("[DataLoader] No expected results, so there is nothing to compare.")
            return
        print(f"[DataLoader] {agreed}/{total} invoices match the manifest "
              f"({self.validation['agreement_rate']}%); {independent_agreed} "
              f"({self.validation['independent_rate']}%) without dataset annotations.")

    @staticmethod
    def _pct(part: int, total: int, digits: int = 1) -> float:
        return round(100 * part / total, digits) if total else 0.0

    # ==========================================================================
    # Shared Filter
    # ==========================================================================

    def _select(self, **filters) -> List[Dict[str, Any]]:
        """All views ask for the same selection, so the last few are kept."""
        filters["disabled"] = tuple(sorted(filters.get("disabled") or ()))
        key = tuple(sorted(filters.items()))
        with self._selection_lock:
            if key not in self._selections:
                if len(self._selections) >= 8:
                    self._selections.pop(next(iter(self._selections)))
                self._selections[key] = self._filter(**filters)
            return self._selections[key]

    def _filter(
        self,
        split: Optional[str] = None,
        route: Optional[str] = None,
        rule_id: Optional[str] = None,
        supplier_id: Optional[str] = None,
        fault_type: Optional[str] = None,
        search: Optional[str] = None,
        disabled: Iterable[str] = ()
    ) -> List[Dict[str, Any]]:
        """
        Returns the evaluations that match all filters. Rules in `disabled` are
        ignored: their failures are dropped and the route is computed again.
        rule_id may name several rules ("R_A,R_B"); an invoice must fail all of them.
        """
        def active(value):
            return value if value and value != "all" else None

        split, route, rule_id = active(split), active(route), active(rule_id)
        supplier_id, fault_type = active(supplier_id), active(fault_type)
        required = {r for r in (rule_id or "").split(",") if r}
        term = (search or "").strip().lower()
        disabled = set(disabled)
        selected = []

        for doc, ev in zip(self.documents, self.evaluations):
            if split and ev["split"] != split:
                continue
            if supplier_id and doc.get("supplier_id") != supplier_id:
                continue
            if fault_type and ev["fault_type"] != fault_type:
                continue
            if term:
                inv = as_dict(doc.get("invoice"))
                haystack = (doc["id"], inv.get("invoice_number"),
                            as_dict(inv.get("seller")).get("name"), as_dict(inv.get("buyer")).get("name"))
                if not any(term in str(text or "").lower() for text in haystack):
                    continue
            if disabled:
                failed = [r for r in ev["failed_rules"] if r not in disabled]
                ev = {**ev, "failed_rules": failed, "route": compute_route(failed)}
            if route and ev["route"].lower() != route.lower():
                continue
            if not required <= set(ev["failed_rules"]):
                continue
            selected.append(ev)
        return selected

    @staticmethod
    def _route_counts(evals: List[Dict[str, Any]]) -> Dict[str, int]:
        counts = Counter(e["route"] for e in evals)
        return {"invalid": counts["Invalid"], "review": counts["Human review"], "pass": counts["Pass"]}

    # ==========================================================================
    # Aggregated View Payloads
    # ==========================================================================

    def get_summary(self, **filters) -> Dict[str, Any]:
        """Counts per route for the selection, plus the effect of switched-off rules."""
        evals = self._select(**filters)
        total = len(evals)
        counts = self._route_counts(evals)
        rule_counts = Counter(r for e in evals for r in e["failed_rules"])

        # The before/after comparison ignores the route filter: a rule switched
        # off moves invoices between routes, which a route filter would hide.
        scope = {**filters, "route": None, "rule_id": None}
        after = self._select(**scope)
        before = self._select(**{**scope, "disabled": ()})

        return {
            "total_documents": total,
            "dataset_size": len(self.documents),
            "pass_count": counts["pass"],
            "review_count": counts["review"],
            "invalid_count": counts["invalid"],
            "pass_percentage": self._pct(counts["pass"], total),
            "review_percentage": self._pct(counts["review"], total),
            "invalid_percentage": self._pct(counts["invalid"], total),
            "rule_counts": {rule_id: rule_counts[rule_id] for rule_id in RULE_IDS},
            "impact": {
                "before": self._route_counts(before),
                "after": self._route_counts(after),
                "moved": sum(b["route"] != a["route"] for b, a in zip(before, after)),
                # Passed, although at least one rule had nothing to check
                "unchecked_pass": sum(not e["failed_rules"] and NOT_CHECKABLE in e["basis"].values() for e in after),
            },
            "validation": self.validation,
            "dataset": self.dataset,
            "total_rules": len(RULE_DEFINITIONS),
            "total_suppliers": len(self.suppliers)
        }

    def get_matrix_data(self, **filters) -> Dict[str, Any]:
        """
        Rule matrix: 13 rules by 15 invoice fields.

        A cell exists where the rule reads the field. Its number counts the rule's
        failures that also fail another rule reading the same field.
        """
        evals = self._select(**filters)
        total = len(evals)
        readers = {field["key"]: {r for r in RULE_IDS if field["key"] in RULE_FIELDS[r]}
                   for field in INVOICE_FIELDS}

        rows = []
        for rule in RULE_DEFINITIONS:
            rule_id = rule["id"]
            failing = [e for e in evals if rule_id in e["failed_rules"]]
            unchecked = sum(1 for e in evals if e["basis"][rule_id] == NOT_CHECKABLE)
            rows.append({
                "id": rule_id,
                "index": rule["index"],
                "name": rule["name"],
                "short_name": rule["short_name"],
                "route": rule["route"],
                "category": rule["category"],
                "condition_text": rule["condition_text"],
                "description": rule["description"],
                "failure_count": len(failing),
                "unchecked_count": unchecked,
                "passed_count": total - len(failing) - unchecked,
                "coverage_pct": self._pct(len(failing), total),
                "fields": [{
                    "index": index,
                    "shared_failures": sum(
                        1 for e in failing if any(r != rule_id and r in readers[field["key"]]
                                                  for r in e["failed_rules"]))
                } for index, field in enumerate(INVOICE_FIELDS) if rule_id in readers[field["key"]]],
            })

        return {"columns": INVOICE_FIELDS, "rows": rows, "total_documents": total}

    def get_sankey_data(self, **filters) -> Dict[str, Any]:
        """
        Data flow through the 13 rules. An invoice leaves at the first rule it
        fails; later failures of the same invoice are reported as overlap.
        """
        evals = self._select(**filters)
        remaining = evals
        stages = []

        for index, rule in enumerate(RULE_DEFINITIONS):
            rule_id = rule["id"]
            earlier = set(RULE_IDS[:index])
            failing = [e for e in evals if rule_id in e["failed_rules"]]
            overlaps = [e for e in failing if earlier & set(e["failed_rules"])]
            surviving = [e for e in remaining if rule_id not in e["failed_rules"]]
            stages.append({
                "rule_id": rule_id,
                "rule_name": rule["short_name"],
                "route": rule["route"],
                "incoming_volume": len(remaining),
                "failed_volume": len(remaining) - len(surviving),
                "passed_volume": len(surviving),
                "triage_composition": self._route_counts(remaining),
                "total_rule_failures": len(failing),
                "overlap_count": len(overlaps),
                "overlap_examples": [{"id": e["id"], "failed_rules": e["failed_rules"]} for e in overlaps[:3]],
            })
            remaining = surviving

        return {"total_volume": len(evals), "stages": stages, "final_pass_volume": len(remaining)}

    def get_support_data(self, **filters) -> List[Dict[str, Any]]:
        """
        Triage support per rule: failures by final route, checked passes, and
        invoices the rule could not check. Replaces the paper's fidelity view.
        """
        evals = self._select(**filters)
        total = len(evals)
        rows = []
        for rule in RULE_DEFINITIONS:
            rule_id = rule["id"]
            failing = [e for e in evals if rule_id in e["failed_rules"]]
            counts = self._route_counts(failing)
            basis = Counter(e["basis"][rule_id] for e in failing)
            unchecked = sum(1 for e in evals if e["basis"][rule_id] == NOT_CHECKABLE)
            passed = total - len(failing) - unchecked
            rows.append({
                "rule_id": rule_id,
                "rule_name": rule["name"],
                "target_route": rule["route"],
                "total_evaluated": total,
                "invalid_count": counts["invalid"],
                "review_count": counts["review"],
                "pass_count": passed,
                "unchecked_count": unchecked,
                "fail_count": len(failing),
                "assisted_count": basis[ASSISTED],
                "annotation_count": basis[ANNOTATION],
                "invalid_pct": self._pct(counts["invalid"], total, 2),
                "review_pct": self._pct(counts["review"], total, 2),
                "pass_pct": self._pct(passed, total, 2),
                "unchecked_pct": self._pct(unchecked, total, 2),
            })
        return rows

    def get_cooccurrence_data(self, **filters) -> Dict[str, Any]:
        """
        How often two rules fail on the same invoice, and what each rule adds:
        `sole` counts invoices only this rule catches, `route_changes` counts
        invoices whose route would change if this rule were switched off.
        """
        evals = self._select(**filters)
        pairs: Counter = Counter()
        sole: Counter = Counter()
        route_changes: Counter = Counter()
        for e in evals:
            failed = e["failed_rules"]
            pairs.update((a, b) for a in failed for b in failed)
            if len(failed) == 1:
                sole[failed[0]] += 1
            for rule_id in failed:
                if compute_route([r for r in failed if r != rule_id]) != e["route"]:
                    route_changes[rule_id] += 1

        return {
            "total_documents": len(evals),
            "multi_failure_documents": sum(1 for e in evals if len(e["failed_rules"]) > 1),
            "rules": [{
                "rule_id": rule["id"],
                "short_name": rule["short_name"],
                "route": rule["route"],
                "fail_count": pairs[rule["id"], rule["id"]],
                "sole": sole[rule["id"]],
                "route_changes": route_changes[rule["id"]],
            } for rule in RULE_DEFINITIONS],
            "matrix": [[pairs[a, b] for b in RULE_IDS] for a in RULE_IDS],
        }

    def query_invoices(self, page: int = 1, page_size: int = 25, **filters) -> Dict[str, Any]:
        """Filters and paginates invoices for the table."""
        selected = self._select(**filters)
        total = len(selected)
        total_pages = max(1, (total + page_size - 1) // page_size)
        page = min(max(1, page), total_pages)
        items = []

        for ev in selected[(page - 1) * page_size:page * page_size]:
            doc = self.doc_index[ev["id"]]
            inv = as_dict(doc.get("invoice"))
            supplier = self.suppliers.get(doc.get("supplier_id"), {})
            items.append({
                "id": ev["id"],
                "invoice_number": inv.get("invoice_number"),
                "invoice_date": inv.get("invoice_date"),
                "due_date": inv.get("due_date"),
                "supplier_id": doc.get("supplier_id"),
                "supplier_name": as_dict(inv.get("seller")).get("name") or supplier.get("name"),
                "buyer_name": as_dict(inv.get("buyer")).get("name"),
                "currency": inv.get("currency"),
                "subtotal": inv.get("subtotal"),
                "vat_total": inv.get("vat_total"),
                "total": inv.get("total"),
                "route": ev["route"],
                "expected_route": ev["expected_route"],
                "failed_rules": ev["failed_rules"],
                "annotation_rules": [r for r in ev["failed_rules"] if ev["basis"][r] in (ASSISTED, ANNOTATION)],
                "agreed": ev["agreed"],
                "fault_type": ev["fault_type"],
                "split": ev["split"]
            })

        return {"total": total, "page": page, "page_size": page_size, "total_pages": total_pages, "items": items}

    def get_invoice_detail(self, invoice_id: str) -> Optional[Dict[str, Any]]:
        """
        Returns the invoice, its rule trace and the benchmark ground truth.
        """
        doc = self.doc_index.get(invoice_id)
        if not doc:
            return None

        # Find corresponding evaluation
        ev = next(e for e in self.evaluations if e["id"] == invoice_id)
        manifest_row = self.manifest_rows.get(invoice_id, {})
        split = self._normalize_split(doc, manifest_row)
        pdf_path = os.path.join(self.data_dir, "pdf", split, f"{invoice_id}.pdf")
        has_pdf = os.path.isfile(pdf_path)

        detail = {
            "id": invoice_id,
            "split": split,
            "has_pdf": has_pdf,
            "invoice": doc.get("invoice"),
            "route": ev["route"],
            "failed_rules": ev["failed_rules"],
            "traces": ev["traces"],
            # Known only because the data is synthetic; no rule reads the fault.
            "ground_truth": {
                "expected_route": ev["expected_route"],
                "expected_failed_rules": ev["expected_failed_rules"],
                "matches_manifest": ev["agreed"],
                "fault_type": ev["fault_type"],
                "fault_detail": (doc.get("fault") or {}).get("detail"),
                "duplicate_of": doc.get("duplicate_of"),
                "grounded": doc.get("grounded"),
            },
        }
        return detail
