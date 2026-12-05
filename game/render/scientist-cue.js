/* SA.render.createScientistCue(THREE, parent) -> { sprite, update() } (AS-0715): a small bold yellow "!" that bobs over the scientist's head
 * while SA.missionCue.scientistMark().show is true (a mission is waiting). No text: just the mark. Thin view; the rule is in game/mission-cue.js.
 * parent = her avatar group (so it follows her). Without a canvas it builds nothing (sprite stays null). */
(function (root) {
  'use strict';
  var SA = root.SA;
  SA.render = SA.render || {};

  var HEIGHT = 2.15;   // above her head (the avatar group's origin is at her feet)

  SA.render.createScientistCue = function (THREE, parent) {
    var sprite = null, doc = root.document;
    function build() {
      if (sprite || !doc || !THREE.CanvasTexture || !THREE.Sprite) return;
      var c = doc.createElement('canvas'); c.width = c.height = 128;
      var g = c.getContext && c.getContext('2d');
      if (!g) return;
      g.font = '900 104px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 12; g.strokeStyle = '#24543a'; g.strokeText('!', 64, 68);
      g.fillStyle = '#ffd23c'; g.fillText('!', 64, 68);
      sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
      sprite.scale.set(0.55, 0.55, 1);
      sprite.renderOrder = 5;
      sprite.visible = false;
      sprite.name = 'scientist-cue';
      parent.add(sprite);
    }
    function update() {
      var m = SA.missionCue && SA.missionCue.scientistMark ? SA.missionCue.scientistMark() : { show: false, lift: 0 };
      if (m.show) build();
      if (!sprite) return;
      sprite.visible = !!m.show;
      if (m.show) sprite.position.set(0, HEIGHT + m.lift, 0);
    }
    return { get sprite() { return sprite; }, update: update };
  };
})(typeof window !== 'undefined' ? window : globalThis);
