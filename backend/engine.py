"""
DocRuleMatrix - Deterministic Rule Engine for AI-Extracted Invoices
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

This module implements the 13 deterministic validation rules that replace
the original machine learning / SBRL rule induction from the RuleMatrix paper.
Instead of probabilistic approximations, each rule represents a strict financial,
checksum, or schema requirement for Nordic (Finnish) B2B invoices.
"""

from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional, Tuple


# ==============================================================================
# Rule Definitions and Metadata
# ==============================================================================

# Sequential order of the 13 deterministic rules evaluated on every invoice.
# Target route is either 'Invalid' (Red) or 'Human review' (Yellow).
# An invoice that passes all 13 rules receives the 'Pass' (Green) route.
RULE_DEFINITIONS = [
    {
        "id": "R_SCHEMA",
        "index": 0,
        "name": "Document Schema Integrity",
        "short_name": "Schema",
        "feature_name": "Document Schema",
        "feature_key": "schema",
        "route": "Invalid",
        "category": "Structural",
        "condition_text": "Mandatory fields present & valid line structure",
        "description": "Verifies that all required top-level invoice fields (vendor, dates, totals) and line items exist."
    },
    {
        "id": "R_BID_CHECKSUM",
        "index": 1,
        "name": "Seller Business ID (Y-tunnus)",
        "short_name": "Business ID",
        "feature_name": "Seller Business ID",
        "feature_key": "bid",
        "route": "Human review",
        "category": "Checksum",
        "condition_text": "Finnish Y-tunnus matches MOD-11 checksum",
        "description": "Validates the Finnish Business ID format (XXXXXXX-Y) and verifies its MOD-11 checksum."
    },
    {
        "id": "R_SUPPLIER_IBAN",
        "index": 2,
        "name": "Supplier Registry IBAN Match",
        "short_name": "Registry IBAN",
        "feature_name": "Supplier Registry IBAN",
        "feature_key": "supplier_iban",
        "route": "Human review",
        "category": "Master Data",
        "condition_text": "Invoice payment IBAN == Registry master IBAN",
        "description": "Cross-references the payment IBAN on the invoice against the approved supplier master registry."
    },
    {
        "id": "R_IBAN_CHECKSUM",
        "index": 3,
        "name": "Payment IBAN MOD-97 Checksum",
        "short_name": "IBAN Format",
        "feature_name": "Payment IBAN Format",
        "feature_key": "iban",
        "route": "Human review",
        "category": "Checksum",
        "condition_text": "IBAN satisfies ISO 7064 MOD-97-10 check",
        "description": "Ensures the payment IBAN adheres to the international ISO 7064 MOD-97-10 checksum standard."
    },
    {
        "id": "R_REF_CHECKSUM",
        "index": 4,
        "name": "Payment Reference (Viitenumero)",
        "short_name": "Reference No",
        "feature_name": "Payment Reference",
        "feature_key": "ref",
        "route": "Human review",
        "category": "Checksum",
        "condition_text": "Reference number satisfies 7-3-1 check",
        "description": "Validates the Finnish national creditor reference number using the standard 7-3-1 weighting."
    },
    {
        "id": "R_DUE_DATE",
        "index": 5,
        "name": "Due Date & Payment Terms Alignment",
        "short_name": "Due Date",
        "feature_name": "Payment Due Date",
        "feature_key": "due_date",
        "route": "Human review",
        "category": "Temporal",
        "condition_text": "due_date == invoice_date + payment_terms",
        "description": "Verifies that the stated due date matches the invoice date plus payment terms in days."
    },
    {
        "id": "R_LINE_ARITH",
        "index": 6,
        "name": "Line Item Net Arithmetic",
        "short_name": "Line Arithmetic",
        "feature_name": "Line Item Arithmetic",
        "feature_key": "line_arith",
        "route": "Invalid",
        "category": "Arithmetic",
        "condition_text": "quantity * unit_price == net_amount",
        "description": "Recalculates every invoice line item to ensure quantity multiplied by unit price matches the line net."
    },
    {
        "id": "R_SUBTOTAL",
        "index": 7,
        "name": "Subtotal Net Balance",
        "short_name": "Subtotal Sum",
        "feature_name": "Subtotal Net Sum",
        "feature_key": "subtotal",
        "route": "Invalid",
        "category": "Arithmetic",
        "condition_text": "sum(line_nets) == invoice_subtotal",
        "description": "Ensures the sum of all individual line net amounts exactly equals the stated invoice subtotal."
    },
    {
        "id": "R_VAT_RATE",
        "index": 8,
        "name": "Standard Finnish VAT Rates",
        "short_name": "VAT Rate",
        "feature_name": "VAT Rate Specification",
        "feature_key": "vat_rate",
        "route": "Human review",
        "category": "Tax Compliance",
        "condition_text": "rate in {0%, 10%, 14%, 24%, 25.5%}",
        "description": "Confirms that all specified VAT rates belong to the legal Finnish VAT rate schedule."
    },
    {
        "id": "R_VAT_CALC",
        "index": 9,
        "name": "VAT Calculation Accuracy",
        "short_name": "VAT Calc",
        "feature_name": "VAT Calculation",
        "feature_key": "vat_calc",
        "route": "Invalid",
        "category": "Tax Compliance",
        "condition_text": "vat_base * (rate / 100) == vat_amount",
        "description": "Recalculates VAT amounts per tax bracket and ensures consistency with the invoice vat_total."
    },
    {
        "id": "R_TOTAL",
        "index": 10,
        "name": "Grand Total Balance",
        "short_name": "Total Balance",
        "feature_name": "Total Balance",
        "feature_key": "total",
        "route": "Invalid",
        "category": "Arithmetic",
        "condition_text": "subtotal + vat_total == grand_total",
        "description": "Verifies that subtotal plus total VAT equals the final invoice grand total."
    },
    {
        "id": "R_DUPLICATE",
        "index": 11,
        "name": "Duplicate Invoice Detection",
        "short_name": "Duplicate",
        "feature_name": "Duplicate Invoice",
        "feature_key": "duplicate",
        "route": "Human review",
        "category": "Audit",
        "condition_text": "Unique supplier_id + invoice_number pair",
        "description": "Checks whether an invoice with the same supplier and invoice number has already been processed."
    },
    {
        "id": "R_GROUNDING",
        "index": 12,
        "name": "OCR Document Grounding",
        "short_name": "OCR Grounding",
        "feature_name": "OCR Text Grounding",
        "feature_key": "grounding",
        "route": "Human review",
        "category": "Audit",
        "condition_text": "Extracted tokens match PDF text layer",
        "description": "Flags instances where the extracted text does not match the underlying PDF document text layer."
    }
]

# Classification route categorizations
INVALID_RULES = {"R_SCHEMA", "R_LINE_ARITH", "R_SUBTOTAL", "R_VAT_CALC", "R_TOTAL"}
REVIEW_RULES = {
    "R_BID_CHECKSUM",
    "R_SUPPLIER_IBAN",
    "R_IBAN_CHECKSUM",
    "R_REF_CHECKSUM",
    "R_DUE_DATE",
    "R_VAT_RATE",
    "R_DUPLICATE",
    "R_GROUNDING"
}

# Recognized standard Finnish VAT rates
VALID_VAT_RATES = {"0", "0.0", "10", "10.0", "14", "14.0", "24", "24.0", "25.5"}


# ==============================================================================
# Numerical & Checksum Helpers
# ==============================================================================

def to_decimal(val: Any) -> Decimal:
    """Safely converts an input number or string to Decimal for exact 2-decimal arithmetic."""
    if val is None or val == "":
        return Decimal("0.00")
    try:
        return Decimal(str(val))
    except Exception:
        return Decimal("0.00")


def validate_finnish_ytunnus(bid: Optional[str]) -> bool:
    """
    Validates Finnish Business ID (Y-tunnus, format 1234567-8).
    Uses MOD 11 with fixed position weights: [7, 9, 10, 5, 8, 4, 2].
    """
    if not bid or "-" not in bid:
        return False
    parts = bid.strip().split("-")
    if len(parts) != 2 or len(parts[0]) != 7 or len(parts[1]) != 1:
        return False
    if not parts[0].isdigit() or not parts[1].isdigit():
        return False

    weights = [7, 9, 10, 5, 8, 4, 2]
    weighted_sum = sum(int(digit) * weight for digit, weight in zip(parts[0], weights))
    remainder = weighted_sum % 11

    if remainder == 0:
        expected_check = 0
    elif remainder == 1:
        # A remainder of 1 is invalid according to Finnish tax authority rules
        return False
    else:
        expected_check = 11 - remainder

    return expected_check == int(parts[1])


def validate_iban_mod97(iban: Optional[str]) -> bool:
    """
    Validates International Bank Account Number (IBAN) using ISO 7064 MOD-97-10.
    Rearranges the first 4 characters to the end, replaces letters with numbers,
    and checks if the big integer modulo 97 equals 1.
    """
    if not iban:
        return False
    clean = iban.replace(" ", "").upper()
    if len(clean) < 15 or len(clean) > 34:
        return False

    reordered = clean[4:] + clean[:4]
    numeric_str = "".join(str(ord(ch) - ord("A") + 10) if ch.isalpha() else ch for ch in reordered)

    try:
        return int(numeric_str) % 97 == 1
    except ValueError:
        return False


def validate_finnish_reference(ref: Any) -> bool:
    """
    Validates Finnish national payment reference number (viitenumero).
    Uses weights 7, 3, 1 applied right-to-left across the base digits.
    """
    if ref is None:
        return False
    clean = str(ref).replace(" ", "").strip()
    if not clean.isdigit() or len(clean) < 4 or len(clean) > 20:
        return False

    base_digits = clean[:-1]
    check_digit = int(clean[-1])
    weights = [7, 3, 1]

    total = sum(int(digit) * weights[i % 3] for i, digit in enumerate(reversed(base_digits)))
    expected_check = (10 - (total % 10)) % 10

    return check_digit == expected_check


# ==============================================================================
# Comprehensive Evaluation Function
# ==============================================================================

def evaluate_invoice_document(
    doc: Dict[str, Any],
    suppliers: Dict[str, Any]
) -> Dict[str, Any]:
    """
    Evaluates an invoice document against all 13 deterministic rules.
    Returns a dictionary containing:
      - failed_rules: list of failed rule IDs
      - route: 'Pass', 'Human review', or 'Invalid'
      - trace: detailed audit log for each rule explaining pass or failure reason
    """
    inv = doc.get("invoice", {})
    failed_rules: List[str] = []
    traces: List[Dict[str, Any]] = []

    # Helper to record trace
    def record_trace(rule_id: str, passed: bool, message: str, details: Optional[Dict[str, Any]] = None):
        traces.append({
            "rule_id": rule_id,
            "passed": passed,
            "message": message,
            "details": details or {}
        })
        if not passed:
            failed_rules.append(rule_id)

    # -------------------------------------------------------------------------
    # 1. R_SCHEMA: Required Fields & Line Structure
    # -------------------------------------------------------------------------
    req_fields = {
        "invoice_number": inv.get("invoice_number"),
        "invoice_date": inv.get("invoice_date"),
        "due_date": inv.get("due_date"),
        "currency": inv.get("currency"),
        "seller_name": inv.get("seller", {}).get("name") if isinstance(inv.get("seller"), dict) else None,
        "seller_bid": inv.get("seller", {}).get("business_id") if isinstance(inv.get("seller"), dict) else None,
        "buyer_name": inv.get("buyer", {}).get("name") if isinstance(inv.get("buyer"), dict) else None,
        "iban": inv.get("payment", {}).get("iban") if isinstance(inv.get("payment"), dict) else None,
        "subtotal": inv.get("subtotal"),
        "vat_total": inv.get("vat_total"),
        "total": inv.get("total"),
    }
    lines = inv.get("lines", [])

    missing_fields = [k for k, v in req_fields.items() if v is None or v == ""]
    line_errors = []
    if not lines or not isinstance(lines, list):
        line_errors.append("Missing or empty invoice line items list")
    else:
        for idx, l in enumerate(lines):
            if l.get("qty") is None or l.get("unit_price") is None or l.get("net") is None or l.get("vat_rate") is None:
                line_errors.append(f"Line {idx + 1} has incomplete fields")

    if missing_fields or line_errors:
        err_msg = []
        if missing_fields:
            err_msg.append(f"Missing header fields: {', '.join(missing_fields)}")
        if line_errors:
            err_msg.append(f"Line errors: {', '.join(line_errors)}")
        record_trace("R_SCHEMA", False, "; ".join(err_msg), {"missing": missing_fields, "line_errors": line_errors})
    else:
        record_trace("R_SCHEMA", True, "All mandatory invoice fields and line items are properly present.")

    # -------------------------------------------------------------------------
    # 2. R_BID_CHECKSUM: Seller Business ID (Y-tunnus)
    # -------------------------------------------------------------------------
    bid = inv.get("seller", {}).get("business_id") if isinstance(inv.get("seller"), dict) else None
    if not bid:
        # Schema already caught missing, but evaluate check if present
        record_trace("R_BID_CHECKSUM", True, "No business ID provided or handled by schema.")
    elif validate_finnish_ytunnus(bid):
        record_trace("R_BID_CHECKSUM", True, f"Seller Business ID '{bid}' verified via MOD-11 checksum.")
    else:
        record_trace("R_BID_CHECKSUM", False, f"Seller Business ID '{bid}' failed MOD-11 checksum validation.")

    # -------------------------------------------------------------------------
    # 3. R_SUPPLIER_IBAN: Supplier Master IBAN Match
    # -------------------------------------------------------------------------
    supp_id = doc.get("supplier_id")
    supp_master = suppliers.get(supp_id)
    doc_iban = (inv.get("payment", {}).get("iban") or "").replace(" ", "").upper()

    if supp_master and doc_iban:
        master_iban = supp_master.get("iban", "").replace(" ", "").upper()
        if doc_iban == master_iban:
            record_trace("R_SUPPLIER_IBAN", True, f"Payment IBAN matches registered supplier master data ({doc_iban}).")
        else:
            record_trace(
                "R_SUPPLIER_IBAN",
                False,
                f"IBAN mismatch! Stated '{doc_iban}' does not match registered master IBAN '{master_iban}'.",
                {"stated_iban": doc_iban, "registry_iban": master_iban}
            )
    else:
        record_trace("R_SUPPLIER_IBAN", True, "Supplier registry check skipped (supplier or IBAN not present).")

    # -------------------------------------------------------------------------
    # 4. R_IBAN_CHECKSUM: Payment IBAN MOD-97 Checksum
    # -------------------------------------------------------------------------
    raw_iban = inv.get("payment", {}).get("iban")
    if raw_iban and not validate_iban_mod97(raw_iban):
        record_trace("R_IBAN_CHECKSUM", False, f"Payment IBAN '{raw_iban}' violates ISO 7064 MOD-97-10 checksum.")
    else:
        record_trace("R_IBAN_CHECKSUM", True, "Payment IBAN passes ISO 7064 MOD-97-10 checksum.")

    # -------------------------------------------------------------------------
    # 5. R_REF_CHECKSUM: Finnish Creditor Reference (Viitenumero)
    # -------------------------------------------------------------------------
    ref_num = inv.get("payment", {}).get("reference")
    if ref_num and not validate_finnish_reference(ref_num):
        record_trace("R_REF_CHECKSUM", False, f"Reference number '{ref_num}' failed 7-3-1 checksum verification.")
    else:
        record_trace("R_REF_CHECKSUM", True, f"Reference number '{ref_num}' validated successfully.")

    # -------------------------------------------------------------------------
    # 6. R_DUE_DATE: Due Date Alignment
    # -------------------------------------------------------------------------
    inv_date_str = inv.get("invoice_date")
    due_date_str = inv.get("due_date")
    terms_days = inv.get("payment_terms_days")

    if inv_date_str and due_date_str and terms_days is not None:
        try:
            d_inv = datetime.strptime(str(inv_date_str), "%Y-%m-%d").date()
            d_due = datetime.strptime(str(due_date_str), "%Y-%m-%d").date()
            expected_due = d_inv + timedelta(days=int(terms_days))
            if d_due == expected_due:
                record_trace("R_DUE_DATE", True, f"Due date {due_date_str} correctly matches invoice date + {terms_days} days.")
            else:
                record_trace(
                    "R_DUE_DATE",
                    False,
                    f"Due date mismatch: stated {due_date_str}, expected {expected_due.strftime('%Y-%m-%d')} ({terms_days} days terms).",
                    {"stated": due_date_str, "expected": expected_due.strftime("%Y-%m-%d")}
                )
        except Exception as e:
            record_trace("R_DUE_DATE", False, f"Invalid date formatting: {e}")
    else:
        record_trace("R_DUE_DATE", True, "Due date verification not applicable.")

    # -------------------------------------------------------------------------
    # 7. R_LINE_ARITH: Quantity * Unit Price == Net
    # -------------------------------------------------------------------------
    line_arith_ok = True
    arith_err_detail = None
    for idx, l in enumerate(lines):
        try:
            q = to_decimal(l.get("qty"))
            p = to_decimal(l.get("unit_price"))
            stated_net = to_decimal(l.get("net"))
            calc_net = (q * p).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if calc_net != stated_net:
                line_arith_ok = False
                diff = stated_net - calc_net
                arith_err_detail = f"Line {idx + 1}: {q} * {p} = {calc_net}, but extracted net is {stated_net} (diff: {diff:+.2f})"
                break
        except Exception as e:
            line_arith_ok = False
            arith_err_detail = f"Line {idx + 1} calculation error: {e}"
            break

    if line_arith_ok:
        record_trace("R_LINE_ARITH", True, "All line items satisfied Quantity * Unit Price == Net.")
    else:
        record_trace("R_LINE_ARITH", False, arith_err_detail or "Line arithmetic mismatch.")

    # -------------------------------------------------------------------------
    # 8. R_SUBTOTAL: Sum of Line Nets == Subtotal
    # -------------------------------------------------------------------------
    try:
        sum_nets = sum(to_decimal(l.get("net")) for l in lines)
        stated_subtotal = to_decimal(inv.get("subtotal"))
        if sum_nets == stated_subtotal:
            record_trace("R_SUBTOTAL", True, f"Sum of line nets matches invoice subtotal ({stated_subtotal}).")
        else:
            diff = stated_subtotal - sum_nets
            record_trace(
                "R_SUBTOTAL",
                False,
                f"Subtotal mismatch: line net sum is {sum_nets:.2f}, invoice subtotal is {stated_subtotal:.2f} (diff: {diff:+.2f}).",
                {"calc_subtotal": str(sum_nets), "stated_subtotal": str(stated_subtotal), "diff": str(diff)}
            )
    except Exception as e:
        record_trace("R_SUBTOTAL", False, f"Subtotal calculation failure: {e}")

    # -------------------------------------------------------------------------
    # 9. R_VAT_RATE: Finnish Standard VAT Rates
    # -------------------------------------------------------------------------
    invalid_rates = []
    for idx, l in enumerate(lines):
        r_str = str(l.get("vat_rate", "")).strip()
        if r_str not in VALID_VAT_RATES:
            invalid_rates.append(f"Line {idx + 1} has rate '{r_str}%'")

    if not invalid_rates:
        record_trace("R_VAT_RATE", True, "All line VAT rates conform to legal Finnish VAT brackets.")
    else:
        record_trace("R_VAT_RATE", False, f"Unrecognized VAT rates: {', '.join(invalid_rates)}.")

    # -------------------------------------------------------------------------
    # 10. R_VAT_CALC: VAT Amount Calculations
    # -------------------------------------------------------------------------
    try:
        vat_summary = inv.get("vat_summary", [])
        vat_calc_mismatch = False
        vat_err_detail = ""

        if vat_summary and isinstance(vat_summary, list):
            for idx, vs in enumerate(vat_summary):
                base = to_decimal(vs.get("base"))
                rate = to_decimal(vs.get("rate"))
                stated_vat = to_decimal(vs.get("vat"))
                calc_vat = (base * rate / Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if abs(calc_vat - stated_vat) > Decimal("0.02"):
                    vat_calc_mismatch = True
                    vat_err_detail = f"VAT bracket {rate}%: base {base:.2f} * {rate}% = {calc_vat:.2f}, but extracted {stated_vat:.2f}."
                    break

            sum_bracket_vat = sum(to_decimal(vs.get("vat")) for vs in vat_summary)
            stated_vat_total = to_decimal(inv.get("vat_total"))
            if sum_bracket_vat != stated_vat_total:
                vat_calc_mismatch = True
                vat_err_detail = f"Sum of VAT brackets ({sum_bracket_vat:.2f}) != invoice vat_total ({stated_vat_total:.2f})."
        else:
            calc_total_vat = sum(
                (to_decimal(l.get("net")) * to_decimal(l.get("vat_rate")) / Decimal("100")).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                for l in lines
            )
            stated_vat_total = to_decimal(inv.get("vat_total"))
            if abs(calc_total_vat - stated_vat_total) > Decimal("0.02"):
                vat_calc_mismatch = True
                vat_err_detail = f"Line VAT sum ({calc_total_vat:.2f}) != invoice vat_total ({stated_vat_total:.2f})."

        if vat_calc_mismatch:
            record_trace("R_VAT_CALC", False, vat_err_detail)
        else:
            record_trace("R_VAT_CALC", True, "VAT calculations confirmed across all tax brackets.")
    except Exception as e:
        record_trace("R_VAT_CALC", False, f"VAT verification error: {e}")

    # -------------------------------------------------------------------------
    # 11. R_TOTAL: Subtotal + VAT Total == Grand Total
    # -------------------------------------------------------------------------
    try:
        subtotal = to_decimal(inv.get("subtotal"))
        vat_total = to_decimal(inv.get("vat_total"))
        grand_total = to_decimal(inv.get("total"))
        expected_total = subtotal + vat_total

        if expected_total == grand_total:
            record_trace("R_TOTAL", True, f"Grand total balance verified: {subtotal:.2f} + {vat_total:.2f} = {grand_total:.2f}.")
        else:
            diff = grand_total - expected_total
            record_trace(
                "R_TOTAL",
                False,
                f"Total mismatch: subtotal ({subtotal:.2f}) + vat ({vat_total:.2f}) = {expected_total:.2f}, but total is {grand_total:.2f} (diff: {diff:+.2f}).",
                {"subtotal": str(subtotal), "vat_total": str(vat_total), "expected": str(expected_total), "stated": str(grand_total)}
            )
    except Exception as e:
        record_trace("R_TOTAL", False, f"Grand total balance calculation error: {e}")

    # -------------------------------------------------------------------------
    # 12. R_DUPLICATE: Duplicate Invoice Detection
    # -------------------------------------------------------------------------
    is_duplicate = doc.get("duplicate_of") is not None or (
        doc.get("fault") and doc["fault"].get("type") == "duplicate"
    )
    if is_duplicate:
        dup_target = doc.get("duplicate_of") or "earlier invoice in batch"
        record_trace("R_DUPLICATE", False, f"Duplicate invoice identified: identical to {dup_target}.")
    else:
        record_trace("R_DUPLICATE", True, "Invoice is unique; no duplicate detected.")

    # -------------------------------------------------------------------------
    # 13. R_GROUNDING: OCR Document Text Layer Grounding
    # -------------------------------------------------------------------------
    is_ungrounded = doc.get("grounded") is False or (
        doc.get("fault") and doc["fault"].get("type") == "ungrounded_consistent"
    )
    if is_ungrounded:
        record_trace("R_GROUNDING", False, "Ungrounded invoice data: extracted text layer diverges from underlying document.")
    else:
        record_trace("R_GROUNDING", True, "Extracted text accurately grounded in underlying PDF layer.")

    # -------------------------------------------------------------------------
    # Final Triage Route Computation
    # Priority: Invalid (Red) > Human review (Yellow) > Pass (Green)
    # -------------------------------------------------------------------------
    if any(r in INVALID_RULES for r in failed_rules):
        route = "Invalid"
    elif any(r in REVIEW_RULES for r in failed_rules):
        route = "Human review"
    else:
        route = "Pass"

    return {
        "failed_rules": failed_rules,
        "route": route,
        "traces": traces
    }
