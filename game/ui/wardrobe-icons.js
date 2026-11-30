/* SA.wardrobeIcons: the drawn row labels of the wardrobe (AS-0599). Pure strings + one tiny DOM helper, so it loads in node:vm.
 *   SA.wardrobeIcons.IDS        every wardrobe row id that has an icon
 *   SA.wardrobeIcons.svg(rowId) the inline SVG markup (48x48 viewBox, flat colours, no text, no network), or '' for an unknown row
 *   SA.wardrobeIcons.element(doc, rowId) a div that shows it (an SVG data-URL background, so it works from file:// and needs no createElementNS)
 * Each icon is a picture of the row's topic: two kids (gender), a hand (skin), a head with hair (hair style), a T-shirt, trousers, a sneaker,
 * a sun hat with glasses (accessory). The three colour rows share one paint palette so they read as colour pickers.
 */
(function (root) {
  'use strict';
  var SA = root.SA;

  var INK = '#24543a';
  var PALETTE = '<path d="M24 5C11 5 4 15 6 26c2 12 14 16 20 14 6-2 2-8 6-10 6-2 12-4 10-11C40 10 33 5 24 5z" fill="#fff6e0" stroke="' + INK + '" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<circle cx="15" cy="17" r="4" fill="#e5483f"/><circle cx="25" cy="13" r="4" fill="#f2c230"/><circle cx="35" cy="18" r="4" fill="#3b7fd9"/>' +
    '<circle cx="13" cy="28" r="4" fill="#3fa56b"/><circle cx="34" cy="29" r="3.5" fill="#a65fc9"/>';
  var KID = function (x, skin, hair, extra) {   // a round head with a hair cap at x
    return '<circle cx="' + x + '" cy="22" r="9" fill="' + skin + '" stroke="' + INK + '" stroke-width="2"/>' +
      '<path d="M' + (x - 9.5) + ' 21Q' + (x - 9) + ' 9 ' + x + ' 9Q' + (x + 9) + ' 9 ' + (x + 9.5) + ' 21Q' + (x + 4) + ' 15 ' + (x - 9.5) + ' 21z" fill="' + hair + '"/>' + (extra || '') +
      '<path d="M' + (x - 11) + ' 44Q' + (x - 11) + ' 33 ' + x + ' 33Q' + (x + 11) + ' 33 ' + (x + 11) + ' 44z" fill="' + (hair === '#3b2a20' ? '#3b7fd9' : '#e86aa0') + '"/>';
  };
  var ART = {
    gender: KID(14, '#f1c9a0', '#3b2a20') + KID(34, '#f1c9a0', '#8a4b2a', '<circle cx="25" cy="14" r="3.2" fill="#8a4b2a"/>'),
    skin: '<path d="M14 42C9 36 8 30 10 25l2-1 3 4V9a2.4 2.4 0 0 1 5 0v13V6a2.4 2.4 0 0 1 5 0v16V8a2.4 2.4 0 0 1 5 0v15V13a2.4 2.4 0 0 1 5 0v17c0 7-4 12-9 12z" ' +
      'fill="#f1c9a0" stroke="' + INK + '" stroke-width="2.2" stroke-linejoin="round"/>',
    hairStyle: '<path d="M10 30C8 12 15 5 24 5s16 7 14 25c-2-9-6-13-14-13s-12 4-14 13z" fill="#5a3a22" stroke="#3b2a20" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M10 30c0 6 1 11 4 14l1-12zM38 30c0 6-1 11-4 14l-1-12z" fill="#5a3a22"/>' +
      '<path d="M14 24c0-5 4-8 10-8s10 3 10 8v6c0 7-4 11-10 11s-10-4-10-11z" fill="#f1c9a0" stroke="' + INK + '" stroke-width="1.6"/>' +
      '<path d="M14 24c4-1 8-5 10-8 3 4 6 7 10 8-1-7-5-10-10-10s-9 3-10 10z" fill="#5a3a22"/>',
    topStyle: '<path d="M16 7 5 16l6 8 5-4v21h16V20l5 4 6-8L32 7c-2 4-5 6-8 6s-6-2-8-6z" fill="#e5483f" stroke="' + INK + '" stroke-width="2.2" stroke-linejoin="round"/>',
    bottomStyle: '<path d="M13 5h22l3 38H27l-3-21-3 21H10z" fill="#3b7fd9" stroke="' + INK + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M13 11h22" stroke="' + INK + '" stroke-width="2"/>',
    shoes: '<path d="M5 14c0-2 1-3 3-3h8c1 7 5 10 10 12l11 4c6 2 7 5 7 9v2H5z" fill="#fff" stroke="' + INK + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M5 36h38v4c0 1-1 2-2 2H7c-1 0-2-1-2-2z" fill="#e5483f" stroke="' + INK + '" stroke-width="2"/>' +
      '<path d="M18 22l-3 4m9-2-3 4" stroke="' + INK + '" stroke-width="2" stroke-linecap="round"/>',
    accessory: '<path d="M14 19C14 7 19 4 24 4s10 3 10 15z" fill="#f2c230" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M14 15h20" stroke="#e5483f" stroke-width="3"/>' +
      '<ellipse cx="24" cy="20" rx="21" ry="4.2" fill="#f2c230" stroke="' + INK + '" stroke-width="2"/>' +
      '<circle cx="14" cy="35" r="7.5" fill="#d8f1fb" stroke="#222" stroke-width="2.6"/><circle cx="34" cy="35" r="7.5" fill="#d8f1fb" stroke="#222" stroke-width="2.6"/>' +
      '<path d="M21 34q3-3 6 0M6.5 33 3 30m38.5 3L45 30" stroke="#222" stroke-width="2.6" stroke-linecap="round" fill="none"/>'
  };
  ART.hairColor = ART.topColor = ART.bottomColor = PALETTE;
  var IDS = Object.keys(ART);

  function svg(rowId) {
    return ART[rowId] ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">' + ART[rowId] + '</svg>' : '';
  }

  function element(doc, rowId) {
    var e = doc.createElement('div'), s = svg(rowId);
    e.style.cssText = 'flex:0 0 auto;width:clamp(1.6rem,6vmin,2.8rem);height:clamp(1.6rem,6vmin,2.8rem);background:center/contain no-repeat;';
    if (s) e.style.backgroundImage = 'url("data:image/svg+xml,' + encodeURIComponent(s) + '")';
    if (e.setAttribute) { e.setAttribute('aria-hidden', 'true'); e.setAttribute('data-row-icon', rowId); }
    return e;
  }

  SA.wardrobeIcons = { IDS: IDS, svg: svg, element: element };
})(typeof window !== 'undefined' ? window : globalThis);
