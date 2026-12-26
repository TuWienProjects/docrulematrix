/**
 * DocRuleMatrix - Traffic-Light Triage Support View (D3.js)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Triage bars that replace the fidelity view of RuleMatrix (Fig. 4C):
 * failures by route, invoices that pass this rule, and invoices the rule
 * could not check. The green part is not the final Pass route.
 */

const SUPPORT_SEGMENTS = [
  { key: "invalid_count", color: "#FF4136", label: "Invalid" },
  { key: "review_count", color: "#FFDC00", label: "Review" },
  { key: "pass_count", color: "#2ad183", label: "Passes" },
  { key: "unchecked_count", color: "#cbd5e1", label: "Can't check" }
];

class SupportView {
  constructor(containerId, options = {}) {
    this.container = d3.select(containerId);
    this.options = Object.assign({
      width: 360,
      rowHeight: 46,
      headerHeight: 110,
      barWidth: 200,
      barHeight: 18,
      sortMode: "default",
      minFailures: 0,
      onSelectRule: () => {}
    }, options);
    this.data = null;
    this.selectedRuleId = null;
  }

  setData(supportData) {
    this.renderAnimated(() => { this.data = supportData; });
  }

  renderAnimated(change) {
    const before = Motion.capture(this.container);
    change();
    this.render();
    Motion.play(this.container, before);
  }

  setProbe(probe) {
    this.probe = probe;
    this.highlightSelection();
  }

  setSelectedRule(ruleId) {
    this.selectedRuleId = ruleId;
    this.highlightSelection();
  }

  setSortMode(mode) {
    if (mode !== "default" && mode !== "fail-count") return;
    if (this.options.sortMode === mode) return;
    this.renderAnimated(() => { this.options.sortMode = mode; });
  }

  setMinFailures(value) {
    this.options.minFailures = value;
    this.highlightSelection();
  }

  render() {
    if (!this.data || !Array.isArray(this.data)) return;

    this.container.selectAll("*").remove();

    const { width, rowHeight, headerHeight, barWidth, barHeight } = this.options;
    const supportList = this.options.sortMode === "fail-count"
      ? this.data
        .map((row, index) => ({ row, index }))
        .sort((a, b) => b.row.fail_count - a.row.fail_count || a.index - b.index)
        .map(item => item.row)
      : this.data;

    const g = this.container.append("g")
      .attr("class", "support-group");

    g.append("text")
      .attr("x", 16).attr("y", headerHeight - 56)
      .attr("font-size", "15px").attr("font-weight", "700").attr("fill", "#334155")
      .text("How often it fails");
    this.drawLegend(g, 16, headerHeight - 34, width - 24);

    // Rows
    supportList.forEach((row, i) => {
      const rowY = headerHeight + i * rowHeight;
      const centerY = rowY + rowHeight / 2;

      const rowG = g.append("g")
        .attr("class", `support-row support-${row.rule_id}`)
        .attr("data-rule-id", row.rule_id)
        .attr("data-key", `bar-row-${row.rule_id}`).attr("data-y", rowY)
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
        .attr("fill", "#ffffff");

      // Stacked Bar Calculation
      const total = row.total_evaluated;
      const barX = 16;
      const barY = centerY - barHeight / 2;
      const isInvalid = row.target_route === "Invalid";
      const failCount = row.fail_count;
      const right = width - 16;
      rowG.append("text")
        .attr("class", "support-fail-count")
        .attr("x", right)
        .attr("y", centerY + 4)
        .attr("text-anchor", "end")
        .attr("font-size", "15px")
        .attr("font-weight", "700")
        .attr("fill", isInvalid ? "#b91c1c" : "#854d0e")
        .text(failCount.toLocaleString("en"));
      const safeBarWidth = Math.max(24, Math.min(barWidth, right - barX - 44));

      const scale = d3.scaleLinear()
        .domain([0, Math.max(1, total)])
        .range([0, safeBarWidth]);

      let currentX = barX;
      SUPPORT_SEGMENTS.forEach((segment) => {
        const segmentWidth = scale(row[segment.key]);
        if (segmentWidth <= 0) return;
        rowG.append("rect")
          .attr("x", currentX).attr("y", barY)
          .attr("width", segmentWidth).attr("height", barHeight)
          .attr("data-key", `bar-${row.rule_id}-${segment.key}`).attr("data-x0", barX)
          .attr("fill", segment.color);
        currentX += segmentWidth;
      });

    });

    this.highlightSelection();
  }

  drawLegend(parent, x, y, maxWidth) {
    let cursorX = x;
    let cursorY = y;
    SUPPORT_SEGMENTS.forEach((segment) => {
      const item = parent.append("g");
      item.append("rect")
        .attr("y", -8).attr("width", 9).attr("height", 9).attr("rx", 2)
        .attr("fill", segment.color);
      const text = item.append("text")
        .attr("x", 14).attr("font-size", "13px").attr("fill", "#334155")
        .text(segment.label);
      const itemWidth = 14 + text.node().getComputedTextLength() + 12;
      if (cursorX > x && cursorX + itemWidth - 12 > x + maxWidth) {
        cursorX = x;
        cursorY += 18;
      }
      item.attr("transform", `translate(${cursorX}, ${cursorY})`);
      cursorX += itemWidth;
    });
  }

  highlightSelection() {
    if (!this.container) return;
    this.container.selectAll(".support-row")
      .attr("opacity", (d, i, nodes) => {
        const ruleId = d3.select(nodes[i]).attr("data-rule-id");
        const row = this.data.find(item => item.rule_id === ruleId);
        const isCurrent = this.probe
          ? !this.probe.rules.length || this.probe.rules.includes(ruleId)
          : !this.selectedRuleId || ruleId === this.selectedRuleId;
        const selectionOpacity = isCurrent ? 1 : 0.25;
        const thresholdOpacity = row && row.fail_count < this.options.minFailures ? 0.18 : 1;
        return selectionOpacity * thresholdOpacity;
      });
  }

  showTooltip(event, row) {
    const tooltip = d3.select("#vis-tooltip");
    const total = row.total_evaluated;
    const labelled = row.annotation_count + row.assisted_count;
    const html = `
      <strong>${row.rule_id}: ${row.rule_name}</strong><br/>
      Route if it fails: ${row.target_route}<br/>
      <hr style="border:none;border-top:1px solid #475569;margin:4px 0;"/>
      Fails, route Invalid: <strong>${row.invalid_count.toLocaleString()}</strong> (${row.invalid_pct}%)<br/>
      Fails, route Review: <strong>${row.review_count.toLocaleString()}</strong> (${row.review_pct}%)<br/>
      Passes this rule: <strong>${row.pass_count.toLocaleString()}</strong> (${row.pass_pct}%)<br/>
      Not checkable: <strong>${row.unchecked_count.toLocaleString()}</strong> (${row.unchecked_pct}%)<br/>
      ${labelled ? `<em>${labelled} of the failures rely on a dataset label.</em><br/>` : ""}
      Invoices in selection: ${total.toLocaleString()}
    `;
    tooltip.html(html).style("opacity", 1);
    positionVisTooltip(tooltip, event, 14);
  }

  hideTooltip() {
    d3.select("#vis-tooltip").style("opacity", 0);
  }
}
