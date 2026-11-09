/**
 * DocRuleMatrix - Multi-Attribute Rule Matrix View (D3.js)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Implements the Rule Matrix grid visualization (TVCG Fig. 4B):
 * - 13 rows representing deterministic financial and formatting rules.
 * - 13 columns representing invoice features and data attributes.
 * - Cells display interactive condition glyphs (clauses) with logic,
 *   thresholds, and failure volume.
 */

class MatrixView {
  constructor(containerId, options = {}) {
    this.container = d3.select(containerId);
    this.options = Object.assign({
      rowHeight: 46,
      headerHeight: 110,
      rowHeaderWidth: 220,
      cellWidth: 62,
      onSelectRule: () => {}
    }, options);
    this.data = null;
    this.selectedRuleId = null;
  }

  setData(matrixData) {
    this.data = matrixData;
    this.render();
  }

  setSelectedRule(ruleId) {
    this.selectedRuleId = ruleId;
    this.highlightSelection();
  }

  render() {
    if (!this.data || !this.data.rows) return;

    this.container.selectAll("*").remove();

    const { rowHeight, headerHeight, rowHeaderWidth, cellWidth } = this.options;
    const { rows, columns } = this.data;
    const numCols = columns.length;
    const numRows = rows.length;

    const matrixWidth = rowHeaderWidth + numCols * cellWidth;
    const matrixHeight = headerHeight + numRows * rowHeight;

    const g = this.container.append("g")
      .attr("class", "matrix-group");

    // Title / Header label
    g.append("text")
      .attr("x", rowHeaderWidth + (numCols * cellWidth) / 2)
      .attr("y", 16)
      .attr("text-anchor", "middle")
      .attr("font-size", "11px")
      .attr("font-weight", "700")
      .attr("fill", "#475569")
      .text("MULTI-ATTRIBUTE RULE MATRIX (ROWS: RULES | COLS: FEATURES)");

    // Column Headers (Features angled at 45 degrees)
    const colHeadersGroup = g.append("g")
      .attr("class", "col-headers")
      .attr("transform", `translate(${rowHeaderWidth}, ${headerHeight - 8})`);

    columns.forEach((col, j) => {
      const colX = j * cellWidth + cellWidth / 2;
      const colG = colHeadersGroup.append("g")
        .attr("transform", `translate(${colX}, 0) rotate(-45)`);

      colG.append("text")
        .attr("x", 0)
        .attr("y", 0)
        .attr("text-anchor", "start")
        .attr("font-size", "10px")
        .attr("font-weight", "600")
        .attr("fill", "#334155")
        .text(col.name);
    });

    // Vertical column grid lines
    for (let j = 0; j <= numCols; j++) {
      const colX = rowHeaderWidth + j * cellWidth;
      g.append("line")
        .attr("x1", colX)
        .attr("y1", headerHeight)
        .attr("x2", colX)
        .attr("y2", matrixHeight)
        .attr("stroke", "#e2e8f0")
        .attr("stroke-width", 1);
    }

    // Rows
    rows.forEach((row, i) => {
      const rowY = headerHeight + i * rowHeight;

      const rowG = g.append("g")
        .attr("class", `matrix-row row-${row.id}`)
        .attr("data-rule-id", row.id)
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
          rowG.select(".row-bg").attr("fill", i % 2 === 0 ? "#ffffff" : "#f8fafc");
        });

      // Row background
      rowG.append("rect")
        .attr("class", "row-bg")
        .attr("x", 0)
        .attr("y", rowY)
        .attr("width", matrixWidth)
        .attr("height", rowHeight)
        .attr("fill", i % 2 === 0 ? "#ffffff" : "#f8fafc")
        .attr("stroke", "#e2e8f0")
        .attr("stroke-width", 0.5);

      // --- Row Header (Left) ---
      // Rule Index pill (e.g. R1)
      const isInvalid = row.route === "Invalid";
      const tagBg = isInvalid ? "#fee2e2" : "#fef9c3";
      const tagText = isInvalid ? "#991b1b" : "#854d0e";
      const tagBorder = isInvalid ? "#f87171" : "#facc15";

      rowG.append("rect")
        .attr("x", 8)
        .attr("y", rowY + 12)
        .attr("width", 26)
        .attr("height", 20)
        .attr("rx", 3)
        .attr("fill", tagBg)
        .attr("stroke", tagBorder)
        .attr("stroke-width", 1);

      rowG.append("text")
        .attr("x", 21)
        .attr("y", rowY + 26)
        .attr("text-anchor", "middle")
        .attr("font-size", "10px")
        .attr("font-weight", "700")
        .attr("fill", tagText)
        .text(`R${i + 1}`);

      // Rule short name
      rowG.append("text")
        .attr("x", 40)
        .attr("y", rowY + 22)
        .attr("font-size", "11px")
        .attr("font-weight", "600")
        .attr("fill", "#0f172a")
        .text(row.short_name);

      // Route badge (Invalid/Review)
      rowG.append("text")
        .attr("x", 40)
        .attr("y", rowY + 35)
        .attr("font-size", "9px")
        .attr("font-weight", "600")
        .attr("fill", isInvalid ? "#dc2626" : "#b45309")
        .text(`Target: ${row.route.toUpperCase()}`);

      // --- Grid Cells ---
      for (let j = 0; j < numCols; j++) {
        const cellX = rowHeaderWidth + j * cellWidth;
        const cellCenterY = rowY + rowHeight / 2;

        if (j === row.feature_index) {
          // ACTIVE CLAUSE GLYPH (TVCG Fig. 4B)
          const glyphG = rowG.append("g")
            .attr("class", "clause-glyph");

          // Card container
          const glyphBorder = isInvalid ? "#ef4444" : "#eab308";
          const glyphBg = isInvalid ? "#fef2f2" : "#fefce8";

          glyphG.append("rect")
            .attr("x", cellX + 3)
            .attr("y", rowY + 5)
            .attr("width", cellWidth - 6)
            .attr("height", rowHeight - 10)
            .attr("rx", 4)
            .attr("fill", glyphBg)
            .attr("stroke", glyphBorder)
            .attr("stroke-width", 1.5);

          // Condition icon / text indicator
          glyphG.append("text")
            .attr("x", cellX + cellWidth / 2)
            .attr("y", rowY + 19)
            .attr("text-anchor", "middle")
            .attr("font-size", "8.5px")
            .attr("font-weight", "700")
            .attr("fill", isInvalid ? "#991b1b" : "#713f12")
            .text(row.clause_label || "RULE");

          // Failure count inside glyph
          glyphG.append("text")
            .attr("x", cellX + cellWidth / 2)
            .attr("y", rowY + 32)
            .attr("text-anchor", "middle")
            .attr("font-size", "8.5px")
            .attr("font-weight", "600")
            .attr("fill", isInvalid ? "#dc2626" : "#a16207")
            .text(`${row.failure_count} fails`);
        } else {
          // Inactive cell dot
          rowG.append("circle")
            .attr("cx", cellX + cellWidth / 2)
            .attr("cy", cellCenterY)
            .attr("r", 1.5)
            .attr("fill", "#cbd5e1");
        }
      }
    });

    this.highlightSelection();
  }

  highlightSelection() {
    if (!this.container) return;
    this.container.selectAll(".matrix-row")
      .attr("opacity", (d, i, nodes) => {
        if (!this.selectedRuleId) return 1.0;
        const ruleId = d3.select(nodes[i]).attr("data-rule-id");
        return ruleId === this.selectedRuleId ? 1.0 : 0.4;
      });
  }

  showTooltip(event, row) {
    const tooltip = d3.select("#vis-tooltip");
    const html = `
      <strong>Rule ${row.index + 1}: ${row.name}</strong><br/>
      Attribute: <strong>${row.feature_key}</strong> (${row.category})<br/>
      Condition: <em>${row.condition_text}</em><br/>
      Description: ${row.description}<br/>
      <hr style="border:none;border-top:1px solid #475569;margin:4px 0;"/>
      Triage Outcome: <strong>${row.route}</strong><br/>
      Failing Documents: <strong>${row.failure_count.toLocaleString()}</strong> (${row.coverage_pct}%)<br/>
      <span style="font-size:10px;color:#94a3b8;">Click row to filter data table</span>
    `;
    tooltip.html(html)
      .style("left", `${event.pageX + 14}px`)
      .style("top", `${event.pageY - 30}px`)
      .style("opacity", 1);
  }

  hideTooltip() {
    d3.select("#vis-tooltip").style("opacity", 0);
  }
}
