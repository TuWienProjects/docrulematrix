/**
 * DocRuleMatrix - Sankey Data Flow View (D3.js)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Implements the discrete data flow stream visualization (TVCG Fig. 4A):
 * - Renders a vertical Sankey stream showing documents flowing sequentially
 *   through the 13 rule stages.
 * - Diverts failed documents into branching horizontal streams (Red/Yellow).
 * - Documents that pass all 13 rules emerge at the bottom as Pass (Green).
 */

class SankeyView {
  constructor(containerId, options = {}) {
    this.container = d3.select(containerId);
    this.options = Object.assign({
      width: 220,
      rowHeight: 46,
      headerHeight: 110,
      onSelectRule: () => {}
    }, options);
    this.data = null;
    this.selectedRuleId = null;
  }

  setData(sankeyData) {
    this.data = sankeyData;
    this.render();
  }

  setSelectedRule(ruleId) {
    this.selectedRuleId = ruleId;
    this.highlightSelection();
  }

  render() {
    if (!this.data || !this.data.stages) return;

    // Remove existing
    this.container.selectAll("*").remove();

    const { width, rowHeight, headerHeight } = this.options;
    const stages = this.data.stages;
    const totalVolume = this.data.total_volume || 2050;
    const height = headerHeight + stages.length * rowHeight + 30;

    const g = this.container.append("g")
      .attr("class", "sankey-group");

    // Title / Header label
    g.append("text")
      .attr("x", width / 2)
      .attr("y", headerHeight - 16)
      .attr("text-anchor", "middle")
      .attr("font-size", "11px")
      .attr("font-weight", "700")
      .attr("fill", "#475569")
      .text("DATA FLOW (SANKEY)");

    // Total entry volume indicator
    g.append("rect")
      .attr("x", 20)
      .attr("y", headerHeight - 38)
      .attr("width", 70)
      .attr("height", 18)
      .attr("rx", 3)
      .attr("fill", "#0f172a");

    g.append("text")
      .attr("x", 55)
      .attr("y", headerHeight - 25)
      .attr("text-anchor", "middle")
      .attr("font-size", "10px")
      .attr("font-weight", "700")
      .attr("fill", "#ffffff")
      .text(`${totalVolume.toLocaleString()} INVOICES`);

    // Stream width scale (maps invoice volume to pixel width)
    const maxStreamWidth = 50;
    const minStreamWidth = 6;
    const widthScale = d3.scaleLinear()
      .domain([0, totalVolume])
      .range([minStreamWidth, maxStreamWidth]);

    const trunkX = 35; // Main vertical stream center-left position

    // Draw stages
    stages.forEach((stage, idx) => {
      const stageY = headerHeight + idx * rowHeight;
      const centerY = stageY + rowHeight / 2;

      const inW = widthScale(stage.incoming_volume);
      const outW = widthScale(stage.passed_volume);
      const failW = Math.max(3, widthScale(stage.failed_volume));

      const stageGroup = g.append("g")
        .attr("class", `sankey-stage stage-${stage.rule_id}`)
        .attr("cursor", "pointer")
        .on("click", () => {
          this.options.onSelectRule(stage.rule_id);
        })
        .on("mouseenter", (event) => {
          this.showTooltip(event, stage, totalVolume);
        })
        .on("mouseleave", () => {
          this.hideTooltip();
        });

      // 1. Main vertical trunk segment
      stageGroup.append("rect")
        .attr("x", trunkX)
        .attr("y", stageY)
        .attr("width", inW)
        .attr("height", rowHeight)
        .attr("fill", "#4A90E2")
        .attr("opacity", 0.75);

      // 2. Branching flow curving out to the right if invoices failed
      if (stage.failed_volume > 0) {
        const branchColor = stage.color || (stage.route === "Invalid" ? "#FF4136" : "#FFDC00");
        
        // Curved cubic path out of trunk to matrix row
        const startX = trunkX + inW;
        const startY = centerY - failW / 2;
        const endX = width - 10;
        const endY = centerY;

        const pathD = `
          M ${startX} ${startY}
          C ${startX + 40} ${startY}, ${endX - 30} ${endY - failW / 2}, ${endX} ${endY - failW / 2}
          L ${endX} ${endY + failW / 2}
          C ${endX - 30} ${endY + failW / 2}, ${startX + 40} ${startY + failW}, ${startX} ${startY + failW}
          Z
        `;

        stageGroup.append("path")
          .attr("d", pathD)
          .attr("fill", branchColor)
          .attr("opacity", 0.85)
          .attr("class", "sankey-branch");

        // Failure count badge over branch
        stageGroup.append("rect")
          .attr("x", width - 52)
          .attr("y", centerY - 9)
          .attr("width", 38)
          .attr("height", 16)
          .attr("rx", 3)
          .attr("fill", branchColor)
          .attr("stroke", "#ffffff")
          .attr("stroke-width", 1);

        stageGroup.append("text")
          .attr("x", width - 33)
          .attr("y", centerY + 3)
          .attr("text-anchor", "middle")
          .attr("font-size", "10px")
          .attr("font-weight", "700")
          .attr("fill", stage.route === "Invalid" ? "#ffffff" : "#713f12")
          .text(stage.failed_volume);
      }
    });

    // Final exit stream for documents passing all 13 rules
    const finalPassVolume = this.data.final_pass_volume || 0;
    const finalY = headerHeight + stages.length * rowHeight;
    const finalW = widthScale(finalPassVolume);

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

    // Curved pass flow curving to the right
    const exitPath = `
      M ${trunkX} ${finalY}
      L ${trunkX + finalW} ${finalY}
      C ${trunkX + finalW + 20} ${finalY + 10}, ${width - 50} ${finalY + 12}, ${width - 10} ${finalY + 12}
      L ${width - 10} ${finalY + 24}
      C ${width - 50} ${finalY + 24}, ${trunkX + 20} ${finalY + 24}, ${trunkX} ${finalY + 24}
      Z
    `;

    finalGroup.append("path")
      .attr("d", exitPath)
      .attr("fill", "#2ECC40")
      .attr("opacity", 0.9);

    // Final Pass badge
    finalGroup.append("rect")
      .attr("x", width - 80)
      .attr("y", finalY + 8)
      .attr("width", 65)
      .attr("height", 18)
      .attr("rx", 3)
      .attr("fill", "#2ECC40");

    finalGroup.append("text")
      .attr("x", width - 48)
      .attr("y", finalY + 21)
      .attr("text-anchor", "middle")
      .attr("font-size", "10px")
      .attr("font-weight", "700")
      .attr("fill", "#064e3b")
      .text(`${finalPassVolume} PASS`);

    this.highlightSelection();
  }

  highlightSelection() {
    if (!this.container) return;
    this.container.selectAll(".sankey-stage")
      .attr("opacity", (d, i, nodes) => {
        if (!this.selectedRuleId) return 1.0;
        const isCurrent = d3.select(nodes[i]).classed(`stage-${this.selectedRuleId}`);
        return isCurrent ? 1.0 : 0.35;
      });
  }

  showTooltip(event, stage, total) {
    const tooltip = d3.select("#vis-tooltip");
    const pct = ((stage.failed_volume / total) * 100).toFixed(1);
    const html = `
      <strong>${stage.rule_id} (${stage.rule_name})</strong><br/>
      Triage: <span style="color: ${stage.color}">${stage.route}</span><br/>
      Incoming: <strong>${stage.incoming_volume.toLocaleString()}</strong> docs<br/>
      Caught/Failed: <strong>${stage.failed_volume.toLocaleString()}</strong> (${pct}%)<br/>
      Surviving: <strong>${stage.passed_volume.toLocaleString()}</strong> docs
    `;
    tooltip.html(html)
      .style("left", `${event.pageX + 12}px`)
      .style("top", `${event.pageY - 28}px`)
      .style("opacity", 1);
  }

  showPassTooltip(event, passCount, total) {
    const tooltip = d3.select("#vis-tooltip");
    const pct = ((passCount / total) * 100).toFixed(1);
    const html = `
      <strong>Clean Pass Stream</strong><br/>
      Passed all 13 rules: <strong>${passCount.toLocaleString()}</strong> invoices (${pct}%)<br/>
      Route: <span style="color: #2ECC40; font-weight: 700;">Pass (Green)</span>
    `;
    tooltip.html(html)
      .style("left", `${event.pageX + 12}px`)
      .style("top", `${event.pageY - 28}px`)
      .style("opacity", 1);
  }

  hideTooltip() {
    d3.select("#vis-tooltip").style("opacity", 0);
  }
}
