/*
 * Project page: the invoice with the mistake, the graph that plays once,
 * and four rules to switch off. The counts come from results.js.
 */
document.getElementById("btn-solve")?.addEventListener("click", (event) => {
  const solved = document.getElementById("hero").classList.toggle("is-solved");
  event.currentTarget.textContent = solved ? "Hide it again" : "Show me the mistake";
  document.getElementById("answer").textContent = solved
    ? "It's the VAT. 25.5 % of 590.30 is 150.53, not 155.53. Two rules notice: one recalculates the VAT, the other adds up the total."
    : "";
});

/* The picture shows the finished graph. The animation plays once when it comes into view. */
(() => {
  const picture = document.getElementById("graph");
  const button = document.getElementById("btn-replay");
  if (!picture || !button) return;
  let film = null;

  async function play() {
    button.disabled = true;
    try {
      if (!film) {
        const response = await fetch(picture.dataset.src);
        if (!response.ok) throw new Error(response.statusText);
        film = await response.blob();
      }
      const url = URL.createObjectURL(film); // a new address restarts the animation
      picture.onload = () => URL.revokeObjectURL(url);
      picture.src = url;
    } catch {
      // Without the animation, the finished graph stays.
    }
    button.disabled = false;
  }

  button.hidden = false;
  button.addEventListener("click", play);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    play();
  }, { threshold: 0.45 });
  observer.observe(picture);
})();

(() => {
  const switches = document.querySelectorAll("#switches button");
  if (!switches.length || !window.RESULTS) return;
  const { rules, combinations } = window.RESULTS;
  const total = combinations.reduce((sum, item) => sum + item.count, 0);
  const off = new Set();

  const routeOf = (failed) => {
    if (failed.some(index => rules[index].route === "Invalid")) return "Invalid";
    return failed.length ? "Human review" : "Pass";
  };

  function render() {
    const counts = { Invalid: 0, "Human review": 0, Pass: 0 };
    let moved = 0;
    combinations.forEach(({ rules: failed, count }) => {
      const route = routeOf(failed.filter(index => !off.has(index)));
      counts[route] += count;
      if (route !== routeOf(failed)) moved += count;
    });
    switches.forEach(button => button.setAttribute("aria-checked", String(!off.has(Number(button.dataset.rule) - 1))));
    document.querySelectorAll("#routes span").forEach((part) => {
      const count = counts[part.dataset.route];
      part.style.width = `${100 * count / total}%`;
      part.querySelector("b").textContent = count.toLocaleString("en");
    });
    const names = [...off].sort((a, b) => a - b).map(index => `R${index + 1}`).join(" and ");
    document.getElementById("readout").textContent = !off.size
      ? "All rules are on. Switch one off."
      : moved
        ? `Without ${names}, ${moved.toLocaleString("en")} invoices get a different result.`
        : `Without ${names}, nothing changes. Other rules catch the same mistakes.`;
  }

  switches.forEach(button => button.addEventListener("click", () => {
    const index = Number(button.dataset.rule) - 1;
    if (!off.delete(index)) off.add(index);
    render();
  }));
  render();
})();
