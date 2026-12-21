const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core.js');

test('formatTime shows SS.cc under a minute and M:SS.cc above', () => {
  assert.equal(C.formatTime(0), '00.00');
  assert.equal(C.formatTime(987), '09.87');
  assert.equal(C.formatTime(1234), '12.34');
  assert.equal(C.formatTime(5999), '59.99');
  assert.equal(C.formatTime(6000), '1:00.00');
  assert.equal(C.formatTime(6234), '1:02.34');
  assert.equal(C.formatTime(360000), '60:00.00');
});

test('toCs truncates to hundredths without float drift', () => {
  assert.equal(C.toCs(10.23), 1023);
  assert.equal(C.toCs(0.29), 29);
  assert.equal(C.toCs(9.999), 999);
  assert.equal(C.toCs(1.005), 100);
});

test('diffText signs the difference', () => {
  assert.equal(C.diffText(23), '+0.23');
  assert.equal(C.diffText(-15), '\u22120.15');
  assert.equal(C.diffText(0), '\u00b10.00');
  assert.equal(C.diffText(123), '+1.23');
  assert.equal(C.diffText(-6234), '\u221262.34');
});

test('randomTargetCs picks 1..30 s in the chosen mode', () => {
  assert.equal(C.randomTargetCs('int', () => 0), 100);
  assert.equal(C.randomTargetCs('dec', () => 0), 100);
  assert.equal(C.randomTargetCs('int', () => 0.999999), 3000);
  assert.equal(C.randomTargetCs('dec', () => 0.999999), 3000);
  assert.equal(C.randomTargetCs('int', () => 0.5), 1600);
  assert.equal(C.randomTargetCs('dec', () => 0.5), 1550);
  for (let i = 0; i < 1000; i++) {
    const a = C.randomTargetCs('int');
    assert.ok(a % 100 === 0 && a >= 100 && a <= 3000, `int ${a}`);
    const b = C.randomTargetCs('dec');
    assert.ok(Number.isInteger(b) && b >= 100 && b <= 3000, `dec ${b}`);
  }
});

test('addRecord puts the newest first and numbers it', () => {
  const s0 = C.defaultState();
  const s1 = C.addRecord(s0, { cs: 900, targetCs: 1000, method: 'manual', at: 1 });
  const s2 = C.addRecord(s1, { cs: 1010, targetCs: 1000, method: 'auto', at: 2 });
  assert.equal(s2.records[0].n, 2);
  assert.equal(s2.records[1].n, 1);
  assert.equal(s2.nextN, 3);
  assert.equal(s0.records.length, 0);
  assert.equal(s0.nextN, 1);
  assert.equal(s1.records.length, 1);
});

test('removeRecord drops one record and keeps numbering', () => {
  let s = C.defaultState();
  for (const cs of [100, 200, 300]) s = C.addRecord(s, { cs, targetCs: null, method: 'manual', at: 0 });
  const r = C.removeRecord(s, 1);
  assert.deepEqual(r.records.map(x => x.n), [3, 2]);
  assert.equal(r.nextN, 4);
});

test('clearRecords empties the list and restarts numbering', () => {
  let s = C.addRecord(C.defaultState(), { cs: 100, targetCs: null, method: 'manual', at: 0 });
  s = C.clearRecords(s);
  assert.deepEqual(s.records, []);
  assert.equal(s.nextN, 1);
});

test('bestRecord finds the closest to target, earlier wins ties', () => {
  const recs = [
    { n: 1, cs: 971, targetCs: 1000 },
    { n: 2, cs: 1040, targetCs: 1000 },
    { n: 3, cs: 1002, targetCs: 1000 },
    { n: 4, cs: 500, targetCs: null },
  ];
  assert.equal(C.bestRecord(recs).n, 3);
  const tie = [{ n: 5, cs: 1002, targetCs: 1000 }, { n: 2, cs: 998, targetCs: 1000 }];
  assert.equal(C.bestRecord(tie).n, 2);
  assert.equal(C.bestRecord([{ n: 1, cs: 5, targetCs: null }]), null);
  assert.equal(C.bestRecord([]), null);
});

test('sortRecords: recent is newest first', () => {
  const recs = [{ n: 1, cs: 900, targetCs: 1000 }, { n: 3, cs: 990, targetCs: 1000 }, { n: 2, cs: 1000, targetCs: 1000 }];
  assert.deepEqual(C.sortRecords(recs, 'recent').map(r => r.n), [3, 2, 1]);
});

test('sortRecords: accuracy is closest first, earlier wins ties, no-target last', () => {
  const recs = [
    { n: 6, cs: 500, targetCs: null },
    { n: 5, cs: 1002, targetCs: 1000 },
    { n: 4, cs: 300, targetCs: null },
    { n: 3, cs: 1040, targetCs: 1000 },
    { n: 2, cs: 998, targetCs: 1000 },
    { n: 1, cs: 1000, targetCs: 1000 },
  ];
  const before = recs.map(r => r.n);
  assert.deepEqual(C.sortRecords(recs, 'accuracy').map(r => r.n), [1, 2, 5, 3, 6, 4]);
  assert.deepEqual(recs.map(r => r.n), before);
});

function memStorage(init) {
  const m = new Map(init ? Object.entries(init) : []);
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('loadState falls back to defaults on empty, broken or throwing storage', () => {
  assert.deepEqual(C.loadState(memStorage()), C.defaultState());
  assert.deepEqual(C.loadState(memStorage({ 'slate-stopwatch:v1': '{not json' })), C.defaultState());
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(C.loadState(throwing), C.defaultState());
  assert.doesNotThrow(() => C.saveState(throwing, C.defaultState()));
  assert.deepEqual(C.loadState(null), C.defaultState());
});

test('loadState fills missing settings with defaults', () => {
  const st = memStorage({ 'slate-stopwatch:v1': JSON.stringify({ settings: { targetOn: false } }) });
  const s = C.loadState(st);
  assert.equal(s.settings.targetOn, false);
  assert.equal(s.settings.targetCs, 1000);
  assert.equal(s.settings.randomMode, 'int');
  assert.equal(s.settings.sensitivity, 0.5);
  assert.equal(s.settings.sortMode, 'recent');
  assert.deepEqual(s.records, []);
  assert.equal(s.nextN, 1);
});

test('saveState then loadState round-trips', () => {
  const st = memStorage();
  let s = C.addRecord(C.defaultState(), { cs: 1023, targetCs: 1000, method: 'auto', at: 5 });
  s = { ...s, settings: { ...s.settings, randomMode: 'dec', sensitivity: 0.8 } };
  C.saveState(st, s);
  assert.deepEqual(C.loadState(st), s);
});
