/**
 * DocRuleMatrix - Multi-Attribute Rule Matrix View (D3.js)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Rule matrix (adapted from RuleMatrix, Fig. 4B). Rows are rules, columns are
 * invoice fields. A filled cell means that the rule reads the field. A number
 * counts the rule's failures that also fail another rule reading this field;
 * a vertical line connects these rules.
 */

class MatrixView {
  constructor(containerId, options = {}) {
    this.container = d3.select(containerId);
    this.options = Object.assign({
      rowHeight: 46,
      headerHeight: 110,
      rowHeaderWidth: 220,
      cellWidth: 62,
      mode: "multi",
      sortMode: "default",
      minFailures: 0,
      onSelectRule: () => {},
      onRuleInfo: () => {},
      onHideRuleInfo: () => {}
    }, options);
    this.data = null;
    this.selectedRuleId = null;
    this.disabledRules = new Set();
    this.mode = this.options.mode;
  }

  setData(matrixData) {
    this.renderAnimated(() => { this.data = matrixData; });
  }

  renderAnimated(change) {
    const before = Motion.capture(this.container);
    change();
    this.render();
    Motion.play(this.container, before);
  }

  /** Marks the broken fields and keeps the rules that notice them. */
  setProbe(probe) {
    this.probe = probe;
    this.highlightSelection();
  }

  setMode(mode) {
    if (mode !== "single" && mode !== "multi") return;
    if (this.mode === mode) return;
    this.renderAnimated(() => { this.mode = mode; });
  }

  setSortMode(mode) {
    if (mode !== "default" && mode !== "fail-count") return;
    if (this.options.sortMode === mode) return;
    this.renderAnimated(() => { this.options.sortMode = mode; });
  }

  setDisabledRules(rules) {
    this.disabledRules = rules;
  }

  setMinFailures(value) {
    this.options.minFailures = value;
    this.highlightSelection();
  }

  getDisplayRows() {
    const rows = [...this.data.rows];
    if (this.options.sortMode === "fail-count") {
      rows.sort((a, b) => b.failure_count - a.failure_count || a.index - b.index);
    }
    return rows;
  }

  setSelectedRule(ruleId) {
    this.selectedRuleId = ruleId;
    this.highlightSelection();
  }

  render() {
    if (!this.data || !this.data.rows) return;
    if (this.options.compact) {
      this.renderCompact();
      return;
    }

    this.container.selectAll("*").remove();

    const { rowHeight, headerHeight, rowHeaderWidth, cellWidth } = this.options;
    const rows = this.getDisplayRows();
    const { columns } = this.data;
    const numCols = columns.length;
    const numRows = rows.length;

    const matrixWidth = rowHeaderWidth + numCols * cellWidth;
    const matrixHeight = headerHeight + numRows * rowHeight;

    const g = this.container.append("g")
      .attr("class", "matrix-group");

    // Column Headers (invoice fields, angled at 45 degrees)
    const colHeadersGroup = g.append("g")
      .attr("class", "col-headers")
      .attr("transform", `translate(${rowHeaderWidth}, ${headerHeight - 8})`);

    columns.forEach((col, j) => {
      const colX = j * cellWidth + cellWidth / 2;
      const colG = colHeadersGroup.append("g")
        .attr("class", "col-header").attr("data-field", col.key)
        .attr("transform", `translate(${colX}, 0) rotate(-45)`);

      colG.append("text")
        .attr("x", 0)
        .attr("y", 0)
        .attr("text-anchor", "start")
        .attr("font-size", "14px")
        .attr("font-weight", "500")
        .text(col.name);

      const readers = this.data.rows.filter(row => row.fields.some(field => field.index === j));
      colG
        .on("mouseenter", event => this.placeTooltip(event,
          `<strong>${col.name}</strong><br/>Read by ${readers.map(row => row.short_name).join(", ")}`))
        .on("mouseleave", () => this.hideTooltip());
    });

    // Rows
    rows.forEach((row, i) => {
      const rowY = headerHeight + i * rowHeight;

      const rowG = g.append("g")
        .attr("class", `matrix-row row-${row.id}`)
        .attr("data-rule-id", row.id)
        .attr("data-key", `row-${row.id}`).attr("data-y", rowY)
        .attr("cursor", "pointer")
        .on("click", () => {
          this.options.onSelectRule(row.id);
        })
        .on("mouseenter", (event) => {
          this.showTooltip(event, row);
          rowG.select(".row-bg").attr("fill", "#f1f5f9");
        })
        .on("mouseleave", () => {
          this.hideTooltip();
          rowG.select(".row-bg").attr("fill", "#ffffff");
        });

      // Row background
      rowG.append("rect")
        .attr("class", "row-bg")
        .attr("x", 0)
        .attr("y", rowY)
        .attr("width", matrixWidth)
        .attr("height", rowHeight)
        .attr("fill", "#ffffff");

      // --- Row Header (Left) ---
      // Rule Index pill (e.g. R1)
      const isInvalid = row.route === "Invalid";
      const tagBg = isInvalid ? "#fee2e2" : "#fef9c3";
      const tagText = isInvalid ? "#991b1b" : "#854d0e";
      const tagBorder = isInvalid ? "#f87171" : "#facc15";

      rowG.append("rect")
        .attr("x", 4)
        .attr("y", rowY + rowHeight / 2 - 10)
        .attr("width", 31)
        .attr("height", 20)
        .attr("rx", 3)
        .attr("fill", tagBg)
        .attr("stroke", tagBorder)
        .attr("stroke-width", 1);

      rowG.append("text")
        .attr("x", 19.5)
        .attr("y", rowY + rowHeight / 2 + 4)
        .attr("text-anchor", "middle")
        .attr("font-size", "12px")
        .attr("font-weight", "700")
        .attr("fill", tagText)
        .text(`R${row.index + 1}`);

      const nameLabel = rowG.append("text")
        .attr("x", 41).attr("y", rowY + rowHeight / 2 - 1)
        .attr("font-size", "15px").attr("font-weight", "600").attr("fill", "#0f172a")
        .text(row.short_name);
      const infoX = 41 + nameLabel.node().getComputedTextLength() + 13;
      this.appendRuleInfoButton(rowG, row.id, infoX, rowY + rowHeight / 2 - 6);

      rowG.append("text")
        .attr("x", 41).attr("y", rowY + rowHeight / 2 + 14)
        .attr("font-size", "12px").attr("font-weight", "600")
        .attr("fill", isInvalid ? "#b91c1c" : "#92400e")
        .text(this.rowNote(row));

      columns.forEach((column, j) => {
        const cellX = rowHeaderWidth + j * cellWidth;
        const field = row.fields.find(item => item.index === j);
        if (field) {
          this.drawCell(rowG, row, field, column, cellX, rowY);
        } else {
          rowG.append("circle")
            .attr("cx", cellX + cellWidth / 2).attr("cy", rowY + rowHeight / 2)
            .attr("r", 1).attr("fill", "#e2e8f0");
        }
      });
    });

    // Separators between header, payment, line and total fields
    columns.forEach((column, j) => {
      if (j > 0 && column.group === columns[j - 1].group) return;
      const x = rowHeaderWidth + j * cellWidth;
      g.append("line")
        .attr("x1", x).attr("x2", x).attr("y1", headerHeight).attr("y2", matrixHeight)
        .attr("stroke", "#e2e8f0").attr("stroke-width", 1).attr("pointer-events", "none");
    });

    columns.forEach((column, j) => {
      g.append("rect")
        .attr("class", "col-mark").attr("data-field", column.key)
        .attr("x", rowHeaderWidth + j * cellWidth).attr("y", headerHeight)
        .attr("width", cellWidth).attr("height", matrixHeight - headerHeight).attr("rx", 5);
    });

    if (this.mode === "multi") this.drawSharedLinks(g, rows, columns);
    this.highlightSelection();
  }

  /** Connects the cells of a column whose rules fail on the same invoices. */
  drawSharedLinks(g, rows, columns) {
    const { rowHeight, headerHeight, rowHeaderWidth, cellWidth } = this.options;
    columns.forEach((_, j) => {
      const linked = rows.flatMap((row, i) =>
        row.fields.some(field => field.index === j && field.shared_failures) ? [i] : []);
      linked.slice(1).forEach((end, k) => {
        const x = rowHeaderWidth + (j + 0.5) * cellWidth;
        g.append("line")
          .attr("class", "shared-link")
          .attr("data-key", `link-${j}-${rows[linked[k]].id}-${rows[end].id}`)
          .attr("x1", x).attr("x2", x)
          .attr("y1", headerHeight + (linked[k] + 0.5) * rowHeight)
          .attr("y2", headerHeight + (end + 0.5) * rowHeight)
          .attr("stroke", "#0f172a").attr("stroke-width", 2.5).attr("pointer-events", "none");
      });
    });
  }

  rowNote(row) {
    if (this.disabledRules.has(row.id)) return "Switched off";
    return row.route === "Invalid" ? "Invalid" : "Review";
  }

  drawCell(parent, row, field, column, cellX, rowY) {
    const { rowHeight, cellWidth } = this.options;
    const isInvalid = row.route === "Invalid";
    const shared = this.mode === "multi" ? field.shared_failures : 0;
    const cell = parent.append("g").attr("class", "matrix-cell");
    cell.append("rect")
      .attr("x", cellX + 1.5).attr("y", rowY + 4)
      .attr("width", cellWidth - 3).attr("height", rowHeight - 8).attr("rx", 3)
      .attr("fill", isInvalid ? "#fecaca" : "#fde68a")
      .attr("opacity", 0.6);
    if (shared) {
      const most = d3.max(this.data.rows.flatMap(other => other.fields.map(item => item.shared_failures)));
      const radius = d3.scaleSqrt().domain([0, most]).range([2.5, Math.min(11, cellWidth / 2 - 3)]);
      cell.append("circle")
        .attr("class", "shared-dot").attr("data-field", column.key)
        .attr("data-key", `dot-${row.id}-${field.index}`)
        .attr("cx", cellX + cellWidth / 2).attr("cy", rowY + rowHeight / 2).attr("r", radius(shared))
        .attr("fill", "#0f172a");
    }
    // The cell adds its field to the row tooltip, so only one tooltip is visible.
    cell
      .on("mouseenter", event => this.showTooltip(event, row, field, column))
      .on("mouseleave", event => this.showTooltip(event, row));
  }

  drawBar(parent, x, y, width, segments) {
    const total = d3.sum(segments, segment => segment[0]);
    let cursor = x;
    segments.forEach(([count, color]) => {
      if (!count) return;
      const segmentWidth = width * count / total;
      parent.append("rect")
        .attr("x", cursor).attr("y", y)
        .attr("width", segmentWidth).attr("height", 6)
        .attr("fill", color);
      cursor += segmentWidth;
    });
  }

  appendRuleInfoButton(parent, ruleId, x, y) {
    const trigger = parent.append("g")
      .attr("class", "rule-info-trigger")
      .attr("transform", `translate(${x}, ${y})`)
      .attr("role", "button")
      .attr("tabindex", 0)
      .attr("aria-label", `Rule information for ${ruleId}`)
      .attr("aria-haspopup", "true")
      .on("mouseenter", (event) => {
        this.hideTooltip();
        this.options.onRuleInfo(ruleId, event, trigger.node(), false);
      })
      .on("mouseleave", () => this.options.onHideRuleInfo())
      .on("click", (event) => {
        event.stopPropagation();
        this.options.onRuleInfo(ruleId, event, trigger.node(), true);
      })
      .on("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          this.options.onRuleInfo(ruleId, event, trigger.node(), true);
        }
      });

    trigger.append("circle")
      .attr("cx", 0)
      .attr("cy", 0)
      .attr("r", 7)
      .attr("fill", "#ffffff")
      .attr("stroke", "#94a3b8");
    trigger.append("text")
      .attr("x", 0)
      .attr("y", 3.5)
      .attr("text-anchor", "middle")
      .attr("font-size", "12px")
      .attr("font-weight", "700")
      .attr("fill", "#0369a1")
      .attr("pointer-events", "none")
      .text("i");
    return trigger;
  }

  /** Narrow screens: one full-width bar per rule instead of a 15-column grid. */
  renderCompact() {
    this.container.selectAll("*").remove();
    const { width, headerHeight, rowHeight } = this.options;
    const g = this.container.append("g").attr("class", "matrix-group matrix-compact");

    g.append("text")
      .attr("x", 12).attr("y", 19)
      .attr("font-size", "15px").attr("font-weight", "700").attr("fill", "#334155")
      .text("Rules and what they read");
    this.getDisplayRows().forEach((row, i) => {
      const rowY = headerHeight + i * rowHeight;
      const isInvalid = row.route === "Invalid";
      const rowG = g.append("g")
        .attr("class", `matrix-row row-${row.id}`)
        .attr("data-rule-id", row.id)
        .attr("cursor", "pointer")
        .on("click", () => this.options.onSelectRule(row.id));

      rowG.append("rect")
        .attr("class", "row-bg")
        .attr("y", rowY).attr("width", width).attr("height", rowHeight)
        .attr("fill", i % 2 === 0 ? "#ffffff" : "#f8fafc").attr("stroke", "#e2e8f0");
      const name = rowG.append("text")
        .attr("x", 12).attr("y", rowY + 17)
        .attr("font-size", "14px").attr("font-weight", "700").attr("fill", "#0f172a")
        .text(`R${row.index + 1}  ${row.short_name}`);
      this.appendRuleInfoButton(rowG, row.id, 12 + name.node().getComputedTextLength() + 13, rowY + 13);
      rowG.append("text")
        .attr("x", width - 12).attr("y", rowY + 17)
        .attr("text-anchor", "end").attr("font-size", "14px").attr("font-weight", "700")
        .attr("fill", isInvalid ? "#b91c1c" : "#92400e")
        .text(`${row.failure_count} fail`);
      this.drawBar(rowG, 12, rowY + 25, width - 24, [
        [row.failure_count, isInvalid ? "#FF4136" : "#FFDC00"],
        [row.passed_count, "#2ad183"],
        [row.unchecked_count, "#cbd5e1"]
      ]);
      const { columns } = this.data;
      const shared = row.fields.filter(field => field.shared_failures)
        .map(field => `${field.shared_failures} shared via ${columns[field.index].name}`);
      const reads = row.fields.length > 3
        ? `reads ${row.fields.length} fields`
        : `reads ${row.fields.map(field => columns[field.index].name).join(", ")}`;
      const notes = this.mode === "multi" && shared.length ? shared : [reads];
      rowG.append("text")
        .attr("x", 12).attr("y", rowY + 45)
        .attr("font-size", "12px").attr("fill", "#475569")
        .text([this.rowNote(row), ...notes].join(" · "));
    });

    this.highlightSelection();
  }

  highlightSelection() {
    if (!this.container) return;
    this.container.selectAll(".matrix-row")
      .attr("opacity", (d, i, nodes) => {
        const ruleId = d3.select(nodes[i]).attr("data-rule-id");
        const row = this.data.rows.find(item => item.id === ruleId);
        const isCurrent = this.probe
          ? !this.probe.rules.length || this.probe.rules.includes(ruleId)
          : !this.selectedRuleId || ruleId === this.selectedRuleId;
        const selectionOpacity = isCurrent ? 1 : 0.25;
        const thresholdOpacity = row && row.failure_count < this.options.minFailures ? 0.18 : 1;
        return selectionOpacity * thresholdOpacity;
      });
    // Shared errors are counts over many invoices, so they step back for a single one.
    this.container.selectAll(".shared-link").attr("opacity", this.probe || this.selectedRuleId ? 0.15 : 1);
    const probe = this.probe;
    this.container.selectAll(".shared-dot")
      .attr("opacity", function () { return !probe || probe.fields.includes(this.dataset.field) ? 1 : 0.1; });
    this.container.selectAll(".col-mark, .col-header")
      .classed("is-broken", function () { return Boolean(probe?.fields.includes(this.dataset.field)); });
  }

  showTooltip(event, row, field, column) {
    const cellText = field ? `
      <hr style="border:none;border-top:1px solid #475569;margin:4px 0;"/>
      Reads: <strong>${column.name}</strong><br/>
      ${field.shared_failures
        ? `${field.shared_failures} of ${row.failure_count} failures also fail another rule that reads this field`
        : "No failure shared with another rule through this field"}` : "";
    this.placeTooltip(event, `
      <strong>R${row.index + 1} ${row.name}</strong><br/>
      <em>${row.condition_text}</em><br/>
      ${row.description}<br/>
      <hr style="border:none;border-top:1px solid #475569;margin:4px 0;"/>
      Fails: <strong>${row.failure_count.toLocaleString()}</strong> (${row.coverage_pct}%), route ${row.route}<br/>
      Passes: ${row.passed_count.toLocaleString()} · not checkable: ${row.unchecked_count.toLocaleString()}
      ${["R_DUPLICATE", "R_GROUNDING"].includes(row.id) ? "<br/><em>Some results rely on dataset labels.</em>" : ""}${cellText}
    `);
  }

  placeTooltip(event, html) {
    const tooltip = d3.select("#vis-tooltip");
    tooltip.html(html).style("opacity", 1);
    positionVisTooltip(tooltip, event, 14);
  }

  hideTooltip() {
    d3.select("#vis-tooltip").style("opacity", 0);
  }
}
