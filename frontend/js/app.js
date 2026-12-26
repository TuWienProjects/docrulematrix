/**
 * DocRuleMatrix - Application Coordinator & State Controller
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Coordinates data fetching, linked view state, filter dispatches,
 * and details-on-demand inspection.
 */

function positionVisTooltip(tooltip, event, offset) {
  const node = tooltip.node();
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  const maxLeft = Math.max(8, viewportWidth - width - 8);
  const maxTop = Math.max(8, viewportHeight - height - 8);
  const left = Math.max(8, Math.min(event.clientX + offset, maxLeft));
  const top = Math.max(8, Math.min(event.clientY - 30, maxTop));

  tooltip.style("left", `${left}px`)
    .style("top", `${top}px`);
}

// JSON fields each rule reads. Used to highlight lines in the inspector.
const INSPECTION_RULE_PATHS = {
  R_SCHEMA: ["invoice"],
  R_BID_CHECKSUM: ["invoice.seller.business_id"],
  R_SUPPLIER_IBAN: ["invoice.payment.iban"],
  R_IBAN_CHECKSUM: ["invoice.payment.iban"],
  R_REF_CHECKSUM: ["invoice.payment.reference"],
  R_DUE_DATE: ["invoice.due_date", "invoice.invoice_date", "invoice.payment_terms_days"],
  R_LINE_ARITH: ["invoice.lines"],
  R_SUBTOTAL: ["invoice.subtotal", "invoice.lines[].net"],
  R_VAT_RATE: ["invoice.lines[].vat_rate"],
  R_VAT_CALC: ["invoice.vat_total", "invoice.vat_summary"],
  R_TOTAL: ["invoice.total", "invoice.subtotal", "invoice.vat_total"],
  R_DUPLICATE: ["invoice.invoice_number"],
  R_GROUNDING: ["invoice.invoice_number", "invoice.invoice_date", "invoice.due_date", "invoice.subtotal", "invoice.total"]
};

/** Where the compared value comes from, if the rule does not calculate it. */
const COMPARISON_SOURCES = {
  R_SCHEMA: "Rule condition",
  R_SUPPLIER_IBAN: "In the supplier list"
};

const BASIS_LABELS = {
  computed: "Computed",
  assisted: "Computed, original from label",
  annotation: "From dataset label",
  not_checkable: "Not checkable"
};

const RULE_DOMAIN_RATIONALES = {
  R_SCHEMA: "The other checks need these fields.",
  R_BID_CHECKSUM: "The check digit catches most typing and reading errors in a Finnish Y-tunnus.",
  R_SUPPLIER_IBAN: "A changed payment account is a common sign of invoice fraud.",
  R_IBAN_CHECKSUM: "Catches misread digits. It does not prove who owns the account.",
  R_REF_CHECKSUM: "A wrong reference number makes the payment hard to match.",
  R_DUE_DATE: "The due date must follow from the invoice date and the payment term.",
  R_LINE_ARITH: "A wrong line net carries over into the subtotal, VAT and total.",
  R_SUBTOTAL: "The subtotal must equal the sum of the line nets.",
  R_VAT_RATE: "Accepts 0, 10, 13.5, 14, 24 and 25.5 %. The invoice date is not considered.",
  R_VAT_CALC: "VAT is recalculated for each rate and must match to the cent.",
  R_TOTAL: "Subtotal plus VAT must equal the amount to pay.",
  R_DUPLICATE: "Paying the same invoice twice is expensive. Some fixtures are copies of invoices outside the dataset; only their label shows this.",
  R_GROUNDING: "A value can be consistent and still not be in the document. Only PDFs with a text layer can be checked."
};

/** Asks the Flask API, or the stored results in the static demo. */
async function getJson(path, params = "") {
  if (window.StaticApi) return window.StaticApi.get(path, params);
  const response = await fetch(`${path}?${params}`);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

class DocRuleMatrixApp {
  constructor() {
    this.state = {
      dataset: "benchmark",
      split: "all",
      route: "all",
      rule: null,
      pairRule: null,
      disabled: new Set(),
      supplier: "all",
      search: "",
      matrixMode: "multi",
      sortMode: "default",
      minFailures: 0,
      rowHeight: 42,
      flowWidth: 100,
      page: 1,
      pageSize: 20
    };

    this.views = {
      sankey: null,
      matrix: null,
      support: null,
      table: null,
      overlap: null
    };
    this.requestId = 0;
    // ?feed=3000 draws the moment after 3 seconds as a still picture (used for the GIF).
    const moment = new URLSearchParams(window.location.search).get("feed");
    this.moment = moment === null ? null : Number(moment);

    this.currentInvoiceDetail = null;
    this.ruleDefinitions = [];
    this.ruleDefinitionById = new Map();
    this.currentInspectionRuleId = null;
    this.activeRuleInfoId = null;
    this.ruleInfoPinned = false;
  }

  async init() {
    this.parseUrlParams();
    this.initCanvas();
    this.bindEvents();
    await this.loadDatasets();
    const [playground] = await Promise.all([
      getJson("/api/playground"), this.loadSuppliers(), this.loadRuleDefinitions()
    ]);
    this.playground = new PlaygroundView(playground, this.ruleDefinitions, {
      onChange: (probe) => this.handleProbe(probe)
    });
    await this.refreshAll();
    this.updateFilterBadge();
    
    // Apply initial state from URL parameters
    const urlParams = new URLSearchParams(window.location.search);
    if (!["break", "rule", "route", "inspect"].some(name => urlParams.has(name))) {
      if (this.moment !== null) this.feed.still(this.moment);
      else if (Motion.enabled()) this.feed.play();
    }
    if (this.state.rule) {
      this.updateRuleSelection(this.state.rule);
      this.updateFilterBadge();
    }
    if (urlParams.get("break")) this.playground.breakFields(urlParams.get("break").split(","));
    if (urlParams.get("inspect")) {
      await this.openInspectionModal(urlParams.get("inspect"));
    }
  }

  parseUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("dataset")) this.state.dataset = urlParams.get("dataset");
    if (urlParams.get("split")) this.state.split = urlParams.get("split");
    if (urlParams.get("route")) this.state.route = urlParams.get("route");
    if (urlParams.get("rule")) this.state.rule = urlParams.get("rule");
    if (urlParams.get("supplier")) this.state.supplier = urlParams.get("supplier");
    if (urlParams.get("search")) {
      this.state.search = urlParams.get("search");
      document.getElementById("input-search").value = this.state.search;
    }
    if (urlParams.get("disabled")) this.state.disabled = new Set(urlParams.get("disabled").split(","));
  }

  initCanvas() {
    const svg = d3.select("#vis-canvas");
    svg.selectAll("*").remove();

    const sankeyG = svg.append("g").attr("id", "g-sankey");
    const matrixG = svg.append("g").attr("id", "g-matrix");
    const supportG = svg.append("g").attr("id", "g-support");

    this.views.sankey = new SankeyView("#g-sankey", {
      width: 220,
      rowHeight: 46,
      headerHeight: 116,
      onSelectRule: (ruleId) => this.handleRuleSelect(ruleId)
    });

    this.views.matrix = new MatrixView("#g-matrix", {
      rowHeight: 46,
      headerHeight: 116,
      rowHeaderWidth: 220,
      cellWidth: 62,
      mode: this.state.matrixMode,
      onSelectRule: (ruleId) => this.handleRuleSelect(ruleId),
      onRuleInfo: (ruleId, event, anchor, pinned) =>
        this.showRuleInfoTooltip(ruleId, event, anchor, pinned),
      onHideRuleInfo: () => this.hideRuleInfoTooltip()
    });

    this.views.support = new SupportView("#g-support", {
      width: 360,
      rowHeight: 46,
      headerHeight: 116,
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
      onInspectInvoice: (id) => this.openInspectionModal(id),
      getRule: (ruleId) => this.ruleDefinitionById.get(ruleId),
      describeSelection: () => {
        const names = [this.state.rule, this.state.pairRule].filter(Boolean)
          .map(id => this.ruleDefinitionById.get(id)?.short_name || id);
        return names.length ? ` fail ${names.join(" and ")}` : "";
      }
    });

    this.views.overlap = new OverlapView({
      onSelectPair: (first, second) => this.handlePairSelect(first, second),
      onToggleRule: (ruleId, enabled) => this.handleRuleToggle(ruleId, enabled)
    });

    this.canvasGroups = { svg, sankeyG, matrixG, supportG };
    this.feed = new FeedView(this.views.sankey, {
      onChange: () => {
        document.getElementById("btn-feed").textContent = this.feed.playing ? "Skip" : "Watch them flow";
        this.renderRulesHeading();
      }
    });
    this.layoutCanvas();
  }

  /** Height below the last rule for the invoices that pass; a wide stream needs more. */
  exitSpace() {
    const flow = this.flow;
    const width = flow?.total_volume ? this.state.flowWidth * flow.final_pass_volume / flow.total_volume : 0;
    return Math.max(40, Math.ceil(width) + 22);
  }

  layoutCanvas() {
    if (!this.canvasGroups) return;
    this.feed.stop();

    const { svg, sankeyG, matrixG, supportG } = this.canvasGroups;
    const availableWidth = Math.max(
      320,
      Math.floor(svg.node().parentElement.getBoundingClientRect().width)
    );
    const compact = availableWidth <= 520;
    const stacked = this.stacked = availableWidth < 760;
    const rowHeight = this.state.rowHeight;
    let totalWidth;
    let totalHeight;

    if (!stacked) {
      const sankeyWidth = Math.max(150, Math.min(220, Math.round(availableWidth * 0.17)));
      const rowHeaderWidth = 176;
      const supportWidth = Math.max(210, Math.min(320, Math.round(availableWidth * 0.24)));
      const cellWidth = Math.min(62, (availableWidth - sankeyWidth - rowHeaderWidth - supportWidth) / 15);
      const matrixWidth = rowHeaderWidth + 15 * cellWidth;
      const headerHeight = 108;

      totalWidth = sankeyWidth + matrixWidth + supportWidth;
      totalHeight = headerHeight + 13 * rowHeight + this.exitSpace();
      sankeyG.attr("transform", "translate(0, 0)");
      matrixG.attr("transform", `translate(${sankeyWidth}, 0)`);
      supportG.attr("transform", `translate(${sankeyWidth + matrixWidth}, 0)`);
      Object.assign(this.views.sankey.options, {
        width: sankeyWidth, rowHeight, headerHeight, labelled: this.state.sortMode !== "default"
      });
      this.views.sankey.options.flowWidth = this.state.flowWidth;
      this.views.sankey.options.minFailures = this.state.minFailures;
      Object.assign(this.views.matrix.options, {
        rowHeight,
        headerHeight,
        rowHeaderWidth,
        cellWidth,
        compact: false,
        sortMode: this.state.sortMode,
        minFailures: this.state.minFailures
      });
      Object.assign(this.views.support.options, {
        width: supportWidth,
        rowHeight,
        headerHeight,
        barWidth: 260,
        barHeight: 18,
        sortMode: this.state.sortMode,
        minFailures: this.state.minFailures
      });
    } else {
      const sankeyRowHeight = compact ? Math.max(28, Math.round(rowHeight * 0.7)) : rowHeight;
      const sankeyHeaderHeight = compact ? 56 : 116;
      const sankeyHeight = sankeyHeaderHeight + 13 * sankeyRowHeight + this.exitSpace();
      const matrixHeaderHeight = compact ? 44 : 116;
      const matrixRowHeight = compact ? Math.max(56, Math.round(rowHeight * 1.25)) : rowHeight;
      const rowHeaderWidth = compact ? 0 : 176;
      const cellWidth = compact ? 0 : (availableWidth - rowHeaderWidth) / 15;
      const matrixHeight = matrixHeaderHeight + 13 * matrixRowHeight;
      const supportHeaderHeight = compact ? 74 : 116;
      const supportRowHeight = compact ? Math.max(28, Math.round(rowHeight * 0.7)) : rowHeight;
      const supportBarWidth = 260;
      const matrixY = sankeyHeight + 18;
      const supportY = matrixY + matrixHeight + 18;

      totalWidth = availableWidth;
      totalHeight = supportY + supportHeaderHeight + 13 * supportRowHeight + 20;
      sankeyG.attr("transform", "translate(0, 0)");
      matrixG.attr("transform", `translate(0, ${matrixY})`);
      supportG.attr("transform", `translate(0, ${supportY})`);
      Object.assign(this.views.sankey.options, {
        width: availableWidth,
        rowHeight: sankeyRowHeight,
        headerHeight: sankeyHeaderHeight,
        labelled: true,
        flowWidth: this.state.flowWidth,
        minFailures: this.state.minFailures
      });
      Object.assign(this.views.matrix.options, {
        rowHeight: matrixRowHeight,
        headerHeight: matrixHeaderHeight,
        rowHeaderWidth,
        cellWidth,
        width: availableWidth,
        compact,
        sortMode: this.state.sortMode,
        minFailures: this.state.minFailures
      });
      Object.assign(this.views.support.options, {
        width: availableWidth,
        rowHeight: supportRowHeight,
        headerHeight: supportHeaderHeight,
        barWidth: supportBarWidth,
        barHeight: compact ? 14 : 18,
        sortMode: this.state.sortMode,
        minFailures: this.state.minFailures
      });
    }

    svg.attr("viewBox", `0 0 ${totalWidth} ${totalHeight}`)
      .attr("width", totalWidth)
      .attr("height", totalHeight)
      .attr("preserveAspectRatio", "xMidYMin meet");

    this.views.sankey.render();
    if (this.probe) this.handleProbe(this.probe, false);
    this.views.matrix.render();
    this.views.support.render();
    if (this.views.overlap.data) this.views.overlap.renderMatrix();
  }

  bindEvents() {
    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => this.layoutCanvas(), 120);
    });

    document.querySelectorAll("[data-matrix-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        this.state.matrixMode = button.dataset.matrixMode;
        document.querySelectorAll("[data-matrix-mode]").forEach((modeButton) => {
          const isActive = modeButton.dataset.matrixMode === this.state.matrixMode;
          modeButton.classList.toggle("active", isActive);
          modeButton.setAttribute("aria-pressed", String(isActive));
        });
        this.views.matrix.setMode(this.state.matrixMode);
      });
    });

    document.querySelectorAll("[data-rule-sort]").forEach((button) => {
      button.addEventListener("click", () => {
        this.state.sortMode = button.dataset.ruleSort;
        document.querySelectorAll("[data-rule-sort]").forEach((sortButton) => {
          const isActive = sortButton.dataset.ruleSort === this.state.sortMode;
          sortButton.classList.toggle("active", isActive);
          sortButton.setAttribute("aria-pressed", String(isActive));
        });
        this.views.matrix.setSortMode(this.state.sortMode);
        this.views.support.setSortMode(this.state.sortMode);
        this.views.sankey.setLabelled(this.stacked || this.state.sortMode !== "default");
      });
    });

    const minFailuresSlider = document.getElementById("min-failures-slider");
    const minFailuresValue = document.getElementById("min-failures-value");
    if (minFailuresSlider && minFailuresValue) {
      minFailuresSlider.addEventListener("input", () => {
        this.state.minFailures = Number(minFailuresSlider.value);
        minFailuresValue.value = String(this.state.minFailures);
        this.views.sankey.setMinFailures(this.state.minFailures);
        this.views.matrix.setMinFailures(this.state.minFailures);
        this.views.support.setMinFailures(this.state.minFailures);
      });
    }

    const rowHeightSlider = document.getElementById("row-height-slider");
    const rowHeightValue = document.getElementById("row-height-value");
    if (rowHeightSlider && rowHeightValue) {
      rowHeightSlider.addEventListener("input", () => {
        this.state.rowHeight = Number(rowHeightSlider.value);
        rowHeightValue.value = `${this.state.rowHeight} px`;
        this.layoutCanvas();
      });
    }

    const flowWidthSlider = document.getElementById("flow-width-slider");
    const flowWidthValue = document.getElementById("flow-width-value");
    if (flowWidthSlider && flowWidthValue) {
      flowWidthSlider.addEventListener("input", () => {
        this.state.flowWidth = Number(flowWidthSlider.value);
        flowWidthValue.value = `${this.state.flowWidth} px`;
        this.layoutCanvas();
      });
    }

    // Dataset and split. The split buttons are created in renderDatasetInfo().
    document.getElementById("select-dataset").addEventListener("change", async (event) => {
      this.state.dataset = event.target.value;
      await this.loadSuppliers();
      this.resetFilters();
    });
    document.getElementById("split-selector").addEventListener("click", (event) => {
      const button = event.target.closest("[data-split]");
      if (!button) return;
      this.state.split = button.dataset.split;
      this.state.page = 1;
      this.updateFilterBadge();
      this.refreshAll();
    });

    // Route bar: a click filters, a second click shows all routes again
    document.getElementById("route-overview").addEventListener("click", (event) => {
      const button = event.target.closest("[data-route]");
      if (button) this.selectRoute(button.dataset.route);
    });
    const settingsButton = document.getElementById("btn-settings");
    settingsButton.addEventListener("click", () => {
      const settings = document.getElementById("settings");
      // The button stays visible while scrolling: show the settings if they are out of view.
      const inView = settings.getBoundingClientRect().bottom > settingsButton.getBoundingClientRect().bottom;
      settings.hidden = !settings.hidden && inView;
      if (!settings.hidden) settings.scrollIntoView({ block: "nearest" });
      settingsButton.setAttribute("aria-expanded", String(!settings.hidden));
    });

    // Rule Filter Dropdown
    const ruleSelect = document.getElementById("select-rule-filter");
    if (ruleSelect) {
      ruleSelect.addEventListener("change", (e) => {
        const val = e.target.value;
        this.state.rule = val === "all" ? null : val;
        this.state.pairRule = null;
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
        this.refreshAll();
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
          this.updateFilterBadge();
          this.refreshAll();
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

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.closeInspectionModal();
    });
    document.getElementById("btn-feed").addEventListener("click", () => {
      if (this.feed.playing) return this.feed.stop();
      if (this.playground.mask) this.playground.setMask(0);
      this.feed.play();
    });
    document.getElementById("btn-enable-rules").addEventListener("click", () => {
      this.state.disabled.clear();
      this.state.page = 1;
      this.updateFilterBadge();
      this.refreshAll();
    });

    document.addEventListener("click", (event) => {
      if (!event.target.closest(".rule-info-trigger, .rule-info-button, #rule-info-tooltip")) {
        this.hideRuleInfoTooltip(true);
      }
    });
  }

  handleRuleSelect(ruleId) {
    if (ruleId === "PASS_ALL") {
      this.selectRoute("Pass");
      return;
    }
    const isSame = this.state.rule === ruleId && !this.state.pairRule;
    this.state.rule = isSame ? null : ruleId;
    this.state.pairRule = null;
    this.applyRuleSelection();
  }

  /** Says whether the views show all selected invoices or the example. */
  renderRulesHeading() {
    const heading = document.getElementById("rules-heading");
    const hint = document.querySelector(".vis-hint");
    if (this.probe) {
      const count = this.probe.rules.length;
      heading.textContent = `Example invoice: ${count} ${count === 1 ? "rule finds" : "rules find"} the mistake`;
      hint.textContent = "The blue column is the wrong number.";
    } else if (this.feed.playing) {
      const share = Math.round(this.selectionSize / this.feed.pages.length);
      heading.textContent = "The rules sort the invoices";
      hint.textContent = share > 1 ? `One page stands for about ${share} invoices.` : "";
    } else {
      heading.textContent = `${(this.selectionSize ?? 0).toLocaleString()} invoices, 13 rules`;
      hint.textContent = "Connected dots: these rules fail together.";
    }
  }

  selectRoute(route) {
    this.state.route = this.state.route === route ? "all" : route;
    this.state.page = 1;
    this.updateFilterBadge();
    this.refreshAll();
  }

  /** One broken invoice: mark its fields, send it down the flow, then show the rules that caught it. */
  /** The example invoice flies from its card to the rule, then the views show the rules that noticed. */
  handleProbe(probe, animate = true) {
    if (probe && this.state.rule) {
      this.state.rule = this.state.pairRule = null;
      this.applyRuleSelection();
    }
    const { sankey, matrix, support } = this.views;
    this.probe = probe;
    this.renderRulesHeading();
    const showResult = () => {
      sankey.setProbe(probe);
      matrix.setProbe(probe);
      support.setProbe(probe);
    };
    this.feed.stop();
    if (!probe || !animate || !sankey.data || !(Motion.enabled() || this.moment !== null)) return showResult();
    sankey.setProbe(null);
    support.setProbe(null);
    matrix.setProbe({ ...probe, rules: [] });
    this.feed.fly(sankey.exitIndex(probe), showResult, this.moment);
  }

  handlePairSelect(first, second) {
    const current = [this.state.rule, this.state.pairRule];
    const isSame = current.includes(first) && current.includes(second);
    this.state.rule = isSame ? null : first;
    this.state.pairRule = isSame ? null : second;
    this.applyRuleSelection();
  }

  /** A selected rule highlights its row in all views and filters the table. */
  applyRuleSelection() {
    this.feed.stop();
    if (this.state.rule && this.playground?.mask) {
      this.playground.setMask(0);
    }
    this.state.page = 1;
    this.updateRuleSelection(this.state.rule);
    this.updateFilterBadge();
    this.fetchTableData();
  }

  handleRuleToggle(ruleId, enabled) {
    if (enabled) this.state.disabled.delete(ruleId);
    else this.state.disabled.add(ruleId);
    this.state.page = 1;
    this.updateFilterBadge();
    this.refreshAll();
  }

  updateRuleSelection(ruleId) {
    if (this.views.sankey) this.views.sankey.setSelectedRule(ruleId);
    if (this.views.matrix) this.views.matrix.setSelectedRule(ruleId);
    if (this.views.support) this.views.support.setSelectedRule(ruleId);
    if (this.views.overlap) this.views.overlap.setSelected([this.state.rule, this.state.pairRule]);

    const ruleSelect = document.getElementById("select-rule-filter");
    if (ruleSelect) {
      ruleSelect.value = ruleId || "all";
    }
  }

  resetFilters() {
    this.state.route = "all";
    this.state.rule = null;
    this.state.pairRule = null;
    this.state.disabled.clear();
    this.state.supplier = "all";
    this.state.search = "";
    this.state.split = "all";
    this.state.page = 1;

    const ruleSelect = document.getElementById("select-rule-filter");
    if (ruleSelect) ruleSelect.value = "all";
    const suppSelect = document.getElementById("select-supplier-filter");
    if (suppSelect) suppSelect.value = "all";
    const searchInput = document.getElementById("input-search");
    if (searchInput) searchInput.value = "";

    this.updateRuleSelection(null);
    this.updateFilterBadge();
    this.refreshAll();
  }

  updateFilterBadge() {
    const badge = document.getElementById("active-filter-badge");
    const clearBtn = document.getElementById("btn-clear-filters");
    if (!badge || !clearBtn) return;

    const parts = [];
    if (this.state.split !== "all") parts.push(`Split: ${this.state.split}`);
    if (this.state.route !== "all") parts.push(`Route: ${this.state.route}`);
    if (this.state.rule) parts.push(`Fails: ${[this.state.rule, this.state.pairRule].filter(Boolean)
      .map(id => this.ruleDefinitionById.get(id)?.short_name || id).join(" + ")}`);
    if (this.state.supplier !== "all") parts.push(`Supplier: ${this.state.supplier}`);
    if (this.state.search) parts.push(`Search: ${this.state.search}`);
    if (this.state.disabled.size) parts.push(`${this.state.disabled.size} rule${this.state.disabled.size > 1 ? "s" : ""} off`);

    clearBtn.hidden = parts.length === 0;

    if (parts.length > 0) {
      badge.textContent = parts.join(" · ");
      badge.style.display = "inline-flex";
    } else {
      badge.style.display = "none";
    }
  }

  /** Requests data of the selected dataset. */
  api(path, params = new URLSearchParams()) {
    params.set("dataset", this.state.dataset);
    return getJson(path, params);
  }

  async loadDatasets() {
    const datasets = await getJson("/api/datasets");
    const select = document.getElementById("select-dataset");
    select.replaceChildren(...datasets.map(item => new Option(item.name, item.id)));
    if (!datasets.some(item => item.id === this.state.dataset)) this.state.dataset = datasets[0].id;
    select.value = this.state.dataset;
  }

  async loadSuppliers() {
    try {
      const suppliers = await this.api("/api/suppliers");
      const suppSelect = document.getElementById("select-supplier-filter");
      if (suppSelect) {
        suppSelect.innerHTML = `<option value="all">All ${suppliers.length} suppliers</option>`;
        suppliers.forEach(s => {
          const opt = document.createElement("option");
          opt.value = s.supplier_id || s.id;
          opt.textContent = `${s.supplier_id || s.id}: ${s.name}`;
        suppSelect.appendChild(opt);
        });
    }

    // Sync supplier select with initial state (set by parseUrlParams)
    if (suppSelect && this.state.supplier !== "all") {
      suppSelect.value = this.state.supplier;
    }
    } catch (e) {
      console.error("[DocRuleMatrix] Failed to load suppliers:", e);
    }
  }

  async loadRuleDefinitions() {
    const rules = await getJson("/api/rules");
    if (!Array.isArray(rules)) {
      throw new Error("Rule definitions response must be an array.");
    }
    this.ruleDefinitions = rules;
    this.ruleDefinitionById = new Map(rules.map(rule => [rule.id, rule]));
  }

  /** Filters shared by every view. The selected rule only narrows the table. */
  filterParams() {
    return new URLSearchParams({
      split: this.state.split,
      route: this.state.route,
      supplier: this.state.supplier,
      search: this.state.search,
      disabled: [...this.state.disabled].join(",")
    });
  }

  showError(error) {
    console.error("[DocRuleMatrix]", error);
    const banner = document.getElementById("load-error");
    banner.textContent = "The views could not be updated. Reload the page. If you run the app locally, restart the server.";
    banner.hidden = false;
  }

  async refreshAll() {
    const requestId = ++this.requestId;
    const params = this.filterParams();
    try {
      const [summary, matrix, sankey, support, overlap] = await Promise.all([
        ...["summary", "matrix", "sankey", "support", "cooccurrence"]
          .map(name => this.api(`/api/${name}`, params)),
        this.fetchTableData()
      ]);
      if (requestId !== this.requestId) return; // a newer filter is already loading
      this.feed.stop();
      this.renderSummary(summary);
      this.fillRuleSelect(matrix.rows);
      const space = this.exitSpace();
      this.flow = sankey;
      if (this.exitSpace() !== space) this.layoutCanvas();
      this.views.matrix.setDisabledRules(this.state.disabled);
      this.views.matrix.setData(matrix);
      this.views.sankey.setData(sankey);
      if (this.probe) this.handleProbe(this.probe, false);
      this.views.support.setData(support);
      this.views.overlap.setData(overlap, this.state.disabled);
      this.views.overlap.renderImpact(summary.impact, this.state.disabled.size);
      document.getElementById("load-error").hidden = true;
    } catch (error) {
      this.showError(error);
    }
  }

  renderSummary(summary) {
    const setText = (id, text) => { document.getElementById(id).textContent = text; };
    const isFiltered = summary.total_documents !== summary.dataset_size;
    setText("kpi-total-val", summary.total_documents.toLocaleString());
    setText("kpi-total-label", isFiltered ? `of ${summary.dataset_size.toLocaleString()} invoices` : "invoices");
    this.renderRoutes(summary.impact.after);
    this.renderUncheckedPass(summary.impact);
    this.selectionSize = summary.total_documents;
    this.renderRulesHeading();
    const { total, agreed, agreement_rate: rate, independent_agreed: own, independent_rate: ownRate } = summary.validation;
    const match = (count, percent) => total
      ? `${count.toLocaleString()} / ${total.toLocaleString()} (${percent.toFixed(1)}%)` : "No expected results";
    setText("conformance-all", match(agreed, rate));
    setText("conformance-own", match(own, ownRate));

    const { basis } = summary.validation;
    const duplicates = basis.R_DUPLICATE.annotation.failed;
    const grounding = basis.R_GROUNDING.annotation.failed;
    setText("label-only-note", duplicates + grounding
      ? `${duplicates} duplicates and ${grounding} grounding faults are known only from labels.` : "");
    this.renderDatasetInfo(summary);

    const { max_rule_failures: maxFailures } = summary.dataset;
    const sliderMax = Math.max(10, Math.ceil(maxFailures / 10) * 10);
    document.getElementById("min-failures-slider").max = sliderMax;
    setText("min-failures-max", sliderMax);
  }

  /** Stacked bar of the three routes. It ignores the route filter, so all parts stay clickable. */
  renderRoutes(counts) {
    const bar = document.getElementById("route-overview");
    const routes = [["Invalid", "invalid", "Invalid"], ["Human review", "review", "Human review"], ["Pass", "pass", "Pass"]];
    if (!bar.children.length) {
      bar.replaceChildren(...routes.map(([route, key, label]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.route = route;
        button.className = `is-${key}`;
        button.innerHTML = `<strong></strong><span>${label}</span>`;
        return button;
      }));
    }
    const total = d3.sum(routes, ([, key]) => counts[key]);
    routes.forEach(([route, key], index) => {
      const share = total ? 100 * counts[key] / total : 0;
      const button = bar.children[index];
      const active = this.state.route === route;
      button.style.width = `${share}%`;
      button.dataset.share = share;
      button.hidden = !counts[key];
      button.querySelector("strong").textContent = `${Math.round(share)}%`;
      button.title = `${route}: ${counts[key].toLocaleString()} invoices`;
      button.setAttribute("aria-label", `${route}: ${counts[key].toLocaleString()} invoices, ${Math.round(share)} percent`);
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-narrow", share < 9);
      button.classList.toggle("is-dimmed", this.state.route !== "all" && !active);
    });
  }

  /** Pass only means that no rule complained. The hatched part shows where a rule had nothing to check. */
  renderUncheckedPass({ after, unchecked_pass: unchecked }) {
    const share = after.pass ? 100 * unchecked / after.pass : 0;
    document.querySelector("#route-overview .is-pass").style.setProperty("--unchecked", `${share}%`);
    const note = document.getElementById("pass-note");
    note.hidden = !unchecked;
    note.lastElementChild.textContent =
      `${unchecked.toLocaleString()} of the ${after.pass.toLocaleString()} passed invoices were not fully checked, mostly because there is no PDF text to compare.`;
  }

  /** Split buttons and note. A dataset with a single split needs no buttons. */
  renderDatasetInfo({ dataset, dataset_size: total }) {
    const splits = Object.entries(dataset.split_sizes);
    const selector = document.getElementById("split-selector");
    selector.hidden = splits.length < 2;
    selector.replaceChildren(...[["all", total], ...splits].map(([key, size]) => {
      const button = document.createElement("button");
      const active = key === this.state.split;
      button.type = "button";
      button.className = `split-btn${active ? " active" : ""}`;
      button.dataset.split = key;
      button.setAttribute("aria-pressed", String(active));
      const name = document.createElement("span");
      name.textContent = key.charAt(0).toUpperCase() + key.slice(1);
      const count = document.createElement("small");
      count.textContent = size.toLocaleString("en");
      button.append(name, count);
      return button;
    }));
    document.getElementById("dataset-note").textContent = dataset.description;
  }

  fillRuleSelect(rows) {
    const ruleSelect = document.getElementById("select-rule-filter");
    if (ruleSelect.options.length > 1) return;
    rows.forEach((row) => {
      ruleSelect.appendChild(new Option(`R${row.index + 1} ${row.short_name}`, row.id));
    });
    ruleSelect.value = this.state.rule || "all";
  }

  async fetchTableData() {
    const tableRequest = this.tableRequest = Symbol("table");
    const params = this.filterParams();
    params.set("rule", [this.state.rule, this.state.pairRule].filter(Boolean).join(",") || "all");
    params.set("page", this.state.page);
    params.set("page_size", this.state.pageSize);
    try {
      const data = await this.api("/api/invoices", params);
      if (tableRequest !== this.tableRequest) return;
      this.state.page = data.page;
      this.views.table.setData(data);
    } catch (error) {
      this.showError(error);
    }
  }

  async openInspectionModal(invoiceId) {
    try {
      const detail = await this.api(`/api/invoice/${encodeURIComponent(invoiceId)}`);
      if (typeof detail.has_pdf !== "boolean") {
        throw new Error(`Invoice '${invoiceId}' response is missing PDF availability.`);
      }
      if (detail.has_pdf && !detail.pdf_url) {
        throw new Error(`Invoice '${invoiceId}' is marked as having a PDF but has no PDF URL.`);
      }

      this.currentInvoiceDetail = detail;
      this.currentInspectionRuleId = null;

      document.getElementById("modal-invoice-id").textContent = invoiceId;
      const modal = document.getElementById("inspection-modal");
      const modalDialog = modal.querySelector(".drawer-modal");
      const workbench = document.getElementById("inspection-workbench");
      const assetBadge = document.getElementById("inspection-asset-badge");
      const pdfPane = document.getElementById("inspection-pdf-pane");
      const pdfFrame = document.getElementById("invoice-pdf-frame");

      if (detail.has_pdf) {
        modalDialog.classList.remove("json-only");
        modalDialog.classList.add("has-pdf");
        workbench.classList.remove("json-only");
        workbench.classList.add("has-pdf");
        pdfPane.hidden = false;
        assetBadge.hidden = true;
        assetBadge.textContent = "";
        pdfFrame.src = detail.pdf_url;
      } else {
        modalDialog.classList.remove("has-pdf");
        modalDialog.classList.add("json-only");
        workbench.classList.remove("has-pdf");
        workbench.classList.add("json-only");
        pdfPane.hidden = true;
        assetBadge.textContent = "No PDF available";
        assetBadge.hidden = false;
        pdfFrame.removeAttribute("src");
      }

      if (modal) modal.classList.add("active");
      this.renderModalContent();
    } catch (e) {
      console.error("[DocRuleMatrix] Failed to open invoice inspector:", e);
    }
  }

  closeInspectionModal() {
    const modal = document.getElementById("inspection-modal");
    if (modal) modal.classList.remove("active");
    document.getElementById("invoice-pdf-frame").removeAttribute("src");
    this.currentInvoiceDetail = null;
    this.currentInspectionRuleId = null;
    this.hideRuleInfoTooltip(true);
  }

  renderModalContent() {
    if (!this.currentInvoiceDetail) return;
    const doc = this.currentInvoiceDetail;
    this.renderInspectionTrace(doc);
    this.renderInspectionJson(doc);
    this.renderGroundTruth(doc.ground_truth);

    const firstRuleId = doc.failed_rules[0] || doc.traces[0]?.rule_id;
    if (firstRuleId) this.focusInspectionRule(firstRuleId);
  }

  renderInspectionTrace(doc) {
    const pane = document.getElementById("inspection-trace-pane");
    pane.replaceChildren();

    const failedRules = new Set(doc.failed_rules || []);
    const orderedTraces = [...(doc.traces || [])].sort((a, b) => {
      if (failedRules.has(a.rule_id) !== failedRules.has(b.rule_id)) {
        return failedRules.has(a.rule_id) ? -1 : 1;
      }
      return 0;
    });

    orderedTraces.forEach((trace) => {
      const rule = this.ruleDefinitionById.get(trace.rule_id);
      const isInvalid = rule?.route === "Invalid";
      const item = document.createElement("article");
      const unchecked = trace.basis === "not_checkable";
      item.className = `trace-item ${unchecked ? "trace-unchecked" : trace.passed ? "trace-pass" : isInvalid ? "trace-invalid" : "trace-review"}`;
      item.classList.toggle("is-failed", !trace.passed);
      item.dataset.ruleId = trace.rule_id;

      const icon = document.createElement("div");
      icon.className = "trace-icon";
      icon.textContent = unchecked ? "?" : trace.passed ? "✓" : "!";
      item.appendChild(icon);

      const content = document.createElement("div");
      content.className = "trace-content";
      const heading = document.createElement("div");
      heading.className = "trace-rule-heading";
      const title = document.createElement("h4");
      title.textContent = `${trace.rule_id}: ${rule?.name || trace.rule_id}`;
      heading.appendChild(title);
      heading.appendChild(this.createRuleInfoButton(trace.rule_id));
      content.appendChild(heading);

      const status = document.createElement("span");
      status.className = `trace-status ${unchecked ? "status-unchecked" : trace.passed ? "status-pass" : isInvalid ? "status-invalid" : "status-review"}`;
      status.textContent = unchecked ? "Not checkable" : trace.passed ? "Passed" : isInvalid ? "Invalid" : "Review";
      content.appendChild(status);
      if (["assisted", "annotation"].includes(trace.basis)) {
        const basis = document.createElement("span");
        basis.className = "trace-status status-label";
        basis.textContent = BASIS_LABELS[trace.basis];
        content.appendChild(basis);
      }

      const message = document.createElement("p");
      message.textContent = trace.message || "";
      content.appendChild(message);

      if (!trace.passed) {
        const callout = document.createElement("div");
        callout.className = "trace-expected-extracted";
        this.appendComparison(callout, trace);
        content.appendChild(callout);
      }
      item.appendChild(content);

      item.addEventListener("click", (event) => {
        if (!event.target.closest(".rule-info-button")) {
          this.focusInspectionRule(trace.rule_id);
        }
      });
      pane.appendChild(item);
    });
  }

  /** Benchmark facts stay apart from the extracted data: no real extractor delivers them. */
  renderGroundTruth(truth) {
    const list = document.getElementById("ground-truth-list");
    list.replaceChildren();
    const entries = [
      ["Correct route", truth.expected_route],
      ["Rules that should fail", truth.expected_route && (truth.expected_failed_rules.join(", ") || "none")],
      ["Matches our result", truth.matches_manifest === null ? null : truth.matches_manifest ? "yes" : "no"],
      ["Error put in", truth.fault_type],
      ["Error detail", truth.fault_detail && JSON.stringify(truth.fault_detail)],
      ["Copy of", truth.duplicate_of],
      ["Grounded (label)", truth.grounded === undefined || truth.grounded === null ? null : String(truth.grounded)]
    ];
    const known = entries.filter(([, value]) => value);
    list.parentElement.open = false;
    list.parentElement.hidden = known.length === 0; // own data may have no expected results
    known.forEach(([label, value]) => {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value;
      list.append(term, description);
    });
  }

  renderInspectionJson(doc) {
    const container = document.getElementById("inspection-json-pane");
    const summary = document.getElementById("json-highlight-summary");
    container.replaceChildren();
    summary.replaceChildren();

    const failedRules = doc.failed_rules || [];
    if (failedRules.length === 0) {
      summary.textContent = "No rule failed.";
    } else {
      failedRules.forEach((ruleId) => {
        const rule = this.ruleDefinitionById.get(ruleId);
        const chip = document.createElement("span");
        chip.className = `json-rule-chip ${rule?.route === "Invalid" ? "tier-invalid" : "tier-review"}`;
        chip.textContent = `${ruleId} · ${rule?.route === "Invalid" ? "Invalid" : "Review"}`;
        summary.appendChild(chip);
      });
    }

    const calloutsAdded = new Set();
    const appendLine = (path, depth, key, token, comma) => {
      const line = document.createElement("div");
      line.className = "json-line";
      line.dataset.jsonPath = path || "$";
      line.style.paddingLeft = `${depth * 14 + 5}px`;
      const matchingRules = failedRules.filter(ruleId => this.rulePathMatches(path, ruleId));
      matchingRules.forEach((ruleId) => {
        const rule = this.ruleDefinitionById.get(ruleId);
        line.classList.add(rule?.route === "Invalid" ? "json-mismatch-invalid" : "json-mismatch-review");
      });
      if (matchingRules.length) line.dataset.failedRules = matchingRules.join(" ");

      if (key !== null) {
        const keyNode = document.createElement("span");
        keyNode.className = "json-key";
        keyNode.textContent = JSON.stringify(key);
        line.appendChild(keyNode);
        const separator = document.createElement("span");
        separator.className = "json-punctuation";
        separator.textContent = ": ";
        line.appendChild(separator);
      }

      const valueNode = document.createElement("span");
      valueNode.className = "json-value";
      valueNode.textContent = token;
      line.appendChild(valueNode);
      if (comma) {
        const commaNode = document.createElement("span");
        commaNode.className = "json-punctuation";
        commaNode.textContent = ",";
        line.appendChild(commaNode);
      }

      matchingRules.forEach((ruleId) => {
        if (calloutsAdded.has(ruleId)) return;
        calloutsAdded.add(ruleId);
        const trace = (doc.traces || []).find(item => item.rule_id === ruleId);
        const callout = document.createElement("span");
        callout.className = "json-field-callout";
        const name = document.createElement("strong");
        name.textContent = ruleId;
        callout.appendChild(name);
        this.appendComparison(callout, trace);
        line.appendChild(callout);
      });

      container.appendChild(line);
      return line;
    };

    const appendValue = (value, path, depth, key = null, comma = false) => {
      if (Array.isArray(value) || (value !== null && typeof value === "object")) {
        const isArray = Array.isArray(value);
        appendLine(path, depth, key, isArray ? "[" : "{", false);
        const entries = isArray ? value.map((item, index) => [index, item]) : Object.entries(value);
        entries.forEach(([entryKey, entryValue], index) => {
          const childPath = isArray ? `${path}[${entryKey}]` : path ? `${path}.${entryKey}` : entryKey;
          appendValue(entryValue, childPath, depth + 1, isArray ? null : entryKey, index < entries.length - 1);
        });
        appendLine(path, depth, null, isArray ? "]" : "}", comma);
        return;
      }
      appendLine(path, depth, key, JSON.stringify(value), comma);
    };

    appendValue(doc.invoice, "invoice", 0);
  }

  rulePathMatches(path, ruleId) {
    const normalizedPath = String(path || "").replace(/\[\d+\]/g, "[]");
    if (ruleId === "R_SCHEMA") return normalizedPath === "invoice";
    return (INSPECTION_RULE_PATHS[ruleId] || []).some((target) =>
      normalizedPath === target ||
      normalizedPath.startsWith(`${target}.`) ||
      normalizedPath.startsWith(`${target}[`)
    );
  }

  /** Shows the invoice value beside the value it was compared with, and where that one comes from. */
  appendComparison(parent, trace) {
    const { stated, expected } = trace.details;
    if (stated !== undefined) this.appendComparisonValue(parent, "In the invoice data", stated);
    const source = expected === undefined ? "Rule condition" : COMPARISON_SOURCES[trace.rule_id] || "Calculated by the rule";
    this.appendComparisonValue(parent, source, expected ?? this.ruleDefinitionById.get(trace.rule_id).condition_text);
  }

  appendComparisonValue(parent, label, value) {
    const item = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = `${label}: `;
    item.append(strong, document.createTextNode(value));
    parent.appendChild(item);
  }

  focusInspectionRule(ruleId) {
    this.currentInspectionRuleId = ruleId;
    document.querySelectorAll("#inspection-trace-pane .trace-item").forEach((item) => {
      item.classList.toggle("is-focused", item.dataset.ruleId === ruleId);
    });

    const jsonPane = document.getElementById("inspection-json-pane");
    const matchingLines = [...jsonPane.querySelectorAll(".json-line")].filter((line) =>
      this.rulePathMatches(line.dataset.jsonPath, ruleId)
    );
    jsonPane.querySelectorAll(".json-line").forEach(line => line.classList.remove("json-focus"));
    matchingLines.forEach(line => line.classList.add("json-focus"));
    if (matchingLines[0]) matchingLines[0].scrollIntoView({ block: "center", behavior: "smooth" });
    this.updatePdfVerificationBanner(ruleId);
  }

  updatePdfVerificationBanner(ruleId) {
    const banner = document.getElementById("pdf-verification-banner");
    if (!banner || !this.currentInvoiceDetail?.has_pdf) return;
    banner.replaceChildren();

    const doc = this.currentInvoiceDetail;
    const trace = (doc.traces || []).find(item => item.rule_id === ruleId);
    const rule = this.ruleDefinitionById.get(ruleId);
    const title = document.createElement("strong");
    title.textContent = `${ruleId} · ${rule?.name || "Rule verification"}`;
    banner.appendChild(title);

    const paths = INSPECTION_RULE_PATHS[ruleId] || [];
    const pathLine = document.createElement("div");
    pathLine.textContent = `Look for: ${paths.map(path => path.replace(/^invoice\.?/, "") || "all mandatory fields").join(", ")}`;
    banner.appendChild(pathLine);

    if (trace.passed) {
      const note = document.createElement("div");
      note.textContent = trace.message;
      banner.appendChild(note);
      return;
    }
    if (trace.details.stated === undefined) {
      const note = document.createElement("div");
      note.textContent = trace.message;
      banner.appendChild(note);
    }
    const values = document.createElement("div");
    values.className = "pdf-verification-values";
    this.appendComparison(values, trace);
    banner.appendChild(values);
  }

  createRuleInfoButton(ruleId) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rule-info-button";
    button.dataset.ruleInfoId = ruleId;
    button.setAttribute("aria-label", `Rule information for ${ruleId}`);
    button.textContent = "i";
    button.addEventListener("mouseenter", (event) =>
      this.showRuleInfoTooltip(ruleId, event, button, false)
    );
    button.addEventListener("mouseleave", () => this.hideRuleInfoTooltip());
    button.addEventListener("focus", (event) =>
      this.showRuleInfoTooltip(ruleId, event, button, false)
    );
    button.addEventListener("blur", () => this.hideRuleInfoTooltip());
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.showRuleInfoTooltip(ruleId, event, button, true);
    });
    return button;
  }

  showRuleInfoTooltip(ruleId, event, anchor, pinned) {
    const rule = this.ruleDefinitionById.get(ruleId);
    const tooltip = document.getElementById("rule-info-tooltip");
    if (!rule || !tooltip) return;

    if (pinned && this.activeRuleInfoId === ruleId && this.ruleInfoPinned) {
      this.hideRuleInfoTooltip(true);
      return;
    }
    this.activeRuleInfoId = ruleId;
    this.ruleInfoPinned = Boolean(pinned);
    tooltip.replaceChildren();

    const title = document.createElement("h4");
    title.textContent = `${rule.id} · ${rule.name}`;
    const tier = document.createElement("div");
    tier.className = "rule-info-tier";
    tier.textContent = rule.route === "Invalid" ? "Hard rule: a failure makes the invoice Invalid" : "Audit rule: a failure sends the invoice to Human review";
    const conditionLabel = document.createElement("strong");
    conditionLabel.textContent = "Condition";
    const condition = document.createElement("div");
    condition.textContent = rule.condition_text;
    const descriptionLabel = document.createElement("strong");
    descriptionLabel.textContent = "How it works";
    const description = document.createElement("div");
    description.textContent = rule.description;
    const rationaleLabel = document.createElement("strong");
    rationaleLabel.textContent = "Why it matters";
    const rationale = document.createElement("div");
    rationale.textContent = RULE_DOMAIN_RATIONALES[ruleId];
    tooltip.append(title, tier, conditionLabel, condition, descriptionLabel, description, rationaleLabel, rationale);
    tooltip.classList.add("is-visible");
    tooltip.setAttribute("aria-hidden", "false");

    const anchorRect = anchor.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
    const pointerX = Number.isFinite(event.clientX) && event.clientX > 0 ? event.clientX : anchorRect.right;
    const pointerY = Number.isFinite(event.clientY) && event.clientY > 0 ? event.clientY : anchorRect.bottom;
    const left = Math.max(12, Math.min(pointerX + 10, viewportWidth - tooltipRect.width - 12));
    const top = Math.max(12, Math.min(pointerY + 10, viewportHeight - tooltipRect.height - 12));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  hideRuleInfoTooltip(force = false) {
    if (this.ruleInfoPinned && !force) return;
    const tooltip = document.getElementById("rule-info-tooltip");
    if (tooltip) {
      tooltip.classList.remove("is-visible");
      tooltip.setAttribute("aria-hidden", "true");
    }
    this.activeRuleInfoId = null;
    this.ruleInfoPinned = false;
  }
}

// Start application on DOM ready
document.addEventListener("DOMContentLoaded", () => {
  window.app = new DocRuleMatrixApp();
  window.app.init().catch(error => window.app.showError(error));
});
