/**
 * DocRuleMatrix - Application Coordinator & State Controller
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Coordinates data fetching, linked view state, filter dispatches,
 * and details-on-demand inspection.
 */

class DocRuleMatrixApp {
  constructor() {
    this.state = {
      split: "all",
      route: "all",
      rule: null,
      supplier: "all",
      search: "",
      page: 1,
      pageSize: 20,
      activeModalTab: "trace"
    };

    this.views = {
      sankey: null,
      matrix: null,
      support: null,
      table: null
    };

    this.currentInvoiceDetail = null;
  }

  async init() {
    console.log("[DocRuleMatrix] Initializing application...");
    this.parseUrlParams();
    this.initCanvas();
    this.bindEvents();
    await this.loadSuppliers();
    await this.refreshAll();
    
    // Apply initial state from URL parameters
    const urlParams = new URLSearchParams(window.location.search);
    if (this.state.rule) {
      this.updateRuleSelection(this.state.rule);
      this.updateFilterBadge();
    }
    if (urlParams.get("inspect")) {
      await this.openInspectionModal(urlParams.get("inspect"));
    }
  }

  parseUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("split")) this.state.split = urlParams.get("split");
    if (urlParams.get("route")) this.state.route = urlParams.get("route");
    if (urlParams.get("rule")) this.state.rule = urlParams.get("rule");
    if (urlParams.get("supplier")) this.state.supplier = urlParams.get("supplier");
    if (urlParams.get("search")) this.state.search = urlParams.get("search");

    // Sync button states
    if (this.state.split !== "all") {
      document.querySelectorAll(".split-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.split === this.state.split);
      });
    }
    if (this.state.route !== "all") {
      document.querySelectorAll(".triage-pill").forEach(p => {
        p.classList.toggle("active", p.dataset.route === this.state.route);
      });
    }
  }

  initCanvas() {
    const svg = d3.select("#vis-canvas");
    svg.selectAll("*").remove();

    // Visual dimensions matching RuleMatrix paper layout
    const sankeyWidth = 220;
    const rowHeaderWidth = 220;
    const cellWidth = 62;
    const numCols = 13;
    const matrixWidth = rowHeaderWidth + numCols * cellWidth; // ~1026px
    const supportWidth = 360;

    const totalWidth = sankeyWidth + matrixWidth + supportWidth;
    const totalHeight = 110 + 13 * 46 + 40; // ~750px

    svg.attr("viewBox", `0 0 ${totalWidth} ${totalHeight}`)
       .attr("width", totalWidth)
       .attr("height", totalHeight);

    // 1. Sankey Data Flow View Group (Left)
    const sankeyG = svg.append("g")
      .attr("id", "g-sankey")
      .attr("transform", "translate(0, 0)");

    this.views.sankey = new SankeyView("#g-sankey", {
      width: sankeyWidth,
      rowHeight: 46,
      headerHeight: 110,
      onSelectRule: (ruleId) => this.handleRuleSelect(ruleId)
    });

    // 2. Rule Matrix View Group (Center)
    const matrixG = svg.append("g")
      .attr("id", "g-matrix")
      .attr("transform", `translate(${sankeyWidth}, 0)`);

    this.views.matrix = new MatrixView("#g-matrix", {
      rowHeight: 46,
      headerHeight: 110,
      rowHeaderWidth: rowHeaderWidth,
      cellWidth: cellWidth,
      onSelectRule: (ruleId) => this.handleRuleSelect(ruleId)
    });

    // 3. Traffic-Light Triage Support View Group (Right)
    const supportG = svg.append("g")
      .attr("id", "g-support")
      .attr("transform", `translate(${sankeyWidth + matrixWidth}, 0)`);

    this.views.support = new SupportView("#g-support", {
      width: supportWidth,
      rowHeight: 46,
      headerHeight: 110,
      barWidth: 200,
      barHeight: 18,
      onSelectRule: (ruleId) => this.handleRuleSelect(ruleId)
    });

    // 4. Details-on-Demand Table View (Bottom)
    this.views.table = new TableView("#invoices-table", {
      onPageChange: (newPage) => {
        this.state.page = newPage;
        this.fetchTableData();
      },
      onInspectInvoice: (id) => this.openInspectionModal(id)
    });
  }

  bindEvents() {
    // Dataset Split Buttons (All, Dev, Holdout, Fixtures)
    document.querySelectorAll(".split-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        document.querySelectorAll(".split-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.state.split = btn.dataset.split;
        this.state.page = 1;
        this.refreshAll();
      });
    });

    // Triage Quick Filter Pills
    document.querySelectorAll(".triage-pill").forEach(pill => {
      pill.addEventListener("click", (e) => {
        document.querySelectorAll(".triage-pill").forEach(p => p.classList.remove("active"));
        pill.classList.add("active");
        this.state.route = pill.dataset.route;
        this.state.page = 1;
        this.updateFilterBadge();
        this.fetchTableData();
      });
    });

    // Rule Filter Dropdown
    const ruleSelect = document.getElementById("select-rule-filter");
    if (ruleSelect) {
      ruleSelect.addEventListener("change", (e) => {
        const val = e.target.value;
        this.state.rule = val === "all" ? null : val;
        this.state.page = 1;
        this.updateRuleSelection(this.state.rule);
        this.updateFilterBadge();
        this.fetchTableData();
      });
    }

    // Supplier Filter Dropdown
    const suppSelect = document.getElementById("select-supplier-filter");
    if (suppSelect) {
      suppSelect.addEventListener("change", (e) => {
        this.state.supplier = e.target.value;
        this.state.page = 1;
        this.updateFilterBadge();
        this.fetchTableData();
      });
    }

    // Search Input with Debounce
    const searchInput = document.getElementById("input-search");
    if (searchInput) {
      let debounceTimer = null;
      searchInput.addEventListener("input", (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          this.state.search = e.target.value.trim();
          this.state.page = 1;
          this.fetchTableData();
        }, 250);
      });
    }

    // Reset Filters Button
    const clearBtn = document.getElementById("btn-clear-filters");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => this.resetFilters());
    }

    // Pagination Buttons
    const prevBtn = document.getElementById("btn-prev-page");
    const nextBtn = document.getElementById("btn-next-page");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (this.state.page > 1) {
          this.state.page--;
          this.fetchTableData();
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        this.state.page++;
        this.fetchTableData();
      });
    }

    // Modal Drawer Controls
    const closeBtn = document.getElementById("btn-close-modal");
    const modalOverlay = document.getElementById("inspection-modal");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => this.closeInspectionModal());
    }
    if (modalOverlay) {
      modalOverlay.addEventListener("click", (e) => {
        if (e.target === modalOverlay) this.closeInspectionModal();
      });
    }

    // Modal Tabs
    document.querySelectorAll(".drawer-tab").forEach(tab => {
      tab.addEventListener("click", (e) => {
        document.querySelectorAll(".drawer-tab").forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
        this.state.activeModalTab = tab.dataset.tab;
        this.renderModalContent();
      });
    });
  }

  handleRuleSelect(ruleId) {
    if (ruleId === "PASS_ALL") {
      this.state.route = "Pass";
      this.state.rule = null;
      document.querySelectorAll(".triage-pill").forEach(p => {
        p.classList.toggle("active", p.dataset.route === "Pass");
      });
    } else if (this.state.rule === ruleId) {
      // Toggle off if clicking same rule
      this.state.rule = null;
    } else {
      this.state.rule = ruleId;
    }

    this.state.page = 1;
    this.updateRuleSelection(this.state.rule);
    this.updateFilterBadge();
    this.fetchTableData();
  }

  updateRuleSelection(ruleId) {
    if (this.views.sankey) this.views.sankey.setSelectedRule(ruleId);
    if (this.views.matrix) this.views.matrix.setSelectedRule(ruleId);
    if (this.views.support) this.views.support.setSelectedRule(ruleId);

    const ruleSelect = document.getElementById("select-rule-filter");
    if (ruleSelect) {
      ruleSelect.value = ruleId || "all";
    }
  }

  resetFilters() {
    this.state.route = "all";
    this.state.rule = null;
    this.state.supplier = "all";
    this.state.search = "";
    this.state.page = 1;

    document.querySelectorAll(".triage-pill").forEach(p => {
      p.classList.toggle("active", p.dataset.route === "all");
    });
    const ruleSelect = document.getElementById("select-rule-filter");
    if (ruleSelect) ruleSelect.value = "all";
    const suppSelect = document.getElementById("select-supplier-filter");
    if (suppSelect) suppSelect.value = "all";
    const searchInput = document.getElementById("input-search");
    if (searchInput) searchInput.value = "";

    this.updateRuleSelection(null);
    this.updateFilterBadge();
    this.fetchTableData();
  }

  updateFilterBadge() {
    const badge = document.getElementById("active-filter-badge");
    const clearBtn = document.getElementById("btn-clear-filters");
    if (!badge || !clearBtn) return;

    const parts = [];
    if (this.state.route !== "all") parts.push(`Route: ${this.state.route}`);
    if (this.state.rule) parts.push(`Rule: ${this.state.rule}`);
    if (this.state.supplier !== "all") parts.push(`Supplier: ${this.state.supplier}`);

    if (parts.length > 0) {
      badge.textContent = parts.join(" | ");
      badge.style.display = "inline-flex";
      clearBtn.style.display = "inline";
    } else {
      badge.style.display = "none";
      clearBtn.style.display = "none";
    }
  }

  async loadSuppliers() {
    try {
      const res = await fetch("/api/suppliers");
      const suppliers = await res.json();
      const suppSelect = document.getElementById("select-supplier-filter");
      if (suppSelect) {
        suppSelect.innerHTML = `<option value="all">All Suppliers (${suppliers.length})</option>`;
        suppliers.forEach(s => {
          const opt = document.createElement("option");
          opt.value = s.supplier_id || s.id;
          opt.textContent = `${s.supplier_id || s.id}: ${s.name}`;
          suppSelect.appendChild(opt);
        });
      }
    } catch (e) {
      console.error("[DocRuleMatrix] Failed to load suppliers:", e);
    }
  }

  async refreshAll() {
    await Promise.all([
      this.fetchSummary(),
      this.fetchMatrixData(),
      this.fetchSankeyData(),
      this.fetchSupportData(),
      this.fetchTableData()
    ]);
  }

  async fetchSummary() {
    try {
      const res = await fetch(`/api/summary?split=${this.state.split}`);
      const summary = await res.json();

      document.getElementById("kpi-total-val").textContent = summary.total_documents.toLocaleString();
      document.getElementById("kpi-pass-val").textContent = `${summary.pass_count.toLocaleString()} (${summary.pass_percentage}%)`;
      document.getElementById("kpi-review-val").textContent = `${summary.review_count.toLocaleString()} (${summary.review_percentage}%)`;
      document.getElementById("kpi-invalid-val").textContent = `${summary.invalid_count.toLocaleString()} (${summary.invalid_percentage}%)`;
    } catch (e) {
      console.error("[DocRuleMatrix] Error fetching summary:", e);
    }
  }

  async fetchMatrixData() {
    try {
      const res = await fetch(`/api/matrix?split=${this.state.split}`);
      const matrixData = await res.json();
      this.views.matrix.setData(matrixData);

      // Populate rule dropdown if empty
      const ruleSelect = document.getElementById("select-rule-filter");
      if (ruleSelect && ruleSelect.options.length <= 1) {
        matrixData.rows.forEach(r => {
          const opt = document.createElement("option");
          opt.value = r.id;
          opt.textContent = `${r.id}: ${r.short_name}`;
          ruleSelect.appendChild(opt);
        });
      }
    } catch (e) {
      console.error("[DocRuleMatrix] Error fetching matrix:", e);
    }
  }

  async fetchSankeyData() {
    try {
      const res = await fetch(`/api/sankey?split=${this.state.split}`);
      const sankeyData = await res.json();
      this.views.sankey.setData(sankeyData);
    } catch (e) {
      console.error("[DocRuleMatrix] Error fetching sankey:", e);
    }
  }

  async fetchSupportData() {
    try {
      const res = await fetch(`/api/support?split=${this.state.split}`);
      const supportData = await res.json();
      this.views.support.setData(supportData);
    } catch (e) {
      console.error("[DocRuleMatrix] Error fetching support:", e);
    }
  }

  async fetchTableData() {
    try {
      const params = new URLSearchParams({
        split: this.state.split,
        route: this.state.route,
        rule: this.state.rule || "all",
        supplier: this.state.supplier,
        search: this.state.search,
        page: this.state.page,
        page_size: this.state.pageSize
      });

      const res = await fetch(`/api/invoices?${params.toString()}`);
      const tableData = await res.json();
      this.views.table.setData(tableData);
    } catch (e) {
      console.error("[DocRuleMatrix] Error fetching invoices:", e);
    }
  }

  async openInspectionModal(invoiceId) {
    try {
      const res = await fetch(`/api/invoice/${invoiceId}`);
      if (!res.ok) throw new Error("Invoice not found");
      this.currentInvoiceDetail = await res.json();

      document.getElementById("modal-invoice-id").textContent = invoiceId;
      const modal = document.getElementById("inspection-modal");
      if (modal) modal.classList.add("active");

      this.renderModalContent();
    } catch (e) {
      console.error("[DocRuleMatrix] Failed to open invoice inspector:", e);
    }
  }

  closeInspectionModal() {
    const modal = document.getElementById("inspection-modal");
    if (modal) modal.classList.remove("active");
    this.currentInvoiceDetail = null;
  }

  renderModalContent() {
    if (!this.currentInvoiceDetail) return;
    const body = document.getElementById("modal-body-content");
    if (!body) return;

    const doc = this.currentInvoiceDetail;
    const isTraceTab = this.state.activeModalTab === "trace";

    if (isTraceTab) {
      // 13-Rule Validation Audit Trace
      let tracesHtml = `<div class="trace-list">`;
      doc.traces.forEach(t => {
        let itemClass = "trace-pass";
        let icon = "✓";
        if (!t.passed) {
          const isInv = ["R_SCHEMA", "R_LINE_ARITH", "R_SUBTOTAL", "R_VAT_CALC", "R_TOTAL"].includes(t.rule_id);
          itemClass = isInv ? "trace-invalid" : "trace-review";
          icon = "⚠";
        }

        tracesHtml += `
          <div class="trace-item ${itemClass}">
            <div class="trace-icon">${icon}</div>
            <div class="trace-content">
              <h4>${t.rule_id}: ${t.passed ? 'PASSED' : 'VIOLATION DETECTED'}</h4>
              <p>${t.message}</p>
            </div>
          </div>
        `;
      });
      tracesHtml += `</div>`;
      body.innerHTML = tracesHtml;
    } else {
      // Raw Extracted JSON Viewer
      const jsonStr = JSON.stringify(doc, null, 2);
      body.innerHTML = `<pre class="json-viewer"><code>${this.escapeHtml(jsonStr)}</code></pre>`;
    }
  }

  escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
}

// Start application on DOM ready
document.addEventListener("DOMContentLoaded", () => {
  window.app = new DocRuleMatrixApp();
  window.app.init();
});
