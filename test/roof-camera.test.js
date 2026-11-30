// AS-0607: on the settled station roof view (climbed from the front, back, east or west wall) the avatar stays on screen above the hotbar at
// desktop and tablet size. Drives the real camera rig (stub THREE camera) and checks the pose with SA.cameraFit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGame } from './helpers/vm.js';

const FILES = ['game/sa.js', 'game/data-registry.js', 'game/map.js', 'game/peaks.js', 'game/station.js', 'game/hud.js', 'game/camera.js', 'game/camera-canopy.js',
  'game/camera-frame.js', 'game/camera-fit.js', 'game/camera-room.js', 'game/camera-tight.js', 'game/player.js', 'game/perch.js', 'game/climb.js', 'game/turn.js',
  'game/picking.js', 'game/footsteps.js', 'game/render/camera-rig.js'];
const SIZES = { '1920x1080': { width: 1920, height: 1080 }, 'tablet 1024x768': { width: 1024, height: 768 } };
// Ground spots beside each wall of the station (cx -8.5, cz 7, half 7 x 5.6; the doorway strip in the front wall cannot be climbed).
const SPOTS = { front: [-5, 0.3], west: [-17, 4.5], east: [0, 7], back: [-8.5, 14] };

for (const [sizeName, size] of Object.entries(SIZES)) {
  test('AS-0607: the settled roof view keeps the avatar above the hotbar at ' + sizeName, () => {
    const SA = loadGame(FILES, { addEventListener() {} }), F = SA.cameraFit, target = SA.station.climbTarget();
    const placed = {};
    const camera = { fov: 45, updateProjectionMatrix() {}, position: { set: (x, y, z) => { placed.eye = { x, y, z }; } }, lookAt(x, y, z) { placed.look = { x, y, z }; } };
    const canvas = { style: {}, clientHeight: size.height, clientWidth: size.width, addEventListener() {} };
    const rig = SA.render.createCameraRig({}, canvas, camera, { chase: { obstacles: () => [], above: () => [], trees: () => [target] } });
    for (const [name, [x, z]] of Object.entries(SPOTS)) {
      rig.teleport(x, z);
      for (let i = 0; i < 20; i++) rig.update(0.05);
      rig.toggleClimb();
      for (let i = 0; i < 90; i++) rig.update(0.05);   // up (1.4 s) and the camera settled
      const p = rig.getPlayer();
      assert.equal(p.climb, 'top', name + ': standing on the roof');
      assert.ok(p.y >= target.topY - 0.01, name + ': at roof height ' + p.y);
      const r = F.fit({ eye: placed.eye, look: placed.look, fovDeg: camera.fov }, size, F.avatarPoints({ x: p.x, z: p.z, y: p.y, heading: p.heading }));
      assert.ok(r.ok, name + ': ' + JSON.stringify(r.items.map((i) => [i.name, Math.round(i.y), i.on])) + ' hudTop ' + Math.round(r.hudTop));
      assert.ok(placed.eye.y > p.y + 1, name + ': the camera is above the roof, not down by the facade (' + placed.eye.y + ')');
    }
  });
}
