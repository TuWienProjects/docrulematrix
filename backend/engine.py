"""
DocRuleMatrix - Deterministic Rule Engine for AI-Extracted Invoices
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

This module implements the 13 deterministic validation rules that replace
the original machine learning / SBRL rule induction from the RuleMatrix paper.
Each rule is a fixed financial, checksum or schema requirement for Finnish B2B
invoices. Every result also states what it is based on (see COMPUTED and below).
"""

import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional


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
        "route": "Human review",
        "category": "Tax Compliance",
        "condition_text": "rate in {0%, 10%, 13.5%, 14%, 24%, 25.5%}",
        "description": "Confirms that all specified VAT rates belong to the legal Finnish VAT rate schedule."
    },
    {
        "id": "R_VAT_CALC",
        "index": 9,
        "name": "VAT Calculation Accuracy",
        "short_name": "VAT Calc",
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
        "route": "Human review",
        "category": "Audit",
        "condition_text": "Unique supplier_id + invoice_number pair",
        "description": "Looks for another invoice with the same supplier and invoice number in the loaded dataset."
    },
    {
        "id": "R_GROUNDING",
        "index": 12,
        "name": "PDF Text Grounding",
        "short_name": "PDF Grounding",
        "route": "Human review",
        "category": "Audit",
        "condition_text": "Key values occur in the PDF text layer",
        "description": "Searches the PDF text for the invoice number, IDs, dates, line nets, subtotal and total. Scans and fixtures have no PDF text, so the rule cannot check them."
    }
]

# Columns of the rule matrix: the invoice fields, in the order of a printed invoice.
INVOICE_FIELDS = [
    {"key": "invoice_number", "name": "Invoice number", "group": "Header"},
    {"key": "supplier", "name": "Supplier", "group": "Header"},
    {"key": "business_id", "name": "Business ID", "group": "Header"},
    {"key": "buyer", "name": "Buyer + currency", "group": "Header"},
    {"key": "iban", "name": "IBAN", "group": "Payment"},
    {"key": "reference", "name": "Reference", "group": "Payment"},
    {"key": "invoice_date", "name": "Date + terms", "group": "Payment"},
    {"key": "due_date", "name": "Due date", "group": "Payment"},
    {"key": "qty_price", "name": "Quantity × price", "group": "Lines"},
    {"key": "line_net", "name": "Line net", "group": "Lines"},
    {"key": "vat_rate", "name": "Line VAT rate", "group": "Lines"},
    {"key": "subtotal", "name": "Subtotal", "group": "Totals"},
    {"key": "vat_table", "name": "VAT per rate", "group": "Totals"},
    {"key": "vat_total", "name": "VAT total", "group": "Totals"},
    {"key": "total", "name": "Total", "group": "Totals"},
]

# Fields each rule reads. A test changes every field and checks which rules react.
RULE_FIELDS = {
    "R_SCHEMA": ["invoice_number", "supplier", "business_id", "buyer", "iban", "invoice_date", "due_date",
                 "qty_price", "line_net", "vat_rate", "subtotal", "vat_total", "total"],
    "R_BID_CHECKSUM": ["business_id"],
    "R_SUPPLIER_IBAN": ["supplier", "iban"],
    "R_IBAN_CHECKSUM": ["iban"],
    "R_REF_CHECKSUM": ["reference"],
    "R_DUE_DATE": ["invoice_date", "due_date"],
    "R_LINE_ARITH": ["qty_price", "line_net"],
    "R_SUBTOTAL": ["line_net", "subtotal"],
    "R_VAT_RATE": ["vat_rate"],
    "R_VAT_CALC": ["vat_table", "vat_total"],
    "R_TOTAL": ["subtotal", "vat_total", "total"],
    "R_DUPLICATE": ["invoice_number", "supplier"],
    "R_GROUNDING": ["invoice_number", "business_id", "iban", "reference", "invoice_date", "due_date",
                    "line_net", "subtotal", "total"],
}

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

# Finnish VAT rates accepted by R_VAT_RATE, compared as numbers ("25.50" == "25.5").
# Simplification: the rule does not look at the invoice date. It therefore accepts
# the old general rate (24 %, until Aug 2024) and both reduced rates (14 % until
# Dec 2025, 13.5 % from Jan 2026) at any time. The synthetic data uses 14 % in 2026.
VALID_VAT_RATES = {Decimal(r) for r in ("0", "10", "13.5", "14", "24", "25.5")}

MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")

# How a rule result was obtained. The UI shows this next to every result.
COMPUTED = "computed"            # derived from the invoice, registry, index or PDF text
ASSISTED = "assisted"            # pair found by the index, copy/original taken from the dataset
ANNOTATION = "annotation"        # only the dataset annotation supports this result
NOT_CHECKABLE = "not_checkable"  # the input the rule needs is missing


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
    bid = str(bid or "")
    if "-" not in bid:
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
    clean = str(iban).replace(" ", "").upper()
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

def ungrounded_fields(inv: Dict[str, Any], pdf_text: str) -> List[str]:
    """
    Lists invoice values that do not occur in the PDF text layer.

    Whitespace is ignored. Amounts match with a decimal comma or point, dates in
    ISO, Finnish, slash or "07 Apr 2025" notation. vat_total is left out because invoices with
    several VAT rates print one amount per rate and no sum.
    """
    text = re.sub(r"\s+", "", pdf_text).lower().replace("\u2212", "-")

    def has_text(value):
        return re.sub(r"\s+", "", str(value)).lower() in text

    def has_amount(value):
        # 3129.06 is printed as 3 129,06 or 3,129.06; it must not be part of a longer number.
        whole, cents = f"{abs(to_decimal(value)):.2f}".split(".")
        first = len(whole) % 3 or 3
        groups = [whole[:first]] + [whole[i:i + 3] for i in range(first, len(whole), 3)]
        pattern = r"(?<![\d.,])" + r"[\s.,']?".join(groups) + rf"[.,]{cents}(?!\d)"
        return re.search(pattern, pdf_text) is not None

    def has_date(value):
        try:
            d = datetime.strptime(str(value), "%Y-%m-%d")
        except ValueError:
            return False
        forms = ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%m/%d/%Y")
        written = (f"{d.day}.{d.month}.{d.year}", f"{d:%d}{MONTHS[d.month - 1]}{d.year}")
        return any(w in text for w in written) or any(d.strftime(f) in text for f in forms)

    payment, seller = as_dict(inv.get("payment")), as_dict(inv.get("seller"))
    checks = [
        ("invoice_number", inv.get("invoice_number"), has_text),
        ("seller.business_id", seller.get("business_id"), has_text),
        ("payment.iban", payment.get("iban"), has_text),
        ("payment.reference", payment.get("reference"), has_text),
        ("invoice_date", inv.get("invoice_date"), has_date),
        ("due_date", inv.get("due_date"), has_date),
        ("subtotal", inv.get("subtotal"), has_amount),
        ("total", inv.get("total"), has_amount),
    ]
    for idx, line in enumerate(as_lines(inv.get("lines"))):
        checks.append((f"lines[{idx}].net", line.get("net"), has_amount))
    return [name for name, value, found in checks if value not in (None, "") and not found(value)]


def as_dict(value: Any) -> Dict[str, Any]:
    return value if isinstance(value, dict) else {}


def as_lines(value: Any) -> List[Dict[str, Any]]:
    return [as_dict(line) for line in value] if isinstance(value, list) else []


def compute_route(failed_rules) -> str:
    """Invalid outranks Human review, which outranks Pass."""
    if any(r in INVALID_RULES for r in failed_rules):
        return "Invalid"
    return "Human review" if failed_rules else "Pass"


def evaluate_invoice_document(
    doc: Dict[str, Any],
    suppliers: Dict[str, Any],
    twins: Optional[Dict[str, Optional[str]]] = None,
    pdf_text: Optional[str] = None,
    has_pdf: bool = False
) -> Dict[str, Any]:
    """
    Evaluates an invoice document against all 13 deterministic rules.

    twins maps the ids of other invoices with the same supplier and invoice
    number to their own `duplicate_of` value. pdf_text is the text layer of the
    source PDF, or None if there is no PDF or it is a scan.

    Returns failed_rules, route and one trace per rule. Each trace has a `basis`:
    computed, assisted, annotation or not_checkable.
    """
    twins = twins or {}
    inv = as_dict(doc.get("invoice"))
    seller = as_dict(inv.get("seller"))
    buyer = as_dict(inv.get("buyer"))
    payment = as_dict(inv.get("payment"))
    lines = as_lines(inv.get("lines"))
    failed_rules: List[str] = []
    traces: List[Dict[str, Any]] = []

    # Helper to record trace
    def record_trace(rule_id: str, passed: bool, message: str,
                     details: Optional[Dict[str, Any]] = None, basis: str = COMPUTED):
        traces.append({
            "rule_id": rule_id,
            "passed": passed,
            "basis": basis,
            "message": message,
            "details": details or {}
        })
        if not passed:
            failed_rules.append(rule_id)

    def missing_amounts(*keys):
        return [k for k in keys if inv.get(k) in (None, "")]

    # -------------------------------------------------------------------------
    # 1. R_SCHEMA: Required Fields & Line Structure
    # -------------------------------------------------------------------------
    req_fields = {
        "invoice_number": inv.get("invoice_number"),
        "invoice_date": inv.get("invoice_date"),
        "due_date": inv.get("due_date"),
        "currency": inv.get("currency"),
        "seller_name": seller.get("name"),
        "seller_bid": seller.get("business_id"),
        "buyer_name": buyer.get("name"),
        "iban": payment.get("iban"),
        "subtotal": inv.get("subtotal"),
        "vat_total": inv.get("vat_total"),
        "total": inv.get("total"),
    }

    missing_fields = [k for k, v in req_fields.items() if v is None or v == ""]
    line_errors = []
    if not lines:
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
        record_trace("R_SCHEMA", False, "; ".join(err_msg), {"expected": "All mandatory fields present", "stated": "Missing: " + ", ".join(missing_fields + line_errors)})
    else:
        record_trace("R_SCHEMA", True, "All mandatory invoice fields and line items are properly present.")

    # -------------------------------------------------------------------------
    # 2. R_BID_CHECKSUM: Seller Business ID (Y-tunnus)
    # -------------------------------------------------------------------------
    bid = seller.get("business_id")
    if not bid:
        # Schema already caught missing, but evaluate check if present
        record_trace("R_BID_CHECKSUM", True, "No business ID to check.", basis=NOT_CHECKABLE)
    elif validate_finnish_ytunnus(bid):
        record_trace("R_BID_CHECKSUM", True, f"Seller Business ID '{bid}' verified via MOD-11 checksum.")
    else:
        record_trace("R_BID_CHECKSUM", False, f"Seller Business ID '{bid}' failed MOD-11 checksum validation.")

    # -------------------------------------------------------------------------
    # 3. R_SUPPLIER_IBAN: Supplier Master IBAN Match
    # -------------------------------------------------------------------------
    supp_id = doc.get("supplier_id")
    supp_master = suppliers.get(supp_id)
    doc_iban = str(payment.get("iban") or "").replace(" ", "").upper()

    if supp_master and doc_iban:
        master_iban = supp_master.get("iban", "").replace(" ", "").upper()
        if doc_iban == master_iban:
            record_trace("R_SUPPLIER_IBAN", True, f"Payment IBAN matches registered supplier master data ({doc_iban}).")
        else:
            record_trace(
                "R_SUPPLIER_IBAN",
                False,
                f"The IBAN '{doc_iban}' differs from the supplier list ('{master_iban}').",
                {"stated": doc_iban, "expected": master_iban, "registry_iban": master_iban}
            )
    else:
        record_trace("R_SUPPLIER_IBAN", True, "No IBAN or no registered supplier to compare.", basis=NOT_CHECKABLE)

    # -------------------------------------------------------------------------
    # 4. R_IBAN_CHECKSUM: Payment IBAN MOD-97 Checksum
    # -------------------------------------------------------------------------
    raw_iban = payment.get("iban")
    if not raw_iban:
        record_trace("R_IBAN_CHECKSUM", True, "No IBAN to check.", basis=NOT_CHECKABLE)
    elif not validate_iban_mod97(raw_iban):
        record_trace("R_IBAN_CHECKSUM", False, f"Payment IBAN '{raw_iban}' violates ISO 7064 MOD-97-10 checksum.")
    else:
        record_trace("R_IBAN_CHECKSUM", True, "Payment IBAN passes ISO 7064 MOD-97-10 checksum.")

    # -------------------------------------------------------------------------
    # 5. R_REF_CHECKSUM: Finnish Creditor Reference (Viitenumero)
    # -------------------------------------------------------------------------
    ref_num = payment.get("reference")
    if not ref_num:
        record_trace("R_REF_CHECKSUM", True, "No reference number to check.", basis=NOT_CHECKABLE)
    elif not validate_finnish_reference(ref_num):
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
                    f"The due date is {due_date_str}, but invoice date + {terms_days} days gives {expected_due.strftime('%Y-%m-%d')}.",
                    {"stated": due_date_str, "expected": expected_due.strftime("%Y-%m-%d")}
                )
        except Exception as e:
            record_trace("R_DUE_DATE", False, f"Invalid date formatting: {e}")
    else:
        record_trace("R_DUE_DATE", True, "A date or the payment term is missing.", basis=NOT_CHECKABLE)

    # -------------------------------------------------------------------------
    # 7. R_LINE_ARITH: Quantity * Unit Price == Net
    # -------------------------------------------------------------------------
    line_arith_ok = True
    arith_err_detail = None
    arith_values = {}
    for idx, l in enumerate(lines):
        try:
            q = to_decimal(l.get("qty"))
            p = to_decimal(l.get("unit_price"))
            stated_net = to_decimal(l.get("net"))
            calc_net = (q * p).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if calc_net != stated_net:
                line_arith_ok = False
                diff = stated_net - calc_net
                arith_values = {"expected": str(calc_net), "stated": str(stated_net), "line": idx}
                arith_err_detail = f"Line {idx + 1}: {q} * {p} = {calc_net}, but extracted net is {stated_net} (diff: {diff:+.2f})"
                break
        except Exception as e:
            line_arith_ok = False
            arith_err_detail = f"Line {idx + 1} calculation error: {e}"
            break

    if not lines:
        record_trace("R_LINE_ARITH", True, "No line items to check.", basis=NOT_CHECKABLE)
    elif line_arith_ok:
        record_trace("R_LINE_ARITH", True, "All line items satisfied Quantity * Unit Price == Net.")
    else:
        record_trace("R_LINE_ARITH", False, arith_err_detail or "Line arithmetic mismatch.", arith_values)

    # -------------------------------------------------------------------------
    # 8. R_SUBTOTAL: Sum of Line Nets == Subtotal
    # -------------------------------------------------------------------------
    try:
        sum_nets = sum(to_decimal(l.get("net")) for l in lines)
        stated_subtotal = to_decimal(inv.get("subtotal"))
        if not lines or missing_amounts("subtotal"):
            record_trace("R_SUBTOTAL", True, "Line items or subtotal missing.", basis=NOT_CHECKABLE)
        elif sum_nets == stated_subtotal:
            record_trace("R_SUBTOTAL", True, f"Sum of line nets matches invoice subtotal ({stated_subtotal}).")
        else:
            diff = stated_subtotal - sum_nets
            record_trace(
                "R_SUBTOTAL",
                False,
                f"Subtotal mismatch: line net sum is {sum_nets:.2f}, invoice subtotal is {stated_subtotal:.2f} (diff: {diff:+.2f}).",
                {"expected": str(sum_nets), "stated": str(stated_subtotal)}
            )
    except Exception as e:
        record_trace("R_SUBTOTAL", False, f"Subtotal calculation failure: {e}")

    # -------------------------------------------------------------------------
    # 9. R_VAT_RATE: Finnish Standard VAT Rates
    # -------------------------------------------------------------------------
    invalid_rates = []
    for idx, l in enumerate(lines):
        rate = l.get("vat_rate")
        if rate in (None, ""):
            continue  # reported by R_SCHEMA
        try:
            known = Decimal(str(rate).strip()) in VALID_VAT_RATES
        except InvalidOperation:
            known = False
        if not known:
            invalid_rates.append(f"Line {idx + 1} has rate '{rate}%'")

    if not lines:
        record_trace("R_VAT_RATE", True, "No line items to check.", basis=NOT_CHECKABLE)
    elif not invalid_rates:
        record_trace("R_VAT_RATE", True, "All line VAT rates are on the accepted list of Finnish rates.")
    else:
        record_trace("R_VAT_RATE", False, f"Unrecognized VAT rates: {', '.join(invalid_rates)}.")

    # -------------------------------------------------------------------------
    # 10. R_VAT_CALC: VAT Amount Calculations
    # -------------------------------------------------------------------------
    try:
        vat_summary = as_lines(inv.get("vat_summary"))
        vat_calc_mismatch = False
        vat_err_detail = ""
        vat_values = {}

        if vat_summary:
            for idx, vs in enumerate(vat_summary):
                base = to_decimal(vs.get("base"))
                rate = to_decimal(vs.get("rate"))
                stated_vat = to_decimal(vs.get("vat"))
                calc_vat = (base * rate / Decimal("100")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if calc_vat != stated_vat:
                    vat_calc_mismatch = True
                    vat_values = {"expected": str(calc_vat), "stated": str(stated_vat)}
                    vat_err_detail = f"VAT bracket {rate}%: base {base:.2f} * {rate}% = {calc_vat:.2f}, but extracted {stated_vat:.2f}."
                    break

            sum_bracket_vat = sum(to_decimal(vs.get("vat")) for vs in vat_summary)
            stated_vat_total = to_decimal(inv.get("vat_total"))
            if sum_bracket_vat != stated_vat_total and not vat_calc_mismatch:
                vat_calc_mismatch = True
                vat_values = {"expected": str(sum_bracket_vat), "stated": str(stated_vat_total)}
                vat_err_detail = f"Sum of VAT brackets ({sum_bracket_vat:.2f}) != invoice vat_total ({stated_vat_total:.2f})."
        else:
            calc_total_vat = sum(
                (to_decimal(l.get("net")) * to_decimal(l.get("vat_rate")) / Decimal("100")).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                for l in lines
            )
            stated_vat_total = to_decimal(inv.get("vat_total"))
            if calc_total_vat != stated_vat_total:
                vat_calc_mismatch = True
                vat_values = {"expected": str(calc_total_vat), "stated": str(stated_vat_total)}
                vat_err_detail = f"Line VAT sum ({calc_total_vat:.2f}) != invoice vat_total ({stated_vat_total:.2f})."

        if missing_amounts("vat_total") or not (lines or vat_summary):
            record_trace("R_VAT_CALC", True, "VAT amounts missing.", basis=NOT_CHECKABLE)
        elif vat_calc_mismatch:
            record_trace("R_VAT_CALC", False, vat_err_detail, vat_values)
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

        if missing_amounts("subtotal", "vat_total", "total"):
            record_trace("R_TOTAL", True, "An amount is missing.", basis=NOT_CHECKABLE)
        elif expected_total == grand_total:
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
    copy_of = doc.get("duplicate_of")
    others = ", ".join(sorted(twins))
    if copy_of in twins:
        record_trace("R_DUPLICATE", False,
                     f"Same supplier and invoice number as {others}. Both records are identical; "
                     f"the dataset names {copy_of} as the original.", basis=ASSISTED)
    elif twins and all(target == doc.get("id") for target in twins.values()):
        record_trace("R_DUPLICATE", True,
                     f"Same supplier and invoice number as {others}. The dataset names this "
                     "invoice as the original.", basis=ASSISTED)
    elif twins:
        record_trace("R_DUPLICATE", False,
                     f"Same supplier and invoice number as {others}. The original is unknown, "
                     "so every invoice in the group is flagged.")
    elif copy_of:
        record_trace("R_DUPLICATE", False,
                     f"Annotated as a copy of {copy_of}, which is not in this dataset. "
                     "The index cannot confirm it.", basis=ANNOTATION)
    elif not inv.get("invoice_number"):
        record_trace("R_DUPLICATE", True, "No invoice number to look up.", basis=NOT_CHECKABLE)
    else:
        record_trace("R_DUPLICATE", True, "No other invoice has this supplier and invoice number.")

    # -------------------------------------------------------------------------
    # 13. R_GROUNDING: Invoice Values in the PDF Text Layer
    # -------------------------------------------------------------------------
    if pdf_text:
        absent = ungrounded_fields(inv, pdf_text)
        if absent:
            record_trace("R_GROUNDING", False, f"Not found in the PDF text: {', '.join(absent)}.",
                         {"missing_in_pdf": absent})
        else:
            record_trace("R_GROUNDING", True, "All compared values occur in the PDF text layer.")
    elif doc.get("grounded") is False:
        record_trace("R_GROUNDING", False,
                     "Annotated as not grounded. There is no PDF text to confirm it.", basis=ANNOTATION)
    else:
        reason = "no PDF text layer" if has_pdf else "no source PDF"
        record_trace("R_GROUNDING", True, f"Not checkable ({reason}).", basis=NOT_CHECKABLE)

    route = compute_route(failed_rules)

    return {
        "failed_rules": failed_rules,
        "route": route,
        "traces": traces
    }
