const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PAGE = 'file://' + path.join(__dirname, '..', 'slate-stopwatch.html');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'slate-e2e-'));

// 16bit PCM mono WAV
function writeWav(name, samples, sampleRate = 48000) {
  const file = path.join(TMP, name);
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
  return file;
}

async function launch(wav, { allowMic = true } = {}) {
  const args = ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`];
  args.push(allowMic ? '--use-fake-ui-for-media-stream' : '--deny-permission-prompts');
  return chromium.launch({ args });
}

async function open(browser, viewport = { width: 1280, height: 720 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e));
  await page.goto(PAGE);
  return page;
}

// 시계를 멈춘 채로 연다: page.clock.runFor(ms)로 정확히 ms만큼만 시간이 흐름
async function openPaused(browser, { reducedMotion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e));
  await page.clock.install({ time: new Date('2026-01-01T00:00:00') });
  await page.goto(PAGE);
  await page.clock.pauseAt(new Date('2026-01-01T00:00:10'));
  return page;
}

// 시작 → 정확히 ms 뒤 정지
async function stopAfter(page, ms) {
  await page.keyboard.press('Space');
  await waitPhase(page, 'running');
  await page.clock.runFor(ms);
  await page.keyboard.press('Space');
  await waitPhase(page, 'stopped');
}

const phase = page => page.getAttribute('body', 'data-phase');
const waitPhase = (page, p, timeout = 5000) => page.waitForSelector(`body[data-phase="${p}"]`, { timeout });
const rows = page => page.$$eval('#records [data-n]', els => els.map(e => Number(e.dataset.n)));

// 스페이스바로 한 판: 시작 → ms 대기 → 정지 → 리셋
async function playManual(page, ms) {
  await page.keyboard.press('Space');
  await waitPhase(page, 'running');
  await page.waitForTimeout(ms);
  await page.keyboard.press('Space');
  await waitPhase(page, 'stopped');
  await page.keyboard.press('Space');
  await waitPhase(page, 'idle');
}

module.exports = { writeWav, launch, open, openPaused, stopAfter, phase, waitPhase, rows, playManual };
