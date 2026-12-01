import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// The ONE camera view (game/chase-cam.js). Jason (2026-11-30): "one constant camera view that always works and doesn't change
// really ever", the whole character always visible, in the lower part of the screen.
const ctx = vm.createContext({ console });
ctx.window = ctx;
for (const f of ['game/sa.js', 'game/camera.js', 'game/hud.js', 'game/heel.js', 'game/camera-fit.js', 'game/chase-cam.js']) {
  vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
}
const SA = ctx.SA, CC = SA.chaseCam, CF = SA.cameraFit;
const SIZES = [[2560, 1150], [1920, 1080], [1280, 800], [1024, 768], [812, 375], [667, 375]];
const BODY = { feet: 0, knees: 0.28, hips: 0.55, middle: 0.8, chest: 0.95, head: 1.45, top: 1.62 };

function screen(player, size, k = 1) {
  const yaw = CC.yawFor(player.heading), P = CC.pose(player, yaw, player.y || 0, 45, null, k);
  const pose = { eye: P.eye, look: P.look, fovDeg: 45 };
  const out = {};
  for (const [name, h] of Object.entries(BODY)) out[name] = CF.project(pose, { width: size[0], height: size[1] }, { x: player.x, y: (player.y || 0) + h, z: player.z });
  return out;
}

test('the whole avatar is on screen, in the lower part, above the hotbar, at every viewport and heading', () => {
  for (const size of SIZES) {
    const hud = CF.hudTop({ width: size[0], height: size[1] }) / size[1];
    for (const heading of [0, 0.7, 1.9, Math.PI, -2.4]) {
      const s = screen({ x: 12, z: -30, heading, y: 0 }, size);
      for (const [name, p] of Object.entries(s)) {
        const fy = p.y / size[1], fx = p.x / size[0];
        assert.ok(p.on, `${name} on screen at ${size}`);
        assert.ok(fy < hud - 0.005, `${name} at ${fy.toFixed(3)} is above the hotbar (${hud.toFixed(3)}) at ${size}`);
        assert.ok(Math.abs(fx - 0.5) < 0.01, `${name} is centred left-right (${fx.toFixed(3)})`);
      }
      assert.ok(Math.abs(s.middle.y / size[1] - CC.DEFAULTS.frac) < 0.005, 'the avatar middle sits at DEFAULTS.frac');
      assert.ok(s.top.y / size[1] > 0.55, 'the head is in the lower part of the screen');
      assert.ok(s.feet.y / size[1] < 0.85, 'the feet stay well clear of the bottom edge');
    }
  }
});

test('the framing is the same everywhere: position, heading and height of the ground never change where the avatar sits', () => {
  const ref = screen({ x: 0, z: 0, heading: 0, y: 0 }, [1280, 800]);
  for (const p of [{ x: 40, z: -60, heading: 2.2, y: 0 }, { x: -15, z: 8, heading: -1, y: 6.5 }, { x: 3, z: 3, heading: 3.1, y: 1.2 }]) {
    const s = screen(p, [1280, 800]);
    for (const k of Object.keys(BODY)) assert.ok(Math.abs(s[k].y - ref[k].y) < 0.5, `${k} stays at the same screen height`);
  }
});

test('a station wall pull-in (k < 1) or a lower / higher camera (ceiling, hill) still keeps the whole avatar on screen above the hotbar', () => {
  for (const size of [[1280, 800], [812, 375]]) {
    const hud = CF.hudTop({ width: size[0], height: size[1] }) / size[1];
    for (const k of [1, 0.8, 0.6, 0.4, 0.25, 0.15]) {
      for (const h of [undefined, 2.2, 4.5]) {
        const yaw = CC.yawFor(0.5), P = CC.pose({ x: 0, z: 0 }, yaw, 0, 45, null, k, h);
        const pose = { eye: P.eye, look: P.look, fovDeg: 45 };
        for (const [name, y] of Object.entries(BODY)) {
          const p = CF.project(pose, { width: size[0], height: size[1] }, { x: 0, y, z: 0 });
          assert.ok(p.on && p.y / size[1] < hud, `${name} on screen above the hotbar with k=${k} h=${h} at ${size}`);
        }
        const mid = CF.project(pose, { width: size[0], height: size[1] }, { x: 0, y: 0.8, z: 0 }).y / size[1];
        assert.ok(mid <= CC.DEFAULTS.frac + 0.005, 'the middle never drops below frac');
      }
    }
  }
});

test('pose: the camera sits straight behind the avatar at the fixed distance and height', () => {
  for (const heading of [0, 1, -2.5]) {
    const P = CC.pose({ x: 5, z: 7 }, CC.yawFor(heading), 2, 45);
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const behind = -((P.eye.x - 5) * fx + (P.eye.z - 7) * fz), side = (P.eye.x - 5) * fz - (P.eye.z - 7) * fx;
    assert.ok(Math.abs(behind - CC.DEFAULTS.back) < 1e-9 && Math.abs(side) < 1e-9);
    assert.ok(Math.abs(P.eye.y - (2 + CC.DEFAULTS.height)) < 1e-9);
    const ahead = (P.look.x - P.eye.x) * fx + (P.look.z - P.eye.z) * fz;
    assert.ok(ahead > 0 && P.look.y < P.eye.y, 'looks forward and a little down');
  }
});

test('follow eases the yaw round behind the avatar, the short way, frame-rate independent; junk never throws', () => {
  const target = CC.yawFor(0.5);
  let a = CC.yawFor(0.5 + Math.PI * 0.9);
  for (let i = 0; i < 60; i++) a = CC.follow(a, 0.5, 1 / 60);
  let b = CC.yawFor(0.5 + Math.PI * 0.9);
  for (let i = 0; i < 20; i++) b = CC.follow(b, 0.5, 1 / 20);
  assert.ok(Math.abs(a - b) < 2, 'same result at 60 and 20 fps');
  for (let i = 0; i < 300; i++) a = CC.follow(a, 0.5, 1 / 60);
  assert.ok(Math.abs(a - target) < 0.01, 'settles behind');
  assert.ok(Number.isFinite(CC.follow(NaN, NaN, NaN)));
  const P = CC.pose(null, NaN, undefined, 'x', null, -3);
  for (const v of [P.eye.x, P.eye.y, P.eye.z, P.look.x, P.look.y, P.look.z]) assert.ok(Number.isFinite(v));
});

test('the camera code has no orbit, zoom or automatic framing left (one constant view)', () => {
  const rig = fs.readFileSync(new URL('../game/render/camera-rig.js', import.meta.url), 'utf8');
  for (const gone of ['orbitByKeys', 'orbitByPixels', 'zoomByWheel', 'zoomByScale', 'frameAbove', 'tightView', 'roomView', 'coverClear', 'ORBIT_KEYS']) {
    assert.ok(!rig.includes(gone), 'camera-rig.js no longer uses ' + gone);
  }
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('game/chase-cam.js') > 0 && html.indexOf('game/chase-cam.js') < html.indexOf('game/render/camera-rig.js'));
  for (const gone of ['camera-canopy', 'camera-frame', 'camera-room', 'camera-tight', 'camera-clear', 'camera-npc', 'orbit-pad']) assert.ok(!html.includes(gone), gone + ' is not loaded');
});

test('heightFor: full height in the open; pinned by a wall the camera rises (same distance to the avatar), never lower', () => {
  const D = CC.DEFAULTS;
  assert.ok(Math.abs(CC.heightFor(1) - D.height) < 1e-9);
  let last = D.height;
  for (const k of [0.9, 0.6, 0.3, 0.1]) {
    const h = CC.heightFor(k);
    assert.ok(h >= last - 1e-9, 'rises as k shrinks');
    assert.ok(Math.abs(Math.hypot(D.back * k, h) - Math.hypot(D.back, D.height)) < 1e-9 || h === D.height, 'keeps the usual distance');
    last = h;
  }
  for (const size of [[1280, 800], [812, 375]]) {
    const hud = CF.hudTop({ width: size[0], height: size[1] }) / size[1];
    const P = CC.pose({ x: 0, z: 0 }, CC.yawFor(0), 0, 45, null, 0.08), pose = { eye: P.eye, look: P.look, fovDeg: 45 };
    for (const y of Object.values(BODY)) {
      const p = CF.project(pose, { width: size[0], height: size[1] }, { x: 0, y, z: 0 });
      assert.ok(p.on && p.y / size[1] < hud, 'pinned against a wall the whole avatar is still on screen above the hotbar');
    }
  }
});
