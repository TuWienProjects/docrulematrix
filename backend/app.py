"""
DocRuleMatrix - Flask Web Server and REST API
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

This module provides the HTTP API for DocRuleMatrix and serves the
interactive frontend visualization (D3.js + HTML5/SVG).
"""

import os
import sys
from flask import Flask, abort, jsonify, request, send_from_directory

# Ensure parent directory is on sys.path
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.data_loader import BENCHMARK, load_datasets
from backend.engine import RULE_DEFINITIONS
from backend.playground import build_playground

FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")

app = Flask(
    __name__,
    static_folder=FRONTEND_DIR,
    static_url_path="/static"
)

# Load all datasets on server startup
data_managers = load_datasets(BASE_DIR)
data_manager = data_managers[BENCHMARK]
playground = build_playground(BASE_DIR)


# ==============================================================================
# Frontend Static Routes
# ==============================================================================

@app.route("/")
def index():
    """Serves the main DocRuleMatrix interactive visualization interface."""
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/<path:path>")
def static_proxy(path):
    """Fallback proxy to serve frontend assets (css, js, vendor, etc.)."""
    file_path = os.path.join(FRONTEND_DIR, path)
    if os.path.exists(file_path):
        return send_from_directory(FRONTEND_DIR, path)
    return jsonify({"error": "Resource not found", "path": path}), 404


# ==============================================================================
# REST API Endpoints
# ==============================================================================

def current():
    """The dataset named in the request, by default the benchmark."""
    name = request.args.get("dataset") or BENCHMARK
    if name not in data_managers:
        abort(404)
    return data_managers[name]


@app.errorhandler(404)
def not_found(error):
    return jsonify({"error": "Not found", "path": request.path}), 404


def read_filters():
    """
    Reads the filters shared by all aggregate endpoints:
      split, route, rule, supplier, fault, search
      disabled: comma-separated rule IDs to ignore (what-if analysis)
    """
    args = request.args
    return {
        "split": args.get("split"),
        "route": args.get("route"),
        "rule_id": args.get("rule"),
        "supplier_id": args.get("supplier"),
        "fault_type": args.get("fault"),
        "search": args.get("search"),
        "disabled": [r for r in args.get("disabled", "").split(",") if r],
    }


@app.route("/api/datasets", methods=["GET"])
def get_datasets():
    """The datasets that can be selected with the parameter `dataset`."""
    return jsonify([{"id": key, "name": manager.dataset["name"]} for key, manager in data_managers.items()])


@app.route("/api/summary", methods=["GET"])
def get_summary():
    """Route counts, what-if comparison and manifest agreement."""
    return jsonify(current().get_summary(**read_filters()))


@app.route("/api/matrix", methods=["GET"])
def get_matrix():
    """Rule rows, attribute columns and cell counts."""
    return jsonify(current().get_matrix_data(**read_filters()))


@app.route("/api/sankey", methods=["GET"])
def get_sankey():
    """First-failure flow through the 13 rules."""
    return jsonify(current().get_sankey_data(**read_filters()))


@app.route("/api/support", methods=["GET"])
def get_support():
    """Triage counts per rule."""
    return jsonify(current().get_support_data(**read_filters()))


@app.route("/api/cooccurrence", methods=["GET"])
def get_cooccurrence():
    """Rule pairs that fail together and what each rule adds."""
    return jsonify(current().get_cooccurrence_data(**read_filters()))


@app.route("/api/invoices", methods=["GET"])
def get_invoices():
    """One table page. Also takes page (from 1) and page_size (1 to 200, default 20)."""
    # type=int makes Flask fall back to the default for values like "abc"
    page = request.args.get("page", 1, type=int)
    page_size = min(200, max(1, request.args.get("page_size", 20, type=int)))
    return jsonify(current().query_invoices(page=page, page_size=page_size, **read_filters()))


@app.route("/api/pdf/<string:invoice_id>", methods=["GET"])
def get_invoice_pdf(invoice_id):
    """Serves the source PDF of a known invoice."""
    detail = current().get_invoice_detail(invoice_id)
    if not detail or not detail["has_pdf"]:
        return jsonify({"error": "No PDF available"}), 404

    pdf_directory = os.path.join(current().data_dir, "pdf", detail["split"])
    pdf_filename = f"{invoice_id}.pdf"
    pdf_path = os.path.join(pdf_directory, pdf_filename)
    if not os.path.isfile(pdf_path):
        return jsonify({"error": "No PDF available"}), 404

    return send_from_directory(
        pdf_directory,
        pdf_filename,
        mimetype="application/pdf",
        as_attachment=False
    )


@app.route("/api/invoice/<string:invoice_id>", methods=["GET"])
def get_invoice_detail(invoice_id):
    """
    Returns full details, the 13-rule trace and the benchmark ground truth of a single invoice.
    """
    detail = current().get_invoice_detail(invoice_id)
    if detail is None:
        return jsonify({"error": f"Invoice '{invoice_id}' not found"}), 404
    if detail["has_pdf"]:
        detail["pdf_url"] = f"/api/pdf/{invoice_id}?dataset={request.args.get('dataset') or BENCHMARK}"
    return jsonify(detail)


@app.route("/api/suppliers", methods=["GET"])
def get_suppliers():
    """Returns the registered supplier master records."""
    return jsonify(list(current().suppliers.values()))


@app.route("/api/playground", methods=["GET"])
def get_playground():
    """The example invoice, its possible errors and the results of all combinations."""
    return jsonify(playground)


@app.route("/api/rules", methods=["GET"])
def get_rules():
    """Returns definitions and metadata for all 13 rules."""
    return jsonify(RULE_DEFINITIONS)


# ==============================================================================
# Main Entry Point
# ==============================================================================

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print("=" * 65)
    print(f"DocRuleMatrix Server starting at http://localhost:{port}")
    print("Institute of Visual Computing & Human-Centered Technology, TU Wien")
    print("=" * 65)
    app.run(host="0.0.0.0", port=port, debug=False)
