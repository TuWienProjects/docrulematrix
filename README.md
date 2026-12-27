<div align="center">

<img src="docs/assets/logo.svg" width="72" height="72" alt="">

# DocRuleMatrix

**AI can read your invoices. Would you pay what it read?**

A case study in checking AI-extracted invoice data with 13 clear rules and one picture.

[![Tests](https://github.com/TuWienProjects/docrulematrix/actions/workflows/tests.yml/badge.svg)](https://github.com/TuWienProjects/docrulematrix/actions/workflows/tests.yml)
[![Python](https://img.shields.io/badge/Python-3.9%2B-3776ab)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-REST%20API-444444)](https://flask.palletsprojects.com)
[![D3.js](https://img.shields.io/badge/D3.js-7.9.2-f97316)](https://d3js.org/)
[![Based on IEEE TVCG](https://img.shields.io/badge/Based%20on-IEEE%20TVCG%202019-0284c7)](https://doi.org/10.1109/TVCG.2018.2864812)
[![License: MIT](https://img.shields.io/badge/License-MIT-1f9d61)](LICENSE)

### [Live demo](https://tuwienprojects.github.io/docrulematrix/demo/index.html) · [Website](https://tuwienprojects.github.io/docrulematrix/) · [Documentation](https://tuwienprojects.github.io/docrulematrix/documentation.html)

[The problem](#1-the-business-problem) · [The gap](#2-the-gap) · [The solution](#3-the-solution) · [The science](#4-the-science-behind-it) · [Results](#5-results) · [Try it](#6-try-it) · [How it works](#7-how-it-works)

</div>

![Invoices fall through 13 rules and are sorted into Invalid, Human review and Pass](docs/assets/docrulematrix-demo.gif)

## 1. The business problem

A company receives invoices as PDFs and scans. Typing them in is slow, so AI reads them and returns neat data. Then somebody presses "pay".

Here is a scanned test invoice from this repository. Look at the VAT.

![A scanned invoice with subtotal 590.30, VAT 155.53 and total 740.83. The VAT should be 150.53, and the amounts do not add up. The invoice is marked invalid.](docs/assets/problem-invoice.gif)

The mistake is printed on the page. Even a perfect reader would copy it. And real readers are not perfect:

| What goes wrong | Evidence |
| :-- | :-- |
| **AI misreads values.** | In a test of eight AI models, the best one reached 92.7 % overall accuracy on scanned invoices. IBANs were read significantly worse than other fields. [[1]](#references) |
| **AI can "repair" the numbers.** | Researchers saw models change a line price, or invent a tax line, so that the sum matches the total. [[2]](#references) |
| **People trust the screen.** | Automation bias affects beginners and experts, and training does not prevent it. [[3]](#references) |
| **Fraud targets payments.** | The FBI received reports of $3.05 billion in losses from business email compromise in 2025. These scams target companies that work with suppliers and pay by transfer. [[4]](#references) |

## 2. The gap

| Usual approach | What it leaves open |
| :-- | :-- |
| Check everything by hand | The time AI was supposed to save |
| Trust the AI's confidence score | A model can be sure and wrong. The score doesn't tell you if the amounts add up. |
| Use a list of failed checks | It explains one invoice. It doesn't show which errors belong together, or which checks are useful. |
| Explain the AI model | That tells you why the model answered, not whether the invoice is right. |

**DocRuleMatrix fills the space between reading and paying.** It tests the data itself, gives a reason for each result, and shows the whole pile at once.

## 3. The solution

```mermaid
flowchart LR
    A["Invoice<br>PDF or scan"] --> B["AI reads it"]
    B --> C["13 fixed rules<br>same answer every time"]
    C --> I["Invalid<br>stop and correct"]
    C --> R["Human review<br>a person decides"]
    C --> P["Pass<br>no rule complains"]
    classDef invalid fill:#FF4136,stroke:#FF4136,color:#1b1d1f
    classDef review fill:#FFDC00,stroke:#FFDC00,color:#1b1d1f
    classDef pass fill:#2ad183,stroke:#2ad183,color:#1b1d1f
    class I invalid
    class R review
    class P pass
```

The project starts with the data that the AI step would deliver. The AI step itself is not part of it.

| Problem in the document or the data | Rule that notices it | Result |
| :-- | :-- | :-- |
| Amounts don't add up | Line totals, subtotal, VAT amount, grand total | Invalid |
| Required data is missing | Required fields | Invalid |
| The bank account is not the supplier's known one | Registry IBAN | Human review |
| A digit in an IBAN, business ID or reference is wrong | Check digits | Human review |
| The invoice arrived twice | Duplicate | Human review |
| The due date or tax rate is unusual | Due date, VAT rate | Human review |
| **The numbers add up, but they are not on the page** | PDF comparison | Human review |

The last row is the answer to AI that "repairs" numbers: arithmetic alone cannot catch it. It needs a PDF with a text layer.

### What you see

![Rule matrix: a stream of invoices on the left, 13 rules and 15 invoice fields in the middle, and failure bars on the right](docs/assets/technique-graph.png)

- **Left:** invoices flow past the rules and leave at the first one they fail.
- **Middle:** which rule reads which field. Connected dots are rules that catch the same mistake.
- **Right:** how often each rule fails. Grey means it had nothing to check.

You can also break an example invoice and watch who notices, switch rules off, filter, and open any invoice next to its PDF.

## 4. The science behind it

The picture adapts a published method:

> **RuleMatrix: Visualizing and Understanding Classifiers with Rules**<br>
> Yao Ming, Huamin Qu and Enrico Bertini, *IEEE Transactions on Visualization and Computer Graphics*, 2019. [doi:10.1109/TVCG.2018.2864812](https://doi.org/10.1109/TVCG.2018.2864812)

RuleMatrix explains a machine learning model as a matrix of rules. The authors tested it with nine people, who had no experience with this kind of model explanation. They answered **120 of 126** questions correctly (counted from Table 2 of the paper).

That is evidence for the **drawing**, not for this project. DocRuleMatrix has not had its own user study.

| | RuleMatrix | DocRuleMatrix |
| :-- | :-- | :-- |
| Rules come from | A trained model | Known facts about invoices |
| It answers | What did the model learn? | Is this invoice right, and are these the right checks? |
| Rules per record | One applies | Several can fail |
| Dots in a cell | Distribution of the data | Failures shared with another rule |
| New here | | Three results, "could not check", switching rules off, breaking an invoice |

## 5. Results

| Invoices | Invalid | Human review | Pass |
| :-: | :-: | :-: | :-: |
| **2,050** | **925** (45.1 %) | **835** (40.7 %) | **290** (14.1 %) |

- **Two rules never decide the result.** Without the IBAN check digits and the VAT amount check, no invoice changes route. Another rule catches the same invoices. Switch off the grand total as well, and 311 faulty invoices pass.
- **Mistakes come in pairs.** 419 invoices fail two rules, but only four different pairs occur.
- **Green needs a footnote.** 220 of the 290 passed invoices were not fully checked. The bar shows them hatched.

| Test against the expected results | Matches | Share |
| :-- | --: | --: |
| Benchmark | 2,050 of 2,050 | 100 % |
| Benchmark, without help from dataset labels | 1,844 of 2,050 | 90.0 % |
| Second dataset, up to four random errors per invoice | 1,000 of 1,000 | all |

There are 21 automated tests. One filter change takes 0.04 s of server time for 2,050 invoices and 1.0 s for 51,250 (measured once on a laptop).

> [!IMPORTANT]
> **What this doesn't prove.** All invoices are synthetic, the mistakes were planted, and no AI model was run. The tests show that the code follows its specification. They don't show how many real mistakes it would catch or how much money it would save.

## 6. Try it

**In the browser:** open the [live demo](https://tuwienprojects.github.io/docrulematrix/demo/index.html). Nothing to install. It has the same views and gives the same answers as the app.

**On your computer:** you need Python 3.9 or newer.

**Website and demo**, nothing to install:

```bash
git clone https://github.com/TuWienProjects/docrulematrix.git
cd docrulematrix
python scripts/update_site.py
python -m http.server 8000 -d public
```

Open <http://localhost:8000>.

**App with the live rule engine:**

```bash
pip install -r requirements.txt
python run.py
```

Open <http://localhost:5000>.

**Three things to try first**

1. Click the VAT on the example invoice. Two rules notice it.
2. Go to "Do we need all 13 rules?" and switch some off.
3. Search for `DEV-003` in the invoice list. It's the scan from the top of this page.

**Your own invoices:** put a file called `invoices_all.json` in a new folder in `data/`. Use `data/mixed/invoices_all.json` as a template, then restart the app. Three rules expect Finnish formats and tax rates.

## 7. How it works

```mermaid
flowchart LR
    A["Invoice data<br>data/"] --> B["13 rules<br>engine.py"]
    B --> C["Filter and count<br>data_loader.py"]
    C --> D["JSON API<br>app.py"]
    D --> E["Linked views<br>D3 and SVG"]
    E -- "click or filter" --> D
```

- **Exact money.** Amounts are `Decimal` values and must match to the cent. No floating point, no tolerance.
- **A reason for every result.** Each rule returns the value it found and the value it expected.
- **"Could not check" is a result too.** A rule without data to compare says so.
- **One filter for all views,** so two charts can't disagree.
- **The drawing doesn't grow with the data.** The browser draws about 700 shapes, however many invoices there are.
- **Readable with colour blindness.** In a simulation of red-green blindness, the colour difference between red and green is 34. It was 9 with the first green, and a test keeps it above 30.

<details>
<summary><strong>The 13 rules</strong></summary>

<br>

| No. | Rule | Condition | If it fails | Failures |
| --: | :-- | :-- | :-- | --: |
| 1 | `R_SCHEMA` | All mandatory fields and complete line items are present. | Invalid | 105 |
| 2 | `R_BID_CHECKSUM` | The Finnish business ID has a valid check digit. | Human review | 105 |
| 3 | `R_SUPPLIER_IBAN` | The IBAN equals the one in the supplier registry. | Human review | 209 |
| 4 | `R_IBAN_CHECKSUM` | The IBAN has valid check digits. | Human review | 105 |
| 5 | `R_REF_CHECKSUM` | The Finnish reference number has a valid check digit. | Human review | 105 |
| 6 | `R_DUE_DATE` | Due date = invoice date + payment term. | Human review | 104 |
| 7 | `R_LINE_ARITH` | Quantity × unit price = net, for each line. | Invalid | 304 |
| 8 | `R_SUBTOTAL` | Sum of the line nets = subtotal. | Invalid | 309 |
| 9 | `R_VAT_RATE` | Each rate is 0, 10, 13.5, 14, 24 or 25.5 %. | Human review | 106 |
| 10 | `R_VAT_CALC` | Base × rate = VAT for each rate, and the sum equals the VAT total. | Invalid | 105 |
| 11 | `R_TOTAL` | Subtotal + VAT = total. | Invalid | 416 |
| 12 | `R_DUPLICATE` | No other invoice has the same supplier and invoice number. | Human review | 106 |
| 13 | `R_GROUNDING` | Key values occur in the text layer of the source PDF. | Human review | 100 |

Known simplification: `R_VAT_RATE` doesn't look at the invoice date.

</details>

<details>
<summary><strong>The data</strong></summary>

<br>

| | Benchmark | Mixed errors |
| :-- | :-- | :-- |
| Invoices | 2,050 | 1,000 |
| Errors | One planted fault per invoice at most | Zero to four random errors, freely combined |
| PDFs | 150 (120 with text, 30 scans) | None |

The benchmark has 100 Dev and 50 Holdout invoices with PDFs, and 1,900 fixtures without PDFs. The registry holds 15 fictional suppliers.

Some results need a label from the dataset, and the app marks them: 100 duplicates refer to originals outside the dataset, 100 grounding faults have no PDF, and in 6 duplicate pairs both records are identical.

</details>

<details>
<summary><strong>Folders and API</strong></summary>

<br>

```text
backend/      engine.py (rules), data_loader.py (filter, counts), app.py (API)
frontend/     one JavaScript file per view, D3 included, no build step
data/         one folder per dataset
docs/         source of the website and the full documentation
documents/    tutorial: how to change a rule or a view
scripts/      validation, dataset generators, website build
tests/        engine, API and demo tests
```

| GET | Returns |
| :-- | :-- |
| `/api/summary` | Counts per result, before and after switching rules off |
| `/api/matrix`, `/api/sankey`, `/api/support`, `/api/cooccurrence` | Data for each view |
| `/api/invoices`, `/api/invoice/<id>`, `/api/pdf/<id>` | The list, one invoice with its results, its PDF |
| `/api/playground` | The example invoice with all 512 combinations of its mistakes |
| `/api/datasets`, `/api/rules`, `/api/suppliers` | Reference data |

</details>

**Tests**

```bash
python -m unittest discover tests
python scripts/validate_rules.py
```

**Learn more:** the [tutorial](documents/WORKSHOP_TUTORIAL.md) shows how to change a rule. The [documentation](https://tuwienprojects.github.io/docrulematrix/documentation.html) covers every view and rule.

## References

1. D. Berghaus, A. Berger, L. Hillebrand, K. Cvejoski and R. Sifa, "Multi-Modal Vision vs. Text-Based Parsing: Benchmarking LLM Strategies for Invoice Processing," 2025 (preprint). [arXiv:2509.04469](https://arxiv.org/abs/2509.04469)
2. Y. Wang et al., "From Recognition to Reasoning: Benchmarking and Enhancing MLLMs on Real-World Receipt Document Understanding," 2026 (preprint), section 5.3. [arXiv:2605.22413](https://arxiv.org/abs/2605.22413)
3. R. Parasuraman and D. H. Manzey, "Complacency and Bias in Human Use of Automation," *Human Factors*, 2010. [doi:10.1177/0018720810376055](https://doi.org/10.1177/0018720810376055)
4. FBI Internet Crime Complaint Center, *2025 IC3 Annual Report*. [ic3.gov](https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf)
5. Y. Ming, H. Qu and E. Bertini, "RuleMatrix," *IEEE TVCG*, vol. 25, no. 1, pp. 342–352, 2019. [doi:10.1109/TVCG.2018.2864812](https://doi.org/10.1109/TVCG.2018.2864812). The authors' [code](https://github.com/rulematrix/rule-matrix-py) (MIT) was a reference; none of it was copied.

## About

Solo project by [Muhammad Sajid Bashir](https://sajidbashir24h.github.io/) for the Visualization course at TU Wien, 2026. [MIT](LICENSE) licence; D3 is included under the ISC licence.
