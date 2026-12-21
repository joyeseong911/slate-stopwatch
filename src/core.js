// 순수 로직: 시간 형식, 목표 시간, 기록, 저장. 화면·소리와 무관.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlateCore = factory();
})(globalThis, function () {
  const KEY = 'slate-stopwatch:v1';
  const MINUS = '\u2212';

  const pad2 = n => String(n).padStart(2, '0');

  // 초 → 1/100초 정수(버림). 1e-6은 10.23*100 = 1022.999… 같은 오차 보정.
  function toCs(seconds) {
    return Math.max(0, Math.floor(seconds * 100 + 1e-6));
  }

  function formatTime(cs) {
    const s = Math.floor(cs / 100), c = cs % 100;
    if (s < 60) return pad2(s) + '.' + pad2(c);
    return Math.floor(s / 60) + ':' + pad2(s % 60) + '.' + pad2(c);
  }

  function diffText(diffCs) {
    const a = Math.abs(diffCs);
    const body = Math.floor(a / 100) + '.' + pad2(a % 100);
    if (diffCs === 0) return '\u00b1' + body;
    return (diffCs > 0 ? '+' : MINUS) + body;
  }

  function randomTargetCs(mode, rand = Math.random) {
    if (mode === 'dec') return 100 + Math.floor(rand() * 2901);
    return 100 * (1 + Math.floor(rand() * 30));
  }

  function bestRecord(records) {
    let best = null;
    for (const r of records) {
      if (r.targetCs == null) continue;
      const d = Math.abs(r.cs - r.targetCs);
      const bd = best && Math.abs(best.cs - best.targetCs);
      if (!best || d < bd || (d === bd && r.n < best.n)) best = r;
    }
    return best;
  }

  // recent: 최신순. accuracy: 목표와의 차이가 작은 순(동률이면 먼저 한 사람), 목표 없는 기록은 맨 뒤 최신순.
  function sortRecords(records, mode) {
    const out = records.slice();
    if (mode !== 'accuracy') return out.sort((a, b) => b.n - a.n);
    const err = r => (Number.isFinite(r.targetCs) ? Math.abs(r.cs - r.targetCs) : Infinity);
    return out.sort((a, b) => {
      const ea = err(a), eb = err(b);
      if (ea !== eb) return ea - eb;
      return ea === Infinity ? b.n - a.n : a.n - b.n;
    });
  }

  function defaultState() {
    return {
      records: [],
      nextN: 1,
      settings: { targetOn: true, targetCs: 1000, randomMode: 'int', sensitivity: 0.5, sortMode: 'recent' },
    };
  }

  function addRecord(state, { cs, targetCs, method, at }) {
    const rec = { n: state.nextN, cs, targetCs, method, at };
    return { ...state, records: [rec, ...state.records], nextN: state.nextN + 1 };
  }

  function removeRecord(state, n) {
    return { ...state, records: state.records.filter(r => r.n !== n) };
  }

  function clearRecords(state) {
    return { ...state, records: [], nextN: 1 };
  }

  function loadState(storage) {
    const d = defaultState();
    let raw;
    try { raw = JSON.parse(storage.getItem(KEY)); } catch { return d; }
    if (!raw || typeof raw !== 'object') return d;
    const records = Array.isArray(raw.records)
      ? raw.records.filter(r => r && Number.isInteger(r.n) && Number.isFinite(r.cs))
      : [];
    const maxN = records.reduce((m, r) => Math.max(m, r.n), 0);
    const nextN = Number.isInteger(raw.nextN) && raw.nextN > maxN ? raw.nextN : maxN + 1;
    return { records, nextN, settings: { ...d.settings, ...(raw.settings || {}) } };
  }

  function saveState(storage, state) {
    try { storage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장 못 해도 게임은 계속 */ }
  }

  return {
    toCs, formatTime, diffText, randomTargetCs, bestRecord, sortRecords,
    defaultState, addRecord, removeRecord, clearRecords, loadState, saveState,
  };
});
