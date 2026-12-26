"""
Captures the walkthrough GIF and the 700 px wide screenshot with headless Edge.

The script starts the current app on a free port, so an app that is already
running with older data cannot end up in the pictures.

    python scripts/generate_demo_gif.py
"""

import logging
import subprocess
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from werkzeug.serving import make_server

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.app import app, data_managers  # noqa: E402
from backend.playground import build_playground  # noqa: E402

ASSETS = ROOT / "docs" / "assets"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

# Regions of the page in CSS pixels: left, top, right, bottom
PAGE = (1290, 960)
PANEL = (14, 76, 1276, 958)
CAPTION_HEIGHT = 64

# Pictures of the techniques: query, page height, region
TECHNIQUES = {
    "graph": ("", 1640, (355, 278, 1270, 965)),
    "example": ("break=vat_total", 960, (14, 520, 326, 770)),
    "inspector": ("inspect=DEV-003", 960, (38, 143, 796, 750)),
    "pairs": ("", 1640, (862, 1212, 1262, 1532)),
    "switches": ("", 1640, (20, 1248, 460, 1600)),
}

# Moments in milliseconds, drawn by the page itself (?feed=..., see feed_view.js)
OPENING = [*range(500, 3000, 210), *range(3000, 8600, 290)]
FALL = range(120, 1580, 120)


def scenes():
    """Query, headline and second line of each scene. All values come from the data."""
    playground = build_playground(str(ROOT))
    errors = {error["field"]: (bit, error) for bit, error in enumerate(playground["errors"])}

    def broken(field):
        bit, error = errors[field]
        result = playground["results"][1 << bit]
        rules = " and ".join(f"R{index + 1}" for index in result["failed"])
        return (f"break={field}", f"Mistake: {error['label']} read as {error['wrong']}",
                f"{rules} find it. The invoice goes to {result['route']}.")

    mixed = data_managers["mixed"].get_summary()["total_documents"]
    return [
        ("", "2,050 invoices, sorted", "Red: Invalid. Yellow: Human review. Green: Pass."),
        broken("vat_total"), broken("iban"),
        ("dataset=mixed", f"{mixed:,} invoices with mixed errors", "Dots and lines show which rules fail together, and on which field."),
    ]


def is_complete(image):
    """The headings of the rule rows are only dark once the views are drawn."""
    left, top, right, bottom = PANEL
    area = image.resize((PAGE[0], image.height * PAGE[0] // image.width)).crop((330, 290, right, bottom))
    return sum(n for n, color in area.getcolors(area.width * area.height) if min(color) < 200) > 1500


def capture(base_url, query, path, width, height, scale=1):
    # Each run needs its own profile, otherwise parallel Edge processes share one.
    command = [
        EDGE, f"--user-data-dir={path}-profile", "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-prefers-reduced-motion",
        f"--force-device-scale-factor={scale}", f"--window-size={width},{height}",
        f"--screenshot={path}", "--virtual-time-budget=5000", f"{base_url}/?{query}",
    ]
    for _ in range(3):
        try:
            subprocess.run(command, check=True, timeout=30, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:  # Edge sometimes hangs
            continue
        if not Path(path).exists():  # Edge sometimes ends without a picture
            continue
        image = Image.open(path).convert("RGB")
        if is_complete(image):
            return image
    raise RuntimeError(f"The capture of '{query}' is incomplete.")


def resize(image, width):
    return image.resize((width, round(image.height * width / image.width)), Image.Resampling.LANCZOS)


def compose(page, headline, line):
    """Caption above the invoice card and the rule views."""
    panel = page.crop(PANEL)
    frame = Image.new("RGB", (panel.width, CAPTION_HEIGHT + panel.height), "white")
    frame.paste(panel, (0, CAPTION_HEIGHT))
    draw = ImageDraw.Draw(frame)
    draw.text((16, 6), headline, fill="#0f172a", font=ImageFont.truetype("segoeuib.ttf", 25))
    draw.text((16, 37), line, fill="#475569", font=ImageFont.truetype("segoeui.ttf", 17))
    return frame


def build_gif(opening, fall, pages, texts):
    frames, durations = [], []

    def add(page, headline, line, duration):
        frames.append(compose(page, headline, line))
        durations.append(duration)

    for page in opening:
        add(page, "The rules sort the invoices", "The first invoice uncovers the graph. Then all others follow.", 110)
    add(pages[0], *texts[0][1:], 2200)
    for page in fall:
        add(page, texts[1][1], "It runs through the rules one by one.", 80)
    for page, (_, headline, line) in zip(pages[1:], texts[1:]):
        frames.append(Image.blend(frames[-1], compose(page, headline, line), 0.5))  # short cross-fade
        durations.append(80)
        add(page, headline, line, 3000)

    # One palette for all frames avoids flicker and keeps the file small.
    scenes_only = [frames[len(opening) // 2]] + frames[-1:-2 * len(pages) + 1:-2]
    sample = Image.new("RGB", (frames[0].width, frames[0].height * len(scenes_only)))
    for index, scene in enumerate(scenes_only):
        sample.paste(scene, (0, index * scene.height))
    palette = sample.quantize(colors=255)
    frames = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    frames[0].save(ASSETS / "docrulematrix-demo.gif", save_all=True, append_images=frames[1:],
                   duration=durations, loop=0, optimize=True)
    return frames


def main():
    texts = scenes()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        logging.getLogger("werkzeug").setLevel(logging.ERROR)
        server = make_server("127.0.0.1", 0, app, threaded=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base_url = f"http://127.0.0.1:{server.server_port}"

        with ThreadPoolExecutor(max_workers=1) as pool:  # parallel Edge processes can hang
            still = lambda query, name: pool.submit(capture, base_url, query, Path(folder) / f"{name}.png", *PAGE)
            techniques = {name: pool.submit(capture, base_url, query, Path(folder) / f"{name}.png", PAGE[0], height, 2)
                          for name, (query, height, _) in TECHNIQUES.items()}
            shot_job = pool.submit(capture, base_url, texts[1][0], Path(folder) / "shot.png", *PAGE, 2)
            jobs = [still(query, i) for i, (query, _, _) in enumerate(texts)]
            opening_jobs = [pool.submit(capture, base_url, f"feed={moment}", Path(folder) / f"opening{moment}.png", PAGE[0], 1640, 2)
                            for moment in OPENING]
            fall = [still(f"{texts[1][0]}&feed={moment}", f"fall{moment}") for moment in FALL]
        server.shutdown()

        for name, job in techniques.items():
            region = [2 * value for value in TECHNIQUES[name][2]]
            image = resize(job.result().crop(region), 1500 if name == "graph" else 760)
            image.quantize(128, dither=Image.Dither.NONE).save(ASSETS / f"technique-{name}.png", optimize=True)

        # The opening once more, only the graph, for the project page. It plays once and ends on the finished graph.
        opening = [job.result() for job in opening_jobs]
        region = [2 * value for value in TECHNIQUES["graph"][2]]
        film = [resize(page.crop(region), 1500) for page in (*opening, techniques["graph"].result())]
        film[0].save(ASSETS / "graph-flow.webp", save_all=True, append_images=film[1:], duration=130, loop=1, quality=72, method=4)
        opening = [resize(page, PAGE[0]) for page in opening]

        # The broken invoice beside the rule views
        shot = resize(shot_job.result().crop([2 * value for value in PANEL]), 700)
        for target in (ROOT / "screenshot.jpg", ASSETS / "screenshot.jpg"):
            shot.save(target, quality=93, subsampling=0)
        frames = build_gif(opening, *[[job.result() for job in group] for group in (fall, jobs)], texts)
    print(f"screenshot {shot.size}, GIF {frames[0].size} with {len(frames)} frames")


if __name__ == "__main__":
    main()
