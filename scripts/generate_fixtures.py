import os
import json
import random
from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime, timedelta
import pandas as pd

random.seed(20261102)

with open('data/benchmark/suppliers.json', encoding='utf-8') as f:
    suppliers_list = json.load(f)
    suppliers = {s['supplier_id']: s for s in suppliers_list}

df_manifest = pd.read_csv('data/benchmark/manifest.csv')
fixtures_df = df_manifest[df_manifest['set'] == 'fixture'].copy()

os.makedirs('data/benchmark/fixtures', exist_ok=True)

# Helper references for generation
BUYERS = [
    {
        "name": "Esimerkkisatama Oy",
        "business_id": "1583116-5",
        "customer_id": "ASK-1000",
        "address": ["Esimerkkikuja 91", "00100 Helsinki, Finland"]
    },
    {
        "name": "Harjoituspolku Palvelut Oy",
        "business_id": "4485107-7",
        "customer_id": "ASK-1017",
        "address": ["Näytekatu 5", "33100 Tampere, Finland"]
    },
    {
        "name": "Testikallio Logistiikka Oy",
        "business_id": "2918475-1",
        "customer_id": "ASK-1025",
        "address": ["Logistiikkatie 12", "20100 Turku, Finland"]
    }
]

ITEM_CATALOG = [
    ("Stapler / Nitoja", Decimal("4.50"), "pcs"),
    ("Toner cartridge / Tulostinvärikasetti", Decimal("89.90"), "pcs"),
    ("Binders / Kansiot", Decimal("2.40"), "pcs"),
    ("Office paper A4 / Toimistopaperi A4", Decimal("6.20"), "box"),
    ("Cleaning service / Siivouspalvelu", Decimal("45.00"), "h"),
    ("Maintenance work / Huoltotyö", Decimal("65.00"), "h"),
    ("IT Consulting / IT-konsultointi", Decimal("120.00"), "h"),
    ("Shipping box / Pahvilaatikko", Decimal("1.80"), "pcs"),
    ("Packaging tape / Pakkausteippi", Decimal("3.20"), "pcs"),
    ("Coffee beans / Kahvipavut 1kg", Decimal("18.50"), "bag"),
]

def generate_reference(num):
    s = f"2026{num:05d}"
    weights = [7, 3, 1]
    total = sum(int(d) * weights[i % 3] for i, d in enumerate(reversed(s)))
    check = (10 - (total % 10)) % 10
    return f"{s}{check}"

def D(v):
    return Decimal(str(v))

def generate_fixture_record(row, idx):
    row_id = row['id']
    supp_id = row['supplier_id']
    supp = suppliers[supp_id]
    n_lines = int(row['n_lines']) if pd.notna(row['n_lines']) else 3
    vat_rates_str = str(row['vat_rates']) if pd.notna(row['vat_rates']) else '25.5'
    rates_pool = [D(r) for r in vat_rates_str.split('|')]
    fault_type = row['fault_type']
    expected_route = row['expected_route']
    expected_rules = str(row['expected_failed_rules']).split('|') if pd.notna(row['expected_failed_rules']) else []
    duplicate_of = row['duplicate_of'] if pd.notna(row['duplicate_of']) else None

    # Base dates
    base_date = datetime(2026, 1, 1) + timedelta(days=(idx % 300))
    terms = random.choice([14, 21, 30])
    due_date = base_date + timedelta(days=terms)
    deliv_date = base_date - timedelta(days=random.randint(1, 5))

    # Buyer
    buyer = random.choice(BUYERS)

    # Base Lines
    lines = []
    # If missed_line fault, we generate n_lines + 1, calculate totals, then drop line 0 from lines
    gen_lines_count = n_lines + 1 if fault_type == 'missed_line' else n_lines
    for l_idx in range(gen_lines_count):
        desc, unit_price, unit = ITEM_CATALOG[(idx + l_idx) % len(ITEM_CATALOG)]
        qty = Decimal(random.randint(1, 10))
        rate = rates_pool[l_idx % len(rates_pool)]
        net = (qty * unit_price).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        vat_amount = (net * rate / Decimal('100')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        gross = (net + vat_amount).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        lines.append({
            "description": desc,
            "qty": str(qty),
            "unit": unit,
            "unit_price": str(unit_price),
            "vat_rate": str(rate),
            "net": str(net),
            "vat_amount": str(vat_amount),
            "gross": str(gross)
        })

    # Vat summary and totals
    subtotal = sum(D(l['net']) for l in lines)
    # Group vat by rate
    vat_by_rate = {}
    for l in lines:
        r = D(l['vat_rate'])
        vat_by_rate[r] = vat_by_rate.get(r, Decimal('0')) + D(l['net'])

    vat_summary = []
    vat_total = Decimal('0')
    for r, base in sorted(vat_by_rate.items()):
        vat = (base * r / Decimal('100')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        vat_summary.append({
            "rate": str(r),
            "base": str(base),
            "vat": str(vat)
        })
        vat_total += vat

    total = (subtotal + vat_total).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)

    # Invoice base object
    inv_number = f"FX-{2026000 + idx}"
    seller = {
        "name": supp['name'],
        "business_id": supp['business_id'],
        "vat_id": supp['vat_id'],
        "address": ["Teollisuuskatu 10", "00100 Helsinki, Finland"],
        "email": f"laskutus@{supp_id.lower()}.example"
    }
    payment = {
        "recipient": supp['name'],
        "iban": supp['iban'],
        "bic": supp['bic'],
        "reference": generate_reference(idx + 100)
    }

    # Now apply fault
    fault_obj = None
    grounded = True
    text_layer = True

    if fault_type == 'total_off':
        delta = Decimal('1.00')
        orig = str(total)
        total = (total + delta).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        fault_obj = {
            "type": "total_off",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "total", "original": orig, "delta": str(delta)}
        }
    elif fault_type == 'decimal_shift':
        orig = str(total)
        total = (total * Decimal('10')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        fault_obj = {
            "type": "decimal_shift",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "total", "original": orig, "shift": 1}
        }
    elif fault_type == 'subtotal_off':
        delta = Decimal('5.00')
        orig = str(subtotal)
        subtotal = (subtotal + delta).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        fault_obj = {
            "type": "subtotal_off",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "subtotal", "original": orig, "delta": str(delta)}
        }
    elif fault_type == 'vat_total_off':
        delta = Decimal('5.00')
        orig = str(vat_total)
        vat_total = (vat_total + delta).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        # also modify vat_summary[0]['vat'] so sum(summary) matches vat_total, but summary.vat != base * rate / 100
        vs_vat = (D(vat_summary[0]['vat']) + delta).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        vat_summary[0]['vat'] = str(vs_vat)
        fault_obj = {
            "type": "vat_total_off",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "vat_total", "original": orig, "delta": str(delta)}
        }
    elif fault_type == 'line_net_off':
        delta = Decimal('5.00')
        orig = lines[0]['net']
        lines[0]['net'] = str((D(orig) + delta).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
        fault_obj = {
            "type": "line_net_off",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "lines[0].net", "original": orig, "delta": str(delta)}
        }
    elif fault_type == 'qty_misread':
        orig = lines[0]['qty']
        lines[0]['qty'] = str(int(D(orig)) + 1)
        fault_obj = {
            "type": "qty_misread",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "lines[0].qty", "original": orig, "changed_to": lines[0]['qty']}
        }
    elif fault_type == 'unit_price_misread':
        orig = lines[0]['unit_price']
        lines[0]['unit_price'] = str((D(orig) + Decimal('10.00')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
        fault_obj = {
            "type": "unit_price_misread",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "lines[0].unit_price", "original": orig, "changed_to": lines[0]['unit_price']}
        }
    elif fault_type == 'missed_line':
        missed = lines.pop(0)
        fault_obj = {
            "type": "missed_line",
            "expected_failed_rules": expected_rules,
            "detail": {"missed_line": missed}
        }
    elif fault_type == 'missing_field':
        payment['iban'] = None
        fault_obj = {
            "type": "missing_field",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "payment.iban"}
        }
    elif fault_type == 'iban_digit':
        orig = payment['iban']
        # Corrupt one digit in IBAN
        parts = list(orig)
        for i in range(len(parts)-1, -1, -1):
            if parts[i].isdigit():
                parts[i] = str((int(parts[i]) + 1) % 10)
                break
        payment['iban'] = "".join(parts)
        fault_obj = {
            "type": "iban_digit",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "payment.iban", "original": orig, "changed_to": payment['iban']}
        }
    elif fault_type == 'iban_changed':
        orig = payment['iban']
        # Choose a different supplier's valid IBAN
        other_supp_id = "S01" if supp_id != "S01" else "S02"
        payment['iban'] = suppliers[other_supp_id]['iban']
        fault_obj = {
            "type": "iban_changed",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "payment.iban", "original": orig, "changed_to": payment['iban'], "note": "checksum-valid but differs from supplier master data"}
        }
    elif fault_type == 'reference_digit':
        orig = payment['reference']
        corrupt_last = str((int(orig[-1]) + 1) % 10)
        payment['reference'] = orig[:-1] + corrupt_last
        fault_obj = {
            "type": "reference_digit",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "payment.reference", "original": orig, "changed_to": payment['reference']}
        }
    elif fault_type == 'ytunnus_digit':
        orig = seller['business_id']
        parts = orig.split('-')
        corrupt_check = str((int(parts[1]) + 1) % 10)
        seller['business_id'] = f"{parts[0]}-{corrupt_check}"
        fault_obj = {
            "type": "ytunnus_digit",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "seller.business_id", "original": orig, "changed_to": seller['business_id']}
        }
    elif fault_type == 'due_date_mismatch':
        orig = due_date.strftime('%Y-%m-%d')
        due_date = due_date + timedelta(days=3)
        fault_obj = {
            "type": "due_date_mismatch",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "due_date", "original": orig, "shift_days": 3}
        }
    elif fault_type == 'vat_rate_unknown':
        orig_rates = [l['vat_rate'] for l in lines]
        for l in lines:
            l['vat_rate'] = '22'
            # recompute net and vat consistently
            q = D(l['qty'])
            p = D(l['unit_price'])
            l['net'] = str((q * p).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
            l['vat_amount'] = str((D(l['net']) * Decimal('22') / Decimal('100')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
            l['gross'] = str((D(l['net']) + D(l['vat_amount'])).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
        subtotal = sum(D(l['net']) for l in lines)
        calc_vat = (subtotal * Decimal('22') / Decimal('100')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        vat_summary = [{"rate": "22", "base": str(subtotal), "vat": str(calc_vat)}]
        vat_total = calc_vat
        total = (subtotal + vat_total).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        fault_obj = {
            "type": "vat_rate_unknown",
            "expected_failed_rules": expected_rules,
            "detail": {"field": "lines[*].vat_rate", "original": orig_rates, "changed_to": "22", "note": "totals recomputed consistently"}
        }
    elif fault_type == 'duplicate':
        fault_obj = {
            "type": "duplicate",
            "expected_failed_rules": expected_rules,
            "detail": {"duplicate_of": duplicate_of, "note": "identical content re-issued under a new file"}
        }
    elif fault_type == 'ungrounded_consistent':
        grounded = False
        text_layer = False
        fault_obj = {
            "type": "ungrounded_consistent",
            "expected_failed_rules": expected_rules,
            "detail": {"note": "OCR values consistent but not grounded in PDF text layer"}
        }

    invoice_doc = {
        "id": row_id,
        "set": "fixture",
        "group": None,
        "group_name": row['layout'],
        "supplier_id": supp_id,
        "supplier_name": supp['name'],
        "layout": row['layout'],
        "language": row['language'],
        "document_type": "invoice",
        "degraded": False,
        "text_layer": text_layer,
        "grounded": grounded,
        "generator_version": "1.0.0",
        "seed": 20261102,
        "expected_route": expected_route,
        "fault": fault_obj,
        "duplicate_of": duplicate_of,
        "line_vat_rounding_diff": str(row['line_vat_rounding_diff']) if pd.notna(row['line_vat_rounding_diff']) else None,
        "note": "Synthetic fixture invoice generated for TU Wien visualization DocRuleMatrix",
        "invoice": {
            "document_type": "invoice",
            "language": row['language'],
            "invoice_number": inv_number,
            "invoice_date": base_date.strftime('%Y-%m-%d'),
            "due_date": due_date.strftime('%Y-%m-%d'),
            "delivery_date": deliv_date.strftime('%Y-%m-%d'),
            "payment_terms_days": terms,
            "order_ref": f"PO-{random.randint(1000, 9999)}",
            "currency": "EUR",
            "seller": seller,
            "buyer": buyer,
            "lines": lines,
            "payment": payment,
            "vat_summary": vat_summary,
            "subtotal": str(subtotal),
            "vat_total": str(vat_total),
            "total": str(total)
        }
    }
    return invoice_doc

fixtures_output_path = 'data/benchmark/fixtures/fixtures.jsonl'
records = []
for idx, (_, row) in enumerate(fixtures_df.iterrows()):
    rec = generate_fixture_record(row, idx)
    records.append(rec)

with open(fixtures_output_path, 'w', encoding='utf-8') as f:
    for r in records:
        f.write(json.dumps(r, ensure_ascii=False) + '\n')

print(f"Successfully generated {len(records)} fixtures in {fixtures_output_path}!")
