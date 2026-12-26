/**
 * DocRuleMatrix - Invoices on their way from the card to the result bar
 * Author: Muhammad Sajid Bashir
 *
 * Small pages leave the invoice card, fall through the rules and land in the
 * coloured part of the result bar. The first page passes every rule and uncovers
 * the rows on its way. The pages are drawn in proportion to the current flow data.
 */

class FeedView {
  constructor(sankey, options) {
    this.sankey = sankey;
    this.options = Object.assign({ pages: 36, gap: 110, onChange: () => {} }, options);
    this.layer = d3.select(".app-container").append("svg")
      .attr("class", "feed-layer").attr("aria-hidden", "true");
    this.pages = [];
  }

  /** The symbol for an invoice; the seal shows its result. */
  static drawPage(parent, color = "#ffffff") {
    const page = parent.append("g").attr("class", "flow-invoice").attr("pointer-events", "none");
    page.append("rect").attr("x", -11).attr("y", -14).attr("width", 22).attr("height", 28).attr("rx", 3)
      .attr("fill", "#ffffff").attr("stroke", "#0f172a").attr("stroke-width", 2);
    [-7, -2, 3].forEach(line => page.append("line")
      .attr("x1", -6).attr("x2", 6).attr("y1", line).attr("y2", line).attr("stroke", "#94a3b8").attr("stroke-width", 2));
    page.append("circle").attr("class", "seal").attr("cx", 9).attr("cy", 12).attr("r", 6)
      .attr("stroke", "#0f172a").attr("stroke-width", 1.5).attr("fill", color);
    return page;
  }

  /** Picks pages evenly from all invoices, so each group gets its share. */
  sample() {
    const { stages, total_volume: total, final_pass_volume: passed } = this.sankey.data;
    const groups = stages.flatMap((stage, index) => {
      const next = stages[index + 1]?.triage_composition || { invalid: 0, review: 0 };
      return ["invalid", "review"].map(route => ({ index, route, count: stage.triage_composition[route] - next[route] }));
    }).concat({ index: stages.length, route: "pass", count: passed });
    const count = Math.min(this.options.pages, total);
    const picked = d3.range(count).map((_, k) => {
      let position = (k + 0.5) * total / count;
      return groups.find(group => (position -= group.count) < 0);
    });
    // Mix the groups, and let one that passes go first.
    const mixed = d3.range(count).map(k => picked[(k * 17 + count - 1) % count]);
    const first = new Set(d3.range(count).map(k => (k * 17 + count - 1) % count)).size === count ? mixed : picked;
    const lead = first.findIndex(group => group.route === "pass");
    return lead > 0 ? [first[lead], ...first.slice(0, lead), ...first.slice(lead + 1)] : first;
  }

  /** Turns positions of the flow drawing into positions of this layer. */
  measure() {
    const origin = this.layer.node().getBoundingClientRect();
    const matrix = this.sankey.container.node().getScreenCTM();
    const box = (id) => {
      const { left, right, top, bottom } = document.querySelector(id).getBoundingClientRect();
      return { left: left - origin.left, right: right - origin.left, top: top - origin.top, bottom: bottom - origin.top };
    };
    return {
      scale: matrix.a,
      x: (value) => matrix.a * value + matrix.e - origin.left,
      y: (value) => matrix.d * value + matrix.f - origin.top,
      paper: box(".invoice-paper"),
      box
    };
  }

  /** From the card into the stream and out at the rule, or at the end if index is 13. */
  wayThroughRules(index, view) {
    const track = this.sankey.track(index);
    const { paper } = view;
    const [middle, top] = [view.x(track.middle), view.y(track.top)];
    const [radius, row] = [track.radius * view.scale, view.y(track.y)];
    const above = paper.bottom < top; // on narrow screens the card is above the flow
    const start = above ? [(paper.left + paper.right) / 2, paper.bottom - 20] : [paper.right - 26, paper.top + 40];
    const bend = above ? `${start[0]} ${start[1] + 70}, ${middle} ${top - 70}` : `${start[0] + 30} ${start[1] - 70}, ${middle} ${start[1] - 70}`;
    return this.toPath(`M ${start.join(" ")} C ${bend}, ${middle} ${top} V ${row - radius}
      A ${radius} ${radius} 0 0 0 ${middle + radius} ${row} H ${Math.max(view.x(track.end), middle + radius)}`);
  }

  toPath(d) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
    node.setAttribute("d", d);
    const length = node.getTotalLength();
    const at = (share) => node.getPointAtLength(length * share);
    return { at, end: at(1) };
  }

  /** All invoices of the current selection. */
  prepare() {
    this.stop();
    this.pages = this.sample();
    this.options.onChange(); // changes the heading, so measure afterwards
    const view = this.measure();
    const spread = { invalid: 0, review: 0, pass: 0 };
    this.pages = this.pages.map(({ index, route }, order) => {
      const way = this.wayThroughRules(index, view);
      const basket = view.box(`#route-overview .is-${route}`);
      const share = 0.12 + 0.76 * ((spread[route]++ * 0.382) % 1);
      const target = [basket.left + share * (basket.right - basket.left), basket.bottom - 14];
      const { x, y } = way.end;
      return {
        route, way,
        // The first page is slow, so the rows appear one after the other.
        start: order ? FeedView.LEAD * 0.6 + order * this.options.gap : 0,
        fall: order ? 900 + 75 * index : FeedView.LEAD,
        sort: this.toPath(`M ${x} ${y} C ${x + 40} ${y - 60}, ${target[0]} ${target[1] + 150}, ${target.join(" ")}`)
      };
    });
    this.totals = spread;
    this.duration = d3.max(this.pages, page => page.start + page.fall + FeedView.SORT) + 250;
    this.joints = this.sankey.data.stages.map((stage, index) => [stage.rule_id, view.y(this.sankey.track(index).joint)]);
  }

  get playing() {
    return this.pages.length > 0;
  }

  play() {
    if (!this.sankey.data?.total_volume) return;
    this.prepare();
    this.show(0);
    this.timer = d3.timer((elapsed) => {
      if (elapsed >= this.duration) this.stop();
      else this.show(elapsed);
    });
  }

  still(moment) {
    if (!this.sankey.data?.total_volume) return;
    this.prepare();
    this.show(Math.min(moment, this.duration));
  }

  /** Draws the state after the given milliseconds. */
  show(time) {
    this.layer.selectAll("*").remove();
    const landed = { invalid: 0, review: 0, pass: 0 };
    let front = -Infinity;
    this.pages.forEach((page, order) => {
      const falling = (time - page.start) / page.fall;
      const sorting = (time - page.start - page.fall) / FeedView.SORT;
      if (order === 0) front = sorting >= 0 ? Infinity : falling > 0.25 ? page.way.at(d3.easeQuadInOut(falling)).y : front;
      if (falling <= 0) return;
      if (sorting >= 1) { landed[page.route]++; return; }
      const point = sorting <= 0 ? page.way.at(d3.easeQuadInOut(falling)) : page.sort.at(d3.easeCubicInOut(sorting));
      FeedView.drawPage(this.layer, sorting > 0 ? FeedView.COLORS[page.route] : "#ffffff")
        .attr("transform", `translate(${point.x}, ${point.y}) scale(0.85)`);
    });
    this.joints.forEach(([ruleId, y]) =>
      d3.selectAll(`.stage-${ruleId}, .row-${ruleId}, .support-${ruleId}`).classed("is-waiting", front < y));
    d3.selectAll(".sankey-pass-exit, .shared-link, .shared-dot").classed("is-waiting", front < Infinity);
    this.fillBaskets(route => this.totals[route] ? landed[route] / this.totals[route] : 1);
  }

  /** The parts of the result bar fill up like baskets. */
  fillBaskets(level) {
    d3.select("#route-overview").classed("is-filling", true).selectAll("button").each(function () {
      const share = level(this.className.match(/is-(invalid|review|pass)/)[1]);
      this.style.setProperty("--level", `${100 * share}%`);
      this.querySelector("strong").textContent = `${Math.round(share * Number(this.dataset.share))}%`;
    });
  }

  /** One example invoice: it stays at the first rule it fails. A moment draws a still picture. */
  fly(index, onArrive, moment = null) {
    this.stop();
    const way = this.wayThroughRules(index, this.measure());
    const page = FeedView.drawPage(this.layer);
    const duration = 900 + 75 * index;
    const show = (time) => {
      const point = way.at(d3.easeQuadInOut(Math.min(1, time / duration)));
      page.attr("transform", `translate(${point.x}, ${point.y})`);
    };
    show(moment ?? 0);
    if (moment !== null) return;
    this.timer = d3.timer((elapsed) => {
      show(elapsed);
      if (elapsed < duration) return;
      this.stop();
      onArrive();
    });
  }

  /** Ends any movement and shows the complete graph. */
  stop() {
    this.timer?.stop();
    this.timer = null;
    this.layer.selectAll("*").remove();
    if (!this.playing) return;
    this.pages = [];
    d3.selectAll(".is-waiting").classed("is-waiting", false);
    this.fillBaskets(() => 1);
    d3.select("#route-overview").classed("is-filling", false);
    this.options.onChange();
  }
}

FeedView.LEAD = 3000; // milliseconds for the first page
FeedView.SORT = 750; // milliseconds from the rule to the result bar
FeedView.COLORS = { invalid: "#FF4136", review: "#FFDC00", pass: "#2ad183" };
