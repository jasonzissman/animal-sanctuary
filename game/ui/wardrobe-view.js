/* SA.wardrobeView.create(doc, o) -> { element, isOpen() }: the full-screen, icon-only wardrobe (DOM; state is SA.wardrobe; AS-0431).
 *   o.THREE            three.js (for the live turntable; without it the preview is skipped and the buttons still work)
 *   o.onToggle(isOpen) optional, e.g. main.js pauses picking while it is open
 *   o.onSave(avatar)   optional, called after ✓ with the saved avatar (main.js repaints the in-game kid)
 * No reading: the left side is the avatar on a slowly turning disc (render/wardrobe-preview.js); the right side is one row per choice, each a
 * drawn row icon (SA.wardrobeIcons: hair, T-shirt, trousers, sneaker, hat + glasses, a paint palette for colours) then big round buttons (a coloured swatch, 👦 / 👧 for gender, or for a hair/top/bottom style, shoes or accessory a small rendered picture of that
 * option on the avatar in the current colours: SA.avatarThumbs + render/avatar-thumbs.js, cached by key, AS-0598; the emoji icon only shows when there is no WebGL; AS-0432). Tapping a button changes the preview at once and says its Spanish
 * word or phrase (SA.audio.say per vocab key; colours as "camisa roja"). A big ✓ saves and returns to the game; a smaller ✕ or Escape leaves
 * without saving. The aria-label of every button carries the Spanish phrase. Rows wrap and the panel scrolls on short screens, so nothing overflows.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var GENDER_ICON = { boy: '👦', girl: '👧' };
  var BTN = 'clamp(40px,min(11vmin,8.2vh),76px)';   // vh too: ten rows must fit a short (about 768x500) touch screen without scrolling

  function hexCss(n) { return '#' + ('000000' + (n >>> 0).toString(16)).slice(-6); }

  function create(doc, o) {
    var none = { element: null, isOpen: function () { return false; } };
    if (!doc || typeof doc.createElement !== 'function' || !doc.body || !SA.wardrobe || !SA.avatar) return none;
    o = o || {};
    function el(tag, css, text) {
      var e = doc.createElement(tag);
      if (css) e.style.cssText = css;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    var shade = el('div', 'position:fixed;inset:0;z-index:12;display:none;box-sizing:border-box;align-items:center;justify-content:center;' +
      'background:linear-gradient(#bfe6f2,#fff8d6);font:700 clamp(1.4rem,5vmin,2.4rem) system-ui,sans-serif;color:#24543a;');
    shade.setAttribute('role', 'dialog');
    var panel = el('div', 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:2vmin;box-sizing:border-box;width:100%;height:100%;' +
      'max-height:100%;overflow-y:auto;padding:3vmin 3vmin 14vmin;');
    var stage = el('div', 'flex:1 1 38%;min-width:min(260px,70vw);height:min(70vh,520px);display:flex;align-items:center;justify-content:center;');
    var canvas = el('canvas', 'width:100%;height:100%;display:block;touch-action:none;');
    stage.appendChild(canvas);
    var list = el('div', 'flex:1 1 52%;min-width:min(300px,90vw);max-width:100%;display:flex;flex-direction:column;gap:min(1.6vmin,1.2vh);');
    panel.appendChild(stage); panel.appendChild(list);
    var ok = el('button', 'position:absolute;right:3vmin;bottom:3vmin;width:clamp(72px,16vmin,112px);height:clamp(72px,16vmin,112px);border-radius:50%;' +
      'border:.08em solid #1c6b3b;background:#3fa56b;color:#fff;font:700 clamp(2.2rem,8vmin,3.6rem) system-ui,sans-serif;line-height:1;padding:0;cursor:pointer;' +
      'touch-action:manipulation;box-shadow:0 .1em .3em rgba(0,0,0,.3);', '✓');
    ok.type = 'button'; ok.setAttribute('aria-label', 'Guardar');
    var no = el('button', 'position:absolute;left:3vmin;bottom:3vmin;width:clamp(56px,12vmin,84px);height:clamp(56px,12vmin,84px);border-radius:50%;' +
      'border:.08em solid #24543a;background:#fff;color:#24543a;font:700 clamp(1.6rem,6vmin,2.6rem) system-ui,sans-serif;line-height:1;padding:0;cursor:pointer;' +
      'touch-action:manipulation;', '✕');
    no.type = 'button'; no.setAttribute('aria-label', 'Cerrar');
    shade.appendChild(panel); shade.appendChild(ok); shade.appendChild(no);
    doc.body.appendChild(shade);

    var preview = null, buttons = {}, previewTried = false, thumbs = null, thumbsTried = false;
    function thumb(rowId, op) {   // the cached picture of this option in the draft's colours, or null (no THREE/WebGL: the emoji stays)
      if (!thumbs) return null;
      try { return thumbs.get(SA.avatarThumbs.spec(rowId, op.id, SA.wardrobe.draft())); } catch (e) { return null; }
    }
    function say(keys) {
      if (!keys || !keys.length || !SA.audio || !SA.audio.say) return;
      try {
        if (keys.length === 1) { SA.audio.say(keys[0]); return; }
        SA.audio.say(keys[0], function () { SA.audio.say(keys[1]); });
      } catch (e) { /* the voice is optional */ }
    }
    function paint() {   // the ring on the picked button of each row
      SA.wardrobe.rows().forEach(function (r) {
        r.options.forEach(function (op) {
          var b = buttons[op.id];
          if (!b) return;
          b.style.outline = op.picked ? '.14em solid #1c6b3b' : '.06em solid rgba(36,84,58,.35)';
          b.style.transform = op.picked ? 'scale(1.1)' : 'none';
          b.setAttribute('aria-pressed', op.picked ? 'true' : 'false');
          b.setAttribute('aria-label', op.es);   // a colour's phrase follows its garment's style (camisa azul, then sudadera azul)
          var url = SA.avatarThumbs && SA.avatarThumbs.ROWS.indexOf(r.id) >= 0 ? thumb(r.id, op) : null;
          if (url && b._thumb !== url) {   // only a changed picture touches the button: rows whose colours did not change keep theirs
            b._thumb = url; b.textContent = '';
            b.style.backgroundColor = '#eef7f1'; b.style.backgroundImage = 'url(' + url + ')'; b.style.backgroundSize = 'cover'; b.style.backgroundPosition = 'center';
          }
        });
      });
      if (preview) preview.setLook(SA.wardrobe.draft());
    }
    function build() {
      list.textContent = ''; buttons = {};
      SA.wardrobe.rows().forEach(function (r) {
        var row = el('div', 'display:flex;align-items:center;gap:1.4vmin;min-width:0;');
        row.appendChild(SA.wardrobeIcons ? SA.wardrobeIcons.element(doc, r.id) : el('div', 'flex:0 0 auto;width:clamp(1.6rem,6vmin,2.8rem);'));   // a drawn picture of the row's topic (wardrobe-icons.js, AS-0599)
        var wrap = el('div', 'display:flex;flex-wrap:wrap;gap:min(1.2vmin,1vh);min-width:0;');
        r.options.forEach(function (op) {
          var b = el('button', 'box-sizing:border-box;width:' + BTN + ';height:' + BTN + ';border-radius:50%;border:.1em solid #fff;padding:0;cursor:pointer;' +
            'touch-action:manipulation;overflow:hidden;line-height:1;font-size:clamp(1.4rem,5.4vmin,2.4rem);background:' + (op.hex !== undefined ? hexCss(op.hex) : '#fff') + ';');
          if (r.id === 'gender') b.textContent = GENDER_ICON[op.id] || '';
          else if (op.icon) b.textContent = op.icon;   // styles, shoes and accessories: an emoji until (or unless) their picture is drawn (paint)
          b.type = 'button';
          b.setAttribute('aria-label', op.es);
          b.addEventListener('click', function () {
            var ph = SA.wardrobe.choose(r.id, op.id);
            if (!ph) return;
            if (SA.audio && SA.audio.sfx) { try { SA.audio.sfx('pop'); } catch (e) { /* silent */ } }
            say(ph.keys); paint();
          });
          buttons[op.id] = b; wrap.appendChild(b);
        });
        row.appendChild(wrap); list.appendChild(row);
      });
    }

    var opened = false;
    function layout() {   // wide screens: the list's rows are short and end well left of ✓, so no big bottom gap; tall/narrow ones keep it so ✓ never covers a button
      var w = root.innerWidth, h = root.innerHeight, wide = w >= 640 && w > h;
      panel.style.paddingBottom = wide ? '3vmin' : '14vmin';
      stage.style.height = wide ? 'min(64vh,520px)' : 'min(70vh,520px)';
    }
    function show(on) {
      if (on === opened) return;
      opened = on;
      shade.style.display = on ? 'flex' : 'none';
      if (on) {
        build(); layout();
        if (!previewTried && o.THREE && SA.render && SA.render.createWardrobePreview) {
          previewTried = true;
          try { preview = SA.render.createWardrobePreview(o.THREE, canvas); } catch (e) { preview = null; }
        }
        if (preview) preview.start();
        if (!thumbsTried && o.THREE && SA.render && SA.render.createAvatarThumbs) {
          thumbsTried = true;
          try { thumbs = SA.render.createAvatarThumbs(o.THREE, doc); } catch (e) { thumbs = null; }
        }
        paint();
        if (SA.audio && SA.audio.sfx) { try { SA.audio.sfx('pop'); } catch (e) { /* silent */ } }
      } else if (preview) preview.stop();
      if (o.onToggle) o.onToggle(on);
    }
    SA.wardrobe.onOpen(function () { show(true); });
    SA.wardrobe.onClose(function () { show(false); });
    SA.wardrobe.onSave(function (avatar) { if (o.onSave) o.onSave(avatar); });
    if (typeof root.addEventListener === 'function') root.addEventListener('resize', function () { if (opened) layout(); });
    ok.addEventListener('click', function () { SA.wardrobe.save(); });
    no.addEventListener('click', function () { SA.wardrobe.cancel(); });
    ['pointerdown', 'mousedown', 'touchstart'].forEach(function (ev) { shade.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    if (typeof doc.addEventListener === 'function') {
      doc.addEventListener('keydown', function (e) { if (opened && e.key === 'Escape') SA.wardrobe.cancel(); });
    }
    return { element: shade, isOpen: function () { return opened; } };
  }

  SA.wardrobeView = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
