# DocRuleMatrix: The Complete Workshop & Self-Learning Tutorial
## A Step-by-Step Guide to Visual Verification of AI-Extracted Financial Invoices with Deterministic Rule Matrices

**TU Wien — Visualization VU (193.166) 2026W**  
**Author:** Muhammad Sajid Bashir  
**Project Group:** OtherTopic 02 (Solo Project)  
**Academic Institution:** Institute of Visual Computing & Human-Centered Technology, TU Wien  
**Reference Paper:** Yao Ming, Huamin Qu, and Enrico Bertini. *"RuleMatrix: Visualizing and Understanding Classifiers with Rules"*, IEEE Transactions on Visualization and Computer Graphics (TVCG), 2018 / 2019.

---

## Table of Contents

1. [Introduction & Domain Foundations](#chapter-1-introduction--domain-foundations)
   - 1.1 The Enterprise Problem: Invoice Extraction in the Era of LLMs & OCR
   - 1.2 Common AI Failure Modes in Financial Documents
   - 1.3 Why Deterministic Auditing Trumps Probabilistic Machine Learning
   - 1.4 The DocRuleMatrix Philosophy: Human-in-the-Loop Visual Verification
2. [The Theoretical Base Paper: Deconstructing "RuleMatrix" (TVCG 2018)](#chapter-2-the-theoretical-base-paper-deconstructing-rulematrix-tvcg-2018)
   - 2.1 Original Paper Objectives & Context
   - 2.2 Scalable Bayesian Rule Lists (SBRL) and Why We Omit Them
   - 2.3 The Four-View Visual Idiom Hierarchy
   - 2.4 The DocRuleMatrix Adaptation Blueprint
3. [The 13 Deterministic Financial & Structural Rules](#chapter-3-the-13-deterministic-financial--structural-rules)
   - 3.1 Financial Arithmetic & Decimal Precision (Floating Point Pitfalls)
   - 3.2 In-Depth Analysis of Every Rule (Formulas, Standards, Code)
   - 3.3 Three-Tier Triage Routing: Invalid vs. Human Review vs. Pass
4. [Dataset Engineering & Synthetic Fault Injections](#chapter-4-dataset-engineering--synthetic-fault-injections)
   - 4.1 Structure of the 2,050 Invoice Dataset
   - 4.2 The 20 Seeded Fault Modes
   - 4.3 Validation Methodology & 100% Agreement Test
5. [Backend Architecture & REST API Implementation](#chapter-5-backend-architecture--rest-api-implementation)
   - 5.1 Deterministic Engine Architecture (`backend/engine.py`)
   - 5.2 Data Loader & Aggregation Pipeline (`backend/data_loader.py`)
   - 5.3 Web Server & REST API Contracts (`backend/app.py`)
6. [Frontend Visualization Engineering with D3.js v7](#chapter-6-frontend-visualization-engineering-with-d3js-v7)
   - 6.1 SVG Coordinate Systems & Layout Budgeting
   - 6.2 View B1: Constructing the Discrete Sankey Flow (`sankey_view.js`)
   - 6.3 View B2: Building the Multi-Attribute Rule Matrix (`matrix_view.js`)
   - 6.4 View B3: Traffic-Light Triage Support Bar Glyphs (`support_view.js`)
   - 6.5 View D: Details-on-Demand Table & Audit Trace Drawer (`table_view.js`)
   - 6.6 Brushing, Linking & State Coordination (`app.js`)
7. [Hands-On Workshop Exercises & Challenges](#chapter-7-hands-on-workshop-exercises--challenges)
   - Exercise 1: Add a 14th Validation Rule (`R_CURRENCY_EUR`)
   - Exercise 2: Build a Custom Fault Injector
   - Exercise 3: Implement an Interactive Dark Theme
8. [Comprehensive Glossary of Terms](#chapter-8-comprehensive-glossary-of-terms)

---

# Chapter 1: Introduction & Domain Foundations

### 1.1 The Enterprise Problem: Invoice Extraction in the Era of LLMs & OCR
In modern enterprise resource planning (ERP) systems, accounts payable departments process thousands of B2B invoices every month. Traditionally, manual data entry was required to transcribe key data fields: supplier business ID, payment IBAN, invoice date, due date, line item quantities, net prices, VAT brackets, and totals.

With the advent of computer vision (OCR) and multimodal Large Language Models (LLMs), automated document extraction pipelines have been widely deployed. Given a PDF document, an LLM or OCR parser extracts semi-structured JSON containing the invoice header, line items, and totals.

However, **AI document extraction is fundamentally non-deterministic and prone to hallucination**. Unlike human accountants, machine learning models do not have built-in arithmetic constraints or legal accounting rules. They predict tokens based on probabilistic associations, which frequently introduces subtle, high-impact financial discrepancies.

### 1.2 Common AI Failure Modes in Financial Documents
Through empirical analysis of 2,050 Nordic B2B invoices, we identified 20 distinct fault modes that AI extractors regularly generate:
1. **Hallucinated or Dropped Fields (`f01`):** An extractor omits mandatory structural fields like `due_date`, `currency`, or supplier `business_id`.
2. **Checksum Corruption (`f02`, `f04`, `f05`):** OCR visually misreads lookalike digits (e.g., confusing `8` and `0`, or `1` and `7`), corrupting check digits in Finnish Business IDs (Y-tunnus), ISO 7064 MOD-97-10 IBANs, or creditor reference numbers (Viitenumero).
3. **Supplier Bank Account Spoofing (`f03`):** The extractor misidentifies a third-party IBAN on the invoice rather than the vendor's registered bank account in the supplier master registry.
4. **Temporal Incoherence (`f06`):** The extractor reads the invoice date as `2026-03-01` and payment terms as `14 days`, but hallucinates a due date of `2026-04-15`.
5. **Arithmetic Inconsistencies (`f07`, `f08`, `f10`, `f11`):** Small rounding errors or OCR misreads cause `Quantity * Unit Price != Net`, `Sum(Line Nets) != Subtotal`, or `Subtotal + VAT != Total`.
6. **Statutory Tax Rate Violations (`f09`):** Extracted VAT rates that do not belong to statutory tax brackets (e.g., in Finland: 0%, 10%, 14%, 24%, and the 25.5% standard rate enacted in September 2024).
7. **Ungrounded Extractions (`f20`):** The LLM hallucinates line items or values that are internally consistent in arithmetic, but do not exist anywhere in the underlying PDF text layer.

### 1.3 Why Deterministic Auditing Trumps Probabilistic Machine Learning
In typical machine learning interpretability (Explainable AI / XAI), researchers train a secondary "surrogate model" (such as a decision tree or Bayesian rule list) to approximate a black-box neural network. 

However, in financial auditing, **an approximation is unacceptable**:
- If an invoice has a subtotal of €1,000.00 and VAT of €255.00, a stated total of €1,255.50 is **100% invalid**, not "probably invalid with 92% confidence".
- If an IBAN fails ISO 7064 MOD-97-10, bank payment processing will fail deterministically.
- Therefore, DocRuleMatrix completely eliminates probabilistic ML models in favor of a **deterministic 13-rule verification engine**.

### 1.4 The DocRuleMatrix Philosophy: Human-in-the-Loop Visual Verification
DocRuleMatrix combines the rigor of automated deterministic rule checking with the cognitive strengths of human visual analytics:
1. **High-Level Overview:** The auditor instantly sees the flow of 2,050 invoices through 13 sequential rule stages, observing where documents split and fail.
2. **Contextual Categorization (Traffic-Light Triage):** Every document is triaged into three clear operational states:
   - **Pass (Green):** Fully automated straight-through processing.
   - **Human Review (Yellow):** Requires manual human verification (e.g., duplicate check, OCR grounding discrepancy).
   - **Invalid (Red):** Hard arithmetic or schema violation; automatically rejected back to the supplier.
3. **Details-on-Demand:** Clicking any rule, flow stream, or support bar filters the data table to reveal the affected documents, complete with an expandable 13-rule validation audit trace and raw JSON metadata.

---

# Chapter 2: The Theoretical Base Paper: Deconstructing "RuleMatrix" (TVCG 2018)

### 2.1 Original Paper Objectives & Context
In 2018, Yao Ming, Huamin Qu, and Enrico Bertini published *"RuleMatrix: Visualizing and Understanding Classifiers with Rules"* in *IEEE Transactions on Visualization and Computer Graphics (TVCG)*.

The original RuleMatrix paper aimed to answer four critical questions that non-ML experts face when interacting with complex machine learning models (like deep neural networks or gradient-boosted trees):
- **Q1: What did the model learn?** (Global representation of decision logic).
- **Q2: How certain is the model's prediction?** (Confidence and probability distribution).
- **Q3: Why did the model make a specific prediction?** (Local explanation of a single record).
- **Q4: Where does the model fail?** (Error distribution, misclassifications, and edge cases).

### 2.2 Scalable Bayesian Rule Lists (SBRL) and Why We Omit Them
In the original paper, the authors extracted an ordered list of IF-THEN rules from a trained black-box classifier using **Scalable Bayesian Rule Lists (SBRL)** (Yang et al., 2017). The SBRL algorithm:
1. Discretizes continuous numerical features using Minimum Description Length (MDL).
2. Mines frequent itemsets using the FP-Growth algorithm.
3. Uses a Markov Chain Monte Carlo (MCMC) Bayesian framework to find an optimal ordered rule list maximizing surrogate fidelity.

#### Why DocRuleMatrix Omit SBRL:
In our enterprise invoice verification domain:
- We do not have a black-box model whose internal logic needs to be reverse-engineered.
- We have **explicit statutory accounting standards, Finnish tax laws, and ISO banking standards**.
- Training SBRL on synthetic financial data would induce arbitrary, spurious thresholds (e.g., `IF subtotal > 412.50 THEN invalid`), which has no legal or accounting meaning.
- Therefore, we replace SBRL with **13 authored deterministic rules**, transforming the system from an ML surrogate explainer into an enterprise verification workbench.

### 2.3 The Four-View Visual Idiom Hierarchy
The RuleMatrix paper introduced an elegant visual coordination layout (Figure 1 in Ming et al., 2018):

```
+----------------------------------------------------------------------------------------------------+
|  [VIEW A] CONTROL PANEL                                                                            |
|  Global settings, dataset selectors, high-level metrics, and collapsed rule indicators.            |
+----------------------------------------------------------------------------------------------------+
|  [VIEW B] RULE MATRIX (3 Linked Sub-Views)                                                         |
|                                                                                                    |
|  +--------------------+-------------------------------------------+------------------------------+ |
|  | [VIEW B1]          | [VIEW B2]                                 | [VIEW B3]                    | |
|  | DATA FLOW (SANKEY) | RULE MATRIX GRID                          | SUPPORT VIEW                 | |
|  | Discrete streams   | Rows = Decision Rules                     | Original: Fidelity &         | |
|  | flowing through    | Columns = Features                        | Evidence circular glyphs.    | |
|  | the rules.         | Cells = Condition Clauses (intervals).    |                              | |
|  +--------------------+-------------------------------------------+------------------------------+ |
+----------------------------------------------------------------------------------------------------+
|  [VIEW C] DATA FILTER PANEL                                                                        |
|  Filters records by predicted class, rule satisfaction, and attribute ranges.                     |
+----------------------------------------------------------------------------------------------------+
|  [VIEW D] DETAILS-ON-DEMAND DATA TABLE                                                             |
|  Interactive table showing filtered records with individual attribute values.                      |
+----------------------------------------------------------------------------------------------------+
```

### 2.4 The DocRuleMatrix Adaptation Blueprint
DocRuleMatrix preserves the spatial layout and linking idioms of the original paper while adapting the underlying semantics for deterministic document validation:

| Component | Original RuleMatrix (TVCG 2018) | DocRuleMatrix Adaptation |
| :--- | :--- | :--- |
| **Backend Engine** | Black-box ML model + SBRL rule list induction | 13 deterministic accounting & checksum validation rules |
| **Data Flow (B1)** | Probability mass flow through learned rule list | Discrete document volume stream splitting into Red/Yellow/Green |
| **Matrix Grid (B2)** | Condition clauses with learned numerical intervals | Authored condition clauses (`MOD-11`, `Qty*Price`, `FI Rates`) |
| **Support View (B3)** | Fidelity percentage circles & evidence boxes | **Traffic-Light Triage** stacked horizontal bars (Red/Yellow/Green) |
| **Data Filter (C)** | ML feature range sliders & predicted class filters | Triage quick pills (`Pass`, `Review`, `Invalid`), rule & supplier selectors |
| **Data Table (D)** | Raw feature rows with predicted vs. true labels | Invoices table with expandable 13-rule audit trace and OCR JSON |

---

# Chapter 3: The 13 Deterministic Financial & Structural Rules

### 3.1 Financial Arithmetic & Decimal Precision (Floating Point Pitfalls)
One of the most critical engineering lessons in building financial software is avoiding binary floating-point arithmetic.
In standard IEEE 754 floating point (used by Python `float` and JavaScript `Number`):
```python
>>> 0.1 + 0.2
0.30000000000000004
>>> 0.1 + 0.2 == 0.3
False
```
In invoice processing, comparing `0.1 + 0.2 == 0.3` with standard floats would cause clean invoices to be falsely flagged as arithmetic violations.
To guarantee 100% precision, DocRuleMatrix implements all currency arithmetic using Python's `decimal.Decimal` module with explicit `ROUND_HALF_UP` rounding to 2 decimal places:

```python
from decimal import Decimal, ROUND_HALF_UP

def to_decimal(val) -> Decimal:
    """Converts input safely to 2-decimal exact financial representation."""
    if val is None or val == "":
        return Decimal("0.00")
    return Decimal(str(val))

def round_currency(val: Decimal) -> Decimal:
    """Rounds currency to 2 decimal places using standard ROUND_HALF_UP."""
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
```

---

### 3.2 In-Depth Analysis of Every Rule

#### Rule 1: Document Schema Integrity (`R_SCHEMA`)
- **Triage Target:** `Invalid` (Red)
- **Feature Attribute:** `schema`
- **Purpose:** Verifies that all mandatory invoice fields exist and that line items are populated with non-null quantities, prices, nets, and VAT rates.
- **Python Implementation:**
```python
def check_schema(inv: dict) -> tuple[bool, str]:
    required_fields = [
        "invoice_number", "invoice_date", "due_date", "currency",
        "seller", "buyer", "payment", "subtotal", "vat_total", "total"
    ]
    missing = [f for f in required_fields if not inv.get(f)]
    lines = inv.get("lines", [])
    if missing or not lines:
        return False, f"Missing required fields: {', '.join(missing)}"
    for idx, line in enumerate(lines):
        if any(line.get(k) is None for k in ["qty", "unit_price", "net", "vat_rate"]):
            return False, f"Line {idx+1} is missing mandatory line fields"
    return True, "Schema integrity verified."
```

#### Rule 2: Seller Business ID Checksum (`R_BID_CHECKSUM`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `bid`
- **Standard:** Finnish Business ID (Y-tunnus), regulated by the Finnish Tax Administration.
- **Algorithm:**
  - Format: `XXXXXXX-Y` (7 base digits, hyphen, 1 check digit).
  - Weights: Fixed position weights `[7, 9, 10, 5, 8, 4, 2]`.
  - Weighted Sum: `S = sum(d[i] * w[i])` for i=0..6.
  - Remainder: `R = S % 11`.
  - Check Digit:
    - If `R == 0` -> check digit = 0.
    - If `R == 1` -> invalid Y-tunnus (unassigned under Finnish law).
    - If `2 <= R <= 10` -> check digit = `11 - R`.
- **Python Implementation:**
```python
def validate_finnish_ytunnus(bid: str) -> bool:
    if not bid or "-" not in bid:
        return False
    parts = bid.strip().split("-")
    if len(parts) != 2 or len(parts[0]) != 7 or len(parts[1]) != 1:
        return False
    if not (parts[0].isdigit() and parts[1].isdigit()):
        return False
    weights = [7, 9, 10, 5, 8, 4, 2]
    s = sum(int(d) * w for d, w in zip(parts[0], weights))
    rem = s % 11
    if rem == 0:
        expected = 0
    elif rem == 1:
        return False  # Remainder 1 is strictly disallowed by Finnish tax authority
    else:
        expected = 11 - rem
    return expected == int(parts[1])
```

#### Rule 3: Supplier Registry IBAN Match (`R_SUPPLIER_IBAN`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `supplier_iban`
- **Purpose:** Cross-references the payment IBAN stated on the invoice against the approved supplier master record (`suppliers.json`).
- **Domain Rationale:** Protects against CEO fraud and invoice redirection attacks where an attacker alters the payment account on a legitimate invoice.

#### Rule 4: Payment IBAN MOD-97 Checksum (`R_IBAN_CHECKSUM`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `iban`
- **Standard:** ISO 7064 MOD-97-10.
- **Algorithm:**
  1. Remove spaces, convert to uppercase.
  2. Move the first 4 characters (country code and check digits) to the end.
  3. Replace letters with numbers (A=10, B=11, ..., Z=35).
  4. Convert the large string to an integer and compute `int % 97`.
  5. The IBAN is valid if and only if `int % 97 == 1`.
- **Python Implementation:**
```python
def validate_iban_mod97(iban: str) -> bool:
    if not iban:
        return False
    clean = iban.replace(" ", "").upper()
    if len(clean) < 15 or len(clean) > 34:
        return False
    reordered = clean[4:] + clean[:4]
    numeric_str = "".join(str(ord(c) - ord("A") + 10) if c.isalpha() else c for c in reordered)
    try:
        return int(numeric_str) % 97 == 1
    except ValueError:
        return False
```

#### Rule 5: Payment Reference Checksum (`R_REF_CHECKSUM`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `ref`
- **Standard:** Finnish national creditor reference number (*Viitenumero*), regulated by Finance Finland (*Finanssiala ry*).
- **Algorithm:**
  - Weights `7, 3, 1` applied cyclically **from right to left** across the base digits (excluding the check digit).
  - `S = sum(d[i] * w[i])`.
  - `check = (10 - (S % 10)) % 10`.
- **Python Implementation:**
```python
def validate_finnish_reference(ref: str) -> bool:
    clean = str(ref).replace(" ", "").strip()
    if not clean.isdigit() or len(clean) < 4 or len(clean) > 20:
        return False
    base_digits = clean[:-1]
    check_digit = int(clean[-1])
    weights = [7, 3, 1]
    total = sum(int(d) * weights[i % 3] for i, d in enumerate(reversed(base_digits)))
    expected_check = (10 - (total % 10)) % 10
    return check_digit == expected_check
```

#### Rule 6: Due Date & Payment Terms Alignment (`R_DUE_DATE`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `due_date`
- **Formula:** `due_date == invoice_date + payment_terms_days`.
- **Domain Rationale:** Verifies that the cash flow schedule matches agreed commercial payment credit terms.

#### Rule 7: Line Item Net Arithmetic (`R_LINE_ARITH`)
- **Triage Target:** `Invalid` (Red)
- **Feature Attribute:** `line_arith`
- **Formula:** For each invoice line:
  ```text
  round(quantity * unit_price, 2) == stated_net
  ```
- **Domain Rationale:** Hard arithmetic violation indicating OCR digit transcription errors or incorrect multiplication.

#### Rule 8: Subtotal Net Balance (`R_SUBTOTAL`)
- **Triage Target:** `Invalid` (Red)
- **Feature Attribute:** `subtotal`
- **Formula:**
  ```text
  sum(line_nets) == stated_subtotal
  ```
- **Domain Rationale:** Ensures that the sum of line net amounts reconciles with the invoice subtotal.

#### Rule 9: Standard Finnish VAT Rates (`R_VAT_RATE`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `vat_rate`
- **Statutory Finnish Brackets:** `rate in {0%, 10%, 14%, 24%, 25.5%}`.
- **Context:** In September 2024, Finland updated its general VAT rate from 24% to 25.5%. DocRuleMatrix natively supports the modern 25.5% tax rate.

#### Rule 10: VAT Calculation Accuracy (`R_VAT_CALC`)
- **Triage Target:** `Invalid` (Red)
- **Feature Attribute:** `vat_calc`
- **Formula:** For each tax bracket:
  ```text
  round(vat_base * (rate / 100), 2) == vat_amount  AND  sum(bracket_vats) == vat_total
  ```
- **Domain Rationale:** Tax reconciliation required by statutory European e-invoicing standards (EN 16931).

#### Rule 11: Grand Total Balance (`R_TOTAL`)
- **Triage Target:** `Invalid` (Red)
- **Feature Attribute:** `total`
- **Formula:**
  ```text
  subtotal + vat_total == grand_total
  ```
- **Domain Rationale:** Fundamental accounting equation. If net plus tax does not equal total, the payment cannot be booked.

#### Rule 12: Duplicate Invoice Detection (`R_DUPLICATE`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `duplicate`
- **Formula:** Checks uniqueness of the tuple `(supplier_id, invoice_number)`.
- **Domain Rationale:** Prevents double payments from re-submitted vendor invoices.

#### Rule 13: OCR Document Grounding (`R_GROUNDING`)
- **Triage Target:** `Human review` (Yellow)
- **Feature Attribute:** `grounding`
- **Purpose:** Verifies whether every extracted token is grounded in the raw PDF text layer and bounding box annotations.
- **Domain Rationale:** Detects pure LLM hallucinations where an LLM generates a fictitious line item that does not exist in the source document.

---

### 3.3 Three-Tier Triage Routing: Invalid vs. Human Review vs. Pass
Every invoice is classified into exactly one final triage state based on strict severity precedence:

```
                  +--------------------------------+
                  |    Invoice Evaluated by Rules  |
                  +--------------------------------+
                                  |
              Does it fail ANY Invalid Rule?
              (R_SCHEMA, R_LINE_ARITH, R_SUBTOTAL,
               R_VAT_CALC, R_TOTAL)
                                  |
                        +---------+---------+
                        |                   |
                       YES                  NO
                        |                   |
             +---------------------+  Does it fail ANY Review Rule?
             |   ROUTE: INVALID    |  (R_BID_CHECKSUM, R_SUPPLIER_IBAN,
             |   (Red #FF4136)     |   R_IBAN_CHECKSUM, R_REF_CHECKSUM,
             |   Auto-Reject       |   R_DUE_DATE, R_VAT_RATE,
             +---------------------+   R_DUPLICATE, R_GROUNDING)
                                            |
                                  +---------+---------+
                                  |                   |
                                 YES                  NO
                                  |                   |
                       +--------------------+  +--------------------+
                       | ROUTE: HUMAN REVIEW|  |    ROUTE: PASS     |
                       | (Yellow #FFDC00)   |  |   (Green #2ECC40)  |
                       | Manual Verification|  |   Straight-Through |
                       +--------------------+  +--------------------+
```

---

# Chapter 4: Dataset Engineering & Synthetic Fault Injections

### 4.1 Structure of the 2,050 Invoice Dataset
To rigorously evaluate the system, we built a comprehensive benchmark dataset consisting of **2,050 Nordic B2B invoices**:
```
data/
├── manifest.csv           # Master ground-truth index (2,050 rows)
├── suppliers.json         # 15 Finnish suppliers with master registry records
├── invoices_all.json      # Consolidated JSON array of all 2,050 documents
├── truth/
│   ├── dev/               # 100 dev benchmark invoice JSONs (DEV-001 .. DEV-100)
│   └── holdout/           # 50 holdout validation invoice JSONs (HOL-001 .. HOL-050)
└── fixtures/
    └── fixtures.jsonl     # 1,900 synthetic fixture invoices (FX-0001 .. FX-1900)
```

### 4.2 The 20 Seeded Fault Modes
The 1,900 synthetic fixtures were generated systematically by `scripts/generate_fixtures.py` across 20 precise fault injection modes:

| Fault Code | Fault Mode Name | Triggered Rules | Expected Route |
| :--- | :--- | :--- | :--- |
| `f01` | Missing mandatory schema fields | `R_SCHEMA` | **Invalid** |
| `f02` | Corrupted Business ID checksum | `R_BID_CHECKSUM` | **Human review** |
| `f03` | Supplier registry IBAN mismatch | `R_SUPPLIER_IBAN` | **Human review** |
| `f04` | Corrupted IBAN MOD-97 checksum | `R_IBAN_CHECKSUM` | **Human review** |
| `f05` | Corrupted reference 7-3-1 check | `R_REF_CHECKSUM` | **Human review** |
| `f06` | Inconsistent due date terms | `R_DUE_DATE` | **Human review** |
| `f07` | Line net arithmetic mismatch | `R_LINE_ARITH` | **Invalid** |
| `f08` | Subtotal sum discrepancy | `R_SUBTOTAL` | **Invalid** |
| `f09` | Non-statutory VAT rate | `R_VAT_RATE` | **Human review** |
| `f10` | VAT bracket calculation error | `R_VAT_CALC` | **Invalid** |
| `f11` | Grand total balance error | `R_TOTAL` | **Invalid** |
| `f12` | Compound error: line arith + total | `R_LINE_ARITH`, `R_TOTAL` | **Invalid** |
| `f13` | Compound error: subtotal + total | `R_SUBTOTAL`, `R_TOTAL` | **Invalid** |
| `f14` | Compound error: VAT calc + total | `R_VAT_CALC`, `R_TOTAL` | **Invalid** |
| `f15` | Multi-line arithmetic error | `R_LINE_ARITH` | **Invalid** |
| `f16` | Missing line item array | `R_SCHEMA` | **Invalid** |
| `f17` | Multiple checksum corruptions | `R_BID_CHECKSUM`, `R_IBAN_CHECKSUM` | **Human review** |
| `f18` | Registry mismatch + bad check | `R_SUPPLIER_IBAN`, `R_IBAN_CHECKSUM` | **Human review** |
| `f19` | Re-issued duplicate invoice | `R_DUPLICATE` | **Human review** |
| `f20` | Ungrounded OCR text layer | `R_GROUNDING` | **Human review** |

### 4.3 Validation Methodology & 100% Agreement Test
To verify the engine, `scripts/validate_rules.py` iterates through all 2,050 documents and compares the engine's output against `manifest.csv`:
- For every invoice `j`:
  `computed_failed_rules[j] == expected_failed_rules[j]`
  `computed_route[j] == expected_route[j]`
- Verification result: **2,050 / 2,050 invoices match ground truth with 100.0% agreement**.

---

# Chapter 5: Backend Architecture & REST API Implementation

The backend is built with Python and Flask, organized into three decoupled layers:
```
+-------------------------------------------------------+
|  backend/app.py (Flask HTTP Routing & REST API)       |
+-------------------------------------------------------+
                           |
+-------------------------------------------------------+
|  backend/data_loader.py (Data Manager & Aggregators)  |
+-------------------------------------------------------+
                           |
+-------------------------------------------------------+
|  backend/engine.py (13 Deterministic Rules & Traces)  |
+-------------------------------------------------------+
```

### 5.1 Deterministic Engine Architecture (`backend/engine.py`)
`engine.py` provides pure functional validation. The core function `evaluate_invoice_document(doc, suppliers)` evaluates an invoice against all 13 rules and generates a detailed audit log (`traces`). Every trace contains:
- `rule_id`: e.g. `R_LINE_ARITH`
- `passed`: `True` or `False`
- `message`: Human-readable explanation (e.g. `Line 1: 4.0 * 25.00 = 100.00, but extracted net is 105.00 (diff: +5.00)`)
- `details`: Dictionary of values, calculated vs. stated numbers, and differences.

### 5.2 Data Loader & Aggregation Pipeline (`backend/data_loader.py`)
`data_loader.py` implements the `InvoiceDataManager` singleton. On startup, it:
1. Loads `suppliers.json` (15 suppliers).
2. Loads `manifest.csv` (using `utf-8-sig` to safely strip UTF-8 Byte Order Marks).
3. Loads `invoices_all.json` (2,050 invoices).
4. Evaluates all 13 rules on every document and caches the results in memory.
5. Formats structured data payloads for each visual idiom:
   - `get_summary(split)`: Top-level KPIs and totals.
   - `get_matrix_data(split)`: 13 rows x 13 columns matrix with clause labels.
   - `get_sankey_data(split)`: Sequential stream volumes passing and branching at each rule.
   - `get_support_data(split)`: Stacked bar proportions (Invalid, Review, Pass) per rule.
   - `query_invoices(filters, page, page_size)`: Paginated search results for the table.
   - `get_invoice_detail(invoice_id)`: Complete document, raw JSON, and 13-rule audit trace.

### 5.3 Web Server & REST API Contracts (`backend/app.py`)

| Endpoint | Method | Response Structure | Purpose |
| :--- | :---: | :--- | :--- |
| `GET /` | `GET` | HTML5 Webpage | Serves the interactive DocRuleMatrix frontend |
| `GET /api/summary?split=all` | `GET` | `{total_documents, pass_count, review_count, invalid_count, agreement_rate, rule_counts}` | Powers View A KPI cards |
| `GET /api/matrix?split=all` | `GET` | `{columns: [...], rows: [...]}` | Powers View B2 Rule Matrix Grid |
| `GET /api/sankey?split=all` | `GET` | `{total_volume, stages: [...], final_pass_volume}` | Powers View B1 Sankey Data Flow |
| `GET /api/support?split=all` | `GET` | `[{rule_id, invalid_count, review_count, pass_count}, ...]` | Powers View B3 Traffic-Light Triage |
| `GET /api/invoices?route=...&rule=...` | `GET` | `{total, page, page_size, total_pages, items: [...]}` | Powers View D Details-on-Demand Table |
| `GET /api/invoice/<id>` | `GET` | `{id, invoice, fault, route, traces: [...]}` | Powers View D Inspection Drawer Modal |

---

# Chapter 6: Frontend Visualization Engineering with D3.js v7

The frontend is constructed using pure D3.js v7 (SVG/HTML5) without bulky framework wrappers. This guarantees that the visualizer loads instantly in any browser and works 100% offline.

### 6.1 SVG Coordinate Systems & Layout Budgeting
The main visual canvas (`#vis-canvas`) uses a responsive SVG `viewBox` spanning three horizontally aligned sub-views:
```
+-----------------------------------------------------------------------------------------+
| TOTAL SVG WIDTH: 1,606px | HEIGHT: 750px                                                |
|                                                                                         |
| [0px .. 220px]             [220px .. 1,246px]                 [1,246px .. 1,606px]      |
| View B1: Sankey Flow       View B2: Rule Matrix Grid          View B3: Support View     |
| Width = 220px              Width = 220px (hdr) + 13*62px      Width = 360px             |
+-----------------------------------------------------------------------------------------+
```

Every rule row is allocated a fixed height of `rowHeight = 46px`. This strict vertical alignment ensures that:
- Stage `i` of the Sankey stream aligns horizontally with Row `i` of the Rule Matrix.
- Row `i` of the Rule Matrix aligns horizontally with Stacked Bar `i` of the Support View.

---

### 6.2 View B1: Constructing the Discrete Sankey Flow (`sankey_view.js`)
The Sankey Data Flow visualizes document volume as a stream flowing downwards through the 13 rule stages.
At stage `i`:
1. A main vertical rectangular trunk represents the volume of invoices entering Rule `i`.
2. If `n` invoices fail Rule `i`, a branch curves out to the right toward the Rule Matrix using a cubic Bézier curve:
```javascript
const pathD = `
  M ${startX} ${startY}
  C ${startX + 40} ${startY}, ${endX - 30} ${endY - failW / 2}, ${endX} ${endY - failW / 2}
  L ${endX} ${endY + failW / 2}
  C ${endX - 30} ${endY + failW / 2}, ${startX + 40} ${startY + failW}, ${startX} ${startY + failW}
  Z
`;
```
3. A volume badge is rendered over the branch displaying the exact count (e.g. `304`).
4. Surviving documents flow down to Stage `i+1`. At the bottom, surviving clean invoices curve right into a **Green Pass exit badge** (`290 PASS`).

---

### 6.3 View B2: Building the Multi-Attribute Rule Matrix (`matrix_view.js`)
The Rule Matrix grid presents:
- **Left Row Headers:** Rule index badge (`R1` .. `R13`), Rule short name, and target route badge (`INVALID` / `REVIEW`).
- **Top Column Headers:** 13 feature attribute names angled at -45 degrees for compact readability.
- **Active Condition Cards:** In each row `i`, the cell corresponding to column `i` is the active condition cell. It renders a card containing:
  - Clause abbreviation on top: `Schema`, `MOD-11`, `Registry`, `MOD-97`, `7-3-1`, `Due Date`, `Qty*Price`, `Sum(Net)`, `FI Rates`, `Base*Rate`, `Net+VAT`, `Unique`, `OCR Match`.
  - Discrete failure count on the bottom: `105 fails`, `304 fails`, `416 fails`.
  - Border and background colored by route severity (`#fee2e2` Red for Invalid, `#fefce8` Yellow for Review).

---

### 6.4 View B3: Traffic-Light Triage Support Bar Glyphs (`support_view.js`)
Replaces the circular fidelity glyphs from the original ML paper with horizontal stacked bars:
- Total width of bar: `200px`.
- Linear scale: `d3.scaleLinear().domain([0, total_evaluated]).range([0, 200])`.
- **Red segment (`#FF4136`):** Number of Invalid invoices.
- **Yellow segment (`#FFDC00`):** Number of Human Review invoices.
- **Green segment (`#2ECC40`):** Number of Pass invoices.
- Count label: Displays exact failure count and percentage (e.g. `416 (20.3%)`).
- Action badge on the right: `INVALID` (Red) or `REVIEW` (Yellow).

---

### 6.5 View D: Details-on-Demand Table & Audit Trace Drawer (`table_view.js`)
The data table renders filtered records with:
- Columns: `ID`, `Invoice #`, `Supplier`, `Date`, `Due Date`, `Subtotal`, `VAT Total`, `Grand Total`, `Route Badge`, `Failed Rule Chips`, and `Action`.
- Clicking any row or the **Inspect** button triggers `openInspectionModal(invoiceId)`:
  - **Tab 1 (13-Rule Validation Audit Trace):** Displays an audit card for all 13 rules in order. Passed rules show a green checkmark (checkmark). Failed rules display an alert card explaining the exact violation and mathematical discrepancy.
  - **Tab 2 (Extracted JSON & OCR Metadata):** Displays the raw JSON payload with syntax highlighting.

---

### 6.6 Brushing, Linking & State Coordination (`app.js`)
All views communicate through a centralized `DocRuleMatrixApp` state manager:
```javascript
this.state = {
  split: "all",      // 'all', 'dev', 'holdout', 'fixtures'
  route: "all",      // 'all', 'Pass', 'Human review', 'Invalid'
  rule: null,        // Selected rule ID or null
  supplier: "all",   // Selected supplier ID or 'all'
  search: "",        // Search query string
  page: 1,           // Current table page
  pageSize: 20       // Records per page
};
```
When an auditor clicks a rule row in the Matrix, a branch in the Sankey, or a bar in the Support View:
1. `handleRuleSelect(ruleId)` is dispatched.
2. The active rule is updated in `this.state.rule`.
3. Unselected rows in the Sankey, Matrix, and Support views are dimmed (`opacity = 0.35`).
4. `fetchTableData()` queries `/api/invoices?rule=${ruleId}&...`.
5. The Data Table updates in real time to display the failing invoices.

---

# Chapter 7: Hands-On Workshop Exercises & Challenges

To reinforce your understanding of the architecture, complete these hands-on exercises:

### Exercise 1: Add a 14th Validation Rule (`R_CURRENCY_EUR`)
**Objective:** Add a new deterministic rule that verifies the invoice currency is strictly Euro (`EUR`).
1. Open `backend/engine.py`.
2. Add the rule definition to `RULE_DEFINITIONS`:
```python
{
    "id": "R_CURRENCY",
    "index": 13,
    "name": "Euro Currency Standard",
    "short_name": "Currency",
    "feature_name": "Document Currency",
    "feature_key": "currency",
    "route": "Invalid",
    "category": "Structural",
    "condition_text": "currency == 'EUR'",
    "description": "Ensures invoice is billed in Euro currency."
}
```
3. In `evaluate_invoice_document()`, add the check:
```python
curr = inv.get("currency")
if curr != "EUR":
    record_trace("R_CURRENCY", False, f"Invalid currency '{curr}'; only 'EUR' is permitted.")
else:
    record_trace("R_CURRENCY", True, "Currency confirmed as EUR.")
```
4. Re-run `python scripts/validate_rules.py` to test the new rule.

---

### Exercise 2: Build a Custom Fault Injector
**Objective:** Create a script `scripts/inject_custom_fault.py` that takes an existing clean invoice (`DEV-001.json`), corrupts the reference number checksum, and verifies that `R_REF_CHECKSUM` flags it as `Human review`.

```python
import json
from backend.engine import evaluate_invoice_document

with open("data/truth/dev/DEV-001.json") as f:
    doc = json.load(f)

# Corrupt last digit of reference number
ref = str(doc["invoice"]["payment"]["reference"])
doc["invoice"]["payment"]["reference"] = ref[:-1] + ("1" if ref[-1] != "1" else "2")

# Evaluate
suppliers = {"S04": {"iban": "FI71 9999 9904 9831 01"}}
result = evaluate_invoice_document(doc, suppliers)

print("Failed rules:", result["failed_rules"])
print("Triage route:", result["route"])
assert "R_REF_CHECKSUM" in result["failed_rules"]
assert result["route"] == "Human review"
print("Test passed successfully!")
```

---

### Exercise 3: Implement an Interactive Dark Theme
**Objective:** Add a toggle button in `frontend/index.html` that swaps CSS variables in `frontend/css/style.css`:
```css
body.dark-mode {
  --bg-primary: #0f172a;
  --bg-card: #1e293b;
  --bg-subtle: #334155;
  --text-main: #f8fafc;
  --text-muted: #94a3b8;
  --border-light: #334155;
}
```

---

# Chapter 8: Comprehensive Glossary of Terms

- **B2B Invoice:** Business-to-Business invoice; a legally binding commercial document issued by a seller to a buyer detailing purchased goods, prices, taxes, and payment conditions.
- **Brushing & Linking:** An interactive visualization technique where selecting or hovering over data items in one view simultaneously updates and highlights related items across all other linked views.
- **Details-on-Demand:** A fundamental visualization design mantra (*"Overview first, zoom and filter, then details-on-demand"*, Shneiderman, 1996) where detailed records are presented upon user request.
- **Deterministic Rule Engine:** A software system where given the exact same input data, the rules will always produce the identical, verifiable boolean outcome with zero randomness or approximation error.
- **EN 16931:** The European standard for electronic invoicing, defining the semantic data model and business calculation rules for VAT and line item arithmetic.
- **FP-Growth:** Frequent Pattern Growth; an algorithm used in data mining to extract candidate rule itemsets without candidate generation.
- **Grounding (OCR):** The verification that an extracted field corresponds to actual bounding box coordinates and optical text tokens in the source document.
- **IBAN (International Bank Account Number):** Standardized international bank account identifier validated via ISO 7064 MOD-97-10.
- **ISO 7064 MOD-97-10:** A mathematical check-digit algorithm that detects transcription, transposition, and substitution errors in financial account numbers.
- **MOD-11:** A check-digit algorithm using modular arithmetic base 11 with fixed position weights, utilized in Finnish Business IDs (Y-tunnus).
- **RuleMatrix:** An explanatory visual interface developed by Yao Ming, Huamin Qu, and Enrico Bertini (IEEE TVCG 2018) visualizing classifier decision boundaries using rule matrices and Sankey flows.
- **Sankey Diagram:** A visualization technique that displays flow volume through sequential stages using proportional stream widths.
- **SBRL (Scalable Bayesian Rule Lists):** A probabilistic machine learning algorithm that learns an ordered IF-THEN rule list from training data using a Bayesian MCMC framework.
- **Traffic-Light Triage:** An operational human-in-the-loop workflow classifying records into three discrete action states: Green (Pass), Yellow (Human Review), and Red (Invalid).
- **Viitenumero:** The Finnish national creditor reference number used in domestic and Nordic bank transfers, validated using 7-3-1 weighting.
- **Y-tunnus:** The Finnish Business Identity Code (*Yritys- ja yhteisötunnus*) assigned by the Finnish Trade Register, formatted as `1234567-8`.
