# DocRuleMatrix: Visual Verification of AI-Extracted Invoice Data

[![TU Wien](https://img.shields.io/badge/TU%20Wien-193.166%20Visualisierung-0284c7)](https://www.tuwien.at/)
[![Python](https://img.shields.io/badge/Python-3.9%2B-3776ab)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-REST%20API-444444)](https://flask.palletsprojects.com)
[![D3.js](https://img.shields.io/badge/D3.js-7.9.2-f97316)](https://d3js.org/)
[![Conformance test](https://img.shields.io/badge/Conformance-2%2C050%20of%202%2C050-2ad183)](#54-conformance-test)
[![License: MIT](https://img.shields.io/badge/License-MIT-2ad183)](LICENSE)

**Course:** 193.166 Visualisierung (VU), 2026W, TU Wien<br>
**Author:** Muhammad Sajid Bashir<br>
**Group:** OtherTopic02 (solo project)<br>
**Based on:** [RuleMatrix](https://doi.org/10.1109/TVCG.2018.2864812) by Ming, Qu and Bertini, IEEE TVCG 2019

> **Watch 13 rules sort a pile of invoices, and see which rules find the same mistakes.**

### [Website](https://e193-02-visvu-students.git-pages.tuwien.ac.at/visvu-2026-OtherTopic02-Bashir-Solo/index.html) · [Live demo](https://e193-02-visvu-students.git-pages.tuwien.ac.at/visvu-2026-OtherTopic02-Bashir-Solo/demo/index.html) · [Documentation](https://e193-02-visvu-students.git-pages.tuwien.ac.at/visvu-2026-OtherTopic02-Bashir-Solo/documentation.html)

![Invoices fall through 13 rules and are sorted into Invalid, Human review and Pass](docs/assets/docrulematrix-demo.gif)

| 🧾 Invoices | 📏 Rules | 🟥 Invalid | 🟨 Human review | 🟩 Pass |
| :-: | :-: | :-: | :-: | :-: |
| **2,050** | **13** | **925** (45.1 %) | **835** (40.7 %) | **290** (14.1 %) |

**[Overview](#1-overview-and-motivation)** · **[Architecture](#2-architecture)** · **[Visualization](#3-visualization-techniques)** · **[Rules](#4-the-13-rules)** · **[Data](#5-data-and-verification)** · **[Quickstart](#6-quickstart)** · **[User guide](#7-user-guide)** · **[Code](#8-project-structure)** · **[API](#9-rest-api)** · **[References](#11-references)**

> [!TIP]
> New to the project? The [tutorial](documents/WORKSHOP_TUTORIAL.md) explains the rules and views step by step. The documentation adds a [case study](https://e193-02-visvu-students.git-pages.tuwien.ac.at/visvu-2026-OtherTopic02-Bashir-Solo/documentation.html#case).

---

## 1. Overview and motivation

AI models and OCR software can read invoices and return the values as structured data. For a small company this saves a lot of typing. But they make mistakes: a misread digit, a missing line, a wrong total or an IBAN that doesn't belong to the supplier. The wrong value looks just as convincing as the right one, and paying it costs money. Trusting the AI blindly is risky, and checking everything by hand takes away the time it saved.

**DocRuleMatrix stands between reading and paying.** It checks the data with 13 fixed rules and shows a person where to look.

It adapts and extends the visualization of this paper:

> **RuleMatrix: Visualizing and Understanding Classifiers with Rules**<br>
> Yao Ming, Huamin Qu, and Enrico Bertini, *IEEE Transactions on Visualization and Computer Graphics*, 2019

### From a learned model to fixed rules

- **No training:** the paper learns a list of rules that imitates a model (SBRL). Here, 13 rules written by hand replace it.
- **Nothing is estimated:** there is no sampling and no density estimation. Amounts use exact decimal numbers (`Decimal` with `ROUND_HALF_UP`) and must match to the cent.
- **Three results like a traffic light:**
  - 🟥 **Invalid** (`#FF4136`): one of the 5 hard rules fails, such as wrong arithmetic or missing fields.
  - 🟨 **Human review** (`#FFDC00`): only audit rules fail (there are 8), such as a wrong check digit or a duplicate.
  - 🟩 **Pass** (`#2ad183`): no rule complains.
- **Several failures at once:** in the paper, each record follows one rule. An invoice can break several rules, and the matrix shows which ones fail together.
- **Details on demand:** click a rule to list its invoices, then open one to see the rule results, the extracted data and, for Dev and Holdout, the PDF.

### What it shows

- **Failures come in fixed pairs.** 419 invoices fail two rules, and only four pairs occur.
- **Two rules decide nothing.** Switch off `R_IBAN_CHECKSUM` and `R_VAT_CALC`, and no invoice changes route. Another rule catches the same invoices.
- **One rule often cannot check.** `R_GROUNDING` can check 120 of 2,050 invoices. The others have no PDF or only a scan.

A plain list of errors does not show this. The pairs come from the way the mistakes were built into the synthetic data, so real invoices would give other numbers.

> [!NOTE]
> All data is synthetic, and no AI was run to read it. Time or money saved was not measured.

---

## 2. Architecture

```mermaid
flowchart LR
    A["Invoice data<br>data/"] --> B["13 rules<br>engine.py"]
    B --> C["Filter and count<br>data_loader.py"]
    C --> D["JSON API<br>app.py"]
    D --> E["Linked views<br>D3 and SVG"]
    E -- "click or filter" --> D
    B --> I["Invalid"]
    B --> R["Human review"]
    B --> P["Pass"]
    classDef invalid fill:#FF4136,stroke:#FF4136,color:#1b1d1f
    classDef review fill:#FFDC00,stroke:#FFDC00,color:#1b1d1f
    classDef pass fill:#2ad183,stroke:#2ad183,color:#1b1d1f
    class I invalid
    class R review
    class P pass
```

### The page

```text
+--------------------------------------------------------------------------------+
|  HEADER          Dataset (Benchmark or Mixed errors), filters and settings     |
+--------------------------------------------------------------------------------+
|  ROUTE BAR       Invalid  |  Human review  |  Pass            click to filter  |
+----------------+---------------------------------------------------------------+
|  BREAK AN      |  THE INVOICES AND THE 13 RULES                                |
|  INVOICE       |  +--------------+---------------------------+--------------+  |
|                |  | A            | B                         | C            |  |
|  Click a       |  | FLOW DIAGRAM | RULE MATRIX               | STACKED BARS |  |
|  number to     |  | invoices     | 13 rules as rows,         | how often    |  |
|  read it       |  | leave at the | 15 invoice fields as      | each rule    |  |
|  wrong         |  | first failed | columns, dots for shared  | fails        |  |
|                |  | rule         | failures                  |              |  |
|                |  +--------------+---------------------------+--------------+  |
+----------------+---------------------------------------------------------------+
|  DO WE NEED ALL 13 RULES?   Switch a rule off | What changes | Who fails       |
|                                                               together         |
+--------------------------------------------------------------------------------+
|  INVOICES        List with search; opens the inspector                         |
|                  Rule results | Extracted JSON | Source PDF                    |
+--------------------------------------------------------------------------------+
```

### How an invoice is sorted

1. All 13 rules run on every invoice.
2. If one of the 5 hard rules fails, the result is Invalid. If only audit rules fail (there are 8), it is Human review. Otherwise the invoice passes.
3. In the flow, an invoice leaves at the first rule it fails, so it is counted once.
4. In the matrix, a dot counts the invoices that fail this rule and also another rule reading the same field.
5. For every rule, the results are worked out again without it, to see how many invoices change.

---

## 3. Visualization techniques

Each view answers one question. Counts use position, length, width or area. Colour is used for the route: red for Invalid, yellow for Human review, green for Pass, and grey if a rule could not check the invoice. The route is also written as text, so it can be read without colour.

| Question | Technique | Source | Visual encoding |
| :-- | :-- | :-- | :-- |
| How does the system sort invoices? | Animated flow from the invoice card through the rules into the result bar | Own extension | Movement shows the order of the steps. The rows appear when the first invoice reaches them. Each small page stands for the same number of invoices. |
| What does a single wrong value cause? | Interactive example: an animated invoice in the flow, brushed to the matrix | Paper, adapted from its custom input | Movement shows the path. The wrong field and the rules that notice it stay highlighted. |
| Which field does a rule read, and which rules share an error? | Matrix with linked dots inside the cells | Paper, adapted | Position shows rule and field. The size of a dot shows the number of shared failures. Lines connect the rules. |
| At which rule do invoices leave? | Flow diagram in the style of a Sankey diagram | Paper, adapted | Width shows the number of invoices, colour the route. |
| Where do the failures of a rule end up? | Normalized stacked bars | Paper, adapted | Length shows the share of invoices, colour the route. |
| Which rules fail together? | Co-occurrence matrix | Own extension | The area of a square shows the number of invoices. |
| What happens without a rule? | What-if analysis with two stacked bars, before and after | Own extension | Length shows the number of invoices, colour the route. |
| Which invoices are behind a number? | Coordinated views, filtering and details on demand | Paper, extended with an inspector | A selected rule is highlighted in the views and filters the table. |

When data or filters change, bars, flows and dots move to their new size (animated transitions). This stops if the browser asks for reduced motion.

The hatched part of the green bar shows invoices that passed although one of the rules could not check them.

### What was kept from the paper

| In the paper | Here | How and why |
| :-- | :-- | :-- |
| Rule matrix: rules as rows, input features as columns | Kept | Same layout. The features are 15 invoice fields. A cell is filled when the rule reads the field. |
| Data distribution inside each cell | Adapted | The rules have no value ranges to draw. A cell instead shows a dot. Its size is the number of failures that also fail another rule reading the same field. |
| Data flow beside the matrix | Adapted | Invoices leave at the first rule they fail. As in the original, the streams split at joints and bend into the rows. All widths are linear and start at zero. |
| Support view with fidelity and evidence | Adapted | Bars show the route of the failures. Fidelity has no meaning here because there is no model to imitate. |
| Filtering and linked views | Adapted | Route, supplier, split and search change every view. Rules can also be switched off. |
| Enter your own input and see which rule applies | Adapted | You make reading mistakes in an example invoice. It moves down the flow, and the rules that notice the error stay visible. |
| Rule induction (SBRL), sampling, density estimation | Left out | The rules are written by hand, so there is nothing to learn or to estimate. |
| Click a cell to expand its density plot | Left out | Each result is a count, not a continuous distribution. Clicking a rule lists its invoices instead. |

<details>
<summary><strong>Design decisions</strong> (colour, visual channels, SVG, what-if and more)</summary>

<br>

The project belongs to information visualization: the data is a table without a natural shape, so the layout had to be invented.

| Topic | In this project |
| :-- | :-- |
| Visualization pipeline | Invoices are read and checked, filtered and counted, turned into shapes, and drawn. A click starts again at the filter. |
| What, why, how (Munzner) | **What:** a table with invoices as rows, the results of 13 rules, and one of three final results. **Why:** find frequent errors, compare rules, look up one invoice. **How:** the views listed above. |
| Ranking of visual channels | Position shows the rule and the field. Length and width show the main counts. Area is harder to judge, so it is only used for overlaps, and the exact number appears when you point at it. |
| Colour | Three different hues for three results, no rainbow. In a simulation of red-green blindness the first green was almost the same as the red (colour difference 9). It is now 34, and an automatic test keeps it above 30. |
| Overview, zoom and filter, details on demand | Result bar, then filters and rules, then the list and the inspector. |
| SVG, Canvas or WebGL | SVG, because the page draws only about 700 elements. It stays sharp, and every element can be clicked. |
| Work on the server or in the browser | The server checks and counts, the browser draws. The number of shapes stays the same with more invoices. |
| Human in the loop | Software reads the invoice, the rules sort it, and a person decides the unclear ones. |
| Automation bias, trust | Pass only means that no rule complained. In the Benchmark, 220 of the 290 passed invoices have no PDF text to compare, so R13 could not check them. The bar marks them with hatching. |
| What-if scenarios, several views | Rules can be switched off, and all views show the same selection. |
| Matrix instead of node-link diagram | The pairs of rules are a small network. Drawn as a matrix it has no crossing lines. The order follows the checks, so rules that read the same fields are often close together. |

</details>

---

## 4. The 13 rules

All 13 rules run on every invoice. Invalid outranks Human review. Amounts use `Decimal` with `ROUND_HALF_UP` and must match to the cent.

| No. | Rule | Condition | If it fails | Failures |
| --: | :-- | :-- | :-- | --: |
| 1 | `R_SCHEMA` | All mandatory fields and complete line items are present. | 🟥 Invalid | 105 |
| 2 | `R_BID_CHECKSUM` | The Finnish business ID (Y-tunnus) has a valid MOD-11 check digit. | 🟨 Human review | 105 |
| 3 | `R_SUPPLIER_IBAN` | The payment IBAN equals the one in the supplier registry. | 🟨 Human review | 209 |
| 4 | `R_IBAN_CHECKSUM` | The payment IBAN passes ISO 7064 MOD-97-10. | 🟨 Human review | 105 |
| 5 | `R_REF_CHECKSUM` | The Finnish reference number has a valid 7-3-1 check digit. | 🟨 Human review | 105 |
| 6 | `R_DUE_DATE` | Due date = invoice date + payment term. | 🟨 Human review | 104 |
| 7 | `R_LINE_ARITH` | Quantity × unit price = net, for each line, rounded to cents. | 🟥 Invalid | 304 |
| 8 | `R_SUBTOTAL` | Sum of the line nets = subtotal. | 🟥 Invalid | 309 |
| 9 | `R_VAT_RATE` | Each rate is 0, 10, 13.5, 14, 24 or 25.5 %. | 🟨 Human review | 106 |
| 10 | `R_VAT_CALC` | Base × rate = VAT for each rate, and the sum equals the VAT total. | 🟥 Invalid | 105 |
| 11 | `R_TOTAL` | Subtotal + VAT = total. | 🟥 Invalid | 416 |
| 12 | `R_DUPLICATE` | No other invoice has the same supplier and invoice number. | 🟨 Human review | 106 |
| 13 | `R_GROUNDING` | Key values occur in the text layer of the source PDF. | 🟨 Human review | 100 |

`R_VAT_RATE` ignores the invoice date. Finland lowered its 14 % rate to 13.5 % on 1 January 2026, but the synthetic data still uses 14 % after that date, so the rule accepts both.

---

## 5. Data and verification

Two synthetic datasets are included, and the app can switch between them. They simulate the output of invoice-reading software; no extractor was run.

| | Benchmark | Mixed errors |
| :-- | :-- | :-- |
| Folder | `data/benchmark` | `data/mixed` |
| Invoices | 2,050 | 1,000 |
| Errors | One injected fault per invoice at most | Zero to four random errors, freely combined |
| Pairs of rules that fail together | 4 | 66 |
| PDFs | 150 | None |
| Labels | Yes | No |

All numbers on this page refer to the Benchmark unless stated otherwise.

### 5.1 Benchmark

- **100 Dev** and **50 Holdout** invoices (`truth/`, `pdf/`): 120 PDFs with a text layer and 30 scans. The fault is already printed in the PDF.
- **1,900 fixtures without PDFs** (`fixtures/fixtures.jsonl`): test cases generated by `scripts/generate_fixtures.py`, such as wrong totals, changed IBANs, wrong check digits and duplicates.
- **15 fictional suppliers** (`suppliers.json`): the registry with the known IBANs.
- **20 labels** (`manifest.csv`): 17 injected faults and 3 fault-free groups. The [tutorial](documents/WORKSHOP_TUTORIAL.md#4-the-data) lists all of them with counts.

### 5.2 Mixed errors

`scripts/generate_mixed_dataset.py` creates 1,000 invoices without labels or PDFs. Because the errors combine freely, many more rules fail together.

### 5.3 Add your own dataset

1. Create a folder in `data/`, for example `data/my-invoices`.
2. Save your invoices there as `invoices_all.json`: a list of objects with `id`, `supplier_id` and `invoice`. Use `data/mixed/invoices_all.json` as a template for the fields.
3. Restart the app and choose the folder under Dataset.

| Optional file | Purpose |
| :-- | :-- |
| `suppliers.json` | Your supplier registry. Without it, the app uses the one of the Benchmark. |
| `manifest.csv` | Expected results (`id`, `set`, `expected_route`, `expected_failed_rules`). Without it, the app shows "No expected results". |
| `dataset.json` | Name and description shown in the app |
| `pdf/<set>/<id>.pdf`, `pdf_text.json` | Source PDFs and their text layers |

The 13 rules stay the same for every dataset. Three of them use Finnish formats or VAT rates: `R_BID_CHECKSUM`, `R_REF_CHECKSUM` and `R_VAT_RATE`.

### 5.4 Conformance test

The proposal named two tests: the split into 45 % Invalid, 41 % Human review and 14 % Pass, and 304 failures of `R_LINE_ARITH`. Both match.

```bash
python scripts/validate_rules.py
python -m unittest discover tests
```

| | Invoices | Share |
| :-- | --: | --: |
| Match with the manifest | 2,050 of 2,050 | 100 % |
| Match without dataset labels | 1,844 of 2,050 | 90.0 % |

The Mixed errors dataset also matches completely (1,000 of 1,000), and no labels are involved.

This is a deterministic conformance test: the code does what it was written to do. It says nothing about how well the rules would do on real invoices.

Some results need a dataset label, and the app marks them:

- 100 duplicates refer to originals outside the dataset.
- 100 grounding faults have no PDF.
- In 6 duplicate pairs both records are identical, so the label decides which one is the copy.

No benchmark invoice fails both a hard and an audit rule. The Mixed errors dataset contains such invoices, and there Invalid wins as intended.

<details>
<summary><strong>Output of the conformance test for the Benchmark</strong></summary>

```text
========================================================================
DocRuleMatrix: conformance test, dataset benchmark
========================================================================
Invoices:                     2,050
Match (rules and route):      2,050 (100.0%)
Match without annotations:    1,844 (90.0%)
Rule / route mismatches:      0 / 0
------------------------------------------------------------------------
Pass              290 (14.1%)
Human review      835 (40.7%)
Invalid           925 (45.1%)
------------------------------------------------------------------------
Rule              Fails  computed  assisted  annotated  not checkable
R_SCHEMA            105       105         0          0              0
R_BID_CHECKSUM      105       105         0          0              0
R_SUPPLIER_IBAN     209       209         0          0            102
R_IBAN_CHECKSUM     105       105         0          0            102
R_REF_CHECKSUM      105       105         0          0              0
R_DUE_DATE          104       104         0          0              2
R_LINE_ARITH        304       304         0          0              0
R_SUBTOTAL          309       309         0          0              0
R_VAT_RATE          106       106         0          0              0
R_VAT_CALC          105       105         0          0              0
R_TOTAL             416       416         0          0              0
R_DUPLICATE         106         0         6        100              1
R_GROUNDING         100         0         0        100           1830
========================================================================
OK: every invoice matches the manifest.
```

</details>

---

## 6. Quickstart

The website and the demo are [online](https://e193-02-visvu-students.git-pages.tuwien.ac.at/visvu-2026-OtherTopic02-Bashir-Solo/index.html) and need no installation. To run everything on your own computer, follow these steps.

The project has two parts that start separately: the website and the app. You need Python 3.9 or newer.

| What you want to see | Start it with | Open |
| :-- | :-- | :-- |
| Landing page | the website | <http://localhost:8000> |
| Documentation | the website | <http://localhost:8000/documentation.html> |
| Demo | the website | <http://localhost:8000/demo/index.html> |
| App | `python run.py` | <http://localhost:5000> |

The demo and the app look the same and give the same answers. The app checks the invoices with Python while it runs. The demo uses results that were saved before, so it needs no Python server. GitLab Pages builds and serves the website on every push to the main branch.

### 6.1 Start the website

Nothing has to be installed. In the project folder:

```bash
python scripts/update_site.py
python -m http.server 8000 -d public
```

### 6.2 Start the app

```bash
python -m venv .venv
.\.venv\Scripts\Activate.ps1    # Windows PowerShell
source .venv/bin/activate       # macOS and Linux
pip install -r requirements.txt
python run.py
```

There is no build step, and D3 is included. `run.py` only starts the app, not the landing page or the documentation.

### 6.3 After a change to the data

The app reads the files in `data/` when it starts. Restart it after a change, then run:

```bash
python scripts/update_site.py
python -m http.server 8000 -d public
```

The first command rebuilds the site and the demo in `public/` and lists numbers in the texts that no longer match. The second shows the result at <http://localhost:8000>. If PDFs changed, run `scripts/build_pdf_text.py` first.

GitLab runs the same build on every push to the main branch.

---

## 7. User guide

When the page opens, small invoices leave the card on the left, fall through the rules and land in the red, yellow or green part of the bar. "Skip" ends this, and "Watch them flow" plays it again.

Then break the example invoice: click a number to read it wrong, and watch which rules notice. This does not change the other invoices.

| Part | What you can do |
| :-- | :-- |
| Route bar | See where the invoices end up. Click a colour to filter. Hatching marks passed invoices that one rule could not check. |
| Break an invoice | Make one or more reading mistakes and follow the invoice through the rules |
| 13 rules | Follow the flow, read the matrix and the bars, click a rule to select it. Hover for exact numbers. |
| Do we need all 13 rules? | Switch rules off, see how many invoices get a different result, and see which rules fail together |
| Invoices | Open the list and inspect an invoice |
| Filters and settings | Choose the split, rule, supplier or text; sort the rules; change sizes; see the match with the manifest |

Dataset, split, route, supplier and search change every view. Selecting a rule highlights it and filters the list. The inspector shows the rule results, the extracted JSON and, for Dev and Holdout, the source PDF side by side. Each failed rule shows the value in the invoice data beside the value it was compared with: calculated by the rule, taken from the supplier list, or a condition. The rule sees that the two do not fit together, but not which one is wrong. The box "Known answer (test data only)" holds the correct value. It exists because the mistakes were put in on purpose, and no rule reads it.

---

## 8. Project structure

```text
DocRuleMatrix/
├── backend/
│   ├── engine.py                         # the 13 rules
│   ├── data_loader.py                    # duplicate index, shared filter, counts for the views
│   ├── playground.py                     # results for the example invoice
│   └── app.py                            # Flask API
├── frontend/
│   ├── index.html, css/, vendor/
│   ├── js/app.js                         # state, filters, layout, inspector
│   ├── js/sankey_view.js                 # data flow
│   ├── js/matrix_view.js                 # rule matrix
│   ├── js/support_view.js                # triage bars
│   ├── js/overlap_view.js                # rule overlap and what-if
│   ├── js/table_view.js                  # invoice table
│   ├── js/playground_view.js             # the example invoice
│   ├── js/motion.js                      # animated transitions
│   ├── js/feed_view.js                   # invoices flowing from the card to the result bar
│   └── js/static_api.js                  # browser version of the API, used only by the demo
├── data/                                 # one folder for each dataset; add your own here
│   ├── benchmark/                        # main dataset, 2,050 invoices
│   │   ├── dataset.json                  # name and description shown in the app
│   │   ├── invoices_all.json             # all invoices
│   │   ├── manifest.csv                  # expected results
│   │   ├── suppliers.json                # supplier registry
│   │   ├── pdf_text.json                 # stored text layers of the PDFs
│   │   └── truth/, fixtures/, pdf/       # source files
│   ├── mixed/                            # second dataset, 1,000 invoices
│   └── example_invoice.json              # the example invoice and its mistakes
├── docs/                                 # source of the website (landing page and documentation)
├── documents/                            # proposal, topic presentation, tutorial
├── scripts/
│   ├── validate_rules.py                 # conformance test
│   ├── build_pdf_text.py                 # extracts the PDF text layers
│   ├── update_site.py                    # builds the site with the demo, checks numbers in the texts
│   ├── generate_fixtures.py              # creates the fixtures
│   ├── generate_mixed_dataset.py         # creates the Mixed errors dataset
│   ├── measure_performance.py            # measures the time for a filter change
│   └── generate_demo_gif.py              # captures the GIF, the animation and the pictures
├── tests/                                # engine, API and demo tests
├── run.py                                # starts the app
├── requirements.txt                      # needed to run the app
├── requirements-dev.txt                  # also needed to create data or images
├── screenshot.jpg                        # picture of the app
└── .gitlab-ci.yml                        # publishes the site and the demo
```

### How the parts work together

1. `data_loader.py` reads each dataset, and `engine.py` runs the 13 rules on every invoice. This happens once, at the start.
2. When a filter changes, `app.js` sends its state to the API. `_select()` in `data_loader.py` picks the matching invoices, and each endpoint counts them for one view.
3. `app.js` passes the answers to the view files, which draw them with D3. A click in a view calls back to `app.js`, which updates the state.

The scripts that create data or images need `pip install -r requirements-dev.txt`.

### Technology

Flask, plain JavaScript and D3 7.9.2. The [proposal](documents/visvu-2026-groupOtherTopic02-Bashir-proposal.pdf) planned React. With a handful of views that share one state object, React would have added a build step and a second system that controls the same SVG elements as D3.

---

## 9. REST API

Every endpoint except `/api/rules`, `/api/datasets` and `/api/playground` takes `dataset`, for example `dataset=mixed`. The default is `benchmark`. The first six endpoints also take the same filters: `split`, `route`, `rule`, `supplier`, `fault`, `search` and `disabled` (rule IDs separated by commas).

| GET | Returns |
| :-- | :-- |
| `/api/summary` | Route counts, before/after counts for switched-off rules, manifest agreement |
| `/api/matrix` | Rules, invoice fields and cell counts |
| `/api/sankey` | First-failure flow through the 13 rules |
| `/api/support` | Triage counts per rule |
| `/api/cooccurrence` | Rule pairs that fail together, and how many routes each rule decides |
| `/api/invoices` | One table page; also takes page and page_size (1 to 200) |
| `/api/invoice/<id>` | One invoice with rule results and, for test data, the known answer |
| `/api/pdf/<id>` | Source PDF, or 404 if there is none |
| `/api/playground` | The example invoice, its possible errors and the results of all 512 combinations |
| `/api/datasets` | The available datasets |
| `/api/rules` | The 13 rule definitions |
| `/api/suppliers` | The 15 registered suppliers |

---

## 10. Project results

### What the proposal promised

| Planned | Result | What happened |
| :-- | :-- | :-- |
| Matrix with 13 rules, in two groups | Done | 5 hard rules and 8 audit rules, 15 invoice fields |
| Sankey flow that shows several failures per invoice | Changed | An invoice leaves once, so that the widths add up. Dots, lines and pairs of rules show its other failures. |
| Table with details on demand | Done | With an inspector for rule results, data and PDF |
| Filter by supplier (optional) | Done | As a list instead of sliders |
| Upload of new invoices (optional) | Changed | No upload in the browser. You add a folder with invoices instead. |
| Fork of the authors' code, React | Changed | Written new in plain JavaScript and D3 |
| Pandas for the rules | Changed | Plain Python with exact decimal numbers |
| Falling invoices, pairs of rules, rule switches, second dataset, online demo | Extra | Not in the proposal |

### Performance

`scripts/measure_performance.py` measures the server time for one filter change, which updates all views. Larger datasets are made by repeating the benchmark. Measured once on the development laptop:

| Invoices | Time |
| --: | --: |
| 2,050 | 0.04 s |
| 20,500 | 0.4 s |
| 51,250 | 1.0 s |

Loading and checking the 2,050 invoices takes about one second at the start. The number of SVG elements in the views depends on the 13 rules and 15 fields, not on the number of invoices, and the table loads one page at a time.

---

## 11. References

- Y. Ming, H. Qu, and E. Bertini, "RuleMatrix: Visualizing and Understanding Classifiers with Rules," IEEE TVCG, vol. 25, no. 1, pp. 342–352, Jan. 2019. [doi:10.1109/TVCG.2018.2864812](https://doi.org/10.1109/TVCG.2018.2864812). The paper this project adapts.
- The authors' code: [rulematrix/rule-matrix-py](https://github.com/rulematrix/rule-matrix-py)
- M. T. Ribeiro, S. Singh, and C. Guestrin, "'Why Should I Trust You?': Explaining the Predictions of Any Classifier," KDD 2016. Compared in the case study.
- S. M. Lundberg and S.-I. Lee, "A Unified Approach to Interpreting Model Predictions," NIPS 2017. Compared in the case study.
- [D3](https://d3js.org) and [Flask](https://flask.palletsprojects.com)

<details>
<summary><strong>BibTeX</strong></summary>

```bibtex
@article{ming2019rulematrix,
  author  = {Yao Ming and Huamin Qu and Enrico Bertini},
  title   = {RuleMatrix: Visualizing and Understanding Classifiers with Rules},
  journal = {IEEE Transactions on Visualization and Computer Graphics},
  volume  = {25},
  number  = {1},
  pages   = {342--352},
  year    = {2019},
  doi     = {10.1109/TVCG.2018.2864812}
}

@misc{bashir2026docrulematrix,
  author       = {Muhammad Sajid Bashir},
  title        = {DocRuleMatrix: Visual Verification of AI-Extracted Invoice Data},
  howpublished = {Course project, 193.166 Visualisierung, TU Wien},
  year         = {2026}
}
```

</details>

The authors' code (MIT) served as a reference; no code was copied.


---

## Licence

[MIT](LICENSE). D3 is included under the ISC licence, see the notice in the same file.
