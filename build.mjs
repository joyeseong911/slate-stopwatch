// src/ 를 모아 인터넷 없이 열리는 HTML 한 파일(slate-stopwatch.html)을 만든다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const at = f => new URL(f, import.meta.url);
const read = f => readFileSync(at(f), 'utf8');

const detector = read('src/detector.js');
const worklet = existsSync(at('src/worklet.js')) ? read('src/worklet.js') : '';

const js = [
  read('src/core.js'),
  detector,
  // 오디오 스레드용 코드: 페이지에서 Blob URL로 로드(file://에서도 동작)
  'const WORKLET_SRC = ' + JSON.stringify(detector + '\n' + worklet) + ';',
  read('src/app.js'),
].join('\n');

const html = read('src/index.html').replace(
  '<!-- @scripts -->',
  () => '<script>\n' + js.replace(/<\/script/gi, '<\\/script') + '\n</script>',
);
// slate-stopwatch.html: 내려받아 오프라인으로 쓰는 파일 / index.html: GitHub Pages 사이트 첫 화면
for (const out of ['slate-stopwatch.html', 'index.html']) writeFileSync(at(out), html);
console.log('built slate-stopwatch.html + index.html', html.length, 'bytes');
