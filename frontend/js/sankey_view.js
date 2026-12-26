/**
 * DocRuleMatrix - Sankey Data Flow View (D3.js)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Vertical data flow next to the matrix (adapted from RuleMatrix, Fig. 4A):
 * - every width is linear in the number of invoices, starting at zero;
 * - an invoice leaves the stream at the first rule it fails: the stream splits at
 *   a joint, falls and bends into the row of the rule;
 * - the colour is the final route of the invoices, in the trunk and in the branches;
 * - what remains after 13 rules leaves at the bottom as Pass.
 */

class SankeyView {
  constructor(containerId, options = {}) {
    this.container = d3.select(containerId);
    this.options = Object.assign({
      width: 220,
      rowHeight: 46,
      headerHeight: 110,
      flowWidth: 90,
      minFailures: 0,
      labelled: false,
      onSelectRule: () => {}
    }, options);
    this.data = null;
    this.selectedRuleId = null;
  }

  setData(sankeyData) {
    const before = Motion.capture(this.container);
    this.data = sankeyData;
    this.render();
    Motion.play(this.container, before);
  }

  /** Marks where the example invoice leaves: at the first rule it fails, or as Pass. */
  setProbe(probe) {
    this.probe = probe;
    this.container.selectAll(".flow-invoice").remove();
    this.highlightSelection();
    if (!probe || !this.data) return;
    const track = this.track(this.exitIndex(probe));
    const color = { Invalid: "#FF4136", Pass: "#2ad183" }[probe.route] || "#FFDC00";
    FeedView.drawPage(this.container, color).attr("transform", `translate(${track.end}, ${track.y})`);
  }

  exitIndex(probe) {
    const index = this.data.stages.findIndex(stage => probe.rules.includes(stage.rule_id));
    return index < 0 ? this.data.stages.length : index;
  }

  /** The middle line of the stream that leaves at a rule, or at the end as Pass. */
  track(index) {
    const { widthScale, joint, trunkX, exit } = this.geometry();
    const stage = this.data.stages[index];
    const left = trunkX + (stage ? widthScale(stage.passed_volume) : 0);
    const right = trunkX + widthScale(stage ? stage.incoming_volume : this.data.final_pass_volume);
    const middle = (left + right) / 2;
    const radius = this.bendRadius(middle, right - left, stage ? this.branchEnd() : this.options.width - 70);
    return {
      middle, radius, top: joint(0) - 16, joint: joint(index),
      y: stage ? joint(index) + this.options.rowHeight : exit.y,
      end: Math.max(this.branchEnd() - 26, middle + radius)
    };
  }

  setSelectedRule(ruleId) {
    this.selectedRuleId = ruleId;
    this.highlightSelection();
  }

  /** Rule numbers are needed when the matrix rows are not beside the flow. */
  setLabelled(value) {
    if (this.options.labelled === value) return;
    this.options.labelled = value;
    this.render();
    if (this.probe) this.setProbe(this.probe);
  }

  /** Positions shared by the drawing and the travelling invoice. */
  geometry() {
    const { rowHeight, headerHeight, flowWidth } = this.options;
    // Linear from zero, so two streams can be compared by width.
    const widthScale = d3.scaleLinear().domain([0, Math.max(1, this.data.total_volume)]).range([0, flowWidth]);
    const finalWidth = widthScale(this.data.final_pass_volume || 0);
    return {
      widthScale,
      trunkX: 30,
      // The stream of a rule leaves one row above it, so it has room to fall.
      joint: (index) => headerHeight + (index - 0.5) * rowHeight,
      exit: { width: finalWidth, y: headerHeight + this.data.stages.length * rowHeight + 8 + finalWidth / 2 }
    };
  }

  /** Radius of the middle line; the inner edge of a wide stream must not fold. */
  bendRadius(middle, streamWidth, end) {
    return Math.max(streamWidth / 2 + 3, Math.min(this.options.rowHeight * 0.8, end - middle - 6));
  }

  /** Outline of a stream from x1 to x2 that falls from top and bends to the right at y. */
  bend(x1, x2, middle, radius, top, y, end) {
    const centerX = middle + radius;
    const centerY = y - radius;
    const outer = centerX - x1;
    const inner = centerX - x2;
    const stop = Math.max(end, centerX);
    return `M ${x1} ${top} L ${x1} ${centerY} A ${outer} ${outer} 0 0 0 ${centerX} ${centerY + outer}
      L ${stop} ${centerY + outer} L ${stop} ${centerY + inner} L ${centerX} ${centerY + inner}
      A ${inner} ${inner} 0 0 1 ${x2} ${centerY} L ${x2} ${top} Z`;
  }

  /** White rounded joint where a stream splits. */
  drawJoint(group, key, y, streamWidth) {
    group.append("rect")
      .attr("class", "sankey-joint").attr("data-key", `joint-${key}`)
      .attr("x", 26).attr("y", y - 4).attr("width", streamWidth + 8).attr("height", 8).attr("rx", 4)
      .attr("fill", "#ffffff").attr("stroke", "#64748b").attr("stroke-width", 1.2);
  }

  branchEnd() {
    return this.options.width - (this.options.labelled ? 32 : 0);
  }

  setMinFailures(value) {
    this.options.minFailures = value;
    this.highlightSelection();
  }

  render() {
    if (!this.data || !this.data.stages) return;

    // Remove existing
    this.container.selectAll("*").remove();

    const { width, rowHeight, headerHeight } = this.options;
    const stages = this.data.stages;
    const totalVolume = this.data.total_volume;
    const { widthScale, joint, trunkX, exit } = this.geometry();
    const top = joint(0) - 16;
    const COLORS = { invalid: "#FF4136", review: "#FFDC00", pass: "#2ad183" };

    const g = this.container.append("g")
      .attr("class", "sankey-group");

    g.append("text")
      .attr("x", trunkX).attr("y", top - 7)
      .attr("font-size", "15px").attr("font-weight", "700").attr("fill", "#334155")
      .text("Invoices");

    // Draw stages
    stages.forEach((stage, idx) => {
      const stageY = headerHeight + idx * rowHeight;
      const centerY = stageY + rowHeight / 2;

      const composition = stage.triage_composition;
      const next = idx + 1 < stages.length
        ? stages[idx + 1].triage_composition : { invalid: 0, review: 0, pass: this.data.final_pass_volume };

      const stageGroup = g.append("g")
        .attr("class", `sankey-stage stage-${stage.rule_id}`)
        .attr("data-failure-count", stage.total_rule_failures ?? stage.failed_volume)
        .attr("cursor", "pointer")
        .on("click", () => {
          this.options.onSelectRule(stage.rule_id);
        })
        .on("mouseenter", (event) => {
          this.showTooltip(event, stage, totalVolume, next);
        })
        .on("mouseleave", () => {
          this.hideTooltip();
        });

      stageGroup.append("rect")
        .attr("x", 0).attr("y", stageY).attr("width", width).attr("height", rowHeight)
        .attr("fill", "transparent");

      if (this.options.labelled) {
        stageGroup.append("text")
          .attr("x", width - 26).attr("y", centerY + 4)
          .attr("font-size", "13px").attr("font-weight", "700").attr("fill", "#334155")
          .text(`R${idx + 1}`);
      }

      // The bands keep the route mix visible while the trunk narrows.
      const segmentTop = idx ? joint(idx - 1) : top;
      let bandX = trunkX;
      Object.keys(COLORS).forEach((name) => {
        const bandWidth = widthScale(composition[name]);
        stageGroup.append("rect")
          .attr("x", bandX).attr("y", segmentTop).attr("width", bandWidth).attr("height", joint(idx) - segmentTop)
          .attr("class", `sankey-trunk-band band-${name}`)
          .attr("data-key", `trunk-${stage.rule_id}-${name}`).attr("data-x0", trunkX)
          .attr("fill", COLORS[name]).attr("opacity", 0.85);
        bandX += bandWidth;
      });

      // The invoices that fail here fall out of the right side of the trunk.
      const left = trunkX + widthScale(stage.passed_volume);
      const right = trunkX + widthScale(stage.incoming_volume);
      const middle = (left + right) / 2;
      const radius = this.bendRadius(middle, right - left, this.branchEnd());
      let edge = left;
      Object.keys(COLORS).forEach((name) => {
        const count = composition[name] - next[name];
        if (count <= 0) return;
        const bandWidth = widthScale(count);
        stageGroup.append("path")
          .attr("d", this.bend(edge, edge + Math.max(1, bandWidth), middle, radius, joint(idx), centerY, this.branchEnd()))
          .attr("fill", COLORS[name]).attr("opacity", 0.85)
          .attr("class", "sankey-branch")
          .attr("data-key", `branch-${stage.rule_id}-${name}`)
          .attr("data-flow-kind", "first-failure");
        edge += bandWidth;
      });
      if (stage.incoming_volume > 0) this.drawJoint(stageGroup, stage.rule_id, joint(idx), right - trunkX);
    });

    // Final exit stream for documents passing all 13 rules
    const finalPassVolume = this.data.final_pass_volume || 0;
    const finalGroup = g.append("g")
      .attr("class", "sankey-pass-exit")
      .attr("cursor", "pointer")
      .on("click", () => {
        this.options.onSelectRule("PASS_ALL");
      })
      .on("mouseenter", (event) => {
        this.showPassTooltip(event, finalPassVolume, totalVolume);
      })
      .on("mouseleave", () => {
        this.hideTooltip();
      });

    // The remaining stream bends to the right and keeps its width.
    const exitMiddle = trunkX + exit.width / 2;
    const exitRadius = this.bendRadius(exitMiddle, exit.width, width - 70);
    const exitPath = this.bend(trunkX, trunkX + exit.width, exitMiddle, exitRadius,
      joint(stages.length - 1), exit.y, width - 70);

    finalGroup.append("path")
      .attr("d", exitPath)
      .attr("data-key", "exit")
      .attr("fill", COLORS.pass)
      .attr("opacity", 0.85);

    finalGroup.append("text")
      .attr("x", Math.max(width - 70, exitMiddle + exitRadius) + 6).attr("y", exit.y + 5)
      .attr("font-size", "15px").attr("font-weight", "700").attr("fill", "#15803d")
      .text("Pass");

    this.highlightSelection();
  }

  highlightSelection() {
    if (!this.container) return;
    this.container.selectAll(".sankey-stage")
      .attr("opacity", (d, i, nodes) => {
        const stage = d3.select(nodes[i]);
        const isCurrent = this.probe || !this.selectedRuleId || stage.classed(`stage-${this.selectedRuleId}`);
        const selectedOpacity = isCurrent ? 1 : 0.35;
        const belowThreshold = Number(stage.attr("data-failure-count")) < this.options.minFailures;
        return selectedOpacity * (belowThreshold ? 0.18 : 1);
      });
  }

  showTooltip(event, stage, total, next) {
    const leaving = ["invalid", "review"].map(name => [name, stage.triage_composition[name] - next[name]]);
    const results = leaving.filter(([, count]) => count > 0)
      .map(([name, count]) => `${count.toLocaleString()} ${name === "invalid" ? "Invalid" : "Human review"}`).join(", ");
    const tooltip = d3.select("#vis-tooltip");
    const pct = total ? ((stage.failed_volume / total) * 100).toFixed(1) : "0.0";
    const totalRuleFailures = stage.total_rule_failures ?? stage.failed_volume;
    const overlapCount = stage.overlap_count ?? 0;
    const examples = (stage.overlap_examples || []).map(invoice =>
      `${invoice.id}: ${invoice.failed_rules.join(" | ")}`
    );
    const html = `
      <strong>${stage.rule_id} (${stage.rule_name})</strong><br/>
      Route if it fails: ${stage.route}<br/>
      Arriving here: <strong>${stage.incoming_volume.toLocaleString()}</strong> docs<br/>
      Leave here (first failure): <strong>${stage.failed_volume.toLocaleString()}</strong> (${pct}%)<br/>
      ${results ? `Their final result: ${results}<br/>` : ""}
      All failures of this rule: <strong>${totalRuleFailures.toLocaleString()}</strong><br/>
      Already left at an earlier rule: <strong>${overlapCount.toLocaleString()}</strong>
      ${examples.length ? `<br/>Examples: ${examples.join("<br/>")}` : ""}
    `;
    tooltip.html(html).style("opacity", 1);
    positionVisTooltip(tooltip, event, 12);
  }

  showPassTooltip(event, passCount, total) {
    const tooltip = d3.select("#vis-tooltip");
    const pct = total ? ((passCount / total) * 100).toFixed(1) : "0.0";
    const html = `
      <strong>Pass</strong><br/>
      No active rule failed: <strong>${passCount.toLocaleString()}</strong> invoices (${pct}%)
    `;
    tooltip.html(html).style("opacity", 1);
    positionVisTooltip(tooltip, event, 12);
  }

  hideTooltip() {
    d3.select("#vis-tooltip").style("opacity", 0);
  }
}
