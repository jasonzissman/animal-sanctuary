import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

// AS-0393: the default chase view is level and looks well ahead; collision never steepens it; the camera never ends up in
// front of the player at any zoom or tilt; a tilt is never saved.
const FILES = ['game/sa.js', 'game/map.js', 'game/camera.js', 'game/camera-frame.js', 'game/player.js', 'game/perch.js', 'game/climb.js',
  'game/turn.js', 'game/picking.js', 'game/footsteps.js', 'game/render/camera-rig.js'];

function make(obst = []) {
  const keys = {};
  const canvas = { style: {}, clientHeight: 600, addEventListener() {} };
  const ctx = vm.createContext({ console });   // no localStorage here: the rig must not need (or write) any storage
  ctx.window = ctx; ctx.addEventListener = (t, f) => { keys[t] = f; };
  for (const f of FILES) vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  const placed = {};
  const camera = { position: { set: (x, y, z) => { placed.pos = { x, y, z }; } }, lookAt: (x, y, z) => { placed.look = { x, y, z }; } };
  const rig = ctx.window.SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => obst } });
  return { rig, placed, keys, SA: ctx.window.SA };
}
const settle = (rig, n = 60) => { for (let i = 0; i < n; i++) rig.update(0.05); };
const DEG = 180 / Math.PI;
// Degrees the real camera -> look-at line dips below the horizon, and how far behind / ahead of the player things sit.
const dip = (p) => Math.atan2(p.pos.y - p.look.y, Math.hypot(p.look.x - p.pos.x, p.look.z - p.pos.z)) * DEG;
const back = (p, pl) => -((p.pos.x - pl.x) * Math.sin(pl.heading) + (p.pos.z - pl.z) * Math.cos(pl.heading));   // + = behind the avatar
const ahead = (p, pl) => Math.hypot(p.look.x - pl.x, p.look.z - pl.z);
// Where on the screen (0 = top, 1 = bottom) a ground point `ahead` metres in front of the player (height 0) lands, vertical fov 45.
const screenY = (p, pl, aheadM) => {
  const d = back(p, pl) + aheadM, axis = dip(p), a = Math.atan2(p.pos.y - pl.y, d) * DEG;   // angle below the horizon (feet at pl.y)
  return 0.5 + Math.tan((a - axis) / DEG) / (2 * Math.tan(22.5 / DEG));
};
// The pre-AS-0393 defaults (dist 7, pitch 16, lookAhead 3, lookY 1) as a pure geometry model, to tell old from new.
const OLD = (() => {
  const h = 7 * Math.cos(16 / DEG), cy = 7 * Math.sin(16 / DEG), look = 1, bk = h - 3;
  const axis = Math.atan2(cy - look, h) * DEG;
  return { axis, back: bk, feetBelow: Math.atan2(cy, bk) * DEG, centreAhead: cy / Math.tan(axis / DEG) - bk };
})();

test('why the old view felt steep: its axis was already shallow, but the camera sat close and looked only 3 m ahead', () => {
  // No code path steepens the pitch (nothing saves it; clamp / framing only ever lower it), so the cause is the framing.
  assert.ok(OLD.axis < 9, 'old axis dip ' + OLD.axis);
  assert.ok(OLD.back < 4.5, 'old camera ' + OLD.back + ' m behind');
  assert.ok(OLD.centreAhead < 11, 'the ground at the screen centre was only ' + OLD.centreAhead + ' m ahead');
});

test('fresh boot: shallow view axis, look point well ahead, camera ~6 m behind, feet in view, far ground visible', () => {
  const { rig, placed, SA } = make();
  settle(rig);
  const pl = rig.getPlayer(), D = SA.camera.DEFAULTS;
  assert.ok(dip(placed) >= 7 && dip(placed) <= 13, 'view axis dips ' + dip(placed));
  assert.ok(D.lookAhead >= 6 && D.lookAhead <= 8 && D.lookY >= 0.2 && D.lookY <= 0.8);
  assert.ok(ahead(placed, pl) >= 6, 'look point ' + ahead(placed, pl) + ' m ahead');
  assert.ok(back(placed, pl) >= 5 && back(placed, pl) <= 7, 'camera ' + back(placed, pl) + ' m behind the player');
  const vp = SA.camera.viewPitch(rig.getState(), D.lookY);
  assert.ok(vp >= 7 && vp <= 13, 'viewPitch ' + vp);
  // Horizon in the upper third of the screen; the avatar's feet stay on screen; the ground 15-20 m ahead is clearly visible.
  const horizon = 0.5 - Math.tan(dip(placed) / DEG) / (2 * Math.tan(22.5 / DEG));
  assert.ok(horizon > 0.2 && horizon < 0.4, 'horizon at ' + horizon);
  assert.ok(screenY(placed, pl, 0) < 1, 'feet at ' + screenY(placed, pl, 0));
  assert.ok(screenY(placed, pl, 15) < 0.56 && screenY(placed, pl, 15) > horizon + 0.05, '15 m ahead lands at ' + screenY(placed, pl, 15));
  // AS-0546: the avatar now sits in the lower-middle so its torso and legs clear the HUD (see camera-fit.test.js): the screen centre is ~9 m ahead
  // (still not the old ~10 m's worse view of the far ground: 15 m and 25 m ahead are both clearly visible below the horizon).
  const centre = (placed.pos.y - pl.y) / Math.tan(dip(placed) / DEG) - back(placed, pl);
  assert.ok(centre >= 8 && screenY(placed, pl, 25) > horizon + 0.03, 'screen centre is ' + centre + ' m ahead (was ' + OLD.centreAhead + ')');
  assert.ok(back(placed, pl) > OLD.back + 1.5);
});

test('a manual tilt lasts for the session but is not saved: a new rig starts at the default', () => {
  const a = make();
  settle(a.rig);
  const start = a.rig.getState().pitch;
  a.rig.setOrbitAxes(0, 1); settle(a.rig, 20); a.rig.setOrbitAxes(0, 0); settle(a.rig, 5);
  assert.ok(a.rig.getState().pitch > start + 20, 'tilted up');
  settle(a.rig, 40);
  assert.ok(a.rig.getState().pitch > start + 20, 'the tilt stays for the session');
  const b = make();   // a reload / new session
  settle(b.rig);
  assert.equal(b.rig.getState().pitch, b.SA.camera.DEFAULTS.chasePitch);
  const src = ['game/camera.js', 'game/camera-frame.js', 'game/render/camera-rig.js'].map((f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
  assert.ok(!/localStorage|SA\.save|sessionStorage/.test(src), 'the camera never touches storage');
});

test('the camera is never in front of the player, at the zoom and tilt limits', () => {
  const { SA } = make(), C = SA.camera, D = C.DEFAULTS;
  for (const dist of [D.minDist, 6, 8, D.chaseDist, 30, D.maxDist]) {
    for (const pitch of [D.minPitch, D.chasePitch, 30, 53, 65, 80, D.maxPitch]) {
      for (const yaw of [0, 90, 180, -135]) {
        // heading 0 faces +z: the look point is lookAhead in front of the player at the origin; the camera orbits it at `yaw`.
        const s = { x: 0, z: D.lookAhead, dist, yaw, pitch };
        const p = C.chasePosition(s, { x: 0, z: 0 });
        const u = { x: Math.sin(yaw / DEG), z: Math.cos(yaw / DEG) };   // from the look point toward the camera
        assert.ok((p.x - 0) * u.x + (p.z - 0) * u.z >= D.minBack - 1e-9, `dist ${dist} pitch ${pitch} yaw ${yaw}: behind by ${(p.x) * u.x + (p.z) * u.z}`);
        assert.ok(Number.isFinite(p.y) && p.y > 0);
      }
    }
  }
  // Straight behind (yaw 180 for heading 0): the camera is on the -z side of the player, never at z > 0.
  for (const dist of [D.minDist, 6, D.chaseDist, D.maxDist]) for (const pitch of [D.minPitch, D.chasePitch, 53, D.maxPitch]) {
    const p = C.chasePosition({ x: 0, z: D.lookAhead, dist, yaw: 180, pitch }, { x: 0, z: 0 });
    assert.ok(p.z <= -D.minBack + 1e-9, `dist ${dist} pitch ${pitch}: camera z ${p.z}`);
  }
  // The default (and any zoom out from it) is untouched by the guard.
  const def = { x: 0, z: D.lookAhead, dist: D.chaseDist, yaw: 180, pitch: D.chasePitch };
  assert.deepEqual(C.chasePosition(def, { x: 0, z: 0 }), C.position(def));
  assert.ok(Number.isFinite(C.chasePosition({ x: 0, z: 0, dist: 10, pitch: NaN, yaw: NaN }, null).y));
});

test('rig: tilted fully up or zoomed to the limit, the camera still sits behind the avatar', () => {
  const a = make();
  settle(a.rig);
  a.rig.setOrbitAxes(0, 1); settle(a.rig, 80); a.rig.setOrbitAxes(0, 0); settle(a.rig, 20);   // R held: pitch -> 89
  assert.equal(a.rig.getState().pitch, a.SA.camera.DEFAULTS.maxPitch);
  assert.ok(back(a.placed, a.rig.getPlayer()) >= a.SA.camera.DEFAULTS.minBack - 1e-6, 'behind by ' + back(a.placed, a.rig.getPlayer()));
});

test('collision pull-in keeps the view angle: never steeper than open ground', () => {
  const open = make(); settle(open.rig);
  const pl = open.rig.getPlayer(), h = pl.heading;
  const wall = make([[pl.x - Math.sin(h) * 3.2, pl.z - Math.cos(h) * 3.2, 1]]); settle(wall.rig);
  assert.ok(back(wall.placed, pl) < back(open.placed, pl) - 1, 'the camera was pulled in');
  assert.ok(Math.abs(dip(wall.placed) - dip(open.placed)) < 2, 'open ' + dip(open.placed) + ' pulled ' + dip(wall.placed));
  assert.ok(dip(wall.placed) < 13);
});

test('pulledHeight: full reach gives the full height; none gives the look height; monotonic in between', () => {
  const { SA } = make(), C = SA.camera, D = C.DEFAULTS;
  const s = { x: 0, z: 0, dist: D.chaseDist, yaw: 0, pitch: D.chasePitch }, full = C.position(s);
  assert.ok(Math.abs(C.pulledHeight(s, full, full.x, full.z, D.lookY) - full.y) < 1e-9);
  assert.ok(Math.abs(C.pulledHeight(s, full, 0, 0, D.lookY) - D.lookY) < 1e-9);
  assert.ok(C.pulledHeight(s, full, full.x / 2, full.z / 2, D.lookY) < full.y);
  assert.ok(Number.isFinite(C.pulledHeight({ x: 0, z: 0, dist: 5, pitch: 89 }, null, NaN, NaN, NaN)));
});

test('look-up framing and climbing still work from the new default (feet and perched animal both in view)', () => {
  const { rig, SA } = make();
  settle(rig);
  const base = rig.getState(), D = SA.camera.DEFAULTS;
  assert.equal(base.lookY, D.lookY);
  const ctx = { still: 2, dist: base.dist, pitch: base.pitch, fov: D.fovDeg };
  const f = SA.camera.frameAbove({ x: 0, z: 0, y: 0, heading: 0 }, [{ x: 0, y: 6, z: 4 }], null, ctx);
  assert.ok(f.weight > 0 && f.addLookY > 0 && f.addPitch < 0, 'a perched animal ahead still frames: ' + JSON.stringify(f));
  // Geometry of the framed view: both the player's feet and the animal sit inside the vertical fov.
  const dist = base.dist + f.addDist, pitch = base.pitch + f.addPitch, t = pitch / DEG;
  const cy = dist * Math.sin(t), hl = dist * Math.cos(t), hp = Math.max(D.minBack, hl - D.lookAhead);
  const axis = Math.atan2(cy - (D.lookY + f.addLookY), hl) * DEG;   // dip of the view axis
  const feet = Math.atan2(cy, hp) * DEG, animal = Math.atan2(cy - 6.6, hp + 4) * DEG;
  assert.ok(feet - axis < 22.5 + 8 / 2, 'feet at ' + (feet - axis) + ' below the axis');
  assert.ok(axis - animal < 22.5 + 8 / 2, 'animal at ' + (axis - animal) + ' above the axis');
  // Climbing: up a canopy it frames the branches around you.
  const c = SA.camera.frameAbove({ x: 0, z: 0, y: 5, heading: 0, climb: { mode: 'canopy' } }, [], null, ctx);
  assert.equal(c.weight, 1);
  assert.ok(Number.isFinite(c.addLookY) && c.addLookY >= SA.camera.FRAME_DEFAULTS.canopyLook - 1e-9);
});
