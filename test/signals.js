// 테스트용 합성 신호. 시드 고정이라 매번 같은 신호.
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 대략 정규분포 잡음(균등 4개 합), 표준편차 sigma
function noise(n, sigma, r) {
  const out = new Float32Array(n);
  const k = sigma * Math.sqrt(3); // 균등 4개 합의 표준편차 = sqrt(4/12)
  for (let i = 0; i < n; i++) out[i] = (r() + r() + r() + r() - 2) * k;
  return out;
}

// 슬레이트 "딱": 균등 잡음 × peak·exp(-t/10ms), 길이 n 샘플
function clap(n, peak, r, sampleRate = 48000) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (r() * 2 - 1) * peak * Math.exp(-i / (0.01 * sampleRate));
  return out;
}

function mix(base, add, at) {
  const out = Float32Array.from(base);
  for (let i = 0; i < add.length && at + i < out.length; i++) out[at + i] += add[i];
  return out;
}

// 서서히 커지는 사인(말소리 흉내)
function toneFadeIn(n, sampleRate, hz, amp, fadeSec) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    out[i] = amp * Math.min(1, t / fadeSec) * Math.sin(2 * Math.PI * hz * t);
  }
  return out;
}

module.exports = { rng, noise, clap, mix, toneFadeIn };
