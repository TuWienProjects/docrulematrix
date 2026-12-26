/**
 * DocRuleMatrix - Details-on-Demand Data Table View (D3.js / DOM)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Paginated table of the invoices in the current selection. A row opens the
 * inspector.
 */

class TableView {
  constructor(tableContainerId, options = {}) {
    this.container = document.querySelector(tableContainerId);
    this.options = Object.assign({
      onPageChange: () => {},
      onInspectInvoice: () => {},
      getRule: () => null,
      describeSelection: () => ""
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
      countLabel.textContent = `${total.toLocaleString()} ${total === 1 ? "invoice" : "invoices"}${this.options.describeSelection()}`;
    }

    // Update pagination controls
    const prevBtn = document.getElementById("btn-prev-page");
    const nextBtn = document.getElementById("btn-next-page");
    const pageIndicator = document.getElementById("page-indicator");

    if (prevBtn) prevBtn.disabled = page <= 1;
    if (nextBtn) nextBtn.disabled = page >= total_pages;
    if (pageIndicator) pageIndicator.textContent = `Page ${page} of ${Math.max(1, total_pages)}`;

    // Table body
    const tbody = this.container.querySelector("tbody");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (items.length === 0) {
      const emptyRow = document.createElement("tr");
      emptyRow.innerHTML = `
        <td colspan="6" class="table-empty">
          No invoice matches these filters.
        </td>
      `;
      tbody.appendChild(emptyRow);
      return;
    }

    items.forEach((item) => {
      const tr = document.createElement("tr");
      tr.className = "table-row";
      tr.dataset.id = item.id;

      const text = (value) => value === null || value === undefined || value === "" ? "–" : value;
      const euro = (value) => value === null || value === undefined ? "–" : `€${Number(value).toLocaleString("en-GB", {
        minimumFractionDigits: 2, maximumFractionDigits: 2
      })}`;

      // Route badge class
      let routeClass = "route-pass";
      if (item.route === "Invalid") routeClass = "route-invalid";
      else if (item.route === "Human review") routeClass = "route-review";

      const chipsHtml = item.failed_rules.map((rule) => {
        const definition = this.options.getRule(rule);
        const tier = definition?.route === "Invalid" ? "chip-invalid" : "chip-review";
        const labelled = item.annotation_rules.includes(rule);
        return `<span class="rule-chip ${tier}${labelled ? " chip-label" : ""}"${
          labelled ? ' title="This result relies on a dataset label"' : ""
        }>${definition?.short_name || rule}${labelled ? " (label)" : ""}</span>`;
      }).join("") || "–";

      tr.innerHTML = `
        <td><strong style="font-family: monospace;">${item.id}</strong></td>
        <td>${text(item.supplier_name)}</td>
        <td class="num">${euro(item.total)}</td>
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
  }
}
