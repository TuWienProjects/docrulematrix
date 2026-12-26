"""
Tests for the rule engine and the API. Standard library only:

    python -m unittest discover tests
"""

import copy
import json
import re
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.app import app, data_manager, data_managers  # noqa: E402
from backend.data_loader import InvoiceDataManager  # noqa: E402
from backend.engine import RULE_DEFINITIONS, RULE_FIELDS, evaluate_invoice_document, ungrounded_fields  # noqa: E402
from backend.playground import build_playground  # noqa: E402
from scripts.generate_mixed_dataset import generate  # noqa: E402

AGGREGATES = ("summary", "matrix", "sankey", "support", "cooccurrence")


def evaluate(doc, **kwargs):
    return evaluate_invoice_document(doc, data_manager.suppliers, **kwargs)


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.doc = copy.deepcopy(data_manager.doc_index["DEV-001"])

    def test_malformed_invoices_fail_schema(self):
        for field, value in (("payment", None), ("lines", None), ("lines", "text"), ("lines", [None]),
                             ("seller", None), ("buyer", []), ("vat_summary", None), ("total", None)):
            with self.subTest(field=field, value=value):
                doc = copy.deepcopy(self.doc)
                doc["invoice"][field] = value
                result = evaluate(doc)
                if field != "vat_summary":
                    self.assertIn("R_SCHEMA", result["failed_rules"])
                    self.assertEqual(result["route"], "Invalid")
                self.assertEqual(len(result["traces"]), 13)
        self.assertEqual(evaluate({"id": "X", "invoice": None})["route"], "Invalid")

    def test_vat_rates_compare_as_numbers(self):
        for rate, ok in (("25.50", True), (25.5, True), ("13.5", True), ("22", False), ("abc", False)):
            with self.subTest(rate=rate):
                self.doc["invoice"]["lines"][0]["vat_rate"] = rate
                self.assertEqual("R_VAT_RATE" not in evaluate(self.doc)["failed_rules"], ok)

    def test_vat_has_no_tolerance(self):
        self.doc["invoice"]["vat_summary"][0]["vat"] = "235.72"
        self.doc["invoice"]["vat_total"] = "235.72"
        self.assertIn("R_VAT_CALC", evaluate(self.doc)["failed_rules"])

    def test_fault_label_is_never_read(self):
        for kind in ("duplicate", "ungrounded_consistent"):
            self.doc["fault"] = {"type": kind}
            self.assertEqual(evaluate(self.doc)["route"], "Pass")

    def test_duplicates(self):
        self.assertIn("R_DUPLICATE", evaluate(self.doc, twins={"Z": None})["failed_rules"])
        by_id = {e["id"]: e for e in data_manager.evaluations}
        for original, copy_id in (("DEV-031", "DEV-015"), ("HOL-021", "HOL-031")):
            self.assertIn("R_DUPLICATE", by_id[copy_id]["failed_rules"])
            self.assertNotIn("R_DUPLICATE", by_id[original]["failed_rules"])
            self.assertEqual(by_id[copy_id]["basis"]["R_DUPLICATE"], "assisted")

    def test_grounding_detects_changed_values(self):
        """Changes one value at a time in every PDF invoice that has a text layer."""
        for doc_id, text in data_manager.pdf_texts.items():
            if not text:
                continue
            inv = data_manager.doc_index[doc_id]["invoice"]
            self.assertEqual(ungrounded_fields(inv, text), [], doc_id)
            for field, value in (("invoice_number", "ZZ-1"), ("due_date", "1999-01-01"),
                                 ("subtotal", "98765.43"), ("total", "98765.43")):
                self.assertEqual(ungrounded_fields({**inv, field: value}, text), [field], doc_id)

    def test_scans_are_not_checkable(self):
        basis = {e["id"]: e["basis"]["R_GROUNDING"] for e in data_manager.evaluations}
        self.assertEqual(basis["DEV-003"], "not_checkable")
        self.assertEqual(basis["DEV-001"], "computed")


class RuleFieldTests(unittest.TestCase):
    def test_rules_react_to_exactly_the_fields_shown_in_the_matrix(self):
        """Removes or changes every field of a clean invoice and records which results change."""
        base = data_manager.doc_index["DEV-001"]
        pdf_text = data_manager.pdf_texts["DEV-001"]

        def results(doc):
            evaluation = evaluate_invoice_document(doc, data_manager.suppliers, pdf_text=pdf_text, has_pdf=True)
            return {trace["rule_id"]: trace for trace in evaluation["traces"]}

        paths = {
            "invoice_number": [("invoice_number", "X-1")],
            "supplier": [("seller.name", "Other")],
            "business_id": [("seller.business_id", "1234567-0")],
            "buyer": [("buyer.name", "Other"), ("currency", "SEK")],
            "iban": [("payment.iban", "FI0000000000000000")],
            "reference": [("payment.reference", "12345")],
            "invoice_date": [("invoice_date", "2020-01-01"), ("payment_terms_days", 99)],
            "due_date": [("due_date", "2020-01-01")],
            "qty_price": [("lines.0.qty", "77"), ("lines.0.unit_price", "77.77")],
            "line_net": [("lines.0.net", "77.77")],
            "vat_rate": [("lines.0.vat_rate", "99")],
            "subtotal": [("subtotal", "77.77")],
            "vat_table": [("vat_summary.0.vat", "77.77"), ("vat_summary.0.rate", "99")],
            "vat_total": [("vat_total", "77.77")],
            "total": [("total", "77.77")],
        }
        before = results(base)
        reacting = {rule_id: set() for rule_id in before}
        for field, changes in paths.items():
            for path, value in changes:
                for new_value in (value, None):
                    doc = copy.deepcopy(base)
                    target = doc["invoice"]
                    *parents, last = path.split(".")
                    for key in parents:
                        target = target[int(key) if key.isdigit() else key]
                    target[last] = new_value
                    for rule_id, trace in results(doc).items():
                        if trace != before[rule_id]:
                            reacting[rule_id].add(field)

        # The supplier number is stored next to the invoice, and duplicates are
        # looked up by supplier and invoice number before the rules run.
        unknown = results({**base, "supplier_id": "S99"})
        self.assertEqual(unknown["R_SUPPLIER_IBAN"]["basis"], "not_checkable")
        reacting["R_SUPPLIER_IBAN"].add("supplier")
        reacting["R_DUPLICATE"].add("supplier")
        self.assertEqual(reacting, {rule_id: set(fields) for rule_id, fields in RULE_FIELDS.items()})

    def test_every_double_failure_shares_one_field(self):
        for evaluation in data_manager.evaluations:
            if len(evaluation["failed_rules"]) > 1:
                shared = set.intersection(*(set(RULE_FIELDS[r]) for r in evaluation["failed_rules"]))
                self.assertEqual(len(shared), 1, evaluation["failed_rules"])


class DatasetTests(unittest.TestCase):
    def test_split_note_in_the_app_is_true(self):
        """The note under the split buttons: PDFs for Dev and Holdout, 100 fixtures per type."""
        fixtures = [e for e in data_manager.evaluations if e["split"] == "fixtures"]
        self.assertEqual(set(Counter(e["fault_type"] for e in fixtures).values()), {100})
        for evaluation in data_manager.evaluations:
            self.assertEqual(evaluation["id"] in data_manager.pdf_texts, evaluation["split"] != "fixtures")


class SeveralDatasetsTests(unittest.TestCase):
    def test_mixed_dataset_matches_without_labels(self):
        validation = data_managers["mixed"].validation
        self.assertEqual(validation["independent_agreed"], validation["total"])
        self.assertEqual(validation["total"], 1000)
        # Hard and audit rules fail together, so the priority of Invalid is tested.
        routes = [e for e in data_managers["mixed"].evaluations
                  if {"R_TOTAL", "R_BID_CHECKSUM"} <= set(e["failed_rules"])]
        self.assertTrue(routes)
        self.assertEqual({e["route"] for e in routes}, {"Invalid"})

    def test_generator_reproduces_the_mixed_dataset(self):
        documents, _ = generate()
        self.assertEqual(documents, data_managers["mixed"].documents)

    def test_own_dataset_needs_only_an_invoice_file(self):
        with tempfile.TemporaryDirectory() as folder:
            docs = [{"id": "A", "supplier_id": "S04", "invoice": data_manager.documents[0]["invoice"]},
                    {"id": "B", "supplier_id": "unknown", "invoice": {}}, {"id": "C"}]
            Path(folder, "invoices_all.json").write_text(json.dumps(docs), encoding="utf-8")
            manager = InvoiceDataManager(str(ROOT), folder)
        self.assertEqual([e["route"] for e in manager.evaluations], ["Pass", "Invalid", "Invalid"])
        self.assertEqual(manager.validation["total"], 0)
        self.assertIsNone(manager.get_invoice_detail("A")["ground_truth"]["matches_manifest"])
        for name in ("get_summary", "get_matrix_data", "get_sankey_data", "get_support_data",
                     "get_cooccurrence_data", "query_invoices"):
            json.dumps(getattr(manager, name)(search="a"))


class PlaygroundTests(unittest.TestCase):
    def test_every_error_is_noticed_and_none_hides_another(self):
        playground = build_playground(str(ROOT))
        errors, results = playground["errors"], playground["results"]
        self.assertEqual(results[0], {"failed": [], "route": "Pass"})
        self.assertEqual(len(results), 2 ** len(errors))
        single = [set(results[1 << bit]["failed"]) for bit in range(len(errors))]
        rules = [rule["id"] for rule in RULE_DEFINITIONS]
        for error, failed in zip(errors, single):
            self.assertTrue(failed, error["label"])
            for index in failed:  # the marked column must belong to the failing rule
                self.assertIn(error["field"], RULE_FIELDS[rules[index]])
        for mask, result in enumerate(results):
            expected = set().union(*(failed for bit, failed in enumerate(single) if mask >> bit & 1))
            self.assertEqual(set(result["failed"]), expected)


class ColourTests(unittest.TestCase):
    """The result colours stay apart with colour blindness (simulation: Machado et al. 2009, severity 1)."""

    SIMULATIONS = {
        "deuteranopia": ((.367322, .860646, -.227968), (.280085, .672501, .047413), (-.011820, .042940, .968881)),
        "protanopia": ((.152286, 1.052583, -.204868), (.114503, .786281, .099216), (-.003882, -.048116, 1.051998)),
        "tritanopia": ((1.255528, -.076749, -.178779), (-.078411, .930809, .147602), (.004733, .691367, .303900)),
    }

    @staticmethod
    def lab(colour, simulation):
        values = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in values]
        seen = [min(1, max(0, sum(a * b for a, b in zip(row, linear)))) for row in simulation]
        to_xyz = ((.4124, .3576, .1805), (.2126, .7152, .0722), (.0193, .1192, .9505))
        xyz = [sum(a * b for a, b in zip(row, seen)) / white for row, white in zip(to_xyz, (.95047, 1, 1.08883))]
        x, y, z = (t ** (1 / 3) if t > .008856 else 7.787 * t + 16 / 116 for t in xyz)
        return 116 * y - 16, 500 * (x - y), 200 * (y - z)

    def test_result_colours_stay_apart(self):
        css = (ROOT / "frontend/css/style.css").read_text(encoding="utf-8")
        colours = {name: re.search(rf"--color-{name}: (#\w{{6}})", css)[1] for name in ("invalid", "review", "pass")}
        for kind, simulation in self.SIMULATIONS.items():
            for a, b in (("invalid", "pass"), ("invalid", "review"), ("review", "pass")):
                pair = zip(self.lab(colours[a], simulation), self.lab(colours[b], simulation))
                self.assertGreater(sum((p - q) ** 2 for p, q in pair) ** .5, 30, f"{a}/{b}, {kind}")


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def get(self, url):
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200, url)
        return response.get_json()

    def test_unknown_dataset_is_reported(self):
        response = self.client.get("/api/summary?dataset=../data")
        self.assertEqual(response.status_code, 404)
        self.assertIn("error", response.get_json())

    def test_bad_parameters_never_fail(self):
        for query in ("page=abc", "page=-1", "page=99999", "page_size=0", "page_size=x", "route=nope",
                      "rule=nope", "disabled=nope,,", "search=%00", "split=nope", "supplier="):
            self.get(f"/api/invoices?{query}")
            for name in AGGREGATES:
                self.get(f"/api/{name}?{query}")

    def test_all_views_describe_the_same_selection(self):
        for query in ("split=dev", "route=Pass", "route=Human+review&supplier=S04", "search=DEV-0",
                      "disabled=R_TOTAL,R_SCHEMA", "disabled=R_TOTAL&route=Pass", "rule=R_TOTAL"):
            with self.subTest(query=query):
                total = self.get(f"/api/invoices?{query}")["total"]
                summary = self.get(f"/api/summary?{query}")
                sankey = self.get(f"/api/sankey?{query}")
                pairs = self.get(f"/api/cooccurrence?{query}")
                self.assertGreater(total, 0)
                self.assertEqual(summary["total_documents"], total)
                self.assertEqual(sankey["total_volume"], total)
                self.assertEqual(sankey["final_pass_volume"], summary["pass_count"])
                self.assertEqual(pairs["total_documents"], total)
                for row in self.get(f"/api/support?{query}"):
                    self.assertEqual(row["pass_count"] + row["fail_count"] + row["unchecked_count"], total)
                for row in self.get(f"/api/matrix?{query}")["rows"]:
                    self.assertEqual(row["failure_count"], summary["rule_counts"][row["id"]])

    def test_manifest_agreement(self):
        result = self.get("/api/summary")["validation"]
        self.assertEqual(result["agreed"], result["total"])
        self.assertLess(result["independent_agreed"], result["total"])


if __name__ == "__main__":
    unittest.main()
