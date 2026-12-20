const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/detector.js');
const S = require('./signals.js');

const SR = 48000;

function run(signal, { chunk = 128, sensitivity = 0.5, setSens } = {}) {
  const det = D.createOnsetDetector({ sampleRate: SR, sensitivity });
  if (setSens !== undefined) det.setSensitivity(setSens);
  const found = [];
  for (let i = 0; i < signal.length; i += chunk) {
    found.push(...det.process(signal.subarray(i, i + chunk), i));
  }
  return found;
}

function clapOn(bgSigma, peak, at, seed = 1, len = 1.5 * SR) {
  const r = S.rng(seed);
  return S.mix(S.noise(len, bgSigma, r), S.clap(0.2 * SR, peak, r), at);
}

test('detects a clap at the right moment', () => {
  const f = run(clapOn(0.005, 0.8, 24000));
  assert.equal(f.length, 1);
  assert.ok(Math.abs(f[0] - 24000) <= 48, `onset ${f[0]}`);
});

test('chunk size does not change the result', () => {
  const sig = clapOn(0.005, 0.8, 24000);
  assert.deepEqual(run(sig, { chunk: 441 }), run(sig));
});

test('detects a clap over background chatter', () => {
  const f = run(clapOn(0.02, 0.8, 24000, 7));
  assert.equal(f.length, 1);
  assert.ok(Math.abs(f[0] - 24000) <= 48, `onset ${f[0]}`);
});

test('ignores a voice-like tone that fades in', () => {
  assert.deepEqual(run(S.toneFadeIn(1.3 * SR, SR, 150, 0.5, 0.3)), []);
});

test('ignores steady loud noise', () => {
  assert.deepEqual(run(S.noise(2 * SR, 0.05, S.rng(3))), []);
});

test('respects sensitivity', () => {
  const quiet = clapOn(0.0005, 0.03, 24000, 5);
  assert.deepEqual(run(quiet, { sensitivity: 0.5 }), []);
  assert.equal(run(quiet, { sensitivity: 1 }).length, 1);
  assert.equal(run(quiet, { sensitivity: 0.5, setSens: 1 }).length, 1);
});

test('reports only the first of two quick claps', () => {
  const r = S.rng(9);
  const base = S.noise(2 * SR, 0.005, r);
  const near = S.mix(S.mix(base, S.clap(0.2 * SR, 0.8, r), 24000), S.clap(0.2 * SR, 0.8, r), 24000 + 0.1 * SR);
  assert.equal(run(near).length, 1);
  const far = S.mix(S.mix(base, S.clap(0.2 * SR, 0.8, r), 24000), S.clap(0.2 * SR, 0.8, r), 24000 + 0.5 * SR);
  assert.equal(run(far).length, 2);
});

test('sensitivityToThresholdDb maps 0..1 to -6..-42 dBFS', () => {
  assert.equal(D.sensitivityToThresholdDb(0), -6);
  assert.equal(D.sensitivityToThresholdDb(0.5), -24);
  assert.equal(D.sensitivityToThresholdDb(1), -42);
});
