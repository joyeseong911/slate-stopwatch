// 슬레이트 "딱" 감지: 소리가 짧은 순간에 확 커지는지 본다.
// 오디오 스레드(AudioWorklet)와 테스트(Node) 양쪽에서 그대로 쓴다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SlateDetector = factory();
})(globalThis, function () {
  const N = 128;            // 블록 길이(샘플) ≈ 2.7ms @48k
  const WARMUP = 8;         // 비교할 과거 블록이 생길 때까지
  const JUMP = 4;           // 직전 구간보다 4배(12dB) 이상 커져야 함
  const FLOOR = 1e-3;       // 아주 조용한 바탕에서 4배 기준이 0이 되지 않도록
  const REFRACTORY_SEC = 0.3;

  function sensitivityToThresholdDb(s) {
    return -6 - 36 * s;
  }

  function createOnsetDetector({ sampleRate, sensitivity = 0.5 }) {
    let thrDb = sensitivityToThresholdDb(sensitivity);
    let thr = Math.pow(10, thrDb / 20);
    const refractory = REFRACTORY_SEC * sampleRate;

    let cur = new Float32Array(N), prev = new Float32Array(N);
    let curStart = 0, prevStart = 0, pos = 0, peak = 0, count = 0;
    const hist = [];        // 최근 블록 피크들(마지막이 현재 블록)
    let lastOnset = -Infinity;

    function firstAbove(level) {
      if (count > 0) for (let i = 0; i < N; i++) if (Math.abs(prev[i]) >= level) return prevStart + i;
      for (let i = 0; i < N; i++) if (Math.abs(cur[i]) >= level) return curStart + i;
      return curStart;
    }

    function endBlock(out) {
      hist.push(peak);
      if (hist.length > WARMUP + 1) hist.shift();
      if (count >= WARMUP) {
        // hist[0..4] = 8~4블록 전(약 11~22ms 전)
        let pre = 0;
        for (let k = 0; k <= 4; k++) pre = Math.max(pre, hist[k]);
        if (peak >= thr && peak >= JUMP * Math.max(pre, FLOOR) && curStart - lastOnset >= refractory) {
          lastOnset = firstAbove(0.5 * peak);
          out.push(lastOnset);
        }
      }
      const t = prev; prev = cur; cur = t;
      prevStart = curStart;
      peak = 0; pos = 0; count++;
    }

    return {
      process(samples, startFrame) {
        const out = [];
        for (let i = 0; i < samples.length; i++) {
          if (pos === 0) curStart = startFrame + i;
          const x = samples[i];
          cur[pos++] = x;
          const a = x < 0 ? -x : x;
          if (a > peak) peak = a;
          if (pos === N) endBlock(out);
        }
        return out;
      },
      setSensitivity(s) {
        thrDb = sensitivityToThresholdDb(s);
        thr = Math.pow(10, thrDb / 20);
      },
      thresholdDb() { return thrDb; },
    };
  }

  return { createOnsetDetector, sensitivityToThresholdDb };
});
