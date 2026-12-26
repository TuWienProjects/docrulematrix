"""
Compares the static demo with the Flask API. The browser code needs Node.js;
without it these tests are skipped.
"""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.app import app, data_manager, data_managers  # noqa: E402
from scripts.update_site import build_demo, outdated_numbers, results_js  # noqa: E402

RUNNER = """
const fs = require("fs");
const [api, folder, requests] = process.argv.slice(1);
global.window = global;
global.fetch = async (url) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(`${folder}/${url}`, "utf8")) });
new Function(fs.readFileSync(api, "utf8"))();
(async () => {
  const answers = [];
  for (const request of JSON.parse(fs.readFileSync(requests, "utf8"))) {
    const [path, query] = request.split("?");
    answers.push(await StaticApi.get(path, query));
  }
  fs.writeFileSync(`${folder}/answers.json`, JSON.stringify(answers));
})();
"""


class StaticDemoTests(unittest.TestCase):
    def test_generated_figure_and_texts_are_current(self):
        self.assertEqual((ROOT / "docs" / "results.js").read_text(encoding="utf-8"), results_js(data_manager))
        self.assertEqual(outdated_numbers(data_manager), [])

    @unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
    def test_demo_gives_the_same_answers_as_flask(self):
        queries = ["", "split=dev", "split=holdout", "split=fixtures", "route=Pass", "route=Invalid",
                   "route=Human+review&supplier=S04", "search=DEV-0", "search=oy", "search=zzzz",
                   "fault=duplicate", "rule=R_TOTAL", "rule=R_SUBTOTAL,R_TOTAL", "disabled=R_TOTAL",
                   "disabled=R_IBAN_CHECKSUM,R_VAT_CALC,R_TOTAL", "disabled=R_TOTAL&route=Pass&split=dev",
                   "disabled=R_SCHEMA&rule=R_SCHEMA"]
        queries += [f"supplier={supplier}" for supplier in data_manager.suppliers]
        requests = [f"/api/{name}?{query}" for query in queries
                    for name in ("summary", "matrix", "sankey", "support", "cooccurrence", "invoices")]
        requests += [f"/api/invoices?{query}" for query in
                     ("page=abc", "page=-3", "page=99999&page_size=7", "page=2&page_size=99999", "page=4&route=Pass")]
        requests += ["/api/rules", "/api/suppliers", "/api/datasets", "/api/playground"]
        requests += [f"/api/{name}?dataset=mixed&{query}" for query in
                     ("", "route=Invalid", "rule=R_SCHEMA", "disabled=R_TOTAL,R_SUBTOTAL", "supplier=S04", "search=MIX-00")
                     for name in ("summary", "matrix", "sankey", "support", "cooccurrence", "invoices", "suppliers")]
        requests += [f"/api/invoice/MIX-{number:04d}?dataset=mixed" for number in range(1, 1001, 50)]
        ids = [doc["id"] for doc in data_manager.documents]
        requests += [f"/api/invoice/{i}" for i in ids[:150] + ids[150::40]]

        with tempfile.TemporaryDirectory() as folder:
            demo = Path(folder) / "demo"
            build_demo(data_managers, demo, copy_pdfs=False)
            (demo / "requests.json").write_text(json.dumps(requests), encoding="utf-8")
            subprocess.run(["node", "-e", RUNNER, str(demo / "js" / "static_api.js"), str(demo),
                            str(demo / "requests.json")], check=True, timeout=60)
            answers = json.loads((demo / "answers.json").read_text(encoding="utf-8"))

        client = app.test_client()
        self.assertEqual(len(answers), len(requests))
        for request, answer in zip(requests, answers):
            with self.subTest(request=request):
                expected = client.get(request).get_json()
                if request.startswith("/api/invoice/"):
                    # Only the address of the PDF differs.
                    self.assertEqual("pdf_url" in answer, expected["has_pdf"])
                    answer.pop("pdf_url", None)
                    expected.pop("pdf_url", None)
                self.assertEqual(answer, expected)


if __name__ == "__main__":
    unittest.main()
