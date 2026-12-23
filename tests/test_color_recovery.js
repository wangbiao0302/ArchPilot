'use strict';
const assert = require('node:assert/strict');
const C = require('../src/core.js');
const G = require('../src/geometry.js');
const L = require('../src/labels.js');

function image(width, height, colour = [255, 255, 255]) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = colour[0]; rgba[i + 1] = colour[1]; rgba[i + 2] = colour[2]; rgba[i + 3] = 255;
  }
  return rgba;
}
function rect(rgba, width, height, l, t, r, b, colour) {
  for (let y = Math.max(0, t); y < Math.min(height, b); y++) for (let x = Math.max(0, l); x < Math.min(width, r); x++) {
    const k = 4 * (y * width + x);
    rgba[k] = colour[0]; rgba[k + 1] = colour[1]; rgba[k + 2] = colour[2]; rgba[k + 3] = 255;
  }
}
function base(width, height) {
  return {width, height, scaleX: 10, scaleY: 10, calibration: [], rooms: [], walls: [], openings: [], outlines: [], grossArea: null};
}
function plan(withDashes) {
  const width = 400, height = 300, rgba = image(width, height);
  // The living room and bay have exactly the same fill: colour segmentation
  // alone cannot separate them.
  rect(rgba, width, height, 60, 60, 340, 240, [250, 240, 160]);
  rect(rgba, width, height, 40, 40, 360, 60, [45, 45, 45]);
  rect(rgba, width, height, 40, 240, 360, 260, [45, 45, 45]);
  rect(rgba, width, height, 40, 60, 60, 240, [45, 45, 45]);
  rect(rgba, width, height, 340, 60, 360, 240, [45, 45, 45]);
  if (withDashes) for (let y = 64; y < 236; y += 24) rect(rgba, width, height, 97, y, 103, Math.min(y + 12, 240), [238, 100, 105]);
  return {rgba, width, height};
}

{
  const {rgba, width, height} = plan(true);
  const model = G.run(rgba, base(width, height));
  assert.ok(model.geometryQuality.dashed >= 1, 'coloured dashes should remain as weak geometric evidence');
  assert.equal(model.rooms.length, 2, 'a dashed bay must split from an identically filled living room');
  L.suggestDashedBays(model);
  const bay = model.rooms.find(r => r.kind === '飘窗');
  assert.ok(bay, 'the narrow dashed strip should be offered as a bay-window review candidate');
  assert.match(bay.name, /待复核/);
  assert.equal(bay.geometryEvidence, 'closed', 'semantic suggestion must not change geometric evidence');
}

{
  const {rgba, width, height} = plan(false);
  const model = G.run(rgba, base(width, height));
  assert.equal(model.geometryQuality.dashed, 0, 'continuous coloured fills are not dashed boundaries');
  assert.equal(model.rooms.length, 1, 'without a boundary the same-colour bay must not be invented');
  L.suggestDashedBays(model);
  assert.ok(!model.rooms.some(r => r.kind === '飘窗'));
}

{
  const width = 400, height = 300, rgba = image(width, height);
  rect(rgba, width, height, 60, 60, 340, 240, [250, 240, 160]);
  rect(rgba, width, height, 40, 40, 360, 60, [45, 45, 45]);
  rect(rgba, width, height, 40, 240, 360, 260, [45, 45, 45]);
  rect(rgba, width, height, 40, 60, 60, 240, [45, 45, 45]);
  rect(rgba, width, height, 340, 60, 360, 240, [45, 45, 45]);
  // A label-colour stripe broken by a few dark pixels is not a dashed wall.
  // Its 87.5% coverage must not become a free-standing island inside the room.
  for (const x of [130, 164, 198]) rect(rgba, width, height, x, 130, x + 28, 138, [110, 160, 235]);
  assert.equal(G.colorDashes(rgba, width, height, [0, 0, width - 1, height - 1]).length, 0,
    'nearly continuous label colour must not be classified as dashed geometry');
  const model = G.run(rgba, base(width, height));
  assert.equal(model.rooms.length, 1, 'a false internal dash must not suppress the enclosing kitchen-sized room');
}

{
  const width = 400, height = 360, gray = new Uint8Array(width * height).fill(255);
  const setDark = value => {
    for (let y = 60; y <= 300; y++) for (let x = 50; x <= 70; x++) gray[y * width + x] = value;
  };
  const axes = [
    {h: false, at: 60, start: 200, end: 300, width: 20, source: 'solid'},
    {h: true, at: 60, start: 60, end: 340, width: 20, source: 'solid'},
    {h: true, at: 200, start: 60, end: 340, width: 20, source: 'solid'},
    {h: false, at: 340, start: 60, end: 200, width: 20, source: 'solid'}
  ];
  const pool = {span: 300, scale: null, color: true, minL: 30, thin: []};
  const px = {bg: 255, gray, at: (x, y) => gray[Math.round(y) * width + Math.round(x)] ?? 255};
  const continued = () => G.closures(axes, pool, 20, px).some(o => o.note === '连续深色墙线支持的墙段延续');
  setDark(45);
  assert.ok(continued(), 'a continuous dark wall trace may restore a raster-dropped wall band');
  setDark(255);
  assert.ok(!continued(), 'an empty gap must not be extended as a solid wall');
}

function recoveryFixture(withTop) {
  const width = 360, height = 360, rgba = image(width, height);
  rect(rgba, width, height, 40, 50, 60, 300, [45, 45, 45]);
  rect(rgba, width, height, 240, 50, 260, 300, [45, 45, 45]);
  rect(rgba, width, height, 40, 280, 260, 300, [45, 45, 45]);
  if (withTop) rect(rgba, width, height, 60, 60, 240, 62, [180, 180, 180]);
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = .30 * rgba[4*i] + .59 * rgba[4*i+1] + .11 * rgba[4*i+2];
  const model = {
    width, height, rooms: [], openings: [], pixelClosures: [],
    walls: [
      {id: 'L', points: [[40,50],[60,50],[60,300],[40,300]]},
      {id: 'R', points: [[240,50],[260,50],[260,300],[240,300]]},
      {id: 'B', points: [[40,280],[260,280],[260,300],[40,300]]}
    ],
    geometryQuality: {characteristicWidthPx: 20, roi: [0,0,width,height]}
  };
  return {rgba, gray, model, word: {l: 120, t: 150, r: 160, b: 170}};
}

{
  const {gray, model, word} = recoveryFixture(true);
  const room = L.rectangleRecovery(gray, model, word, [0,0,360,360], 20);
  assert.ok(room, 'three structural sides plus one continuous weak line should recover a candidate');
  assert.equal(C.valid(room.points), true);
  const xs = room.points.map(p => p[0]), ys = room.points.map(p => p[1]);
  assert.equal(Math.min(...xs), 60); assert.equal(Math.max(...xs), 240);
  assert.ok(Math.min(...ys) >= 60 && Math.min(...ys) <= 63);
  assert.equal(Math.max(...ys), 280);
}

for (const fixture of [recoveryFixture(false), recoveryFixture(true)]) {
  if (fixture.model.walls.length === 3 && !fixture.model.rooms.length && fixture.gray[60 * 360 + 100] === 255) {
    assert.equal(L.rectangleRecovery(fixture.gray, fixture.model, fixture.word, [0,0,360,360], 20), null,
      'a room name without the fourth boundary must remain unresolved');
  }
}
{
  const {gray, model, word} = recoveryFixture(true);
  model.walls.pop();
  assert.equal(L.rectangleRecovery(gray, model, word, [0,0,360,360], 20), null,
    'two missing structural sides are not enough evidence for a rectangle');
}

{
  const {rgba, gray, model, word} = recoveryFixture(true);
  const room = L.recoverWord(gray, rgba, model, {...word, name: '设备平台', kind: '设备'});
  assert.ok(room, 'the full label recovery path should support weak-line room candidates');
  assert.equal(room.name, '设备平台');
  assert.equal(room.geometryEvidence, 'hint');
  assert.equal(room.method, '房名与周边墙线恢复 · 边界及面积待复核');
}

console.log('Dashed bays, false label-stripe rejection, continuous wall restoration, three-sided label recovery and insufficient-evidence safeguards passed.');
