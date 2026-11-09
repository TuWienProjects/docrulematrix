"""
DocRuleMatrix - Animated Demo GIF Generator
Institute of Visual Computing & Human-Centered Technology, TU Wien
Course: Visualization VU (193.166) 2026W
Author: Muhammad Sajid Bashir

Captures key interactive states of the visual dashboard using headless Edge
and combines them into an optimized animated GIF for the repository README.
"""

import os
import subprocess
import tempfile
import time
from PIL import Image

EDGE_PATH = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
BASE_URL = "http://127.0.0.1:5000"
OUTPUT_GIF = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docrulematrix-demo.gif")

# Target scenarios demonstrating flows and filters
SCENARIOS = [
    {
        "name": "01_overview",
        "url": f"{BASE_URL}/",
        "duration": 2200, # ms
    },
    {
        "name": "02_filter_line_arith",
        "url": f"{BASE_URL}/?rule=R_LINE_ARITH",
        "duration": 2000,
    },
    {
        "name": "03_filter_total_balance",
        "url": f"{BASE_URL}/?rule=R_TOTAL",
        "duration": 2000,
    },
    {
        "name": "04_filter_clean_pass",
        "url": f"{BASE_URL}/?route=Pass",
        "duration": 2000,
    },
    {
        "name": "05_inspect_audit_trace",
        "url": f"{BASE_URL}/?inspect=DEV-003",
        "duration": 2500,
    },
    {
        "name": "06_split_dev_benchmark",
        "url": f"{BASE_URL}/?split=dev",
        "duration": 1800,
    }
]

def capture_frame(url: str, output_path: str):
    """Captures a screenshot of the specified URL via headless Edge."""
    cmd = [
        EDGE_PATH,
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--window-size=1560,980",
        f"--screenshot={output_path}",
        "--virtual-time-budget=3500",
        url
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def main():
    print("=" * 65)
    print("Generating DocRuleMatrix Animated Demo GIF...")
    print("=" * 65)

    temp_dir = tempfile.mkdtemp()
    frame_images = []
    durations = []

    try:
        for idx, sc in enumerate(SCENARIOS):
            frame_path = os.path.join(temp_dir, f"frame_{idx:02d}_{sc['name']}.png")
            print(f"[{idx+1}/{len(SCENARIOS)}] Capturing state: {sc['name']} -> {sc['url']}")
            capture_frame(sc["url"], frame_path)
            
            if os.path.exists(frame_path):
                img = Image.open(frame_path)
                # Resize slightly for crisp, lightweight GIF
                target_w = 1100
                target_h = int(img.height * (target_w / img.width))
                resized = img.resize((target_w, target_h), Image.Resampling.LANCZOS)
                
                # Convert to palette mode with adaptive colors
                converted = resized.convert("P", palette=Image.Palette.ADAPTIVE, colors=128)
                frame_images.append(converted)
                durations.append(sc["duration"])
            else:
                print(f"Warning: Failed to capture {frame_path}")

        if frame_images:
            print(f"\nAssembling {len(frame_images)} frames into {OUTPUT_GIF}...")
            frame_images[0].save(
                OUTPUT_GIF,
                save_all=True,
                append_images=frame_images[1:],
                duration=durations,
                loop=0,
                optimize=True
            )
            file_size_mb = os.path.getsize(OUTPUT_GIF) / (1024 * 1024)
            print(f">> SUCCESS: Animated demo GIF generated at: {OUTPUT_GIF} ({file_size_mb:.2f} MB)")
        else:
            print(">> ERROR: No frames were captured.")

    finally:
        # Cleanup temp directory
        for f in os.listdir(temp_dir):
            try:
                os.remove(os.path.join(temp_dir, f))
            except Exception:
                pass
        try:
            os.rmdir(temp_dir)
        except Exception:
            pass

if __name__ == "__main__":
    main()
