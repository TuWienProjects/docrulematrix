/**
 * DocRuleMatrix - Smooth transitions between two states of a view
 * Author: Muhammad Sajid Bashir
 *
 * The views redraw completely. Marks carry a data-key, so a mark can start at
 * its previous position and size and move to the new one. New bars grow from data-x0. Rows carry data-y
 * and slide when the sort order changes.
 */

const Motion = {
  DURATION: 650,
  ATTRIBUTES: { rect: ["x", "y", "width", "height"], circle: ["cx", "cy", "r"], path: ["d"], line: ["y1", "y2"] },

  enabled() {
    return !document.hidden && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  },

  /** Remembers the marks before a view is redrawn. */
  capture(container) {
    const marks = new Map();
    container.selectAll("[data-key]").each(function () {
      const values = {};
      (Motion.ATTRIBUTES[this.tagName] || []).forEach(name => { values[name] = this.getAttribute(name); });
      if (this.dataset.y) {
        const offset = /,\s*(-?[\d.]+)\)/.exec(this.getAttribute("transform") || "");
        values.top = Number(this.dataset.y) + (offset ? Number(offset[1]) : 0);
      }
      marks.set(this.dataset.key, values);
    });
    return marks;
  },

  /** Moves the redrawn marks from their old state to the new one. */
  play(container, before) {
    if (!this.enabled()) return;
    container.selectAll("[data-key]").each(function () {
      const mark = d3.select(this);
      const old = before.get(this.dataset.key);
      const move = () => mark.transition().duration(Motion.DURATION).ease(d3.easeCubicInOut);
      if (this.dataset.y) {
        const offset = old ? old.top - Number(this.dataset.y) : 0;
        if (offset) mark.attr("transform", `translate(0, ${offset})`), move().attr("transform", "translate(0, 0)");
        return;
      }
      const names = (Motion.ATTRIBUTES[this.tagName] || []).filter(name => this.hasAttribute(name));
      const target = Object.fromEntries(names.map(name => [name, this.getAttribute(name)]));
      const start = old || (this.tagName === "circle" ? { r: 0 } : this.tagName === "rect" ? { x: this.dataset.x0, width: 0 } : {});
      const changed = names.filter(name => start[name] !== undefined && start[name] !== null && String(start[name]) !== target[name]);
      if (!changed.length) return;
      changed.forEach(name => mark.attr(name, start[name]));
      const transition = move();
      changed.forEach(name => transition.attr(name, target[name]));
    });
  }
};
