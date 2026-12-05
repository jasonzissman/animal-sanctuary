// A shutter photo of the current photo step for the mission tests (AS-0417): the camera stands `back` metres south of the step's first subject, level with
// it and looking at it (+z), SA.photo.subjects frames the step's subjects (SA.photoMissions), and SA.photo.shoot hands a hit to the mission module through
// pm.take, exactly like SA.photoShutter does in the game. Needs game/photo.js, game/photo-frame.js and game/photo-missions.js loaded.
import assert from 'node:assert/strict';

// `realRecord: true` keeps the real SA.photo.record (the album), so a test can count what one shutter photo puts in it.
export function shutterShot(SA, pm, { back = 3.5, side = 0, realRecord = false } = {}) {
  const subs = pm.subjects();
  assert.ok(subs.length > 0, 'the photo step has a subject to frame');
  const t = subs[0].position;
  const cam = { position: { x: t.x + side, y: t.y, z: t.z - back }, forward: { x: 0, y: 0, z: 1 }, fov: 60, aspect: 16 / 9 };
  const seen = SA.photo.subjects(cam, subs);
  const cues = [];
  const result = SA.photo.shoot({ targets: pm.ids(), emit: (p) => pm.take(p), far: () => cues.push('far'), record: realRecord ? undefined : () => {} }, seen);
  return { seen, result, cues };
}
