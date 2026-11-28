"""End-to-end build, free-roam traversal, interaction, and visual screenshot verifier
for Small Home 3D (C:\\Users\\hp\\teamwork_projects\\small_home_3d).

Run from repo root or anywhere:
  python tests/verify_home_world.py
"""

from __future__ import annotations

import json
import math
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright

PROJECT_DIR = Path(r"C:\Users\hp\teamwork_projects\small_home_3d")
DEFAULT_SCREENSHOT_DIR = Path(
    r"C:\Users\hp\.gemini\antigravity\brain\e571f086-e73f-4178-bbd1-00b4652ea584"
)
SCREENSHOT_DIR = Path(os.environ.get("VERIFIER_SCREENSHOT_DIR", str(DEFAULT_SCREENSHOT_DIR)))


def log(msg: str) -> None:
    print(f"[verify] {msg}", flush=True)


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def run_build() -> None:
    log("Running `npm run build`...")
    proc = subprocess.run(
        "npm run build",
        cwd=str(PROJECT_DIR),
        shell=True,
        capture_output=True,
        text=True,
        timeout=120,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"npm run build failed (code {proc.returncode}):\n{proc.stdout}\n{proc.stderr}"
        )
    log("Build succeeded cleanly.")


def start_preview_server(port: int) -> subprocess.Popen[str]:
    cmd = f"npx vite preview --host 127.0.0.1 --port {port} --strictPort"
    proc = subprocess.Popen(
        cmd,
        cwd=str(PROJECT_DIR),
        shell=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    url = f"http://127.0.0.1:{port}/"
    deadline = time.time() + 30.0
    while time.time() < deadline:
        if proc.poll() is not None:
            out, err = proc.communicate(timeout=5)
            raise RuntimeError(f"vite preview exited early ({proc.returncode}):\n{out}\n{err}")
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if resp.status == 200:
                    log(f"Preview server ready at {url}")
                    return proc
        except Exception:
            time.sleep(0.25)
    stop_process_tree(proc)
    raise TimeoutError(f"Timed out waiting for vite preview at {url}")


def stop_process_tree(proc: subprocess.Popen[str] | None) -> None:
    if proc is None:
        return
    try:
        if sys.platform.startswith("win"):
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                capture_output=True,
                text=True,
                timeout=10,
            )
        else:
            proc.terminate()
            proc.wait(timeout=5)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def assert_cond(cond: bool, msg: str) -> None:
    if not cond:
        raise AssertionError(msg)


def verify_scene_graph_audit() -> dict[str, Any]:
    log("Auditing scene graph via Node ESM (Points=0, InstancedMesh counts)...")
    script = """
import * as THREE from 'three';
import { createWorldRegistry } from './src/world/registry.js';
import { createTextureLibrary } from './src/textures/proceduralTextures.js';
import { buildStructure } from './src/world/structure.js';
import { buildExterior } from './src/world/exterior.js';
import { buildLivingRoom } from './src/world/rooms/livingRoom.js';
import { buildKitchen } from './src/world/rooms/kitchen.js';
import { buildBedroom } from './src/world/rooms/bedroom.js';
import { buildBathroom } from './src/world/rooms/bathroom.js';

const scene = new THREE.Scene();
const registry = createWorldRegistry();
const textures = createTextureLibrary();
buildStructure(scene, registry, textures);
buildExterior(scene, registry, textures);
buildLivingRoom(scene, registry, textures);
buildKitchen(scene, registry, textures);
buildBedroom(scene, registry, textures);
buildBathroom(scene, registry, textures);

let pointsCount = 0;
let instancedMeshCount = 0;
let totalInstances = 0;
let regularMeshCount = 0;
let invalidBoundingSpheres = 0;

scene.traverse((obj) => {
  if (obj.isPoints) pointsCount += 1;
  if (obj.isInstancedMesh) {
    instancedMeshCount += 1;
    totalInstances += obj.count;
    if (!obj.boundingSphere || !Number.isFinite(obj.boundingSphere.radius)) {
      invalidBoundingSpheres += 1;
    }
  } else if (obj.isMesh) {
    regularMeshCount += 1;
  }
});

console.log(JSON.stringify({
  pointsCount,
  instancedMeshCount,
  totalInstances,
  regularMeshCount,
  invalidBoundingSpheres,
  colliders: registry.getColliders().length,
  interactables: registry.getInteractables().length
}));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=str(PROJECT_DIR),
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Scene graph Node ESM audit failed:\n{proc.stdout}\n{proc.stderr}")
    audit = json.loads(proc.stdout.strip().splitlines()[-1])
    assert_cond(audit["pointsCount"] == 0, f"Expected 0 THREE.Points particle systems, got {audit}")
    assert_cond(
        audit["instancedMeshCount"] >= 10 and audit["totalInstances"] >= 500,
        f"Expected instancing optimization meshes, got {audit}",
    )
    assert_cond(
        audit["invalidBoundingSpheres"] == 0,
        f"Found InstancedMesh with invalid boundingSphere: {audit}",
    )
    living_src = (PROJECT_DIR / "src" / "world" / "rooms" / "livingRoom.js").read_text(encoding="utf-8")
    assert_cond(
        "living_dust_motes" not in living_src and "THREE.Points" not in living_src,
        "livingRoom.js still references dust motes or THREE.Points",
    )
    log(f"Scene graph audit passed: {audit}")
    return audit


def verify_app(url: str, scene_audit: dict[str, Any] | None = None) -> dict[str, Any]:
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)

    console_errors: list[str] = []
    page_errors: list[str] = []
    request_failures: list[str] = []
    http_errors: list[str] = []

    report: dict[str, Any] = {
        "url": url,
        "sceneAudit": scene_audit or {},
        "renderInfo": {},
        "hudBarLayout": {},
        "screenshots": [],
        "traversal": [],
        "interactions": {},
        "collisions": {},
        "controls": {},
    }

    with sync_playwright() as p:
        log("Launching headless Chrome (hardware ANGLE D3D11, SwiftShader fallback)...")
        try:
            browser = p.chromium.launch(headless=True, channel="chrome")
        except Exception as exc:
            log(f"Chrome launch failed ({exc}); falling back to Chromium SwiftShader...")
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            device_scale_factor=1,
        )
        page = context.new_page()

        def on_console(msg):
            if msg.type == "error":
                console_errors.append(msg.text)

        def on_pageerror(err):
            page_errors.append(str(err))

        def on_requestfailed(req):
            request_failures.append(f"{req.method} {req.url}: {req.failure}")

        def on_response(resp):
            if resp.status >= 400:
                http_errors.append(f"{resp.status} {resp.url}")

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        page.on("requestfailed", on_requestfailed)
        page.on("response", on_response)

        log(f"Navigating to {url}...")
        page.goto(url, wait_until="load", timeout=45000)
        log("Waiting for window.__HOME_WORLD__ and loading overlay dismissal...")
        page.wait_for_function("() => Boolean(window.__HOME_WORLD__)", timeout=30000)
        page.wait_for_selector("#loading-overlay.hidden", state="attached", timeout=30000)
        page.wait_for_timeout(300)

        # 1. Verify WebGL context, canvas size, non-blank pixels, and initial state
        log("Checking WebGL canvas and initial state...")
        canvas_info = page.evaluate(
            """() => {
              const canvas = document.querySelector('#canvas-container canvas');
              if (!canvas) return { ok: false, reason: 'missing canvas' };
              const rect = canvas.getBoundingClientRect();
              const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
              return {
                ok: rect.width >= 1400 && rect.height >= 850,
                width: rect.width,
                height: rect.height,
                hasGl: Boolean(gl),
                contextLost: gl ? gl.isContextLost() : true
              };
            }"""
        )
        assert_cond(canvas_info["ok"], f"Canvas dimensions invalid: {canvas_info}")
        assert_cond(not canvas_info["contextLost"], f"WebGL context lost: {canvas_info}")

        # Verify canvas draws non-blank frame right after synchronous renderNow()
        non_blank = page.evaluate(
            """() => {
              window.__HOME_WORLD__.teleportViewpoint('porch_exterior');
              const c = document.querySelector('#canvas-container canvas');
              const tmp = document.createElement('canvas');
              tmp.width = 64;
              tmp.height = 64;
              const ctx = tmp.getContext('2d');
              ctx.drawImage(c, 0, 0, 64, 64);
              const data = ctx.getImageData(0, 0, 64, 64).data;
              let sum = 0;
              let min = 255;
              let max = 0;
              for (let i = 0; i < data.length; i += 4) {
                const lum = data[i] + data[i + 1] + data[i + 2];
                sum += lum;
                if (lum < min) min = lum;
                if (lum > max) max = lum;
              }
              return { meanLum: sum / (64 * 64 * 3), spread: max - min };
            }"""
        )
        log(f"Frame pixel check: {non_blank}")
        assert_cond(
            non_blank["spread"] > 20 and non_blank["meanLum"] > 5,
            f"Rendered WebGL frame looks blank/flat: {non_blank}",
        )

        init_state = page.evaluate("() => window.__HOME_WORLD__.getPlayerState()")
        assert_cond(init_state["mood"] == "golden_hour", f"Unexpected initial mood: {init_state}")
        assert_cond(init_state["roomId"] == "yard", f"Expected yard at porch_exterior: {init_state}")

        rooms = page.evaluate("() => window.__HOME_WORLD__.getRooms()")
        room_ids = {r["id"] for r in rooms}
        expected_rooms = {
            "living_room",
            "kitchen_dining",
            "hallway",
            "bedroom",
            "bathroom",
            "front_porch",
            "back_patio",
            "yard",
        }
        assert_cond(expected_rooms.issubset(room_ids), f"Missing rooms in getRooms(): {room_ids}")

        # Verify HUD viewpoint button click switches viewpoint cleanly
        page.locator('[data-viewpoint-id="living_room"]').click()
        page.wait_for_timeout(120)
        vp_click_state = page.evaluate("() => window.__HOME_WORLD__.getPlayerState()")
        assert_cond(
            vp_click_state["roomId"] == "living_room",
            f"HUD viewpoint button click did not move to living_room: {vp_click_state}",
        )
        page.keyboard.press("Digit1")
        page.wait_for_timeout(120)
        vp_key_state = page.evaluate("() => window.__HOME_WORLD__.getPlayerState()")
        assert_cond(
            vp_key_state["roomId"] == "yard",
            f"Digit1 hotkey did not return to porch_exterior: {vp_key_state}",
        )

        # Verify renderer.info draw calls & triangles after optimization across viewpoints
        render_info_by_vp = {}
        for vp_id in ("porch_exterior", "living_room", "kitchen_dining", "bedroom", "bathroom"):
            info = page.evaluate(
                "(vp) => { window.__HOME_WORLD__.teleportViewpoint(vp); return window.__HOME_WORLD__.getRenderInfo(); }",
                vp_id,
            )
            assert_cond(
                0 < info["calls"] < 2500 and info["triangles"] > 1000,
                f"Unexpected renderInfo metrics at {vp_id}: {info}",
            )
            if vp_id != "porch_exterior":
                assert_cond(
                    info["calls"] <= 700,
                    f"Interior draw calls too high at {vp_id}: {info}",
                )
            render_info_by_vp[vp_id] = info
        page.evaluate("() => window.__HOME_WORLD__.teleportViewpoint('porch_exterior')")
        log(f"Renderer info by viewpoint: {render_info_by_vp}")
        report["renderInfo"] = render_info_by_vp

        # Verify HUD bottom viewpoint bar stays on one horizontal row at 1440x900 and 1280x800
        def check_bottom_bar_single_row(vp_w: int, vp_h: int) -> dict[str, Any]:
            page.set_viewport_size({"width": vp_w, "height": vp_h})
            page.wait_for_timeout(150)
            layout = page.evaluate(
                """() => {
                  const bar = document.querySelector('.sh-bottom-bar');
                  if (!bar) return { ok: false, reason: 'missing .sh-bottom-bar' };
                  const barRect = bar.getBoundingClientRect();
                  const btns = Array.from(bar.querySelectorAll('.sh-vp-btn'));
                  const rects = btns.map((b) => {
                    const r = b.getBoundingClientRect();
                    return {
                      id: b.dataset.viewpointId,
                      left: r.left,
                      right: r.right,
                      top: r.top,
                      bottom: r.bottom,
                      width: r.width,
                      height: r.height
                    };
                  });
                  return {
                    count: btns.length,
                    scrollWidth: bar.scrollWidth,
                    clientWidth: bar.clientWidth,
                    barLeft: barRect.left,
                    barRight: barRect.right,
                    barHeight: barRect.height,
                    innerWidth: window.innerWidth,
                    rects
                  };
                }"""
            )
            assert_cond(layout["count"] == 7, f"Expected 7 viewpoint pills at {vp_w}x{vp_h}: {layout}")
            tops = [r["top"] for r in layout["rects"]]
            bottoms = [r["bottom"] for r in layout["rects"]]
            assert_cond(
                max(tops) - min(tops) <= 2.5 and max(bottoms) - min(bottoms) <= 2.5,
                f"Bottom bar pills wrapped onto multiple rows at {vp_w}x{vp_h}: {layout['rects']}",
            )
            for idx, r in enumerate(layout["rects"]):
                assert_cond(r["width"] > 20 and r["height"] > 15, f"Degenerate pill rect: {r}")
                if idx > 0:
                    prev = layout["rects"][idx - 1]
                    assert_cond(
                        prev["right"] <= r["left"] + 1.0,
                        f"Overlapping/out-of-order pills at {vp_w}x{vp_h}: {prev} vs {r}",
                    )
            assert_cond(
                layout["scrollWidth"] <= layout["clientWidth"] + 1
                and layout["barLeft"] >= 0
                and layout["barRight"] <= layout["innerWidth"],
                f"Bottom bar overflows container/viewport at {vp_w}x{vp_h}: {layout}",
            )
            return {
                "count": layout["count"],
                "barHeight": round(layout["barHeight"], 1),
                "topSpread": round(max(tops) - min(tops), 2),
                "scrollOverflow": layout["scrollWidth"] - layout["clientWidth"],
            }

        report["hudBarLayout"]["1440x900"] = check_bottom_bar_single_row(1440, 900)
        report["hudBarLayout"]["1280x800"] = check_bottom_bar_single_row(1280, 800)
        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(150)
        log(f"HUD bottom bar layout verified: {report['hudBarLayout']}")

        # 2. Verify real keyboard WASD + Shift, mouse-drag look, KeyM mood toggle, KeyH help toggle
        log("Testing WASD+Shift, mouse-drag look, KeyM, and KeyH...")
        before_move = page.evaluate("() => window.__HOME_WORLD__.getPlayerState()")
        page.evaluate("() => window.focus()")
        page.keyboard.down("ShiftLeft")
        page.keyboard.down("KeyW")
        page.wait_for_timeout(550)
        page.keyboard.up("KeyW")
        page.keyboard.up("ShiftLeft")
        after_wasd = page.evaluate("() => window.__HOME_WORLD__.getPlayerState()")
        wasd_dist = math.hypot(
            after_wasd["position"]["x"] - before_move["position"]["x"],
            after_wasd["position"]["z"] - before_move["position"]["z"],
        )
        assert_cond(wasd_dist > 0.4, f"Real WASD+Shift moved too little: {wasd_dist:.3f}m")

        # Mouse drag look fallback
        page.mouse.move(720, 450)
        page.mouse.down()
        page.mouse.move(860, 410, steps=8)
        page.mouse.up()
        page.wait_for_timeout(120)
        after_drag = page.evaluate("() => window.__HOME_WORLD__.getPlayerState()")
        yaw_delta = abs(after_drag["yaw"] - after_wasd["yaw"])
        pitch_delta = abs(after_drag["pitch"] - after_wasd["pitch"])
        assert_cond(
            yaw_delta > 0.15 and pitch_delta > 0.03,
            f"Mouse drag look ineffective: yawDelta={yaw_delta:.3f}, pitchDelta={pitch_delta:.3f}",
        )

        # Mood hotkey M
        page.keyboard.press("KeyM")
        page.wait_for_timeout(150)
        night_mood = page.evaluate(
            """() => ({
              mood: window.__HOME_WORLD__.getPlayerState().mood,
              label: document.querySelector('[data-hud="mood-label"]')?.textContent?.trim()
            })"""
        )
        assert_cond(
            night_mood["mood"] == "cozy_night" and night_mood["label"] == "Cozy Night",
            f"KeyM toggle to cozy_night failed: {night_mood}",
        )
        page.keyboard.press("KeyM")
        page.wait_for_timeout(150)
        day_mood = page.evaluate("() => window.__HOME_WORLD__.getPlayerState().mood")
        assert_cond(day_mood == "golden_hour", f"KeyM toggle back failed: {day_mood}")

        # Help hotkey H
        page.keyboard.press("KeyH")
        page.wait_for_timeout(120)
        help_open = page.evaluate(
            "() => !document.querySelector('[data-hud=\"help-panel\"]')?.classList.contains('hidden')"
        )
        assert_cond(help_open, "KeyH did not open controls help panel")
        page.keyboard.press("KeyH")
        page.wait_for_timeout(120)
        help_closed = page.evaluate(
            "() => document.querySelector('[data-hud=\"help-panel\"]')?.classList.contains('hidden')"
        )
        assert_cond(help_closed, "KeyH did not close controls help panel")

        report["controls"] = {
            "wasdDistance": round(wasd_dist, 3),
            "dragYawDelta": round(yaw_delta, 3),
            "dragPitchDelta": round(pitch_delta, 3),
            "moodHotkey": True,
            "helpHotkey": True,
        }

        # 3. Verify solid wall & exterior fence boundary collisions
        log("Testing wall and exterior fence boundary collisions...")
        fence_test = page.evaluate(
            """() => {
              window.__HOME_WORLD__.teleportTo(-7.8, null, 9.1, Math.PI / 2, 0);
              let state = null;
              for (let i = 0; i < 15; i += 1) {
                state = window.__HOME_WORLD__.stepMove('forward', 0.1);
              }
              return state;
            }"""
        )
        assert_cond(
            -8.66 <= fence_test["position"]["x"] <= -8.40,
            f"Fence/exterior boundary clamping failed: {fence_test}",
        )

        wall_test = page.evaluate(
            """() => {
              window.__HOME_WORLD__.teleportTo(-3.8, 0.0, 5.8, 0, 0);
              return window.__HOME_WORLD__.walkTo(-3.8, 3.5, { maxSteps: 200 });
            }"""
        )
        assert_cond(
            not wall_test["arrived"] and wall_test["state"]["position"]["z"] >= 5.33,
            f"Solid south exterior wall pier clamping failed: {wall_test}",
        )

        report["collisions"] = {
            "fenceBlockedAtX": round(fence_test["position"]["x"], 3),
            "southWallBlockedAtZ": round(wall_test["state"]["position"]["z"], 3),
        }

        # 4. Continuous scripted free-roam traversal across ALL rooms & zones
        log("Running continuous free-roam traversal across all rooms...")
        page.evaluate("() => window.__HOME_WORLD__.teleportViewpoint('porch_exterior')")
        page.wait_for_timeout(120)

        def walk_step(
            name: str,
            x: float,
            z: float,
            expected_room: str | None = None,
            expected_hud: str | None = None,
        ) -> dict[str, Any]:
            res = page.evaluate(
                "([tx, tz]) => window.__HOME_WORLD__.walkTo(tx, tz, { maxSteps: 500, faceTarget: true })",
                [x, z],
            )
            page.wait_for_timeout(100)
            hud_room = page.evaluate(
                "() => document.querySelector('.sh-room-name')?.textContent?.trim() || ''"
            )
            assert_cond(
                res["arrived"],
                f"Traversal segment '{name}' failed to arrive at ({x}, {z}): {res}",
            )
            pos_y = res["state"]["position"]["y"]
            assert_cond(-0.22 <= pos_y <= 0.05, f"Out-of-bounds Y elevation at '{name}': {pos_y}")
            if expected_room is not None:
                assert_cond(
                    res["state"]["roomId"] == expected_room,
                    f"Segment '{name}' expected roomId={expected_room}, got {res['state']['roomId']}",
                )
            if expected_hud is not None:
                assert_cond(
                    hud_room == expected_hud,
                    f"Segment '{name}' expected HUD room '{expected_hud}', got '{hud_room}'",
                )
            entry = {
                "segment": name,
                "x": round(res["state"]["position"]["x"], 3),
                "y": round(pos_y, 3),
                "z": round(res["state"]["position"]["z"], 3),
                "roomId": res["state"]["roomId"],
                "hudRoom": hud_room,
            }
            report["traversal"].append(entry)
            log(f"  -> {name}: ({entry['x']}, {entry['y']}, {entry['z']}) [{entry['roomId']}]")
            return res

        # Yard -> Front Porch Steps -> Front Porch
        walk_step("front_walkway", -1.4, 8.2, "yard", "Garden Yard")
        walk_step("front_porch_landing", -1.4, 6.2, "front_porch", "Front Porch")
        walk_step("front_door_approach", -1.4, 5.55, "front_porch", "Front Porch")

        # Verify closed front door blocks walking inside
        closed_front_block = page.evaluate(
            "() => window.__HOME_WORLD__.walkTo(-1.4, 3.8, { maxSteps: 160 })"
        )
        assert_cond(
            not closed_front_block["arrived"] and closed_front_block["state"]["position"]["z"] >= 5.33,
            f"Closed front door failed to block entry: {closed_front_block}",
        )

        # Aim directly at front door and open via real KeyE
        page.evaluate("() => window.__HOME_WORLD__.teleportTo(-1.4, 0.0, 5.55, 0, -0.15)")
        page.wait_for_timeout(150)
        focused = page.evaluate("() => window.__HOME_WORLD__.getFocusedInteractable()")
        prompt_visible = page.evaluate(
            "() => document.querySelector('[data-hud=\"interact-prompt\"]')?.classList.contains('visible')"
        )
        assert_cond(
            focused is not None and focused["id"] == "door_front" and prompt_visible,
            f"Front door crosshair focus/HUD prompt missing: focused={focused}, promptVisible={prompt_visible}",
        )
        page.keyboard.press("KeyE")
        page.wait_for_timeout(750)
        door_front_open = page.evaluate(
            "() => window.__HOME_WORLD__.getInteractables().find(i => i.id === 'door_front')?.state?.open"
        )
        assert_cond(door_front_open is True, "Pressing KeyE did not open door_front")

        # Walk through front door -> Living Room -> Kitchen & Dining -> Hallway
        walk_step("living_room_entry", -1.4, 3.6, "living_room", "Living Room")
        walk_step("living_room_lane", -1.8, 1.0, "living_room", "Living Room")
        walk_step("living_to_kitchen_arch", -2.5, -0.6, "kitchen_dining", "Kitchen & Dining")

        walk_step("kitchen_east_lane", -0.35, -0.6, "kitchen_dining", "Kitchen & Dining")
        walk_step("kitchen_hall_arch_approach", -0.35, -2.55, "kitchen_dining", "Kitchen & Dining")
        walk_step("hallway_center", 1.1, -2.55, "hallway", "Hallway")

        # Hallway -> Bedroom (door_bedroom is initially open)
        walk_step("bedroom_door_approach", 1.1, -0.6, "hallway", "Hallway")
        walk_step("bedroom_inside", 2.7, -0.6, "bedroom", "Bedroom")

        # Bedroom -> Hallway -> Bathroom (door_bathroom initially closed)
        walk_step("bedroom_exit_to_hall", 1.1, -0.6, "hallway", "Hallway")
        walk_step("bathroom_door_approach", 1.1, -3.2, "hallway", "Hallway")

        closed_bath_block = page.evaluate(
            "() => window.__HOME_WORLD__.walkTo(2.7, -3.2, { maxSteps: 160 })"
        )
        assert_cond(
            not closed_bath_block["arrived"] and closed_bath_block["state"]["position"]["x"] <= 1.60,
            f"Closed bathroom door failed to block entry: {closed_bath_block}",
        )

        # Aim East (-PI/2) at bathroom door and press KeyE
        page.evaluate("() => window.__HOME_WORLD__.teleportTo(1.3, 0.0, -3.2, -Math.PI / 2, -0.15)")
        page.wait_for_timeout(150)
        bath_focused = page.evaluate("() => window.__HOME_WORLD__.getFocusedInteractable()")
        assert_cond(
            bath_focused is not None and bath_focused["id"] == "door_bathroom",
            f"Bathroom door not focused by crosshair: {bath_focused}",
        )
        page.keyboard.press("KeyE")
        page.wait_for_timeout(750)
        door_bath_open = page.evaluate(
            "() => window.__HOME_WORLD__.getInteractables().find(i => i.id === 'door_bathroom')?.state?.open"
        )
        assert_cond(door_bath_open is True, "Pressing KeyE did not open door_bathroom")

        walk_step("bathroom_inside", 2.7, -3.2, "bathroom", "Bathroom")

        # Bathroom -> Hallway -> Kitchen North Lane -> Back Patio Door
        walk_step("bathroom_exit_to_hall", 1.1, -3.2, "hallway", "Hallway")
        walk_step("hall_to_kitchen_arch", -0.35, -2.55, "kitchen_dining", "Kitchen & Dining")
        walk_step("kitchen_ne_corner", -0.35, -4.15, "kitchen_dining", "Kitchen & Dining")
        walk_step("back_door_approach", -2.8, -4.2, "kitchen_dining", "Kitchen & Dining")

        closed_back_block = page.evaluate(
            "() => window.__HOME_WORLD__.walkTo(-2.8, -6.0, { maxSteps: 160 })"
        )
        assert_cond(
            not closed_back_block["arrived"] and closed_back_block["state"]["position"]["z"] >= -4.48,
            f"Closed back patio door failed to block exit: {closed_back_block}",
        )

        # Aim North (0) at back patio door and press KeyE
        page.evaluate("() => window.__HOME_WORLD__.teleportTo(-2.8, 0.0, -4.2, 0, -0.15)")
        page.wait_for_timeout(150)
        back_focused = page.evaluate("() => window.__HOME_WORLD__.getFocusedInteractable()")
        assert_cond(
            back_focused is not None and back_focused["id"] == "door_back",
            f"Back door not focused by crosshair: {back_focused}",
        )
        page.keyboard.press("KeyE")
        page.wait_for_timeout(750)
        door_back_open = page.evaluate(
            "() => window.__HOME_WORLD__.getInteractables().find(i => i.id === 'door_back')?.state?.open"
        )
        assert_cond(door_back_open is True, "Pressing KeyE did not open door_back")

        # Exit through back door onto Back Patio -> Back Steps -> Garden Yard
        walk_step("back_patio_deck", -2.8, -6.1, "back_patio", "Back Patio")
        walk_step("back_steps_bottom", -2.8, -7.85, "yard", "Garden Yard")
        back_yard_state = walk_step("back_yard_arrival", -1.5, -7.85, "yard", "Garden Yard")
        assert_cond(
            abs(back_yard_state["state"]["position"]["y"] - (-0.18)) < 0.02,
            f"Expected yard elevation -0.18 off back steps, got {back_yard_state['state']['position']['y']}",
        )

        # 5. Test toggling all lamps & fireplace interactables cleanly
        log("Testing all lamps & fireplace interactables...")
        lamp_ids = [
            "lamp_porch",
            "lamp_fireplace",
            "lamp_living",
            "lamp_kitchen",
            "lamp_bedroom",
            "lamp_bathroom",
        ]
        all_inter = page.evaluate("() => window.__HOME_WORLD__.getInteractables()")
        inter_map = {item["id"]: item for item in all_inter}
        for lid in lamp_ids:
            assert_cond(lid in inter_map, f"Missing expected interactable: {lid}")
            orig_on = inter_map[lid]["state"].get("on")
            toggled = page.evaluate("(id) => window.__HOME_WORLD__.interact(id)", lid)
            assert_cond(
                toggled is not None and toggled["state"].get("on") == (not orig_on),
                f"Interactable {lid} failed first toggle: orig={orig_on}, toggled={toggled}",
            )
            restored = page.evaluate("(id) => window.__HOME_WORLD__.interact(id)", lid)
            assert_cond(
                restored is not None and restored["state"].get("on") == orig_on,
                f"Interactable {lid} failed restore toggle: orig={orig_on}, restored={restored}",
            )
            report["interactions"][lid] = {"initialOn": orig_on, "toggledCleanly": True}

        # 6. Capture full-window 1440x900 screenshots for all required viewpoints + Cozy Night
        log("Capturing 1440x900 screenshots...")
        shots = [
            ("golden_hour", "porch_exterior", "shot_01_porch_exterior_golden.png", True),
            ("golden_hour", "living_room", "shot_02_living_room_golden.png", False),
            ("golden_hour", "kitchen_dining", "shot_03_kitchen_dining_golden.png", False),
            ("golden_hour", "bedroom", "shot_04_bedroom_golden.png", False),
            ("golden_hour", "bathroom", "shot_05_bathroom_golden.png", False),
            ("golden_hour", "hallway_overview", "shot_06_hallway_overview_golden.png", False),
            ("golden_hour", "back_patio", "shot_07_back_patio_golden.png", False),
            ("cozy_night", "living_room", "shot_08_living_room_cozy_night.png", False),
            ("cozy_night", "porch_exterior", "shot_09_porch_exterior_cozy_night.png", True),
        ]

        for mood, vp_id, filename, close_front in shots:
            page.evaluate(
                """([m, vp, shouldCloseFront]) => {
                  window.__HOME_WORLD__.setMood(m);
                  const front = window.__HOME_WORLD__.getInteractables().find(i => i.id === 'door_front');
                  if (front && front.state.open === shouldCloseFront) {
                    window.__HOME_WORLD__.interact('door_front');
                  }
                  window.__HOME_WORLD__.teleportViewpoint(vp);
                }""",
                [mood, vp_id, close_front],
            )
            page.wait_for_timeout(850)
            out_path = SCREENSHOT_DIR / filename
            page.screenshot(path=str(out_path))
            log(f"  Saved {filename} ({out_path.stat().st_size} bytes)")
            assert_cond(
                out_path.exists() and out_path.stat().st_size > 20000,
                f"Screenshot too small/missing: {out_path}",
            )
            report["screenshots"].append({"mood": mood, "viewpoint": vp_id, "path": str(out_path)})

        browser.close()

    report["errors"] = {
        "consoleErrors": console_errors,
        "pageErrors": page_errors,
        "requestFailures": request_failures,
        "httpErrors": http_errors,
    }

    assert_cond(
        not console_errors and not page_errors and not request_failures and not http_errors,
        f"Runtime/network errors observed: {json.dumps(report['errors'])}",
    )
    return report


def main() -> int:
    run_build()
    scene_audit = verify_scene_graph_audit()
    port = find_free_port()
    proc: subprocess.Popen[str] | None = None
    try:
        proc = start_preview_server(port)
        report = verify_app(f"http://127.0.0.1:{port}/", scene_audit=scene_audit)
        print("=== VERIFICATION PASSED ===", flush=True)
        print(json.dumps(report, indent=2), flush=True)
        return 0
    finally:
        stop_process_tree(proc)
        log("Preview server shut down.")


if __name__ == "__main__":
    raise SystemExit(main())
