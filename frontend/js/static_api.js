/*
 * Browser version of the Flask API, used only by the static demo.
 *
 * scripts/update_site.py runs the 13 rules in Python and stores the results as
 * JSON. This file filters and counts those results, in the same way as
 * backend/data_loader.py. tests/test_static_demo.py compares both versions.
 */
(() => {
  const datasets = new Map();
  const chunks = new Map();

  async function fetchJson(url) {
    const response = await fetch(url, { cache: "no-cache" }); // asks the server if the file changed
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.json();
  }

  function loadData(name) {
    if (!datasets.has(name)) {
      datasets.set(name, fetchJson(`data/${name}/results.json`).then((data) => ({
        ...data,
        name,
        routes: new Map(data.rules.map(rule => [rule.id, rule.route]))
      })).catch((error) => {
        datasets.delete(name); // allow another attempt
        throw error;
      }));
    }
    return datasets.get(name);
  }

  /** Percentage rounded like Python's round(): exact ties go to the even digit. */
  function pct(part, total, digits = 1) {
    if (!total) return 0;
    const value = 100 * part / total;
    const isTie = Number.isInteger(value * 2 ** (digits + 1)) && !Number.isInteger(value * 2 ** digits);
    if (!isTie) return Number(value.toFixed(digits));
    const lower = Math.floor(value * 10 ** digits);
    return (lower % 2 === 0 ? lower : lower + 1) / 10 ** digits;
  }

  const count = (items, test) => items.reduce((sum, item) => sum + (test(item) ? 1 : 0), 0);

  const routeCounts = (items) => ({
    invalid: count(items, item => item.route === "Invalid"),
    review: count(items, item => item.route === "Human review"),
    pass: count(items, item => item.route === "Pass")
  });

  function routeOf(failed, routes) {
    if (failed.some(id => routes.get(id) === "Invalid")) return "Invalid";
    return failed.length ? "Human review" : "Pass";
  }

  function readFilters(params) {
    const active = (name) => {
      const value = params.get(name);
      return value && value !== "all" ? value : null;
    };
    const list = (value) => (value || "").split(",").filter(Boolean);
    return {
      split: active("split"),
      route: active("route"),
      rules: list(active("rule")),
      supplier: active("supplier"),
      fault: active("fault"),
      term: (params.get("search") || "").trim().toLowerCase(),
      disabled: new Set(list(params.get("disabled")))
    };
  }

  function select(data, filters) {
    const selected = [];
    data.invoices.forEach((invoice) => {
      if (filters.split && invoice.split !== filters.split) return;
      if (filters.supplier && invoice.supplier_id !== filters.supplier) return;
      if (filters.fault && invoice.fault_type !== filters.fault) return;
      if (filters.term && ![invoice.id, invoice.invoice_number, ...invoice.names]
        .some(text => String(text || "").toLowerCase().includes(filters.term))) return;

      let item = invoice;
      if (filters.disabled.size) {
        const failed = invoice.failed_rules.filter(id => !filters.disabled.has(id));
        item = { ...invoice, failed_rules: failed, route: routeOf(failed, data.routes) };
      }
      if (filters.route && item.route.toLowerCase() !== filters.route.toLowerCase()) return;
      if (!filters.rules.every(id => item.failed_rules.includes(id))) return;
      selected.push(item);
    });
    return selected;
  }

  const fails = (id) => (item) => item.failed_rules.includes(id);
  const hasBasis = (index, code) => (item) => item.basis[index] === code;

  const views = {
    summary(data, items, filters) {
      const counts = routeCounts(items);
      const scope = { ...filters, route: null, rules: [] };
      const after = select(data, scope);
      const before = select(data, { ...scope, disabled: new Set() });
      return {
        total_documents: items.length,
        dataset_size: data.invoices.length,
        pass_count: counts.pass,
        review_count: counts.review,
        invalid_count: counts.invalid,
        pass_percentage: pct(counts.pass, items.length),
        review_percentage: pct(counts.review, items.length),
        invalid_percentage: pct(counts.invalid, items.length),
        rule_counts: Object.fromEntries(data.rules.map(rule => [rule.id, count(items, fails(rule.id))])),
        impact: {
          before: routeCounts(before),
          after: routeCounts(after),
          moved: before.filter((item, i) => item.route !== after[i].route).length,
          unchecked_pass: count(after, item => item.route === "Pass" && item.basis.includes("n"))
        },
        validation: data.validation,
        dataset: data.dataset,
        total_rules: data.rules.length,
        total_suppliers: data.suppliers.length
      };
    },

    matrix(data, items) {
      const reads = (ruleId, field) => data.rule_fields[ruleId].includes(field.key);
      return {
        columns: data.fields,
        rows: data.rules.map((rule, position) => {
          const failing = items.filter(fails(rule.id));
          const unchecked = count(items, hasBasis(position, "n"));
          return {
            id: rule.id,
            index: rule.index,
            name: rule.name,
            short_name: rule.short_name,
            route: rule.route,
            category: rule.category,
            condition_text: rule.condition_text,
            description: rule.description,
            failure_count: failing.length,
            unchecked_count: unchecked,
            passed_count: items.length - failing.length - unchecked,
            coverage_pct: pct(failing.length, items.length),
            fields: data.fields.flatMap((field, index) => (reads(rule.id, field) ? [{
              index,
              shared_failures: count(failing, item =>
                item.failed_rules.some(other => other !== rule.id && reads(other, field)))
            }] : []))
          };
        }),
        total_documents: items.length
      };
    },

    sankey(data, items) {
      let remaining = items;
      const stages = data.rules.map((rule, position) => {
        const earlier = data.rules.slice(0, position).map(other => other.id);
        const failing = items.filter(fails(rule.id));
        const overlaps = failing.filter(item => item.failed_rules.some(id => earlier.includes(id)));
        const surviving = remaining.filter(item => !fails(rule.id)(item));
        const stage = {
          rule_id: rule.id,
          rule_name: rule.short_name,
          route: rule.route,
          incoming_volume: remaining.length,
          failed_volume: remaining.length - surviving.length,
          passed_volume: surviving.length,
          triage_composition: routeCounts(remaining),
          total_rule_failures: failing.length,
          overlap_count: overlaps.length,
          overlap_examples: overlaps.slice(0, 3).map(item => ({ id: item.id, failed_rules: item.failed_rules }))
        };
        remaining = surviving;
        return stage;
      });
      return { total_volume: items.length, stages, final_pass_volume: remaining.length };
    },

    support(data, items) {
      const total = items.length;
      return data.rules.map((rule, position) => {
        const failing = items.filter(fails(rule.id));
        const counts = routeCounts(failing);
        const unchecked = count(items, hasBasis(position, "n"));
        const passed = total - failing.length - unchecked;
        return {
          rule_id: rule.id,
          rule_name: rule.name,
          target_route: rule.route,
          total_evaluated: total,
          invalid_count: counts.invalid,
          review_count: counts.review,
          pass_count: passed,
          unchecked_count: unchecked,
          fail_count: failing.length,
          assisted_count: count(failing, hasBasis(position, "a")),
          annotation_count: count(failing, hasBasis(position, "l")),
          invalid_pct: pct(counts.invalid, total, 2),
          review_pct: pct(counts.review, total, 2),
          pass_pct: pct(passed, total, 2),
          unchecked_pct: pct(unchecked, total, 2)
        };
      });
    },

    cooccurrence(data, items) {
      const both = (a, b) => count(items, item => fails(a)(item) && fails(b)(item));
      return {
        total_documents: items.length,
        multi_failure_documents: count(items, item => item.failed_rules.length > 1),
        rules: data.rules.map(rule => ({
          rule_id: rule.id,
          short_name: rule.short_name,
          route: rule.route,
          fail_count: count(items, fails(rule.id)),
          sole: count(items, item => item.failed_rules.length === 1 && fails(rule.id)(item)),
          route_changes: count(items, item => fails(rule.id)(item) &&
            routeOf(item.failed_rules.filter(id => id !== rule.id), data.routes) !== item.route)
        })),
        matrix: data.rules.map(a => data.rules.map(b => both(a.id, b.id)))
      };
    },

    invoices(data, items, filters, params) {
      const number = (name, fallback) => (/^[+-]?\d+$/.test(params.get(name) || "") ? Number(params.get(name)) : fallback);
      const pageSize = Math.min(200, Math.max(1, number("page_size", 20)));
      const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
      const page = Math.min(Math.max(1, number("page", 1)), totalPages);
      return {
        total: items.length,
        page,
        page_size: pageSize,
        total_pages: totalPages,
        items: items.slice((page - 1) * pageSize, page * pageSize).map(({ basis, names, ...item }) => ({
          ...item,
          annotation_rules: item.failed_rules.filter(id =>
            "al".includes(basis[data.rules.findIndex(rule => rule.id === id)]))
        }))
      };
    },

    rules: (data) => data.rules,
    suppliers: (data) => data.suppliers
  };

  async function loadInvoice(data, id) {
    const position = data.invoices.findIndex(invoice => invoice.id === id);
    if (position < 0) throw new Error(`Invoice '${id}' not found.`);
    const url = `data/${data.name}/invoices-${Math.floor(position / data.chunk_size)}.json`;
    if (!chunks.has(url)) chunks.set(url, await fetchJson(url));
    return chunks.get(url)[id];
  }

  window.StaticApi = {
    async get(path, query = "") {
      const [name, id] = path.replace(/^\/api\//, "").split("/");
      if (name === "datasets" || name === "playground") return fetchJson(`data/${name}.json`);
      const params = new URLSearchParams(query);
      const data = await loadData(params.get("dataset") || "benchmark");
      if (name === "invoice") return loadInvoice(data, decodeURIComponent(id));
      const filters = readFilters(params);
      return views[name](data, select(data, filters), filters, params);
    }
  };
})();
