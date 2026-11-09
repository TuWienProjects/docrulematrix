# DocRuleMatrix: Visual Verification of AI-Extracted Invoice Data with Deterministic Rule Matrices

**TU Wien — Visualization VU (193.166) 2026W**  
**Author:** Muhammad Sajid Bashir  
**Solo Project:** Group OtherTopic 02  

---

## 1. Project Overview & Motivation

Modern Large Language Models (LLMs) and Optical Character Recognition (OCR) systems extract semi-structured financial records from raw invoice PDFs with impressive speed. However, in enterprise document automation, these models frequently introduce critical errors: hallucinatory line items, misread decimal places, check-digit violations, corrupted Finnish Business IDs (Y-tunnus), and mismatched supplier IBANs.

**DocRuleMatrix** adapts and extends the visual architecture of the IEEE TVCG 2018 paper *"RuleMatrix: Visualizing and Understanding Classifiers with Rules"* (Ming et al.). Instead of using probabilistic rule induction (SBRL) and black-box sampling to approximate an ML model, DocRuleMatrix implements a **deterministic, human-in-the-loop visual verification system**:

1. **Deterministic Rule Engine (No ML Training / No SBRL):** Replaces ML surrogate induction with 13 deterministic accounting, format, and checksum rules.
2. **Three-Tier Traffic-Light Triage:** Replaces model fidelity confidence circles with a discrete triage system:
   * **Pass (Green `#2ECC40`):** Clean invoices satisfying all 13 financial and structural rules.
   * **Human Review (Yellow `#FFDC00`):** Invoices triggering soft verification warnings (e.g., checksum mismatch, ungrounded text layer, registry drift, duplicate submission).
   * **Invalid (Red `#FF4136`):** Invoices with hard financial arithmetic or schema violations.
3. **Discrete Data Flow (Sankey View):** Renders a sequential stream of invoices entering at Rule 1, physically splitting into branching paths for warnings and failures, with surviving clean documents emerging as Green Pass.
4. **Multi-Attribute Rule Matrix:** Renders 13 rule rows aligned against 13 feature columns, displaying interactive condition clauses with discrete failure volumes.
5. **Traffic-Light Triage Support View:** Renders stacked bar glyphs (Red, Yellow, Green) for every rule row, displaying exact invoice counts caught or passed.
6. **Interactive Details-on-Demand:** Clicking any rule row, Sankey stream branch, or support bar filters the bottom Data Table to display the specific failed invoices, raw OCR metadata, and a comprehensive 13-rule validation audit trace.

---

## 2. Directory Structure

The project has been organized at the root workspace level into clean, modular components:

```
visvu-2026-OtherTopic02-Bashir-Solo/
├── data/                          # Benchmark & synthetic datasets
│   ├── manifest.csv               # Ground-truth manifest (2,050 invoices, expected routes & rules)
│   ├── suppliers.json             # Master data registry for 15 Finnish suppliers
│   ├── invoices_all.json          # Consolidated JSON dataset of all 2,050 invoices
│   ├── truth/
│   │   ├── dev/                   # 100 dev benchmark invoice JSONs (DEV-001 .. DEV-100)
│   │   └── holdout/               # 50 holdout validation invoice JSONs (HOL-001 .. HOL-050)
│   └── fixtures/
│       └── fixtures.jsonl         # 1,900 synthetic fixture invoices (FX-*) across 20 fault modes
├── documents/                     # Project proposal, presentation slides, rubric, and reference paper
├── backend/                       # Clean Python deterministic backend
│   ├── engine.py                  # 13 deterministic financial and format validation rules
│   ├── data_loader.py             # Invoice data loader, evaluation cache, and aggregator
│   └── app.py                     # Flask web server and REST API
├── frontend/                      # Interactive D3.js + HTML5 / SVG web interface
│   ├── index.html                 # Main UI layout (Header, Visual Canvas, Filters, Data Table)
│   ├── css/
│   │   └── style.css              # Modern responsive styling and RuleMatrix paper color palette
│   ├── js/
│   │   ├── app.js                 # Application state controller and linked view event bus
│   │   ├── sankey_view.js         # D3 Sankey Data Flow view (curved discrete streams)
│   │   ├── matrix_view.js         # D3 Rule Matrix grid view (13 rules x 13 features)
│   │   ├── support_view.js        # D3 Traffic-Light Triage stacked bar glyphs
│   │   └── table_view.js          # Interactive Details-on-Demand table and audit drawer
│   └── vendor/
│       └── d3.min.js              # Standalone D3.js v7 bundle (works 100% offline)
├── scripts/
│   ├── generate_fixtures.py       # Deterministic generator for 1,900 fixture invoices
│   └── validate_rules.py          # Automated verification script (100% agreement test)
├── .gitignore                     # Git ignore rules for environments and local caches
├── run.py                         # Single-command launcher for DocRuleMatrix
└── README.md                      # Comprehensive project documentation
```

---

## 3. The 13 Deterministic Financial & Structural Rules

| Index | Rule ID | Feature Column | Rule Logic | Severity & Route |
| :---: | :--- | :--- | :--- | :---: |
| 1 | `R_SCHEMA` | Document Schema | Checks presence of mandatory fields (`invoice_number`, `invoice_date`, `due_date`, `currency`, `seller`, `buyer`, `lines`, `payment`, totals). | **Invalid (Red)** |
| 2 | `R_BID_CHECKSUM` | Seller Business ID | Validates Finnish Business ID (Y-tunnus) using MOD-11 with weights `[7, 9, 10, 5, 8, 4, 2]`. | **Human review (Yellow)** |
| 3 | `R_SUPPLIER_IBAN` | Supplier Registry IBAN | Verifies payment IBAN matches the supplier registry master record (`suppliers.json`). | **Human review (Yellow)** |
| 4 | `R_IBAN_CHECKSUM` | Payment IBAN Format | Validates ISO 7064 MOD-97-10 checksum on payment IBAN. | **Human review (Yellow)** |
| 5 | `R_REF_CHECKSUM` | Payment Reference | Validates Finnish creditor reference number (viitenumero) with 7-3-1 weighting. | **Human review (Yellow)** |
| 6 | `R_DUE_DATE` | Payment Due Date | Checks `due_date == invoice_date + payment_terms_days`. | **Human review (Yellow)** |
| 7 | `R_LINE_ARITH` | Line Item Arithmetic | Recalculates `quantity * unit_price == net` on each invoice line. | **Invalid (Red)** |
| 8 | `R_SUBTOTAL` | Subtotal Net Sum | Recalculates `sum(line_nets) == invoice_subtotal`. | **Invalid (Red)** |
| 9 | `R_VAT_RATE` | VAT Rate Specification | Verifies line VAT rates belong to Finnish statutory rates (`0%`, `10%`, `14%`, `24%`, `25.5%`). | **Human review (Yellow)** |
| 10 | `R_VAT_CALC` | VAT Calculation | Recalculates `vat_base * (rate / 100) == vat_amount` and checks reconciliation with `vat_total`. | **Invalid (Red)** |
| 11 | `R_TOTAL` | Total Balance | Verifies `subtotal + vat_total == grand_total`. | **Invalid (Red)** |
| 12 | `R_DUPLICATE` | Duplicate Invoice | Flags re-issued duplicate invoices with identical content or marked `duplicate_of`. | **Human review (Yellow)** |
| 13 | `R_GROUNDING` | OCR Text Grounding | Verifies extracted invoice fields are grounded in the document PDF text layer. | **Human review (Yellow)** |

---

## 4. Verification & Validation Results

To run the automated verification script across all 2,050 invoices:

```bash
python scripts/validate_rules.py
```

### Verification Output:
```text
=================================================================
DocRuleMatrix: Comprehensive 13-Rule Deterministic Evaluation
Institute of Visual Computing & Human-Centered Technology, TU Wien
=================================================================
Total Documents Evaluated: 2,050
Ground Truth Agreement:   100.0%
Rule Mismatches:          0 / 2,050
Route Mismatches:         0 / 2,050
-----------------------------------------------------------------
Triage Classification Breakdown:
  * Pass (Green):          290 (14.1%)
  * Human Review (Yellow): 835 (40.7%)
  * Invalid (Red):         925 (45.1%)
-----------------------------------------------------------------
Rule Failure Frequency:
  R_SCHEMA         :  105 invoices ( 5.1%) | Target: Invalid
  R_BID_CHECKSUM   :  105 invoices ( 5.1%) | Target: Human review
  R_SUPPLIER_IBAN  :  209 invoices (10.2%) | Target: Human review
  R_IBAN_CHECKSUM  :  105 invoices ( 5.1%) | Target: Human review
  R_REF_CHECKSUM   :  105 invoices ( 5.1%) | Target: Human review
  R_DUE_DATE       :  104 invoices ( 5.1%) | Target: Human review
  R_LINE_ARITH     :  304 invoices (14.8%) | Target: Invalid
  R_SUBTOTAL       :  309 invoices (15.1%) | Target: Invalid
  R_VAT_RATE       :  106 invoices ( 5.2%) | Target: Human review
  R_VAT_CALC       :  105 invoices ( 5.1%) | Target: Invalid
  R_TOTAL          :  416 invoices (20.3%) | Target: Invalid
  R_DUPLICATE      :  106 invoices ( 5.2%) | Target: Human review
  R_GROUNDING      :  100 invoices ( 4.9%) | Target: Human review
=================================================================
>> SUCCESS: ALL 2,050 INVOICES AND 13 RULES VERIFIED WITH 100% AGREEMENT.
```

---

## 5. How to Run the Application

### Prerequisites:
* Python 3.9+ with standard packages: `flask`, `pandas`, `numpy`, `jinja2`.

### Launching DocRuleMatrix:
Simply execute the launcher from the project root:

```bash
python run.py
```

Then open your browser and navigate to:
```
http://localhost:5000
```

---

## 6. Interactive Features & Visual Idioms

1. **Executive KPI Cards & Dataset Split Filter (View A):**
   * Displays instant metrics for Total Invoices, Pass, Review, and Invalid.
   * Toggle between `All (2,050)`, `Dev (100)`, `Holdout (50)`, and `Fixtures (1,900)`.
2. **Sankey Data Flow (View B - Left):**
   * Shows discrete streams flowing through the 13 rule stages.
   * Failure streams branch off with exact count badges.
   * Clean surviving documents exit at the bottom as Green Pass.
   * Hover to inspect volumes; click any stream to filter the Data Table.
3. **Multi-Attribute Rule Matrix (View B - Center):**
   * Rows represent the 13 rules; columns represent the 13 invoice features.
   * Interactive condition cards show rule logic and failure volume.
   * Hover over rows to view tooltips; click to filter.
4. **Traffic-Light Triage Support View (View B - Right):**
   * Stacked horizontal bar glyphs with Red, Yellow, and Green proportions.
   * Exact failure counts and percentages displayed next to each rule.
   * Triage action badges (`INVALID: REJECT` vs `REVIEW: MANUAL`).
5. **Interactive Details-on-Demand Data Table (View D):**
   * Real-time search by Invoice ID, Supplier name, or Buyer.
   * Filter pills for `Pass`, `Human Review`, and `Invalid`.
   * Click any row or the **Inspect** button to open the audit drawer:
     * **Validation Audit Trace:** Step-by-step pass/fail confirmation for all 13 rules with mathematical diffs.
     * **Raw JSON & OCR Metadata:** Syntax-highlighted viewer of the raw extracted data.

---

## 7. Paper References & Attribution

* **Base Paper:** Yao Ming, Huamin Qu, Enrico Bertini. *"RuleMatrix: Visualizing and Understanding Classifiers with Rules"*, IEEE Transactions on Visualization and Computer Graphics (TVCG), 2018 / TVCG 25(1).
* **Adaptation:** TU Wien Visualization VU (193.166) 2026W solo project: *"DocRuleMatrix: Visual Verification of AI-Extracted Invoice Data with Rule Matrices"*.
