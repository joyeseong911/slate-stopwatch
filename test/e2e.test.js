const { describe, test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./e2e-helpers.js');

describe('manual play (quiet microphone)', () => {
  let browser, page;
  before(async () => { browser = await H.launch(H.writeWav('silence.wav', new Float32Array(48000 * 30))); });
  after(async () => { await browser.close(); });
  afterEach(async () => {
    assert.deepEqual(page.errors.map(String), []);
    await page.context().close();
  });

  test('space cycles start → stop → reset', async () => {
    page = await H.open(browser);
    assert.equal(await H.phase(page), 'idle');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
    await page.waitForTimeout(600);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'stopped');
    assert.deepEqual(await H.rows(page), [1]);
    assert.match(await page.textContent('#records [data-n="1"]'), /수동/);
    assert.match(await page.textContent('#time'), /^0[0-9]\.\d\d$/);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'idle');
    assert.equal(await page.textContent('#time'), '00.00');
    assert.deepEqual(await H.rows(page), [1]);
  });

  test('shows difference from target', async () => {
    page = await H.open(browser);
    await page.fill('#target', '10');
    await page.keyboard.press('Escape');
    await page.click('body');
    await H.playManual(page, 300);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'stopped');
    assert.equal(await page.isVisible('#diff'), true);
    assert.match(await page.textContent('#diff'), /^\u2212/);
    assert.match(await page.textContent('#records [data-n="2"] .tg'), /10\.00/);
  });

  test('target off hides difference', async () => {
    page = await H.open(browser);
    await page.uncheck('#target-on');
    await page.click('body');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'stopped');
    assert.equal(await page.isVisible('#diff'), false);
    assert.equal((await page.textContent('#records [data-n="1"] .tg')).trim(), '');
  });

  test('random target respects mode', async () => {
    page = await H.open(browser);
    for (let i = 0; i < 20; i++) {
      await page.click('#random');
      const v = await page.inputValue('#target');
      assert.match(v, /^\d{1,2}$/);
      assert.ok(Number(v) >= 1 && Number(v) <= 30, v);
    }
    await page.check('input[name=mode][value=dec]');
    for (let i = 0; i < 20; i++) {
      await page.click('#random');
      const v = await page.inputValue('#target');
      assert.match(v, /^\d{1,2}\.\d\d$/);
      assert.ok(Number(v) >= 1 && Number(v) <= 30, v);
    }
  });

  test('delete one and clear all', async () => {
    page = await H.open(browser);
    for (let i = 0; i < 3; i++) await H.playManual(page, 50);
    assert.deepEqual(await H.rows(page), [3, 2, 1]);
    await page.click('#records [data-n="2"] .del');
    assert.deepEqual(await H.rows(page), [3, 1]);
    await page.click('#clear');
    assert.deepEqual(await H.rows(page), [3, 1]);
    assert.match(await page.textContent('#clear'), /한 번 더 눌러 전체 삭제/);
    await page.click('#clear');
    assert.deepEqual(await H.rows(page), []);
    assert.equal(await page.isVisible('#best'), false);
  });

  test('best record', async () => {
    page = await H.open(browser);
    await page.fill('#target', '0.5');
    await page.click('body');
    for (const ms of [150, 500, 950]) await H.playManual(page, ms);
    assert.match(await page.textContent('#best'), /최고 기록 2번 · /);
  });

  test('records and settings survive reload', async () => {
    page = await H.open(browser);
    await H.playManual(page, 50);
    await H.playManual(page, 50);
    await page.uncheck('#target-on');
    await page.check('input[name=mode][value=dec]');
    await page.reload();
    assert.deepEqual(await H.rows(page), [2, 1]);
    assert.equal(await page.isChecked('#target-on'), false);
    assert.equal(await page.isChecked('input[name=mode][value=dec]'), true);
  });

  test('ui copy is short and has no polite endings', async () => {
    page = await H.open(browser);
    const polite = /(요|니다|세요)[.!?]?(\s|$)/m;
    assert.doesNotMatch(await page.innerText('body'), polite);
    assert.equal(await page.textContent('#mic'), '마이크 대기');
    assert.equal(await page.textContent('#empty'), '기록 없음');
    await H.playManual(page, 50);
    assert.equal(await page.textContent('#records [data-n="1"] .del'), '삭제');
    await page.click('#clear');
    assert.doesNotMatch(await page.innerText('body'), polite);
  });

  test('exact hit celebrates', async () => {
    page = await H.openPaused(browser);
    await page.fill('#target', '1');
    await page.click('h1');
    await H.stopAfter(page, 1000);
    assert.equal(await page.textContent('#diff'), '\u00b10.00');
    assert.equal(await page.isVisible('#perfect'), true);
    assert.equal(await page.textContent('#perfect'), '완벽');
    assert.equal(await page.locator('#confetti').count(), 1);
    await page.clock.runFor(4000);
    assert.equal(await page.locator('#confetti').count(), 0);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'idle');
    assert.equal(await page.isVisible('#perfect'), false);
  });

  test('off by 0.01 does not celebrate', async () => {
    page = await H.openPaused(browser);
    await page.fill('#target', '1');
    await page.click('h1');
    await H.stopAfter(page, 1010);
    assert.equal(await page.textContent('#diff'), '+0.01');
    assert.equal(await page.isVisible('#perfect'), false);
    assert.equal(await page.locator('#confetti').count(), 0);
  });

  test('reduced motion: badge without confetti', async () => {
    page = await H.openPaused(browser, { reducedMotion: 'reduce' });
    await page.fill('#target', '1');
    await page.click('h1');
    await H.stopAfter(page, 1000);
    assert.equal(await page.isVisible('#perfect'), true);
    assert.equal(await page.locator('#confetti').count(), 0);
  });

  test('records sort by newest or accuracy, choice remembered', async () => {
    page = await H.openPaused(browser);
    await page.fill('#target', '0.5');
    await page.click('h1');
    for (const ms of [300, 500, 1100]) {           // 차이 -0.20, ±0.00, +0.60
      await H.stopAfter(page, ms);
      await page.keyboard.press('Space');
      await H.waitPhase(page, 'idle');
    }
    assert.equal(await page.isChecked('input[name=sort][value=recent]'), true);
    assert.deepEqual(await H.rows(page), [3, 2, 1]);
    await page.check('input[name=sort][value=accuracy]');
    assert.deepEqual(await H.rows(page), [2, 1, 3]);
    await page.click('#records [data-n="1"] .del');
    assert.deepEqual(await H.rows(page), [2, 3]);
    await page.reload();
    assert.equal(await page.isChecked('input[name=sort][value=accuracy]'), true);
    assert.deepEqual(await H.rows(page), [2, 3]);
    await page.check('input[name=sort][value=recent]');
    assert.deepEqual(await H.rows(page), [3, 2]);
  });

  test('12.24 button sets the target in one tap', async () => {
    page = await H.open(browser);
    await page.click('#preset');
    assert.equal(await page.inputValue('#target'), '12.24');
    assert.equal(await page.textContent('#target-show'), '목표 12.24초');
    await page.reload();
    assert.equal(await page.inputValue('#target'), '12.24');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
    assert.equal(await page.isDisabled('#preset'), true);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'stopped');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'idle');
    await page.uncheck('#target-on');
    assert.equal(await page.isDisabled('#preset'), true);
  });

  test('space in target input does not start', async () => {
    page = await H.open(browser);
    await page.focus('#target');
    await page.keyboard.press('Space');
    await page.waitForTimeout(200);
    assert.equal(await H.phase(page), 'idle');
  });

  test('space after clicking a switch, mode or slider starts the game', async () => {
    page = await H.open(browser);
    await page.click('#target-on');                 // 목표 끔
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
    assert.equal(await page.isChecked('#target-on'), false);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'stopped');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'idle');
    await page.check('input[name=mode][value=dec]');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
    assert.equal(await page.isChecked('input[name=mode][value=dec]'), true);
    await page.click('#stop');
    await page.click('#reset');
    await page.click('#sens');
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
  });

  test('focused button + space moves one step only', async () => {
    page = await H.open(browser);
    await page.click('#start');
    await H.waitPhase(page, 'running');
    await page.click('#reset');
    await H.waitPhase(page, 'idle');
    await page.keyboard.press('Space');            // #reset에 포커스가 남아 있어도 한 단계만
    await page.waitForTimeout(200);
    assert.equal(await H.phase(page), 'running');
    await page.keyboard.down('Space');             // running → stopped
    await page.keyboard.down('Space');             // 키 반복: 무시
    await page.keyboard.up('Space');
    await page.waitForTimeout(200);
    assert.equal(await H.phase(page), 'stopped');
  });
});

describe('microphone', () => {
  const S = require('./signals.js');
  let browser, page;
  before(async () => {
    const SR = 48000, r = S.rng(11);
    let sig = S.noise(8 * SR, 0.003, r);
    for (const sec of [1.5, 3.5, 5.5]) sig = S.mix(sig, S.clap(0.2 * SR, 0.9, r), Math.round(sec * SR));
    browser = await H.launch(H.writeWav('claps.wav', sig));
  });
  after(async () => { await browser.close(); });
  afterEach(async () => {
    assert.deepEqual(page.errors.map(String), []);
    await page.context().close();
  });

  test('stops by itself on a slate clap', async () => {
    page = await H.open(browser);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'stopped', 8000);
    assert.deepEqual(await H.rows(page), [1]);
    const row = await page.textContent('#records [data-n="1"]');
    assert.doesNotMatch(row, /수동/);
    const sec = Number((await page.textContent('#time')).replace(/^.*:/, ''));
    assert.ok(sec >= 0.5, `recorded ${sec}`);
  });

  test('meter moves with sound', async () => {
    page = await H.open(browser);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.getElementById('mic').textContent.includes('감지 중'), null, { timeout: 5000 });
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.getElementById('meter-bar')).width) > 0, null, { timeout: 5000 });
  });
});

describe('microphone denied', () => {
  let browser, page;
  before(async () => { browser = await H.launch(H.writeWav('silence2.wav', new Float32Array(48000)), { allowMic: false }); });
  after(async () => { await browser.close(); });
  afterEach(async () => {
    assert.deepEqual(page.errors.map(String), []);
    await page.context().close();
  });

  test('mic denied keeps manual play', async () => {
    page = await H.open(browser);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'running');
    assert.match(await page.textContent('#mic'), /마이크 없음 · 수동 정지/);
    await page.keyboard.press('Space');
    await H.waitPhase(page, 'stopped');
    assert.match(await page.textContent('#records [data-n="1"]'), /수동/);
  });
});
