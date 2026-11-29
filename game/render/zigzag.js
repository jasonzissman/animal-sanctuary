/* SA.render.zigzagGeometry(THREE): the unit "zigzag" part builder (a lightning-bolt tail) used when a part entry says
 * `builder: 'zigzag'`. Fits a 1x1x1 box like the other unit primitives: x = sideways swing, y = length (bottom to
 * top), z = thickness. AS-0534: three rounded bars (flattened 8-sided cylinders) joined by soft ball corners, merged into one
 * non-indexed BufferGeometry, so the bolt tail has no square edges.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var POINTS = [[-0.3, -0.4], [0.3, -0.13], [-0.3, 0.13], [0.3, 0.4]];   // [x, y] corners of the bolt
  var THICK = 0.26;

  SA.render.zigzagGeometry = function (THREE) {
    var pos = [], nor = [];
    function add(g) {
      var ni = g.toNonIndexed(), p = ni.attributes.position.array, n = ni.attributes.normal.array;
      for (var k = 0; k < p.length; k++) { pos.push(p[k]); nor.push(n[k]); }
    }
    function ball(pt) {   // a soft ball at a corner (flattened like the bars) so the bends are round
      add(new THREE.SphereGeometry(0.5, 8, 6).applyMatrix4(new THREE.Matrix4().makeScale(THICK, THICK, 1))
        .applyMatrix4(new THREE.Matrix4().makeTranslation(pt[0], pt[1], 0)));
    }
    for (var i = 0; i + 1 < POINTS.length; i++) {
      var a = POINTS[i], b = POINTS[i + 1];
      var dx = b[0] - a[0], dy = b[1] - a[1];
      var len = Math.hypot(dx, dy);
      var m = new THREE.Matrix4().makeRotationZ(Math.atan2(dy, dx) - Math.PI / 2);   // the bar's axis (y) turns onto the segment
      m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
      add(new THREE.CylinderGeometry(0.5, 0.5, len, 8).applyMatrix4(new THREE.Matrix4().makeScale(THICK, 1, 1)).applyMatrix4(m));
      ball(a);
    }
    ball(POINTS[POINTS.length - 1]);
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return geo;
  };
})(typeof window !== 'undefined' ? window : globalThis);
