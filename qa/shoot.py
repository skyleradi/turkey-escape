"""Take the entry's screenshots from the running game.

The rules are specific: 3 or 4 PNG/JPEG files, each a whole image, long side at most 1280 and short
side at least 480, at most 256 KiB, and they must be real renders of the game's own code. This
script drives the game's own ?shot= harness at 1280x720 and writes JPEGs inside every limit.
"""
import io
import json
import os
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8412/game/index.html"
OUT = sys.argv[2] if len(sys.argv) > 2 else "screenshots"

# name, shot, what the frame has to show
SHOTS = [
    ("1-title.jpg", "title", "the title screen"),
    ("2-farm.jpg", "play", "the farmyard in play"),
    ("3-chase.jpg", "chase", "the dog chasing through the wood"),
    ("4-escape.jpg", "escape", "the truck on Route 9"),
]

MAX_BYTES = 256 * 1024
LONG_SIDE = 1280
SHORT_SIDE = 480

os.makedirs(OUT, exist_ok=True)
ONLY = sys.argv[3] if len(sys.argv) > 3 else None
if ONLY:
    SHOTS = [s for s in SHOTS if ONLY in s[1]]
report = []

with sync_playwright() as p:
    browser = p.chromium.launch(args=[
        "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox",
    ])
    for name, shot, description in SHOTS:
        page = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"{URL}?shot={shot}&seed=1", wait_until="load", timeout=90000)
        # Let the world build, the harness stage the scene, and a few frames settle.
        page.wait_for_timeout(11000)
        # The harness drives the game; make sure the HUD is up for gameplay frames.
        state = page.evaluate("""() => {
            const t = window.__turkey;
            if (!t) return { booted: false };
            if (t.game.mode === 'playing') t.ui.showHud(true);
            return { booted: true, mode: t.game.mode, escaped: t.player.state.escaped };
        }""")
        if shot != "title" and state.get("mode") != "playing":
            raise SystemExit(f"{name}: staged as {state}, not a playable frame")
        page.wait_for_timeout(1400)
        png = page.screenshot(type="png")
        page.close()

        image = Image.open(io.BytesIO(png)).convert("RGB")
        # Fit inside 1280 on the long side; 1280x720 already has a 720 short side, so no crop needed.
        w, h = image.size
        scale = min(1.0, LONG_SIDE / max(w, h))
        if scale < 1.0:
            image = image.resize((int(w * scale), int(h * scale)), Image.LANCZOS)
        w, h = image.size
        assert max(w, h) <= LONG_SIDE, f"{name}: long side {max(w, h)} > {LONG_SIDE}"
        assert min(w, h) >= SHORT_SIDE, f"{name}: short side {min(w, h)} < {SHORT_SIDE}"

        # Walk the quality down until the file fits the byte cap.
        path = os.path.join(OUT, name)
        for quality in (92, 88, 84, 80, 74, 68, 60, 52):
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=quality, optimize=True, progressive=True)
            data = buffer.getvalue()
            if len(data) <= MAX_BYTES:
                with open(path, "wb") as handle:
                    handle.write(data)
                break
        else:
            raise SystemExit(f"{name}: cannot fit under {MAX_BYTES} bytes")

        report.append({
            "file": name,
            "shot": shot,
            "description": description,
            "size": [w, h],
            "bytes": len(data),
            "quality": quality,
            "errors": errors[:3],
        })
        print(f"{name}: {w}x{h} {len(data) // 1024} KiB q={quality} ({description})")
    browser.close()

print(json.dumps(report, indent=1))
