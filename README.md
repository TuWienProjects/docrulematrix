# DocRuleMatrix: Visual Verification of AI-Extracted Invoice Data with Deterministic Rule Matrices

[![TU Wien](https://img.shields.io/badge/TU%20Wien-Visualization%20VU%20(193.166)-0284c7.svg)](https://www.tuwien.at/)
[![Python](https://img.shields.io/badge/Python-3.9%20%7C%203.10%20%7C%203.11%20%7C%203.12-blue.svg)](https://www.python.org/)
[![D3.js](https://img.shields.io/badge/D3.js-v7.9.0-f97316.svg)](https://d3js.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Deterministic Engine](https://img.shields.io/badge/Validation-100%25%20Verified%20(2%2C050%2F2%2C050)-success.svg)](scripts/validate_rules.py)

**Institute of Visual Computing & Human-Centered Technology — TU Wien**  
**Course:** Visualization VU (193.166) 2026W  
**Author:** Muhammad Sajid Bashir  
**Group:** OtherTopic 02 (Solo Project)  
**Repository:** [https://github.com/TuWienProjects/visvu-2026-OtherTopic02-Bashir-Solo](https://github.com/TuWienProjects/visvu-2026-OtherTopic02-Bashir-Solo)

---

## Interactive Dashboard Preview

![DocRuleMatrix Animated Demo](docrulematrix-demo.gif)

*Figure: DocRuleMatrix interface in action showing the 4 linked visual views: (A) Executive KPI summary, (B1) Discrete Sankey Data Flow splitting at rule violations, (B2) Multi-Attribute Rule Matrix with interactive condition clauses, (B3) Traffic-Light Triage stacked support bars, (C) Filter toolbar, and (D) Details-on-Demand data table with the 13-rule validation audit drawer.*

> [!TIP]
> **Comprehensive Workshop & Tutorial Book:** For an exhaustive, step-by-step educational guide explaining every algorithm, mathematical formula, visual idiom, and code implementation from beginner to advanced, see [documents/WORKSHOP_TUTORIAL.md](documents/WORKSHOP_TUTORIAL.md).

---

## 1. Project Overview & Motivation

Modern Large Language Models (LLMs) and Optical Character Recognition (OCR) document processing systems extract semi-structured financial records from unstructured invoice PDFs with high efficiency. However, in enterprise accounts payable workflows, these models introduce critical failure modes: hallucinatory line items, floating-point rounding errors, corrupted check digits, invalid Finnish Business IDs (Y-tunnus), and mismatched supplier IBANs.

**DocRuleMatrix** reimplements and extends the visual architecture of the seminal IEEE TVCG 2018 paper:
> **"RuleMatrix: Visualizing and Understanding Classifiers with Rules"**  
> *Yao Ming, Huamin Qu, and Enrico Bertini (IEEE Transactions on Visualization and Computer Graphics, 2018)*

### Deterministic Human-in-the-Loop Transformation:
* **No ML Training / No SBRL:** Replaces probabilistic machine learning surrogate models (Scalable Bayesian Rule Lists) with **13 authored deterministic financial and structural rules**.
* **Zero Approximation Error:** Omits density estimation, random sampling, and black-box surrogate training. Every rule evaluation is mathematically exact using 2-decimal currency arithmetic (`Decimal` with `ROUND_HALF_UP`).
* **Traffic-Light Triage Support View:** Replaces the paper's model fidelity circular glyphs with a **3-tier discrete triage system**:
  * **Pass (Green `#2ECC40`):** Invoices meeting all 13 financial and structural rules (290 / 2,050 invoices).
  * **Human Review (Yellow `#FFDC00`):** Invoices triggering soft verification warnings (835 / 2,050 invoices), such as ungrounded text, format checksum discrepancies, or duplicate submissions.
  * **Invalid (Red `#FF4136`):** Invoices with hard arithmetic, tax, or schema violations (925 / 2,050 invoices).
* **Discrete Data Flow (Sankey View):** Renders incoming invoice volume entering at Rule 1, physically splitting into branching paths for warnings and failures, with surviving clean documents emerging as Green Pass.
* **Details-on-Demand:** Clicking any rule row, Sankey stream branch, or support bar filters the bottom Data Table to display the specific failed invoices, raw OCR metadata, and a comprehensive 13-rule validation audit trace.

---

## 2. Visual Idiom Architecture

The interface is structured into four linked visual views matching Figure 1 and Figure 4 of Ming et al. (TVCG 2018):

```
+----------------------------------------------------------------------------------------------------+
|  VIEW A: HEADER & CONTROL PANEL (Title, Executive KPI Cards, Dataset Split Selector: All/Dev/Holdout)  |
+----------------------------------------------------------------------------------------------------+
|  VIEW B: RULE MATRIX VISUALIZATION                                                                 |
|  +--------------------+-----------------------------------------------------+--------------------+ |
|  | VIEW B1:           | VIEW B2:                                            | VIEW B3:           | |
|  | SANKEY DATA FLOW   | MULTI-ATTRIBUTE RULE MATRIX                         | TRAFFIC-LIGHT      | |
|  | (Discrete streams  | (Rows = 13 Rules, Columns = 13 Features)           | TRIAGE VIEW        | |
|  |  splitting at each |  Active Condition Cards with Clause Abbreviations:  | (Stacked Bars:     | |
|  |  rule violation)   |  [Schema], [MOD-11], [Registry], [Qty*Price], etc.  |  Red/Yellow/Green) | |
|  +--------------------+-----------------------------------------------------+--------------------+ |
+----------------------------------------------------------------------------------------------------+
|  VIEW C: FILTER TOOLBAR (Triage Pills: All/Pass/Review/Invalid, Rule & Supplier Dropdowns, Search)  |
+----------------------------------------------------------------------------------------------------+
|  VIEW D: DETAILS-ON-DEMAND DATA TABLE (Sortable, Searchable Invoices, Route Badges, Inspect Drawer)  |
|  [Expand Drawer: Tab 1 = 13-Rule Validation Audit Trace with Diffs | Tab 2 = Raw Extracted JSON]   |
+----------------------------------------------------------------------------------------------------+
```

---

## 3. The 13 Deterministic Financial & Structural Rules

Every document is evaluated sequentially through 13 deterministic accounting, format, and schema rules:

| # | Rule ID | Feature Column | Rule Logic & Formula | Finnish / ISO Standard | Severity & Route |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | `R_SCHEMA` | Document Schema | Mandatory fields present & valid line items array | Structural integrity | **Invalid (Red)** |
| 2 | `R_BID_CHECKSUM` | Seller Business ID | Validates Y-tunnus format `XXXXXXX-Y` with position weights `[7, 9, 10, 5, 8, 4, 2]` | Finnish Tax MOD-11 | **Human review (Yellow)** |
| 3 | `R_SUPPLIER_IBAN` | Supplier Registry IBAN | Invoice payment IBAN must match registered supplier master record | Master data cross-ref | **Human review (Yellow)** |
| 4 | `R_IBAN_CHECKSUM` | Payment IBAN Format | Rearranges first 4 chars to end, converts letters, checks `int % 97 == 1` | ISO 7064 MOD-97-10 | **Human review (Yellow)** |
| 5 | `R_REF_CHECKSUM` | Payment Reference | Finnish creditor reference (viitenumero) weighted right-to-left `[7, 3, 1]` | Finnish Reference 7-3-1 | **Human review (Yellow)** |
| 6 | `R_DUE_DATE` | Payment Due Date | `due_date == invoice_date + timedelta(days=terms_days)` | Temporal reconciliation | **Human review (Yellow)** |
| 7 | `R_LINE_ARITH` | Line Item Arithmetic | `round(qty * unit_price, 2) == stated_net` for every line item | Line arithmetic | **Invalid (Red)** |
| 8 | `R_SUBTOTAL` | Subtotal Net Sum | `sum(line_nets) == subtotal` | Net sum balance | **Invalid (Red)** |
| 9 | `R_VAT_RATE` | VAT Rate Specification | `rate in {0%, 10%, 14%, 24%, 25.5%}` | Finnish VAT brackets | **Human review (Yellow)** |
| 10 | `R_VAT_CALC` | VAT Calculation | `round(vat_base * (rate / 100), 2) == vat` and matches `vat_total` | VAT reconciliation | **Invalid (Red)** |
| 11 | `R_TOTAL` | Total Balance | `subtotal + vat_total == grand_total` | Financial balance | **Invalid (Red)** |
| 12 | `R_DUPLICATE` | Duplicate Invoice | Detects re-issued duplicate invoices with matching `(supplier_id, invoice_number)` | Audit deduplication | **Human review (Yellow)** |
| 13 | `R_GROUNDING` | OCR Text Grounding | Flags invoices where extracted values diverge from underlying PDF text layer | Bounding box / OCR grounding | **Human review (Yellow)** |

---

## 4. Benchmark Dataset & Verification Results

The benchmark dataset comprises **2,050 Nordic B2B invoices**:
* **100 Dev benchmark invoices** (`data/truth/dev/*.json`): manually curated ground-truth invoices.
* **50 Holdout validation invoices** (`data/truth/holdout/*.json`): blind validation set.
* **1,900 Fixture invoices** (`data/fixtures/fixtures.jsonl`): systematically generated test cases covering 20 injected fault modes (arithmetic drift, VAT rounding, OCR hallucination, checksum errors, supplier spoofing, duplicate submissions).
* **15 Approved Finnish Suppliers** (`data/suppliers.json`): supplier master data registry.

### Automated Verification:
Run the comprehensive verification script to evaluate all 2,050 invoices against `manifest.csv`:

```bash
python scripts/validate_rules.py
```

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

## 5. Quickstart & Installation

### Prerequisites
* Python 3.9 or higher
* Any modern web browser (Edge, Chrome, Firefox, Safari)

### 1. Clone the Repository
```bash
git clone https://github.com/TuWienProjects/visvu-2026-OtherTopic02-Bashir-Solo.git
cd visvu-2026-OtherTopic02-Bashir-Solo
```

### 2. Create and Activate a Virtual Environment
```bash
# On Windows (PowerShell):
python -m venv venv
.\venv\Scripts\Activate.ps1

# On Linux / macOS:
python3 -m venv venv
source venv/bin/activate
```

### 3. Install Dependencies
```bash
pip install -r requirements.txt
```

### 4. Launch DocRuleMatrix
```bash
python run.py
```

Open your browser and navigate to:
```
http://localhost:5000
```

---

## 6. Project Directory Layout

```
visvu-2026-OtherTopic02-Bashir-Solo/
├── backend/                       # Python deterministic backend service
│   ├── engine.py                  # 13 deterministic financial & formatting validation rules
│   ├── data_loader.py             # Invoice data loader, evaluation cache, and aggregator
│   └── app.py                     # Flask web server and REST API
├── frontend/                      # Interactive D3.js + HTML5 / SVG web interface
│   ├── index.html                 # Semantic 4-view layout with complete OpenGraph metadata
│   ├── css/
│   │   └── style.css              # Responsive styling matching RuleMatrix paper palette
│   ├── js/
│   │   ├── app.js                 # Global application state controller & linked view bus
│   │   ├── sankey_view.js         # D3 Sankey Data Flow view (curved discrete streams)
│   │   ├── matrix_view.js         # D3 Rule Matrix grid view (13 rules x 13 features)
│   │   ├── support_view.js        # D3 Traffic-Light Triage stacked bar glyphs
│   │   └── table_view.js          # Details-on-Demand data table & audit drawer
│   └── vendor/
│       └── d3.min.js              # Standalone D3.js v7 bundle (offline-capable)
├── data/                          # Benchmark datasets
│   ├── manifest.csv               # Ground-truth manifest (2,050 invoices with expected routes)
│   ├── suppliers.json             # Master data registry for 15 Finnish suppliers
│   ├── invoices_all.json          # Consolidated JSON dataset of all 2,050 invoices
│   ├── truth/                     # 100 dev and 50 holdout JSON invoices
│   └── fixtures/                  # 1,900 synthetic fixture invoices
├── documents/                     # Project proposal, presentation slides, and paper references
├── scripts/
│   ├── generate_fixtures.py       # Fixture generator across 20 fault modes
│   ├── generate_demo_gif.py       # Headless screenshot generator for demo GIF
│   └── validate_rules.py          # Automated verification script (100% agreement test)
├── docrulematrix-demo.gif         # Animated dashboard walkthrough GIF
├── requirements.txt               # Production Python dependencies
├── run.py                         # Single-command launcher
├── .gitignore                     # Git ignore rules for environments and local caches
└── README.md                      # Comprehensive project documentation
```

---

## 7. REST API Documentation

| Endpoint | Method | Parameters | Description |
| :--- | :---: | :--- | :--- |
| `/` | `GET` | — | Serves the interactive DocRuleMatrix frontend interface |
| `/api/summary` | `GET` | `split` (`all`, `dev`, `holdout`, `fixtures`) | Executive KPI metrics (total, pass, review, invalid counts & %) |
| `/api/matrix` | `GET` | `split` | Rule rows and feature columns for the Rule Matrix grid |
| `/api/sankey` | `GET` | `split` | Sequential stream flow volume per rule stage |
| `/api/support` | `GET` | `split` | Traffic-Light Triage stacked bar glyph distributions |
| `/api/invoices` | `GET` | `route`, `rule`, `supplier`, `search`, `split`, `page`, `page_size` | Paginated, filterable invoices for Details-on-Demand table |
| `/api/invoice/<id>` | `GET` | `invoice_id` | Full invoice details, raw JSON, OCR metadata, and 13-rule audit trace |
| `/api/suppliers` | `GET` | — | List of registered supplier master records |
| `/api/rules` | `GET` | — | Definitions and metadata for all 13 deterministic rules |

---

## 8. Academic References & Citations

### Base Paper
```bibtex
@article{ming2018rulematrix,
  author    = {Yao Ming and Huamin Qu and Enrico Bertini},
  title     = {RuleMatrix: Visualizing and Understanding Classifiers with Rules},
  journal   = {IEEE Transactions on Visualization and Computer Graphics (TVCG)},
  volume    = {25},
  number    = {1},
  pages     = {632--642},
  year      = {2019},
  publisher = {IEEE},
  doi       = {10.1109/TVCG.2018.2864812}
}
```

### Project Citation
```bibtex
@misc{bashir2026docrulematrix,
  author    = {Muhammad Sajid Bashir},
  title     = {DocRuleMatrix: Visual Verification of AI-Extracted Invoice Data with Deterministic Rule Matrices},
  howpublished = {TU Wien Visualization VU (193.166) Course Project},
  year      = {2026},
  institution = {Institute of Visual Computing and Human-Centered Technology, TU Wien, Austria},
  url       = {https://github.com/TuWienProjects/visvu-2026-OtherTopic02-Bashir-Solo}
}
```

---

## 9. License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details. Built for educational and academic research purposes within the **Visualization VU (193.166)** course at **TU Wien**.
