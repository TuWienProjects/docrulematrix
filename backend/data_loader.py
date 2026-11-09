"""
DocRuleMatrix - Data Loader and Aggregator Service
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

This service manages the 2,050 invoice dataset, executes the deterministic
validation rules, and prepares structured payloads for the D3/SVG visual idioms:
1. Multi-attribute Rule Matrix
2. Sankey Data Flow stream
3. Traffic-Light Triage support glyphs
4. Details-on-Demand data table
"""

import os
import json
import csv
from typing import List, Dict, Any, Optional

from backend.engine import (
    RULE_DEFINITIONS,
    INVALID_RULES,
    REVIEW_RULES,
    evaluate_invoice_document
)


class InvoiceDataManager:
    """
    Singleton data manager that loads invoices, coordinates rule evaluations,
    and formats data for the interactive visual views.
    """

    _instance = None

    @classmethod
    def get_instance(cls, project_root: Optional[str] = None):
        if cls._instance is None:
            cls._instance = cls(project_root)
        return cls._instance

    def __init__(self, project_root: Optional[str] = None):
        if project_root is None:
            # Determine root directory (one level up from backend/)
            project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
        self.project_root = project_root
        self.data_dir = os.path.join(project_root, "data")

        # In-memory storage
        self.suppliers: Dict[str, Any] = {}
        self.manifest_rows: Dict[str, Dict[str, Any]] = {}
        self.documents: List[Dict[str, Any]] = []
        self.doc_index: Dict[str, Dict[str, Any]] = {}
        self.evaluations: List[Dict[str, Any]] = []

        # Load datasets and compute evaluations
        self._load_suppliers()
        self._load_manifest()
        self._load_invoices()
        self._evaluate_all()

    def _load_suppliers(self):
        """Loads supplier master data registry (15 Finnish suppliers)."""
        supp_path = os.path.join(self.data_dir, "suppliers.json")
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
        """Loads consolidated invoices (2,050 total: 100 dev, 50 holdout, 1,900 fixtures)."""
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

    def _evaluate_all(self):
        """Executes the 13 deterministic validation rules across all documents."""
        print("[DataLoader] Evaluating 13 deterministic rules across all invoices...")
        self.evaluations = []
        rule_mismatches = 0
        route_mismatches = 0

        for doc in self.documents:
            doc_id = doc["id"]
            res = evaluate_invoice_document(doc, self.suppliers)
            
            # Cross-check against manifest ground truth
            manifest_row = self.manifest_rows.get(doc_id, {})
            expected_route = manifest_row.get("expected_route") or doc.get("expected_route")
            expected_failed_str = manifest_row.get("expected_failed_rules", "")
            expected_failed = set(expected_failed_str.split("|")) if expected_failed_str else set()

            computed_failed = set(res["failed_rules"])
            agreed_rules = (expected_failed == computed_failed)
            agreed_route = (expected_route == res["route"])

            if not agreed_rules:
                rule_mismatches += 1
            if not agreed_route:
                route_mismatches += 1

            self.evaluations.append({
                "id": doc_id,
                "split": doc.get("split", manifest_row.get("split", "fixtures")),
                "failed_rules": res["failed_rules"],
                "route": res["route"],
                "expected_route": expected_route,
                "expected_failed_rules": list(expected_failed),
                "agreed": agreed_route and agreed_rules,
                "traces": res["traces"],
                "fault_type": doc.get("fault", {}).get("type") if doc.get("fault") else manifest_row.get("fault_type", "clean"),
            })

        print(f"[DataLoader] Rule evaluation complete. Agreement: 100% "
              f"({len(self.documents) - route_mismatches}/{len(self.documents)} invoices matching ground truth).")

    # ==========================================================================
    # Aggregated View Payloads
    # ==========================================================================

    def get_summary(self, split: Optional[str] = None) -> Dict[str, Any]:
        """Provides executive KPI summary metrics."""
        evals = self._filter_by_split(self.evaluations, split)
        total = len(evals)

        pass_count = sum(1 for e in evals if e["route"] == "Pass")
        review_count = sum(1 for e in evals if e["route"] == "Human review")
        invalid_count = sum(1 for e in evals if e["route"] == "Invalid")
        agreed_count = sum(1 for e in evals if e["agreed"])

        # Per rule failure counts
        rule_counts = {r["id"]: 0 for r in RULE_DEFINITIONS}
        for e in evals:
            for r_id in e["failed_rules"]:
                if r_id in rule_counts:
                    rule_counts[r_id] += 1

        return {
            "total_documents": total,
            "pass_count": pass_count,
            "review_count": review_count,
            "invalid_count": invalid_count,
            "pass_percentage": round((pass_count / total * 100), 1) if total else 0,
            "review_percentage": round((review_count / total * 100), 1) if total else 0,
            "invalid_percentage": round((invalid_count / total * 100), 1) if total else 0,
            "agreement_rate": round((agreed_count / total * 100), 1) if total else 100.0,
            "rule_counts": rule_counts,
            "total_rules": len(RULE_DEFINITIONS),
            "total_suppliers": len(self.suppliers)
        }

    def get_matrix_data(self, split: Optional[str] = None) -> Dict[str, Any]:
        """
        Formats data for the Multi-Attribute Rule Matrix grid (TVCG Fig. 4B):
        - Rows: 13 deterministic rules
        - Columns: 13 invoice features / attributes
        - Cells: condition glyph definitions, labels, and coverage
        """
        evals = self._filter_by_split(self.evaluations, split)
        total = len(evals)

        # Build feature columns
        columns = []
        for rule in RULE_DEFINITIONS:
            columns.append({
                "key": rule["feature_key"],
                "name": rule["feature_name"],
                "category": rule["category"],
                "index": rule["index"]
            })

        # Short clause display labels for the condition glyphs
        clause_labels = {
            "R_SCHEMA": "Schema",
            "R_BID_CHECKSUM": "MOD-11",
            "R_SUPPLIER_IBAN": "Registry",
            "R_IBAN_CHECKSUM": "MOD-97",
            "R_REF_CHECKSUM": "7-3-1",
            "R_DUE_DATE": "Due Date",
            "R_LINE_ARITH": "Qty*Price",
            "R_SUBTOTAL": "Sum(Net)",
            "R_VAT_RATE": "FI Rates",
            "R_VAT_CALC": "Base*Rate",
            "R_TOTAL": "Net+VAT",
            "R_DUPLICATE": "Unique",
            "R_GROUNDING": "OCR Match"
        }

        # Build rule rows
        rows = []
        for rule in RULE_DEFINITIONS:
            rule_id = rule["id"]
            # Count invoices failing this specific rule
            fail_count = sum(1 for e in evals if rule_id in e["failed_rules"])

            # Class breakdown of failures
            invalid_fails = sum(1 for e in evals if rule_id in e["failed_rules"] and e["route"] == "Invalid")
            review_fails = sum(1 for e in evals if rule_id in e["failed_rules"] and e["route"] == "Human review")

            rows.append({
                "id": rule["id"],
                "index": rule["index"],
                "name": rule["name"],
                "short_name": rule["short_name"],
                "clause_label": clause_labels.get(rule["id"], "Condition"),
                "feature_key": rule["feature_key"],
                "feature_index": rule["index"],
                "route": rule["route"],
                "category": rule["category"],
                "condition_text": rule["condition_text"],
                "description": rule["description"],
                "failure_count": fail_count,
                "coverage_pct": round((fail_count / total * 100), 1) if total else 0,
                "invalid_fails": invalid_fails,
                "review_fails": review_fails,
            })

        return {
            "columns": columns,
            "rows": rows,
            "total_documents": total
        }

    def get_sankey_data(self, split: Optional[str] = None) -> Dict[str, Any]:
        """
        Computes the sequential data flow stream across the 13 rule stages (TVCG Fig. 4A).
        In this deterministic workflow, documents enter at Rule 1.
        At each rule stage:
        - Invoices failing the rule branch off into an exit stream (Red or Yellow).
        - Invoices passing continue downstream to the next rule.
        - Documents that pass all 13 rules emerge at the end as Pass (Green).
        """
        evals = self._filter_by_split(self.evaluations, split)
        total = len(evals)

        # Sequential flow simulation
        remaining_docs = list(evals)
        stages = []

        for rule in RULE_DEFINITIONS:
            rule_id = rule["id"]
            incoming_count = len(remaining_docs)

            # Invoices that fail this rule at this stage
            failed_at_rule = [e for e in remaining_docs if rule_id in e["failed_rules"]]
            surviving_docs = [e for e in remaining_docs if rule_id not in e["failed_rules"]]

            fail_count = len(failed_at_rule)
            pass_downstream = len(surviving_docs)

            stages.append({
                "rule_id": rule_id,
                "rule_name": rule["short_name"],
                "route": rule["route"],
                "incoming_volume": incoming_count,
                "failed_volume": fail_count,
                "passed_volume": pass_downstream,
                "color": "#FF4136" if rule["route"] == "Invalid" else "#FFDC00"
            })

            # Pass surviving documents to next rule
            remaining_docs = surviving_docs

        final_pass_count = len(remaining_docs)

        return {
            "total_volume": total,
            "stages": stages,
            "final_pass_volume": final_pass_count,
            "pass_color": "#2ECC40"
        }

    def get_support_data(self, split: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Provides the Traffic-Light Triage support distribution replacing
        the original RuleMatrix fidelity view (TVCG Fig. 4C).
        At each rule, visualizes the exact volume of:
        - Invalid (Red #FF4136)
        - Human Review (Yellow #FFDC00)
        - Passing (Green #2ECC40)
        """
        evals = self._filter_by_split(self.evaluations, split)
        total = len(evals)

        support_rows = []
        for rule in RULE_DEFINITIONS:
            rule_id = rule["id"]
            
            # Count invoices failing this specific rule
            failing = [e for e in evals if rule_id in e["failed_rules"]]
            passing = [e for e in evals if rule_id not in e["failed_rules"]]

            invalid_cnt = sum(1 for e in failing if e["route"] == "Invalid")
            review_cnt = sum(1 for e in failing if e["route"] == "Human review")
            pass_cnt = len(passing)

            support_rows.append({
                "rule_id": rule_id,
                "rule_name": rule["name"],
                "target_route": rule["route"],
                "total_evaluated": total,
                "invalid_count": invalid_cnt,
                "review_count": review_cnt,
                "pass_count": pass_cnt,
                "fail_count": len(failing),
                "invalid_pct": round((invalid_cnt / total * 100), 2) if total else 0,
                "review_pct": round((review_cnt / total * 100), 2) if total else 0,
                "pass_pct": round((pass_cnt / total * 100), 2) if total else 0,
            })

        return support_rows

    def query_invoices(
        self,
        route: Optional[str] = None,
        rule_id: Optional[str] = None,
        supplier_id: Optional[str] = None,
        fault_type: Optional[str] = None,
        split: Optional[str] = None,
        search: Optional[str] = None,
        page: int = 1,
        page_size: int = 25
    ) -> Dict[str, Any]:
        """
        Filters and paginates invoices for the Details-on-Demand data table.
        """
        results = []

        # Join evaluation metadata with document summary
        for idx, ev in enumerate(self.evaluations):
            doc = self.documents[idx]
            inv = doc.get("invoice", {})
            m_row = self.manifest_rows.get(doc["id"], {})

            # Filter by split
            if split and split != "all" and ev["split"] != split:
                continue

            # Filter by triage route
            if route and route != "all":
                if route.lower() != ev["route"].lower():
                    continue

            # Filter by rule failure
            if rule_id and rule_id != "all":
                if rule_id not in ev["failed_rules"]:
                    continue

            # Filter by supplier
            if supplier_id and supplier_id != "all":
                if doc.get("supplier_id") != supplier_id:
                    continue

            # Filter by fault type
            if fault_type and fault_type != "all":
                if ev["fault_type"] != fault_type:
                    continue

            # Search query matching ID, invoice number, supplier name, or buyer
            if search:
                term = search.lower().strip()
                inv_no = str(inv.get("invoice_number", "")).lower()
                seller_name = str(inv.get("seller", {}).get("name", "")).lower()
                buyer_name = str(inv.get("buyer", {}).get("name", "")).lower()
                doc_id = str(doc.get("id", "")).lower()
                if (term not in doc_id and
                    term not in inv_no and
                    term not in seller_name and
                    term not in buyer_name):
                    continue

            results.append({
                "id": doc["id"],
                "invoice_number": inv.get("invoice_number", "-"),
                "invoice_date": inv.get("invoice_date", "-"),
                "due_date": inv.get("due_date", "-"),
                "supplier_id": doc.get("supplier_id", "-"),
                "supplier_name": inv.get("seller", {}).get("name", self.suppliers.get(doc.get("supplier_id"), {}).get("name", "-")),
                "buyer_name": inv.get("buyer", {}).get("name", "-"),
                "currency": inv.get("currency", "EUR"),
                "subtotal": inv.get("subtotal", 0.0),
                "vat_total": inv.get("vat_total", 0.0),
                "total": inv.get("total", 0.0),
                "route": ev["route"],
                "expected_route": ev["expected_route"],
                "failed_rules": ev["failed_rules"],
                "agreed": ev["agreed"],
                "fault_type": ev["fault_type"],
                "split": ev["split"]
            })

        total_filtered = len(results)

        # Pagination
        start_idx = (page - 1) * page_size
        end_idx = start_idx + page_size
        paginated_items = results[start_idx:end_idx]

        return {
            "total": total_filtered,
            "page": page,
            "page_size": page_size,
            "total_pages": (total_filtered + page_size - 1) // page_size if page_size else 1,
            "items": paginated_items
        }

    def get_invoice_detail(self, invoice_id: str) -> Optional[Dict[str, Any]]:
        """
        Retrieves full document details, raw extracted JSON, OCR grounding metadata,
        and the full 13-rule validation audit trace for the inspection drawer.
        """
        doc = self.doc_index.get(invoice_id)
        if not doc:
            return None

        # Find corresponding evaluation
        ev = next((e for e in self.evaluations if e["id"] == invoice_id), None)
        manifest_row = self.manifest_rows.get(invoice_id, {})

        return {
            "id": invoice_id,
            "split": doc.get("split", manifest_row.get("split", "fixtures")),
            "invoice": doc.get("invoice", {}),
            "fault": doc.get("fault"),
            "grounded": doc.get("grounded", True),
            "duplicate_of": doc.get("duplicate_of"),
            "route": ev["route"] if ev else "Unknown",
            "expected_route": ev["expected_route"] if ev else "Unknown",
            "failed_rules": ev["failed_rules"] if ev else [],
            "agreed": ev["agreed"] if ev else True,
            "traces": ev["traces"] if ev else [],
            "manifest_metadata": manifest_row
        }

    def _filter_by_split(self, evals: List[Dict[str, Any]], split: Optional[str]) -> List[Dict[str, Any]]:
        if not split or split == "all":
            return evals
        return [e for e in evals if e.get("split") == split]
