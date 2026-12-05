// Stub pieces of THREE that game/render/chunked-instances.js needs, shared by the renderer tests (AS-0730).
//   const T = { ...yourStub, ...chunkStubs(), Object3D: ChunkObj }
// ChunkObj is an Object3D whose updateMatrix() writes a real column-major matrix from position and scale, so cells and spheres are meaningful.
export class Vec3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(v) { return this.set(v.x, v.y, v.z); } }
export class Sphere { constructor(center = new Vec3(), radius = 0) { this.center = center; this.radius = radius; } }
export class BufferGeom {
  constructor() { this.attributes = {}; this.index = null; this.boundingSphere = null; }
  setAttribute(k, a) { this.attributes[k] = a; return this; }
  setIndex(i) { this.index = i; return this; }
  computeBoundingSphere() { this.boundingSphere = new Sphere(new Vec3(), 1); }
}
export class ChunkObj {
  constructor() { this.position = new Vec3(); this.rotation = { set() {}, x: 0, y: 0, z: 0 }; this.scale = new Vec3(1, 1, 1); this.quaternion = { setFromUnitVectors() {} };
    this.matrix = { elements: new Array(16).fill(0) }; this.children = []; this.userData = {}; }
  updateMatrix() { const e = this.matrix.elements, s = this.scale, p = this.position; e.fill(0); e[0] = s.x; e[5] = s.y; e[10] = s.z; e[12] = p.x; e[13] = p.y; e[14] = p.z; e[15] = 1; }
  add(o) { this.children.push(o); }
}
/** A geometry stub with a unit bounding box (the real ones compute theirs). */
export class UnitGeom extends BufferGeom {
  constructor() { super(); this.boundingBox = { min: { x: -1, y: -0.5, z: -1 }, max: { x: 1, y: 0.5, z: 1 } }; }
}
export const chunkStubs = () => ({ Vector3: Vec3, Sphere, BufferGeometry: BufferGeom });
