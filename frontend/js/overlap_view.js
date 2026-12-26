/**
 * DocRuleMatrix - Rule Overlap and What-if View (D3.js)
 * Institute of Visual Computing & Human-Centered Technology, TU Wien
 * Course: Visualization VU (193.166) 2026W
 * Author: Muhammad Sajid Bashir
 *
 * Shows what a filter cannot: which rules fail together, and which rules
 * decide the route on their own.
 * - Rule switches: the bar is the number of failures. Its coloured part counts the
 *   invoices whose route changes without the rule. Switching recalculates all views.
 * - Overlap matrix: the area of a square is the number of invoices failing both rules.
 *   Each pair is drawn once, below the diagonal.
 */

class OverlapView {
  constructor(options = {}) {
    this.options = Object.assign({
      onSelectPair: () => {},
      onToggleRule: () => {}
    }, options);
    this.svg = d3.select("#overlap-canvas");
    this.data = null;
    this.selected = [];
  }

  setData(data, disabledRules) {
    this.data = data;
    this.disabledRules = disabledRules;
    const before = Motion.capture(this.svg);
    this.renderMatrix();
    Motion.play(this.svg, before);
    this.renderSwitches();
  }

  setSelected(rules) {
    this.selected = rules.filter(Boolean);
    if (this.data) this.renderMatrix();
  }

  renderMatrix() {
    const { rules, matrix } = this.data;
    const available = this.svg.node().parentElement.clientWidth;
    const labelWidth = 146;
    const top = 30;
    const cell = Math.max(15, Math.min(28, Math.floor((available - labelWidth - 4) / rules.length)));
    const width = labelWidth + rules.length * cell + 4;
    const height = top + rules.length * cell + 4;

    this.svg.selectAll("*").remove();
    this.svg.attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height);

    const pairMax = d3.max(matrix.flatMap((row, a) => row.filter((_, b) => a !== b))) || 1;
    const side = d3.scaleSqrt().domain([0, pairMax]).range([0, cell - 4]);

    rules.forEach((rule, a) => {
      const active = this.selected.includes(rule.rule_id);
      this.svg.append("text")
        .attr("x", labelWidth - 6).attr("y", top + a * cell + cell / 2 + 4)
        .attr("text-anchor", "end").attr("font-size", "14px")
        .attr("font-weight", active ? "700" : "400")
        .attr("fill", active ? "#0369a1" : "#334155")
        .text(`R${a + 1} ${rule.short_name}`);
      this.svg.append("text")
        .attr("x", labelWidth + a * cell + cell / 2).attr("y", top - 8)
        .attr("text-anchor", "middle").attr("font-size", "12px")
        .attr("font-weight", active ? "700" : "400")
        .attr("fill", active ? "#0369a1" : "#64748b")
        .text(cell < 26 ? a + 1 : `R${a + 1}`);

      matrix[a].slice(0, a + 1).forEach((count, b) => {
        const x = labelWidth + b * cell;
        const y = top + a * cell;
        const other = rules[b];
        const isPair = this.selected.length === 2 && a !== b &&
          this.selected.includes(rule.rule_id) && this.selected.includes(other.rule_id);
        this.svg.append("rect")
          .attr("x", x).attr("y", y).attr("width", cell).attr("height", cell)
          .attr("fill", a === b ? "#f1f5f9" : "#ffffff").attr("stroke", "#eef2f7");
        if (a === b || !count) return;
        const size = side(count);
        this.svg.append("rect")
          .attr("class", "overlap-pair").attr("data-key", `pair-${a}-${b}`)
          .attr("x", x + (cell - size) / 2).attr("y", y + (cell - size) / 2)
          .attr("width", size).attr("height", size)
          .attr("fill", "#0f172a")
          .attr("stroke", isPair ? "#38bdf8" : "none").attr("stroke-width", 3)
          .attr("tabindex", 0).attr("role", "button")
          .attr("aria-label", `${count} invoices fail ${rule.rule_id} and ${other.rule_id}`)
          .on("click", () => this.options.onSelectPair(rule.rule_id, other.rule_id))
          .on("keydown", (event) => {
            if (event.key === "Enter") this.options.onSelectPair(rule.rule_id, other.rule_id);
          })
          .on("mouseenter", (event) => {
            const share = (value) => `${(100 * count / value).toFixed(0)}%`;
            const tooltip = d3.select("#vis-tooltip");
            tooltip.html(`
              <strong>${count.toLocaleString()} invoices fail both</strong><br/>
              ${share(rule.fail_count)} of the ${rule.fail_count} ${rule.rule_id} failures<br/>
              ${share(other.fail_count)} of the ${other.fail_count} ${other.rule_id} failures
            `).style("opacity", 1);
            positionVisTooltip(tooltip, event, 12);
          })
          .on("mouseleave", () => d3.select("#vis-tooltip").style("opacity", 0));
        if (size >= 8 * String(count).length - 2) {
          this.svg.append("text")
            .attr("x", x + cell / 2).attr("y", y + cell / 2 + 3.5)
            .attr("text-anchor", "middle").attr("font-size", "12px").attr("font-weight", "600")
            .attr("fill", "#ffffff").attr("pointer-events", "none")
            .text(count);
        }
      });
    });
  }

  renderSwitches() {
    this.renderExample();
    const list = document.getElementById("rule-switches");
    if (!list.children.length) this.createSwitches(list);
    const max = d3.max(this.data.rules, rule => rule.fail_count) || 1;
    this.data.rules.forEach((rule, index) => {
      const row = list.children[index];
      const enabled = !this.disabledRules.has(rule.rule_id);
      row.classList.toggle("is-off", !enabled);
      row.title = enabled
        ? `${rule.fail_count} invoices fail this rule. Without it, ${rule.route_changes} get a different result.`
        : "Switched off";
      row.querySelector(".switch-count").innerHTML = enabled
        ? `<strong>${rule.route_changes.toLocaleString()}</strong> of ${rule.fail_count.toLocaleString()}` : "off";
      row.querySelector("input").checked = enabled;
      row.querySelector(".bar-all").style.width = `${100 * rule.fail_count / max}%`;
      row.querySelector(".bar-decides").style.width =
        `${rule.fail_count ? 100 * rule.route_changes / rule.fail_count : 0}%`;
    });
  }

  /** Explains the two numbers with the rule where they differ first. */
  renderExample() {
    const index = this.data.rules.findIndex(rule => rule.route_changes > 0 && rule.route_changes < rule.fail_count);
    const rule = this.data.rules[index];
    document.getElementById("switch-example").textContent = rule
      ? `R${index + 1} catches ${rule.fail_count.toLocaleString()} invoices. For ${rule.route_changes.toLocaleString()} of them it makes the difference.`
      : "";
  }

  /** The rows stay in place, so CSS can animate their bars. */
  createSwitches(list) {
    this.data.rules.forEach((rule, index) => {
      const row = document.createElement("li");
      row.innerHTML = `
        <label><input type="checkbox" role="switch" data-toggle-rule="${rule.rule_id}">
          <span>R${index + 1} ${rule.short_name}</span></label>
        <span class="bar-all"><span class="bar-decides ${rule.route === "Invalid" ? "is-invalid" : "is-review"}"></span></span>
        <span class="switch-count"></span>
      `;
      row.querySelector("input").addEventListener("change", (event) =>
        this.options.onToggleRule(rule.rule_id, event.target.checked));
      list.appendChild(row);
    });
  }

  renderImpact(impact, disabledCount) {
    const total = impact.before.invalid + impact.before.review + impact.before.pass;
    const container = document.getElementById("impact-bars");
    const keys = [["invalid", "Invalid"], ["review", "Review"], ["pass", "Pass"]];
    if (!container.children.length) {
      container.innerHTML = ["With all 13 rules", "With your rules"].map(label => `
        <div class="impact-row"><span>${label}</span> <span class="impact-small"></span><div class="impact-bar">${
          keys.map(([key]) => `<i class="is-${key}"></i>`).join("")}</div></div>`).join("");
    }
    [impact.before, impact.after].forEach((counts, index) => {
      const bars = container.children[index].querySelectorAll("i");
      const small = []; // counts that do not fit into their part of the bar
      keys.forEach(([key, label], position) => {
        const share = total ? 100 * counts[key] / total : 0;
        bars[position].style.width = `${share}%`;
        bars[position].title = `${label}: ${counts[key].toLocaleString()}`;
        const fits = share >= 13;
        bars[position].innerHTML = fits ? `<b>${counts[key].toLocaleString()}</b>${label}` : "";
        if (!fits && counts[key]) small.push(`${label}: ${counts[key].toLocaleString()}`);
      });
      container.children[index].querySelector(".impact-small").textContent = small.join(", ");
    });
    document.getElementById("impact-moved").textContent = impact.moved.toLocaleString();
    document.getElementById("impact-text").textContent =
      `of ${total.toLocaleString()} invoices get a different result`;
    document.getElementById("btn-enable-rules").hidden = disabledCount === 0;
    this.renderNote(impact, disabledCount);
  }

  /** One sentence that says what the numbers mean. */
  renderNote(impact, disabledCount) {
    const names = this.data.rules.map((rule, index) => ({ ...rule, label: `R${index + 1} ${rule.short_name}` }));
    let text;
    if (disabledCount === 0) {
      const covered = names.filter(rule => rule.fail_count > 0 && rule.route_changes === 0);
      text = covered.length
        ? `Try it: switch off ${covered.length > 1 ? "one of these: " : ""}${covered.map(rule => rule.label).join(", ")}. Nothing happens.`
        : names.some(rule => rule.fail_count > 0)
          ? "Here every rule that fails makes a difference."
          : "No rule fails on these invoices.";
    } else if (impact.moved === 0) {
      text = "Nothing changes. Other rules catch the same invoices.";
    } else {
      const more = impact.after.pass - impact.before.pass;
      text = more > 0
        ? `${more.toLocaleString()} more ${more === 1 ? "invoice passes" : "invoices pass"}, although something is wrong with them.`
        : "They still do not pass, but they land in a different colour.";
    }
    document.getElementById("impact-note").textContent = text;
  }
}
