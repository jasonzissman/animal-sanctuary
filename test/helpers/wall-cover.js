// Share of the screen (48x30 sampled rays) whose ray hits any of the wall boxes (a ray / AABB slab test). Shared by
// test/station-spawn-view.test.js (AS-0665) and test/station-wall-fade.test.js (AS-0669). pose = { eye, look } (world {x,y,z}).
export function wallCover(pose, W, H, walls, fovDeg = 45) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (v) => Math.hypot(v[0], v[1], v[2]), nrm = (v) => v.map((x) => x / len(v));
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const e = [pose.eye.x, pose.eye.y, pose.eye.z], fw = nrm(sub([pose.look.x, pose.look.y, pose.look.z], e));
  const rt = nrm(crs(fw, [0, 1, 0])), up = crs(rt, fw), th = Math.tan(fovDeg * Math.PI / 360);
  let hit = 0, n = 0;
  for (let i = 0; i < 48; i++) for (let j = 0; j < 30; j++) {
    const u = ((i + 0.5) / 48 * 2 - 1) * th * W / H, v = (1 - (j + 0.5) / 30 * 2) * th;
    const d = nrm(fw.map((x, k) => x + rt[k] * u + up[k] * v));
    n++;
    hit += walls.some((b) => {
      const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
      let t0 = 0, t1 = 1e9;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (e[k] < lo[k] || e[k] > hi[k]) return false; continue; }
        let a = (lo[k] - e[k]) / d[k], c = (hi[k] - e[k]) / d[k];
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      }
      return t1 >= t0;
    }) ? 1 : 0;
  }
  return hit / n;
}
