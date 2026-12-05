/* SA.render.chunkedInstances (AS-0730, slice 1/5 of AS-0698): builds world-spanning instanced scenery as one InstancedMesh per ground cell
 * (SA.chunks, ~32 m), each with a real bounding sphere, so three.js frustum culling works and frustumCulled stays true.
 * r128 culls an InstancedMesh by its GEOMETRY's bounding sphere, so every cell gets its own BufferGeometry that SHARES the source geometry's
 * attribute buffers (no extra GPU memory) and carries the sphere of that cell's instances.
 *
 *   SA.render.chunkedInstances.build(THREE, { group, items, layers, cellSize?, pad? }) -> { meshes, cells }
 *     items   [{ x, z, ... }]  one per instance; the cell is chosen by (x, z). Their order is kept inside each cell (so a shuffled list stays an even random subset).
 *     layers  [{ name, geometry, material, castShadow?, place(item, i, obj3d), color?(item, i, color) }]  one mesh per layer per cell, all over the same items;
 *             place() sets position / rotation / scale on the Object3D it is handed (the helper calls updateMatrix()).
 *     pad     metres added to every sphere (vertex-shader sway moves vertices outside the geometry's box).
 *   mesh.userData.chunk = { ix, iz, total }   total = instances in the cell (mesh.count may be lowered later by SA.qualityDetail).
 *   SA.render.chunkedInstances.setSphere(THREE, mesh, sphere)   give a mesh its own geometry (shared attributes) with this bounding sphere.
 *   SA.render.chunkedInstances.fitInstances(THREE, mesh, pad?)   setSphere from the mesh's own instance matrices (AS-0731: small local meshes).
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  /** A new BufferGeometry sharing `src`'s attribute buffers and index, with the given bounding sphere {x,y,z,r}. */
  function ownGeometry(THREE, src, sphere) {
    var g = new THREE.BufferGeometry(), a;
    for (a in src.attributes) g.setAttribute(a, src.attributes[a]);
    if (src.index) g.setIndex(src.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(sphere.x, sphere.y, sphere.z), sphere.r);
    return g;
  }

  function setSphere(THREE, mesh, sphere) {
    if (!mesh.userData.chunkSource) mesh.userData.chunkSource = mesh.geometry;
    mesh.geometry = ownGeometry(THREE, mesh.userData.chunkSource, sphere);
    mesh.frustumCulled = true;
  }

  function boxOf(geometry) {
    if (!geometry.boundingBox && geometry.computeBoundingBox) geometry.computeBoundingBox();
    var b = geometry.boundingBox;
    return { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] };
  }

  function build(THREE, opts) {
    var C = SA.chunks, items = opts.items, layers = opts.layers, o = new THREE.Object3D(), c = new THREE.Color(), meshes = [];
    if (!items.length) return { meshes: meshes, cells: [] };
    var cells = C.assign(items, opts.cellSize || C.CELL), boxes = layers.map(function (l) { return boxOf(l.geometry); });
    cells.forEach(function (cell) {
      layers.forEach(function (layer, li) {
        var spheres = cell.indices.map(function (idx) {
          layer.place(items[idx], idx, o);
          o.updateMatrix();
          return C.boxSphere(boxes[li].min, boxes[li].max, o.matrix.elements);
        });
        var mesh = new THREE.InstancedMesh(layer.geometry, layer.material, cell.indices.length);
        cell.indices.forEach(function (idx, j) {
          layer.place(items[idx], idx, o);
          o.updateMatrix();
          mesh.setMatrixAt(j, o.matrix);
          if (layer.color) { layer.color(items[idx], idx, c); mesh.setColorAt(j, c); }
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.name = layer.name + '@' + cell.ix + ',' + cell.iz;
        mesh.castShadow = !!layer.castShadow;
        mesh.userData.chunk = { ix: cell.ix, iz: cell.iz, total: cell.indices.length };
        setSphere(THREE, mesh, C.union(spheres, opts.pad || 0));
        if (opts.group) opts.group.add(mesh);
        meshes.push(mesh);
      });
    });
    return { meshes: meshes, cells: cells };
  }

  /** For one SMALL local InstancedMesh (an oasis' palms, an animal's markings): fits the mesh's bounding sphere to its first `count` instance matrices. */
  function fitInstances(THREE, mesh, pad) {
    var box = boxOf(mesh.userData.chunkSource || mesh.geometry), a = mesh.instanceMatrix.array, n = Math.min(mesh.count, a.length / 16), spheres = [], i;
    for (i = 0; i < n; i++) spheres.push(SA.chunks.boxSphere(box.min, box.max, a.subarray(i * 16, i * 16 + 16)));
    var s = SA.chunks.union(spheres, pad || 0);
    if (s) setSphere(THREE, mesh, s);
    return s;
  }

  SA.render.chunkedInstances = { build: build, setSphere: setSphere, fitInstances: fitInstances };
})(typeof window !== 'undefined' ? window : globalThis);
