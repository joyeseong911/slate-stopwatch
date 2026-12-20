// 오디오 스레드: 마이크 소리를 받아 감지기에 넣고, "딱"과 소리 크기를 페이지에 알린다.
// 빌드 때 detector.js 뒤에 붙어 Blob URL로 로드된다(SlateDetector가 이미 있음).
class SlateDetectorProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const sens = options && options.processorOptions ? options.processorOptions.sensitivity : 0.5;
    this.det = globalThis.SlateDetector.createOnsetDetector({ sampleRate, sensitivity: sens });
    this.peak = 0;
    this.count = 0;
    this.every = Math.round(0.05 * sampleRate);
    this.port.onmessage = e => {
      if (e.data && e.data.type === 'sens') this.det.setSensitivity(e.data.value);
    };
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (const frame of this.det.process(ch, currentFrame)) this.port.postMessage({ type: 'onset', frame });
    for (let i = 0; i < ch.length; i++) {
      const a = ch[i] < 0 ? -ch[i] : ch[i];
      if (a > this.peak) this.peak = a;
    }
    this.count += ch.length;
    if (this.count >= this.every) {
      const peakDb = this.peak > 0 ? Math.max(-90, 20 * Math.log10(this.peak)) : -90;
      this.port.postMessage({ type: 'level', peakDb });
      this.peak = 0;
      this.count = 0;
    }
    return true;
  }
}

registerProcessor('slate-detector', SlateDetectorProcessor);
