"""Load the game in headless Chromium, collect every console message and page error, and report
whether the game actually booted (window.__turkey exists, canvas has pixels)."""
import json
import sys
import time

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8412/game/index.html"
SHOT = sys.argv[2] if len(sys.argv) > 2 else None
OUT = sys.argv[3] if len(sys.argv) > 3 else "/tmp/qa-shot.png"

full = URL + (f"?shot={SHOT}&seed=1" if SHOT else "?seed=1")

logs = []
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(
        args=[
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--disable-gpu-sandbox",
            "--no-sandbox",
        ]
    )
    page = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
    page.on("console", lambda m: logs.append(f"[{m.type}] {m.text}"))
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(full, wait_until="load", timeout=90000)
    # Give the module graph, world build and a few hundred frames time to run.
    page.wait_for_timeout(9000)

    state = page.evaluate(
        """() => {
            const t = window.__turkey;
            if (!t) return { booted: false };
            const c = document.getElementById('game');
            const gl = c.getContext('webgl2') || c.getContext('webgl');
            return {
                booted: true,
                mode: t.game.mode,
                playerZ: Number(t.player.state.pos.z.toFixed(2)),
                playerY: Number(t.player.state.pos.y.toFixed(2)),
                enemies: t.enemies.length,
                pickups: t.pickups.length,
                traps: t.traps.length,
                quests: t.quests.quests.length,
                sceneChildren: t.scene.children.length,
                canvas: [c.width, c.height],
                glLost: gl ? gl.isContextLost() : null,
                drawCalls: t.view.renderer.info.render.calls,
                triangles: t.view.renderer.info.render.triangles,
                score: Math.round(t.game.score),
            };
        }"""
    )
    page.screenshot(path=OUT)
    browser.close()

print(json.dumps({"state": state, "errors": errors[:12], "logs": logs[:40]}, indent=1))
