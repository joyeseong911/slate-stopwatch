// 화면과 진행. 순수 로직은 SlateCore, 소리 감지는 SlateDetector(워크릿 안).
{
  const C = globalThis.SlateCore;
  const $ = id => document.getElementById(id);
  const body = document.body;

  let store = null;
  try { store = window.localStorage; } catch { /* 저장 불가 환경 */ }
  let state = C.loadState(store);

  const D = globalThis.SlateDetector;
  let phase = 'idle';
  let startPerf = 0, startCtx = 0, raf = 0, resultCs = 0, runTargetCs = null;
  let clearTimer = 0, starting = false;
  let ctx = null, node = null, micPromise = null, latency = 0;
  const IGNORE_SEC = 0.5;
  const PRESET_CS = 1224; // 12.24초 바로 고르기

  const save = () => C.saveState(store, state);
  const setSettings = patch => { state = { ...state, settings: { ...state.settings, ...patch } }; save(); };
  const targetText = (cs, mode) => (mode === 'dec' || cs % 100 ? (cs / 100).toFixed(2) : String(cs / 100));

  // ---------- 진행 ----------
  function setPhase(p) {
    phase = p;
    body.dataset.phase = p;
    render();
  }

  async function start() {
    if (phase !== 'idle' || starting) return;
    starting = true;
    await ensureMic();
    starting = false;
    if (phase !== 'idle') return;
    runTargetCs = state.settings.targetOn ? state.settings.targetCs : null;
    startPerf = performance.now();
    startCtx = ctx ? ctx.currentTime : 0;
    setPhase('running');
    tick();
  }

  // ---------- 마이크 ----------
  function setMic(m, text) {
    body.dataset.mic = m;
    $('mic').textContent = text;
  }

  // 처음 시작할 때 한 번 마이크를 연다. 실패해도 게임은 수동 정지로 계속.
  function ensureMic() {
    if (!micPromise) micPromise = openMic().then(() => true, err => {
      console.warn('마이크 사용 불가:', err);
      setMic('fail', '마이크 없음 · 수동 정지');
      return false;
    });
    return micPromise;
  }

  async function openMic() {
    // 자동 보정(에코 제거·잡음 제거·자동 음량)은 "딱" 소리를 뭉개서 끈다
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    ctx = new AudioContext({ latencyHint: 'interactive' });
    // file://에서는 Blob URL 워크릿이 막혀서(출처 없음) data: URL로 넣는다
    await ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(WORKLET_SRC));
    node = new AudioWorkletNode(ctx, 'slate-detector', {
      numberOfInputs: 1, numberOfOutputs: 0,
      processorOptions: { sensitivity: state.settings.sensitivity },
    });
    node.port.onmessage = onAudio;
    ctx.createMediaStreamSource(stream).connect(node);
    const lat = stream.getAudioTracks()[0]?.getSettings().latency;
    latency = Number.isFinite(lat) && lat >= 0 && lat <= 0.2 ? lat : 0;
    await ctx.resume();
    setMic('on', '감지 중');
  }

  function onAudio(e) {
    const m = e.data;
    if (m.type === 'level') {
      $('meter-bar').style.width = meterPct(m.peakDb) + '%';
    } else if (m.type === 'onset' && phase === 'running') {
      // 소리가 난 순간(오디오 시계) 기준. 입력 지연만큼 빼 준다.
      const elapsed = m.frame / ctx.sampleRate - startCtx - latency;
      if (elapsed < IGNORE_SEC) return;
      finish(C.toCs(elapsed), 'auto');
      const st = $('stage');
      st.classList.remove('flash');
      void st.offsetWidth;
      st.classList.add('flash');
    }
  }

  const meterPct = db => Math.max(0, Math.min(100, (db + 60) / 60 * 100));
  function drawThreshold() {
    $('meter-thr').style.left = meterPct(D.sensitivityToThresholdDb(state.settings.sensitivity)) + '%';
  }

  function tick() {
    $('time').textContent = C.formatTime(C.toCs((performance.now() - startPerf) / 1000));
    raf = requestAnimationFrame(tick);
  }

  function finish(cs, method) {
    if (phase !== 'running') return;
    cancelAnimationFrame(raf);
    resultCs = cs;
    state = C.addRecord(state, { cs, targetCs: runTargetCs, method, at: Date.now() });
    save();
    setPhase('stopped');
    if (isPerfect()) celebrate();
  }

  // ---------- 오차 0.00초 축하 ----------
  const isPerfect = () => phase === 'stopped' && runTargetCs != null && resultCs === runTargetCs;
  let confettiRaf = 0;

  function celebrate() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stopConfetti();
    const cv = document.createElement('canvas');
    cv.id = 'confetti';
    const dpr = devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    body.append(cv);
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    const r = $('time').getBoundingClientRect();
    const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
    const colors = ['#ffd23f', '#ff4a3a', '#f4f3ee', '#4fc1c6'];
    const parts = Array.from({ length: 180 }, (_, i) => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15, v = 9 + Math.random() * 12;
      return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + Math.random() * 6, h: 10 + Math.random() * 8,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.35, c: colors[i % colors.length] };
    });
    const DUR = 3200;
    let t0 = null, last = null;
    const frame = ts => {
      if (t0 === null) t0 = last = ts;
      const t = ts - t0, k = Math.min(ts - last, 50) / 16.7;
      last = ts;
      if (t > DUR) return stopConfetti();
      g.clearRect(0, 0, W, H);
      g.globalAlpha = t > DUR - 800 ? (DUR - t) / 800 : 1;
      for (const p of parts) {
        p.vy += 0.35 * k; p.vx *= 0.985 ** k; p.vy *= 0.985 ** k;
        p.x += p.vx * k; p.y += p.vy * k; p.rot += p.vr * k;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.c;
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2)) + 1);
        g.restore();
      }
      confettiRaf = requestAnimationFrame(frame);
    };
    confettiRaf = requestAnimationFrame(frame);
  }

  function stopConfetti() {
    cancelAnimationFrame(confettiRaf);
    $('confetti')?.remove();
  }

  const stopManual = () => finish(C.toCs((performance.now() - startPerf) / 1000), 'manual');

  function reset() {
    if (phase === 'idle') return;
    cancelAnimationFrame(raf);
    stopConfetti();
    setPhase('idle');
  }

  function advance() {
    if (phase === 'idle') start();
    else if (phase === 'running') stopManual();
    else reset();
  }

  // ---------- 그리기 ----------
  function render() {
    const s = state.settings;
    if (phase === 'idle') $('time').textContent = '00.00';
    if (phase === 'stopped') $('time').textContent = C.formatTime(resultCs);

    const shownTarget = phase === 'idle' ? (s.targetOn ? s.targetCs : null) : runTargetCs;
    $('target-show').innerHTML = '';
    if (shownTarget != null) {
      const b = document.createElement('b');
      b.textContent = C.formatTime(shownTarget) + '초';
      $('target-show').append('목표 ', b);
    }

    const diff = $('diff');
    diff.hidden = !(phase === 'stopped' && runTargetCs != null);
    if (!diff.hidden) {
      const d = resultCs - runTargetCs;
      diff.textContent = C.diffText(d);
      diff.classList.toggle('zero', d === 0);
    }

    $('perfect').hidden = !isPerfect();
    $('stage').classList.toggle('perfect', isPerfect());

    $('start').disabled = phase !== 'idle';
    $('stop').disabled = phase !== 'running';
    $('reset').disabled = phase === 'idle';
    const lock = phase === 'running';
    for (const el of [$('target-on'), $('target'), $('random'), ...document.querySelectorAll('input[name=mode]')]) el.disabled = lock;
    $('target').disabled = lock || !s.targetOn;
    $('random').disabled = lock || !s.targetOn;
    $('preset').disabled = lock || !s.targetOn;

    renderRecords();
  }

  function renderRecords() {
    const tb = $('records');
    tb.replaceChildren(...C.sortRecords(state.records, state.settings.sortMode).map(r => {
      const tr = document.createElement('tr');
      tr.dataset.n = r.n;
      const cell = (cls, text) => { const td = document.createElement('td'); td.className = cls; td.textContent = text; tr.append(td); return td; };
      cell('n', r.n);
      const t = cell('t', C.formatTime(r.cs));
      if (r.method === 'manual') { const m = document.createElement('span'); m.className = 'm'; m.textContent = '수동'; t.append(m); }
      const hasT = Number.isFinite(r.targetCs);
      cell('tg', hasT ? C.formatTime(r.targetCs) : '');
      cell('d', hasT ? C.diffText(r.cs - r.targetCs) : '');
      const td = document.createElement('td');
      const del = document.createElement('button');
      del.className = 'del'; del.textContent = '삭제';
      td.append(del); tr.append(td);
      return tr;
    }));
    $('empty').hidden = state.records.length > 0;
    const best = C.bestRecord(state.records.filter(r => Number.isFinite(r.targetCs)));
    $('best').hidden = !best;
    if (best) $('best').textContent = `최고 기록 ${best.n}번 · ${C.formatTime(best.cs)}초 (${C.diffText(best.cs - best.targetCs)})`;
  }

  // ---------- 입력 ----------
  const s0 = state.settings;
  $('target-on').checked = s0.targetOn;
  $('target').value = targetText(s0.targetCs, s0.randomMode);
  document.querySelector(`input[name=mode][value=${s0.randomMode === 'dec' ? 'dec' : 'int'}]`).checked = true;
  $('sens').value = s0.sensitivity;
  document.querySelector(`input[name=sort][value=${s0.sortMode === 'accuracy' ? 'accuracy' : 'recent'}]`).checked = true;
  for (const r of document.querySelectorAll('input[name=sort]')) {
    r.addEventListener('change', e => { setSettings({ sortMode: e.target.value }); renderRecords(); });
  }

  const onButton = (id, fn) => $(id).addEventListener('click', e => { e.currentTarget.blur(); fn(); });
  onButton('start', start);
  onButton('stop', stopManual);
  onButton('reset', reset);

  $('target-on').addEventListener('change', e => { setSettings({ targetOn: e.target.checked }); render(); });
  $('target').addEventListener('change', e => {
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v) && v > 0 && v <= 600) setSettings({ targetCs: Math.round(v * 100) });
    e.target.value = targetText(state.settings.targetCs, state.settings.randomMode);
    render();
  });
  $('random').addEventListener('click', () => {
    const cs = C.randomTargetCs(state.settings.randomMode);
    setSettings({ targetCs: cs });
    $('target').value = targetText(cs, state.settings.randomMode);
    render();
  });
  $('preset').addEventListener('click', () => {
    setSettings({ targetCs: PRESET_CS });
    $('target').value = targetText(PRESET_CS, state.settings.randomMode);
    render();
  });
  for (const r of document.querySelectorAll('input[name=mode]')) {
    r.addEventListener('change', e => {
      setSettings({ randomMode: e.target.value });
      $('target').value = targetText(state.settings.targetCs, state.settings.randomMode);
    });
  }
  $('sens').addEventListener('input', e => {
    setSettings({ sensitivity: Number(e.target.value) });
    node?.port.postMessage({ type: 'sens', value: state.settings.sensitivity });
    drawThreshold();
  });
  $('stage').addEventListener('animationend', () => $('stage').classList.remove('flash'));

  $('records').addEventListener('click', e => {
    const b = e.target.closest('.del');
    if (!b) return;
    state = C.removeRecord(state, Number(b.closest('tr').dataset.n));
    save();
    renderRecords();
  });

  $('clear').addEventListener('click', e => {
    const btn = e.currentTarget;
    if (!btn.classList.contains('armed')) {
      btn.classList.add('armed');
      btn.textContent = '한 번 더 눌러 전체 삭제';
      clearTimer = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    state = C.clearRecords(state);
    save();
    renderRecords();
  });
  function disarm() {
    clearTimeout(clearTimer);
    $('clear').classList.remove('armed');
    $('clear').textContent = '전체 삭제';
  }

  $('full').addEventListener('click', e => {
    e.currentTarget.blur();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => {
    $('full').textContent = document.fullscreenElement ? '전체 화면 종료' : '전체 화면';
  });

  // 스페이스바: 글자 입력칸(목표 시간)에서만 양보. 체크박스·선택·슬라이더·버튼에 포커스가 있어도
  // 게임을 진행하고, 그 컨트롤은 포커스를 풀어 한 번 더 눌리지 않게 한다. 키 반복은 무시.
  const typing = t => t instanceof Element &&
    (t.matches('textarea, select') || (t.matches('input') && !/^(checkbox|radio|range|button)$/.test(t.type)));
  addEventListener('keydown', e => {
    if (e.code !== 'Space' || typing(e.target)) return;
    e.preventDefault();
    if (e.target instanceof HTMLElement && e.target.matches('input, button')) e.target.blur();
    if (!e.repeat) advance();
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space' && !typing(e.target)) e.preventDefault();
  });

  drawThreshold();
  render();
}
