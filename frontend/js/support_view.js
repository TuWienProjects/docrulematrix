/**
 * DocRuleMatrix - Traffic-Light Triage Support View (D3.js)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Implements the Traffic-Light Triage support view (TVCG Fig. 4C replacement):
 * - Replaces probabilistic ML fidelity circles with deterministic triage stacked bars.
 * - Colors: Red (#FF4136, Invalid), Yellow (#FFDC00, Review), Green (#2ECC40, Pass).
 * - Visualizes discrete invoice counts caught and passed per rule.
 */

class SupportView {
  constructor(containerId, options = {}) {
    this.container = d3.select(containerId);
    this.options = Object.assign({
      width: 360,
      rowHeight: 46,
      headerHeight: 110,
      barWidth: 200,
      barHeight: 18,
      onSelectRule: () => {}
    }, options);
    this.data = null;
    this.selectedRuleId = null;
  }

  setData(supportData) {
    this.data = supportData;
    this.render();
  }

  setSelectedRule(ruleId) {
    this.selectedRuleId = ruleId;
    this.highlightSelection();
  }

  render() {
    if (!this.data || !Array.isArray(this.data)) return;

    this.container.selectAll("*").remove();

    const { width, rowHeight, headerHeight, barWidth, barHeight } = this.options;
    const supportList = this.data;

    const g = this.container.append("g")
      .attr("class", "support-group");

    // Title / Header label
    g.append("text")
      .attr("x", width / 2)
      .attr("y", headerHeight - 16)
      .attr("text-anchor", "middle")
      .attr("font-size", "11px")
      .attr("font-weight", "700")
      .attr("fill", "#475569")
      .text("TRAFFIC-LIGHT TRIAGE (SUPPORT VIEW)");

    // Sub-header explaining the glyphs
    g.append("text")
      .attr("x", width / 2)
      .attr("y", headerHeight - 34)
      .attr("text-anchor", "middle")
      .attr("font-size", "9.5px")
      .attr("fill", "#64748b")
      .text("RED: Invalid | YELLOW: Review | GREEN: Pass");

    // Rows
    supportList.forEach((row, i) => {
      const rowY = headerHeight + i * rowHeight;
      const centerY = rowY + rowHeight / 2;

      const rowG = g.append("g")
        .attr("class", `support-row support-${row.rule_id}`)
        .attr("data-rule-id", row.rule_id)
        .attr("cursor", "pointer")
        .on("click", () => {
          this.options.onSelectRule(row.rule_id);
        })
        .on("mouseenter", (event) => {
          this.showTooltip(event, row);
        })
        .on("mouseleave", () => {
          this.hideTooltip();
        });

      // Background zebra
      rowG.append("rect")
        .attr("x", 0)
        .attr("y", rowY)
        .attr("width", width)
        .attr("height", rowHeight)
        .attr("fill", i % 2 === 0 ? "#ffffff" : "#f8fafc")
        .attr("stroke", "#e2e8f0")
        .attr("stroke-width", 0.5);

      // Stacked Bar Calculation
      const total = row.total_evaluated || 2050;
      const barX = 16;
      const barY = centerY - barHeight / 2;

      const scale = d3.scaleLinear()
        .domain([0, total])
        .range([0, barWidth]);

      const wInvalid = scale(row.invalid_count);
      const wReview = scale(row.review_count);
      const wPass = scale(row.pass_count);

      // Stack container border
      rowG.append("rect")
        .attr("x", barX)
        .attr("y", barY)
        .attr("width", barWidth)
        .attr("height", barHeight)
        .attr("rx", 3)
        .attr("fill", "#f1f5f9")
        .attr("stroke", "#cbd5e1")
        .attr("stroke-width", 1);

      let currentX = barX;

      // 1. Red Segment (Invalid)
      if (row.invalid_count > 0) {
        rowG.append("rect")
          .attr("x", currentX)
          .attr("y", barY)
          .attr("width", Math.max(3, wInvalid))
          .attr("height", barHeight)
          .attr("fill", "#FF4136");
        currentX += Math.max(3, wInvalid);
      }

      // 2. Yellow Segment (Review)
      if (row.review_count > 0) {
        rowG.append("rect")
          .attr("x", currentX)
          .attr("y", barY)
          .attr("width", Math.max(3, wReview))
          .attr("height", barHeight)
          .attr("fill", "#FFDC00");
        currentX += Math.max(3, wReview);
      }

      // 3. Green Segment (Pass)
      if (row.pass_count > 0) {
        const remainingW = Math.max(0, barX + barWidth - currentX);
        rowG.append("rect")
          .attr("x", currentX)
          .attr("y", barY)
          .attr("width", remainingW)
          .attr("height", barHeight)
          .attr("fill", "#2ECC40")
          .attr("opacity", 0.85);
      }

      // Count label inside/beside the bar
      const isInvalid = row.target_route === "Invalid";
      const failCount = row.fail_count;
      const failPct = ((failCount / total) * 100).toFixed(1);

      rowG.append("text")
        .attr("x", barX + barWidth + 8)
        .attr("y", centerY + 4)
        .attr("font-size", "11px")
        .attr("font-weight", "700")
        .attr("fill", isInvalid ? "#b91c1c" : "#854d0e")
        .text(`${failCount} (${failPct}%)`);

      // Action Tag badge on the far right
      const tagX = width - 85;
      const tagBg = isInvalid ? "#fee2e2" : "#fef9c3";
      const tagBorder = isInvalid ? "#fca5a5" : "#fde047";
      const tagTextColor = isInvalid ? "#991b1b" : "#854d0e";
      const tagLabel = isInvalid ? "INVALID" : "REVIEW";

      rowG.append("rect")
        .attr("x", tagX)
        .attr("y", centerY - 9)
        .attr("width", 75)
        .attr("height", 18)
        .attr("rx", 3)
        .attr("fill", tagBg)
        .attr("stroke", tagBorder)
        .attr("stroke-width", 1);

      rowG.append("text")
        .attr("x", tagX + 37)
        .attr("y", centerY + 4)
        .attr("text-anchor", "middle")
        .attr("font-size", "9px")
        .attr("font-weight", "700")
        .attr("fill", tagTextColor)
        .text(tagLabel);
    });

    this.highlightSelection();
  }

  highlightSelection() {
    if (!this.container) return;
    this.container.selectAll(".support-row")
      .attr("opacity", (d, i, nodes) => {
        if (!this.selectedRuleId) return 1.0;
        const ruleId = d3.select(nodes[i]).attr("data-rule-id");
        return ruleId === this.selectedRuleId ? 1.0 : 0.4;
      });
  }

  showTooltip(event, row) {
    const tooltip = d3.select("#vis-tooltip");
    const total = row.total_evaluated || 2050;
    const html = `
      <strong>${row.rule_id}: ${row.rule_name}</strong><br/>
      Target Action: <span style="font-weight:700;">${row.target_route}</span><br/>
      <hr style="border:none;border-top:1px solid #475569;margin:4px 0;"/>
      <span style="color:#FF4136;font-weight:700;">● Invalid:</span> ${row.invalid_count.toLocaleString()} (${row.invalid_pct}%)<br/>
      <span style="color:#FFDC00;font-weight:700;">● Human Review:</span> ${row.review_count.toLocaleString()} (${row.review_pct}%)<br/>
      <span style="color:#2ECC40;font-weight:700;">● Passing:</span> ${row.pass_count.toLocaleString()} (${row.pass_pct}%)<br/>
      Total Evaluated: <strong>${total.toLocaleString()}</strong> invoices<br/>
      <span style="font-size:10px;color:#94a3b8;">Click bar to filter data table</span>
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
