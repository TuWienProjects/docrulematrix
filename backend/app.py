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
from flask import Flask, jsonify, request, send_from_directory, render_template

# Ensure parent directory is on sys.path
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.data_loader import InvoiceDataManager
from backend.engine import RULE_DEFINITIONS

FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")

app = Flask(
    __name__,
    static_folder=FRONTEND_DIR,
    static_url_path="/static"
)

# Initialize data manager singleton on server startup
data_manager = InvoiceDataManager.get_instance(BASE_DIR)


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

@app.route("/api/summary", methods=["GET"])
def get_summary():
    """Returns top-level KPIs, triage counts, and agreement rate."""
    split = request.args.get("split", "all")
    return jsonify(data_manager.get_summary(split))


@app.route("/api/matrix", methods=["GET"])
def get_matrix():
    """Returns rule rows and feature columns for the Rule Matrix grid."""
    split = request.args.get("split", "all")
    return jsonify(data_manager.get_matrix_data(split))


@app.route("/api/sankey", methods=["GET"])
def get_sankey():
    """Returns sequential stream flow data for the Sankey diagram."""
    split = request.args.get("split", "all")
    return jsonify(data_manager.get_sankey_data(split))


@app.route("/api/support", methods=["GET"])
def get_support():
    """Returns Traffic-Light Triage (Red/Yellow/Green) support bar glyph data."""
    split = request.args.get("split", "all")
    return jsonify(data_manager.get_support_data(split))


@app.route("/api/invoices", methods=["GET"])
def get_invoices():
    """
    Returns filtered and paginated invoices for the Details-on-Demand data table.
    Supports query parameters:
      - route: 'all', 'Pass', 'Human review', 'Invalid'
      - rule: specific rule ID (e.g. 'R_TOTAL')
      - supplier: supplier ID (e.g. 'S01')
      - fault: fault mode type
      - split: 'all', 'dev', 'holdout', 'fixtures'
      - search: free text search string
      - page: page number (1-indexed, default 1)
      - page_size: items per page (default 20)
    """
    route = request.args.get("route")
    rule_id = request.args.get("rule")
    supplier_id = request.args.get("supplier")
    fault_type = request.args.get("fault")
    split = request.args.get("split")
    search = request.args.get("search")
    page = int(request.args.get("page", 1))
    page_size = int(request.args.get("page_size", 20))

    result = data_manager.query_invoices(
        route=route,
        rule_id=rule_id,
        supplier_id=supplier_id,
        fault_type=fault_type,
        split=split,
        search=search,
        page=page,
        page_size=page_size
    )
    return jsonify(result)


@app.route("/api/invoice/<string:invoice_id>", methods=["GET"])
def get_invoice_detail(invoice_id):
    """
    Returns full details, extracted JSON, OCR grounding metadata,
    and 13-rule validation trace audit for a single invoice.
    """
    detail = data_manager.get_invoice_detail(invoice_id)
    if detail is None:
        return jsonify({"error": f"Invoice '{invoice_id}' not found"}), 404
    return jsonify(detail)


@app.route("/api/suppliers", methods=["GET"])
def get_suppliers():
    """Returns the registered supplier master records."""
    return jsonify(list(data_manager.suppliers.values()))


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
