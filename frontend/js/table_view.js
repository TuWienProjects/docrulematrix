/**
 * DocRuleMatrix - Details-on-Demand Data Table View (D3.js / DOM)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Implements the interactive Details-on-Demand table (TVCG Fig. 1D):
 * - Displays filtered invoices with live triage routes and failed rules.
 * - Supports pagination, searching, and sorting.
 * - Opens an inspection drawer showing the 13-rule validation audit trace
 *   and raw extracted JSON/OCR metadata.
 */

class TableView {
  constructor(tableContainerId, options = {}) {
    this.container = document.querySelector(tableContainerId);
    this.options = Object.assign({
      onPageChange: () => {},
      onInspectInvoice: () => {}
    }, options);
    this.data = null;
  }

  setData(tableData) {
    this.data = tableData;
    this.render();
  }

  render() {
    if (!this.container || !this.data) return;

    const { total, page, page_size, total_pages, items } = this.data;

    // Header count
    const countLabel = document.getElementById("table-count-label");
    if (countLabel) {
      const startItem = total === 0 ? 0 : (page - 1) * page_size + 1;
      const endItem = Math.min(page * page_size, total);
      countLabel.textContent = `Showing ${startItem.toLocaleString()} - ${endItem.toLocaleString()} of ${total.toLocaleString()} invoices`;
    }

    // Table body
    const tbody = this.container.querySelector("tbody");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (items.length === 0) {
      const emptyRow = document.createElement("tr");
      emptyRow.innerHTML = `
        <td colspan="11" style="text-align: center; padding: 30px; color: #64748b;">
          No invoices match the current filter criteria.
        </td>
      `;
      tbody.appendChild(emptyRow);
      return;
    }

    items.forEach((item) => {
      const tr = document.createElement("tr");
      tr.className = "table-row";
      tr.dataset.id = item.id;

      // Format currency
      const subtotalFmt = parseFloat(item.subtotal || 0).toLocaleString("fi-FI", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const vatFmt = parseFloat(item.vat_total || 0).toLocaleString("fi-FI", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const totalFmt = parseFloat(item.total || 0).toLocaleString("fi-FI", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      // Route badge class
      let routeClass = "route-pass";
      if (item.route === "Invalid") routeClass = "route-invalid";
      else if (item.route === "Human review") routeClass = "route-review";

      // Failed rule chips
      let chipsHtml = "";
      if (!item.failed_rules || item.failed_rules.length === 0) {
        chipsHtml = `<span style="color: #15803d; font-size: 11px;">✓ None (Clean)</span>`;
      } else {
        chipsHtml = item.failed_rules.map(r => {
          const isInv = ["R_SCHEMA", "R_LINE_ARITH", "R_SUBTOTAL", "R_VAT_CALC", "R_TOTAL"].includes(r);
          return `<span class="rule-chip ${isInv ? 'chip-invalid' : 'chip-review'}">${r}</span>`;
        }).join("");
      }

      // Agreement checkmark
      const agreeHtml = item.agreed 
        ? `<span style="color: #15803d; font-weight: 700;" title="100% agreement with ground truth">✓ Pass</span>`
        : `<span style="color: #dc2626; font-weight: 700;" title="Discrepancy with ground truth">✗ Diff</span>`;

      tr.innerHTML = `
        <td><strong style="font-family: monospace;">${item.id}</strong></td>
        <td>${item.invoice_number}</td>
        <td>${item.supplier_name}</td>
        <td>${item.invoice_date}</td>
        <td>${item.due_date}</td>
        <td style="text-align: right;">€${subtotalFmt}</td>
        <td style="text-align: right;">€${vatFmt}</td>
        <td style="text-align: right;"><strong>€${totalFmt}</strong></td>
        <td><span class="badge-route ${routeClass}">${item.route}</span></td>
        <td>${chipsHtml}</td>
        <td style="text-align: center;">
          <button class="btn-inspect" data-id="${item.id}">Inspect</button>
        </td>
      `;

      // Click to inspect
      tr.addEventListener("click", (e) => {
        // Prevent double trigger if clicking button
        this.options.onInspectInvoice(item.id);
      });

      const btn = tr.querySelector(".btn-inspect");
      if (btn) {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.options.onInspectInvoice(item.id);
        });
      }

      tbody.appendChild(tr);
    });

    // Update pagination controls
    const prevBtn = document.getElementById("btn-prev-page");
    const nextBtn = document.getElementById("btn-next-page");
    const pageIndicator = document.getElementById("page-indicator");

    if (prevBtn) prevBtn.disabled = page <= 1;
    if (nextBtn) nextBtn.disabled = page >= total_pages;
    if (pageIndicator) pageIndicator.textContent = `Page ${page} of ${Math.max(1, total_pages)}`;
  }
}
