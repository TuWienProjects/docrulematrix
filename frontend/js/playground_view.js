/**
 * DocRuleMatrix - "Try it with one invoice"
 * Author: Muhammad Sajid Bashir
 *
 * An invoice with clickable values. A click replaces a value with a misread one.
 * The results come from backend/playground.py, which ran the 13 rules for every
 * combination.
 */

class PlaygroundView {
  constructor(data, rules, options) {
    this.data = data;
    this.rules = rules;
    this.options = options;
    this.mask = 0;
    this.build();
  }

  build() {
    document.getElementById("invoice-seller").textContent = this.data.seller;
    const list = document.getElementById("invoice-values");
    this.buttons = this.data.errors.map((error, bit) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "invoice-value";
      button.setAttribute("aria-pressed", "false");
      const label = document.createElement("span");
      label.textContent = error.label;
      const old = document.createElement("s");
      const value = document.createElement("strong");
      const values = document.createElement("span");
      values.className = "invoice-numbers";
      values.append(old, value);
      button.append(label, values);
      button.addEventListener("click", () => this.setMask(this.mask ^ (1 << bit)));
      list.appendChild(button);
      return button;
    });
    document.getElementById("btn-repair").addEventListener("click", () => this.setMask(0));
    this.render();
  }

  /** Breaks the named fields, for example from the address: ?break=vat_total,iban */
  breakFields(fields) {
    this.setMask(this.data.errors.reduce((mask, error, bit) =>
      fields.includes(error.field) ? mask | (1 << bit) : mask, 0));
  }

  setMask(mask, notify = true) {
    this.mask = mask;
    this.render();
    if (!notify) return;
    const { failed, route } = this.data.results[mask];
    this.options.onChange(mask === 0 ? null : {
      rules: failed.map(index => this.rules[index].id),
      fields: this.data.errors.filter((_, bit) => mask >> bit & 1).map(error => error.field),
      route
    });
  }

  render() {
    const { failed, route } = this.data.results[this.mask];
    this.data.errors.forEach((error, bit) => {
      const broken = Boolean(this.mask >> bit & 1);
      this.buttons[bit].classList.toggle("is-broken", broken);
      this.buttons[bit].setAttribute("aria-pressed", String(broken));
      this.buttons[bit].title = broken ? "Click to correct it" : "Click to read it wrong";
      this.buttons[bit].querySelector("s").textContent = broken ? error.right : "";
      this.buttons[bit].querySelector("strong").textContent = broken ? error.wrong : error.right;
    });
    document.getElementById("invoice-card").classList.toggle("is-untouched", this.mask === 0);
    const stamp = document.getElementById("invoice-stamp");
    stamp.textContent = route;
    stamp.className = `invoice-stamp stamp-${{ Invalid: "invalid", Pass: "pass" }[route] || "review"}`;
    document.getElementById("invoice-reasons").textContent = failed.length
      ? `Found by ${failed.map(index => `R${index + 1} ${this.rules[index].short_name}`).join(", ")}.`
      : "No rule complains. R13 could not check, because there is no PDF.";
    document.getElementById("btn-repair").hidden = this.mask === 0;
  }
}
