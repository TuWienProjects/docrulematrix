# DocRuleMatrix tutorial

How the project works, from the invoice to the picture. For readers who want to change a rule or a view.

Muhammad Sajid Bashir · TU Wien 193.166 Visualisierung (2026W)

**Contents:** [1. The problem](#1-the-problem) · [2. The paper](#2-the-paper) · [3. The rules](#3-the-rules) · [4. The data](#4-the-data) · [5. From data to views](#5-from-data-to-views) · [6. Exercises](#6-exercises)

To follow along, start the app with `python run.py` and open <http://localhost:5000>. The [README](../README.md#6-quickstart) explains the installation and how to open the website.

## 1. The problem

A small company would like AI to read its invoices, because typing the numbers by hand is slow. But a wrong IBAN or total costs money, so it can't trust the AI blindly. DocRuleMatrix checks the data with 13 fixed rules before anything is paid, and shows a person where to look.

An extractor turns an invoice into JSON. If it misreads a digit, the JSON still looks fine. Many such errors can be found without the document, because invoice data is redundant: line amounts add up to a subtotal, and account numbers contain check digits.

Take DEV-003:

| | In the invoice data | Correct value |
| :-- | --: | --: |
| Subtotal | €590.30 | €590.30 |
| VAT 25.5 % | **€155.53** | €150.53 |
| Total | €740.83 | €740.83 |

Two rules fail: `R_VAT_CALC`, because 590.30 × 0.255 = 150.53, and `R_TOTAL`, because 590.30 + 155.53 = 745.83. The total fits the correct VAT, so the VAT amount is the error.

## 2. The paper

> Y. Ming, H. Qu, and E. Bertini, "RuleMatrix: Visualizing and Understanding Classifiers with Rules," IEEE TVCG, vol. 25, no. 1, pp. 342–352, Jan. 2019. [doi:10.1109/TVCG.2018.2864812](https://doi.org/10.1109/TVCG.2018.2864812)

RuleMatrix explains a trained classifier. It learns a rule list that imitates the model (SBRL) and draws it as a matrix with rules as rows and features as columns. In this project the rules are the decision itself, so nothing has to be imitated.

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

## 3. The rules

| No. | Rule | Condition | If it fails | Failures |
| --: | :-- | :-- | :-- | --: |
| 1 | `R_SCHEMA` | All mandatory fields and complete line items are present. | Invalid | 105 |
| 2 | `R_BID_CHECKSUM` | The Finnish business ID (Y-tunnus) has a valid MOD-11 check digit. | Human review | 105 |
| 3 | `R_SUPPLIER_IBAN` | The payment IBAN equals the one in the supplier registry. | Human review | 209 |
| 4 | `R_IBAN_CHECKSUM` | The payment IBAN passes ISO 7064 MOD-97-10. | Human review | 105 |
| 5 | `R_REF_CHECKSUM` | The Finnish reference number has a valid 7-3-1 check digit. | Human review | 105 |
| 6 | `R_DUE_DATE` | Due date = invoice date + payment term. | Human review | 104 |
| 7 | `R_LINE_ARITH` | Quantity × unit price = net, for each line, rounded to cents. | Invalid | 304 |
| 8 | `R_SUBTOTAL` | Sum of the line nets = subtotal. | Invalid | 309 |
| 9 | `R_VAT_RATE` | Each rate is 0, 10, 13.5, 14, 24 or 25.5 %. | Human review | 106 |
| 10 | `R_VAT_CALC` | Base × rate = VAT for each rate, and the sum equals the VAT total. | Invalid | 105 |
| 11 | `R_TOTAL` | Subtotal + VAT = total. | Invalid | 416 |
| 12 | `R_DUPLICATE` | No other invoice has the same supplier and invoice number. | Human review | 106 |
| 13 | `R_GROUNDING` | Key values occur in the text layer of the source PDF. | Human review | 100 |

**Routes.** All rules run on every invoice. If a hard rule fails, the invoice is Invalid. If only audit rules fail, it goes to Human review. In the Benchmark no invoice fails both kinds. In the Mixed errors dataset 275 invoices do, and all of them are Invalid.

**Money.** Binary floats cannot represent 0.10 exactly, so `0.1 + 0.2 == 0.3` is false in Python. All amounts are `Decimal` values, rounded with `ROUND_HALF_UP` and compared to the cent.

**Business ID.** Multiply the seven digits by 7, 9, 10, 5, 8, 4, 2 and add the products. Take the remainder of a division by 11. Remainder 0 gives check digit 0, remainder 1 is not allowed, and every other remainder r gives 11 − r.

**IBAN.** Move the first four characters to the end, replace letters by numbers (A = 10 to Z = 35) and divide by 97. The remainder must be 1. This finds typing errors, but it does not show who owns the account. That is what `R_SUPPLIER_IBAN` is for.

**Reference number.** Multiply the digits from right to left by 7, 3, 1, 7, 3, 1 and so on, without the check digit. The check digit fills the sum up to the next multiple of 10.

**VAT rate.** The rule accepts 0, 10, 13.5, 14, 24 and 25.5 % and ignores the invoice date. Finland replaced 14 % by 13.5 % on 1 January 2026, but the synthetic data still uses 14 % after that date.

### Results that need a label

Each rule result has a `basis` that says where it comes from:

| Basis | Meaning |
| :-- | :-- |
| `computed` | Follows from the invoice, the registry, the duplicate index or the PDF text |
| `assisted` | The index found the pair; the dataset label says which record is the copy |
| `annotation` | Only the dataset label supports the result |
| `not_checkable` | The input for the rule is missing |

- `R_DUPLICATE` finds 6 pairs with the same supplier and invoice number. Both records are identical, so their results are `assisted`. Another 100 fixtures refer to originals outside the dataset (`annotation`).
- `R_GROUNDING` searches the PDF text for the invoice number, IDs, dates, line nets, subtotal and total. 120 PDFs have text, and all of them pass. 30 PDFs are scans, and fixtures have no PDF (`not_checkable`). The 100 failures come from labels (`annotation`).

## 4. The data

Each folder in `data/` is one dataset:

```text
data/
  benchmark/              main dataset, 2,050 invoices
  mixed/                  second dataset, 1,000 invoices
  example_invoice.json    the invoice for "Break an invoice"
```

When the server starts, `load_datasets()` in `data_loader.py` loads `benchmark` first and then every other folder that contains an `invoices_all.json`. To add your own dataset, put a folder beside them and restart the app. The [README](../README.md#53-add-your-own-dataset) lists the optional files.

### Benchmark

This dataset is synthetic and simulates AI extractor output. No extractor was run. It has 100 Dev, 50 Holdout and 1,900 fixture invoices. The 20 labels are 17 faults and 3 fault-free groups:

| Label | Meaning | Failed rules | Route | Invoices |
| :-- | :-- | :-- | :-- | --: |
| `total_off` | Total changed | `R_TOTAL` | Invalid | 106 |
| `decimal_shift` | Decimal point of the total moved | `R_TOTAL` | Invalid | 100 |
| `subtotal_off` | Subtotal changed | `R_SUBTOTAL`, `R_TOTAL` | Invalid | 105 |
| `vat_total_off` | VAT total changed | `R_VAT_CALC`, `R_TOTAL` | Invalid | 105 |
| `line_net_off` | Net of one line changed | `R_LINE_ARITH`, `R_SUBTOTAL` | Invalid | 104 |
| `qty_misread` | Quantity misread | `R_LINE_ARITH` | Invalid | 100 |
| `unit_price_misread` | Unit price misread | `R_LINE_ARITH` | Invalid | 100 |
| `missed_line` | One line missing | `R_SUBTOTAL` | Invalid | 100 |
| `missing_field` | Mandatory field missing | `R_SCHEMA` | Invalid | 105 |
| `iban_digit` | One IBAN digit changed | `R_SUPPLIER_IBAN`, `R_IBAN_CHECKSUM` | Human review | 105 |
| `iban_changed` | Valid IBAN of another account | `R_SUPPLIER_IBAN` | Human review | 104 |
| `ytunnus_digit` | Business ID digit changed | `R_BID_CHECKSUM` | Human review | 105 |
| `reference_digit` | Reference number digit changed | `R_REF_CHECKSUM` | Human review | 105 |
| `due_date_mismatch` | Due date does not match the term | `R_DUE_DATE` | Human review | 104 |
| `vat_rate_unknown` | VAT rate not used in Finland | `R_VAT_RATE` | Human review | 106 |
| `duplicate` | Copy of another invoice | `R_DUPLICATE` | Human review | 106 |
| `ungrounded_consistent` | Consistent values that are not in the document | `R_GROUNDING` | Human review | 100 |
| `none` | No fault (Dev and Holdout) | – | Pass | 90 |
| `clean_control` | No fault (fixtures) | – | Pass | 100 |
| `rounding_control` | No fault, amounts that need careful rounding | – | Pass | 100 |

`python scripts/validate_rules.py` compares every result with the manifest of its dataset. All 2,050 match. Without any label, 1,844 (90.0 %) match. This is a deterministic conformance test against the manifests, not an accuracy for unseen invoices.

### Mixed errors

This dataset has 1,000 generated invoices with zero to four random errors each. In the Benchmark only 4 pairs of rules fail together. Here the errors combine freely, and 66 different pairs occur. The invoices have no PDFs and no labels, so every result comes from the invoice itself. `scripts/generate_mixed_dataset.py` creates them.

## 5. From data to views

`data_loader.py` runs all rules once when the server starts. For each request, `_select()` applies the filters, and every view counts the same selected invoices. This keeps the views consistent. The last few selections are kept, because all views ask for the same one.

If rules are switched off (`disabled=R_TOTAL,R_VAT_CALC`), `_select()` drops their failures and calculates the route again.

**Demo without a server** (`static_api.js`). GitLab Pages cannot run Python. For the demo, `scripts/update_site.py` stores the rule results as JSON, and `static_api.js` does the work of `_select()` in the browser. `tests/test_static_demo.py` compares its answers with the Flask API.

**Data flow** (`sankey_view.js`). The scale is `scaleLinear().domain([0, total]).range([0, flowWidth])`. Starting at zero matters: with a minimum width added, 100 invoices would look like far more than 5 % of 2,050.

**Matrix** (`matrix_view.js`). The columns are 15 invoice fields, listed in `INVOICE_FIELDS` in `engine.py`. `RULE_FIELDS` says which of them each rule reads, and a test changes every field to check that list. A filled cell means that the rule reads the field. The size of the dot shows how many failures also fail another rule reading the same field. In the `R_TOTAL` row, 105 of 416 failures are shared through the subtotal and 105 through the VAT total. For the remaining 206, only the total is wrong.

**Break an invoice** (`playground_view.js`, `playground.py`). The backend runs the 13 rules for all 512 combinations of nine misread values and sends the results. The browser only looks them up, so there is no second copy of the rules.

**Opening** (`feed_view.js`). Up to 36 small pages are picked evenly from the flow data, so each group gets its share. The first page passes every rule and uncovers the rows. The browser setting for reduced motion switches the opening off. With `?feed=3000` in the address, the page shows the moment after 3 seconds as a still picture; the GIF is made from such pictures.

**Transitions** (`motion.js`). Every mark has a key. When a view is redrawn, a mark starts at its old position and size and moves to the new one.

**Bars** (`support_view.js`). Green means "passes this rule", not "passes overall". Grey means "not checkable".

**Overlap and what-if** (`overlap_view.js`). The area of a square stands for the number of invoices that fail both rules. Beside each switch, "104 of 209" means that 209 invoices fail the rule and 104 of them would change route without it.

**Inspector** (`app.js`). Rule results, extracted JSON and PDF are shown side by side. Each failed rule shows the value in the invoice data beside the value it was compared with: calculated by the rule, taken from the supplier list, or a condition. A difference shows that values do not fit together, not which one is wrong. The box "Known answer (test data only)" holds the correct result, which is known because the errors were put in on purpose. No rule reads it. A real extractor would not deliver it.

## 6. Exercises

**Compare the datasets.** Choose "Mixed errors" under Dataset and look at the pairs of rules under the graph. Many more squares are filled than in the Benchmark. Which rules still never fail together?

**Find the redundant rules.** Switch off `R_IBAN_CHECKSUM` and `R_VAT_CALC` under "Do we need all 13 rules?". No route changes. Now switch off `R_TOTAL` as well: 311 invoices change route. Without `R_VAT_CALC`, `R_TOTAL` was the only rule left that caught the wrong VAT amounts.

**Break an invoice.** Save this as `try_fault.py` in the project folder and run it:

```python
import copy
from backend.data_loader import InvoiceDataManager
from backend.engine import evaluate_invoice_document

data = InvoiceDataManager.get_instance()
doc = copy.deepcopy(data.doc_index["DEV-001"])
doc["invoice"]["payment"]["reference"] = "202642526"  # the correct last digit is 5

result = evaluate_invoice_document(doc, data.suppliers)
print(result["route"], result["failed_rules"])  # Human review ['R_REF_CHECKSUM']
```

**Make the VAT rule date-aware.** Accept 14 % only until 31 December 2025 and 13.5 % only from 1 January 2026. Run the validator. Which invoices no longer match, and is the rule or the data wrong?

