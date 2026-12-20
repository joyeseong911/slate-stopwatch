# 슬레이트 스톱워치 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 부스 게임용 스톱워치. 마이크로 슬레이트 "딱" 소리를 감지해 자동 정지하고, 목표 시간과의 차이를 보여주는 HTML 파일 하나.

**Architecture:** 소스는 `src/`에 역할별로 나누고(`core.js` 순수 로직, `detector.js` 소리 감지, `worklet.js` 오디오 스레드, `app.js` 화면), `build.mjs`가 전부 인라인해 `slate-stopwatch.html` 한 파일을 만든다. 감지는 AudioWorklet 안에서 샘플 단위로 돌고, 시간은 AudioContext 시계 기준으로 계산한다. 워크릿 코드는 Blob URL로 로드해서 `file://`에서도 동작.

**Tech Stack:** 순수 HTML/CSS/JS(라이브러리·외부 폰트 없음 — 오프라인), Web Audio API(AudioWorklet), Node 22 `node:test`, 사전 설치된 `playwright`(Chromium, 가짜 마이크 입력).

**Spec:** `DESIGN.md`

## Global Constraints

- 결과물은 `slate-stopwatch.html` 한 파일. 외부 리소스 0개(인터넷 없이 동작).
- 크롬에서 `file://`로 열어 동작해야 함.
- 마이크는 `echoCancellation:false, noiseSuppression:false, autoGainControl:false`로 연다(자동 보정이 "딱" 소리를 뭉갬).
- 화면 문구는 한국어. 시간 표시: 60초 미만 `SS.cc`(예 `09.87`), 이상 `M:SS.cc`(예 `1:02.34`). 시간은 1/100초 **버림**.
- 시작 직후 0.5초 안의 소리는 무시.
- 랜덤 목표: 1~30초. 정수 모드 `1..30`초, 소수 모드 `1.00..30.00`초(0.01 단위). 기본 정수.
- 기록·설정은 `localStorage` 키 `slate-stopwatch:v1`에 저장. 저장소가 없거나 깨져도 기본값으로 동작.
- 커밋 단계 없음(사용자가 git을 요청하지 않음).

## Review Focus

1. **입력칸에 포커스가 있을 때 스페이스바** — 목표 시간을 입력하다 스페이스를 눌러도 게임이 시작되면 안 됨. → Task 3 테스트.
2. **버튼에 포커스가 남은 채 스페이스바** — 방금 누른 [시작] 버튼이 포커스된 상태에서 스페이스를 누르면 한 단계만 넘어가야 함(두 번 넘어가면 안 됨). 키 반복도 무시. → Task 3 테스트.
3. **마이크 거부/없음** — 수동 정지로 게임은 계속 진행되고, 화면에 이유가 보여야 함. → Task 4 테스트.
4. **기록 저장소가 깨진 경우** — 이상한 JSON이 저장돼 있어도 페이지가 빈 기록으로 뜸. → Task 1 테스트.
5. **소수 목표의 반올림 오차** — `10.23` 같은 값이 `10.22`로 보이거나 차이가 `+0.01`로 어긋나면 안 됨(모든 계산을 정수 1/100초로). → Task 1 테스트.

---

### Task 1: 순수 로직 `core.js`

**Files:**
- Create: `src/core.js`, `package.json` (`{"type":"commonjs","private":true}` + scripts: `test`, `build`, `e2e`)
- Test: `test/core.test.js`

**Interfaces:**
- Produces (모듈: Node는 `module.exports`, 브라우저는 `globalThis.SlateCore`):
  - `toCs(seconds: number) -> number` — 1/100초 정수, 버림, 부동소수 오차 보정(`Math.floor(seconds*100 + 1e-6)`)
  - `formatTime(cs: number) -> string`
  - `diffText(diffCs: number) -> string` — `+0.23` / `−0.15`(U+2212) / `±0.00`; 60초 넘어도 초 단위(`+62.34`)
  - `randomTargetCs(mode: 'int'|'dec', rand = Math.random) -> number`
  - `bestRecord(records) -> Record|null` — 목표 있는 기록 중 `|cs-targetCs|` 최소, 동률이면 `n` 작은 것
  - `addRecord(state, {cs, targetCs, method, at}) -> State` (새 기록이 맨 앞, `n = state.nextN`)
  - `removeRecord(state, n) -> State`, `clearRecords(state) -> State` (`nextN`을 1로)
  - `defaultState() -> State`, `loadState(storage) -> State`, `saveState(storage, state) -> void`
  - `Record = {n, cs, targetCs: number|null, method: 'auto'|'manual', at: number}`
  - `State = {records: Record[], nextN, settings: {targetOn: true, targetCs: 1000, randomMode: 'int', sensitivity: 0.5}}` (괄호 안이 기본값)

- [ ] **Step 1: 실패하는 테스트 작성** — `test/core.test.js`, `node:test` + `assert/strict`:
  - `formatTime`: `0→"00.00"`, `987→"09.87"`, `1234→"12.34"`, `5999→"59.99"`, `6000→"1:00.00"`, `6234→"1:02.34"`, `360000→"60:00.00"`
  - `toCs`: `10.23→1023`, `0.29→29`, `9.999→999`, `1.005→100`
  - `diffText`: `23→"+0.23"`, `-15→"−0.15"`, `0→"±0.00"`, `123→"+1.23"`, `-6234→"−62.34"`
  - `randomTargetCs`: `rand=()=>0` → int `100`, dec `100`; `rand=()=>0.999999` → int `3000`, dec `3000`; `rand=()=>0.5` → int `1600`, dec `1550`; 1000번 실제 난수 → int는 전부 100의 배수이고 `100..3000`, dec는 `100..3000`
  - `addRecord`: 두 번 추가 → `records[0].n===2`, `nextN===3`; 원래 state는 바뀌지 않음
  - `removeRecord(state, 1)` → n=1만 사라지고 `nextN` 유지; `clearRecords` → 빈 목록, `nextN===1`
  - `bestRecord`: `[{n:1,cs:971,targetCs:1000},{n:2,cs:1040,targetCs:1000},{n:3,cs:1002,targetCs:1000},{n:4,cs:500,targetCs:null}]` → n=3; 동률(`|−2|` vs `|+2|`) → n 작은 쪽; 목표 있는 기록 없으면 `null`
  - `loadState`: 빈 저장소 → `defaultState()`; `"{not json"` → 기본값; `getItem`이 throw → 기본값; settings 일부만 저장됨 → 나머지 기본값으로 채움; `saveState` 후 `loadState` 왕복 동일
- [ ] **Step 2: 실행해서 실패 확인** — `node --test test/` → `Cannot find module '../src/core.js'`
- [ ] **Step 3: `src/core.js` 구현** — UMD 한 줄 패턴: `(function(root, f){ typeof module==='object' ? module.exports=f() : root.SlateCore=f(); })(globalThis, function(){ ... })`. dec: `100 + Math.floor(rand()*2901)`; int: `100*(1+Math.floor(rand()*30))`.
- [ ] **Step 4: 실행해서 통과 확인** — `node --test test/` → 전부 pass

### Task 2: 소리 감지 `detector.js`

**Files:**
- Create: `src/detector.js`, `test/signals.js`(테스트용 신호 생성기)
- Test: `test/detector.test.js`

**Interfaces:**
- Produces (Node `module.exports`, 브라우저/워크릿 `globalThis.SlateDetector`):
  - `sensitivityToThresholdDb(s: number) -> number` = `-6 - 36*s` (0→−6, 0.5→−24, 1→−42 dBFS)
  - `createOnsetDetector({sampleRate, sensitivity = 0.5}) -> { process(samples: Float32Array, startFrame: number): number[], setSensitivity(s): void, thresholdDb(): number }` — `process`는 이 조각에서 찾은 "소리 시작 프레임" 목록(절대 프레임 번호)을 돌려줌. 조각 크기는 아무거나 가능.
- `test/signals.js`: `rng(seed)`(mulberry32), `noise(n, sigma, rng)`, `clap(n, peak, rng)`(균등 잡음 × `peak*exp(-t/0.01s)`), `mix(base, add, atFrame)`, `toneFadeIn(n, sr, hz, amp, fadeSec)`.

감지 알고리즘(테스트가 다 정하지 못하므로 명시):
```
블록 N=128 샘플마다 blockPeak = max|x|. 최근 블록 피크 기록과 직전 2블록 샘플을 보관.
블록 i에서 트리거 조건 (모두 만족):
  i >= 8 (워밍업)
  blockPeak[i] >= 10^(thresholdDb/20)
  blockPeak[i] >= 4 * max(max(blockPeak[i-8..i-4]), 1e-3)     // ~11–22ms 전보다 12dB 이상 급상승
  마지막 감지 후 0.3초 지남(불응기)
트리거 시 시작 프레임 = (블록 i-1 + 블록 i) 안에서 |x| >= 0.5*blockPeak[i]인 첫 샘플.
```
(말소리·환호는 서서히 커져서 "급상승" 조건에서 걸러짐. 비교 구간이 5블록≈13ms라 40Hz 이상 소리는 주기 전체를 덮음.)

- [ ] **Step 1: 실패하는 테스트 작성** (sr=48000, 기본 128 조각으로 공급, seed 고정):
  - `detects a clap at the right moment`: 잡음 σ=0.005 1.5초 + clap(피크 0.8) @24000 → `[f]`, `|f-24000| <= 48`
  - `chunk size does not change the result`: 같은 신호를 441 조각으로 → 같은 프레임
  - `detects a clap over background chatter`: 잡음 σ=0.02 + clap 0.8 @24000 → 1개, 오차 ≤48
  - `ignores a voice-like tone that fades in`: 150Hz 사인, 0→0.5를 0.3초에 걸쳐 키운 뒤 1초 유지 → `[]`
  - `ignores steady loud noise`: 잡음 σ=0.05 2초 → `[]`
  - `respects sensitivity`: clap 피크 0.03(−30dBFS) → 감도 0.5에서 `[]`, 감도 1에서 1개; `setSensitivity(1)` 후 같은 결과
  - `reports only the first of two quick claps`: 0.1초 간격 두 번 → 1개; 0.5초 간격 → 2개
  - `sensitivityToThresholdDb`: 0→−6, 0.5→−24, 1→−42
- [ ] **Step 2: 실행해서 실패 확인** — `node --test test/` → detector 테스트 fail(모듈 없음)
- [ ] **Step 3: `src/detector.js` 구현** — 위 알고리즘, Task 1과 같은 UMD 패턴(워크릿 전역에서도 동작하게 `globalThis` 사용).
- [ ] **Step 4: 실행해서 통과 확인** — `node --test test/` → 전부 pass

### Task 3: 화면 + 빌드 (마이크 없이 수동 진행)

**Files:**
- Create: `src/index.html`(마크업+CSS), `src/app.js`, `build.mjs`
- Output: `slate-stopwatch.html`
- Test: `test/e2e.test.js`, `test/e2e-helpers.js`(브라우저 실행, 무음/박수 WAV 생성)

**Interfaces:**
- Consumes: `SlateCore.*` (Task 1)
- Produces:
  - `build.mjs`: `src/index.html`의 `<!-- @scripts -->`를 `<script>core.js + detector.js + const WORKLET_SRC = <JSON 문자열(detector.js + worklet.js)> + app.js</script>`로 바꿔 `slate-stopwatch.html`에 씀. `npm run build`.
  - DOM(테스트가 의존하는 id와 문구):
    - `body[data-phase]` = `idle|running|stopped`
    - `#time`(시간), `#diff`(차이, 목표 꺼짐/미정지 시 `hidden`), `#target-show`(진행 중 보이는 목표)
    - 버튼 `#start` "시작", `#stop` "정지", `#reset` "리셋", `#full` "전체 화면"
    - `#target-on`(체크박스) "목표 시간", `#target`(number, step 0.01, min 0.01, max 600, 초 단위), `#random` "랜덤", 라디오 `name=mode` `value=int` "정수" / `value=dec` "소수"
    - `#sens`(range 0..1 step 0.05, 양끝 "둔감" "민감"), `#meter` 안에 `#meter-bar`, `#meter-thr`
    - `#mic` 상태 문구: 시작 전 "마이크 꺼짐 — 시작하면 켜져요", 켜짐 "듣는 중", 실패 "마이크를 쓸 수 없어요 — 정지는 직접 눌러 주세요"
    - `#best` "최고 기록: {n}번 {time}초 ({diff})", 해당 없으면 `hidden`
    - `#records` 목록: 행마다 `data-n`, 번호·기록·목표·차이, 수동이면 "수동" 표시, 버튼 "지우기"
    - `#clear` "전체 지우기" → 첫 클릭 시 3초간 "한 번 더 누르면 모두 지워요", 그 안에 다시 누르면 전부 삭제
  - 진행 규칙: 스페이스바 = idle→시작, running→정지(수동), stopped→리셋. `e.repeat` 무시, 포커스가 input/select/textarea면 무시, 처리한 키는 `preventDefault`하고 버튼 클릭 후 `blur()`. 진행 중에는 목표/랜덤/모드 조작 비활성. 리셋은 running/stopped에서 가능(진행 중 리셋은 기록 안 남김).
  - 시계: 표시와 수동 정지는 `performance.now()` 기준. 정지 결과 = `toCs(elapsedSec)`.

디자인: 검정 바탕, 흰 대형 숫자(`font-variant-numeric: tabular-nums`, 시스템 글꼴), 상단에 슬레이트 흑백 사선 띠, 강조색 하나(빨강: 듣는 중 점, 차이). 숫자는 화면 너비 기준으로 크게(`clamp`). 정지 시 차이는 숫자 아래 크게. `prefers-reduced-motion`이면 번쩍임 없음.

- [ ] **Step 1: 실패하는 e2e 테스트 작성** — `node:test` + `playwright`의 `chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=<무음.wav>%noloop']})`, `file://.../slate-stopwatch.html` 열기, 각 테스트 전 `localStorage.clear()` 후 새로고침:
  - `space cycles start → stop → reset`: Space → `data-phase=running`; 600ms 대기; Space → `stopped`, 기록 1행(`data-n=1`, "수동"), `#time`이 `/^0[0-9]\.\d\d$/`; Space → `idle`, `#time`="00.00", 기록 유지
  - `shows difference from target`: `#target`=`10` → 시작/정지 → `#diff`가 `−` 로 시작(10초 전 정지)
  - `target off hides difference`: `#target-on` 해제 → 시작/정지 → `#diff` hidden, 행의 목표 칸 비어 있음
  - `random target respects mode`: 정수 모드에서 `#random` 20번 → 값이 정수, 1..30; 소수 모드 20번 → `/^\d{1,2}\.\d\d$/`, 1.00..30.00
  - `delete one and clear all`: 기록 3개 → 2번 "지우기" → n=3,1 남음; `#clear` 한 번 → 아직 2개, 문구 바뀜; 다시 → 0개, `#best` hidden
  - `best record`: 목표 0.5초로 3번 기록 → `#best`에 차이 최소 기록 번호
  - `records and settings survive reload`: 기록 2개 + 목표 꺼짐 + 소수 모드 → 새로고침 → 그대로
  - `space in target input does not start` (Review Focus 1): `#target` 포커스 후 Space → `idle`
  - `focused button + space moves one step only` (Review Focus 2): `#start` 클릭 → running; Space → `stopped`(한 단계); Space를 누른 채 유지(repeat) → 여전히 `stopped`
- [ ] **Step 2: 실행해서 실패 확인** — `npm run build && node --test test/e2e.test.js` → build 실패 또는 요소 없음
- [ ] **Step 3: `src/index.html`, `src/app.js`, `build.mjs` 구현** — 상태 저장은 바뀔 때마다 `saveState`. 화면은 `requestAnimationFrame`으로 시간 갱신(진행 중에만).
- [ ] **Step 4: 실행해서 통과 확인** — `npm run build && node --test test/` → 전부 pass

### Task 4: 마이크 연결 + 자동 정지

**Files:**
- Create: `src/worklet.js`
- Modify: `src/app.js`
- Test: `test/e2e.test.js`에 추가

**Interfaces:**
- Consumes: `SlateDetector.createOnsetDetector` (Task 2), `WORKLET_SRC`(build), Task 3의 DOM/진행 규칙
- Produces:
  - 워크릿 프로세서 이름 `'slate-detector'`. 메인 → 워크릿 메시지: `{type:'sens', value}`. 워크릿 → 메인: `{type:'onset', frame}`, `{type:'level', peakDb}`(약 50ms마다, 그동안의 최대 피크 dBFS, 최저 −90).
  - `app.js`: `ensureMic(): Promise<boolean>` — 처음 시작할 때(사용자 제스처 안) 호출. `getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})` → `AudioContext` → `audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET_SRC])))` → 마이크 소스 → 워크릿 연결(출력은 연결 안 함). 실패하면 `false`, `#mic` 실패 문구, 게임은 수동으로 계속.
  - 자동 정지 시간: 시작 순간 `startCtx = ctx.currentTime`, `latency = track.getSettings().latency`(0~0.2 사이 숫자일 때만, 아니면 0). onset 수신 시 `elapsed = frame/ctx.sampleRate - startCtx - latency`; `phase==='running' && elapsed >= 0.5`일 때만 `method:'auto'`로 정지, `toCs(elapsed)` 기록, `body`에 `flash` 클래스 0.4초.
  - 미터: `#meter-bar` 너비 = `(peakDb+60)/60`(0~100%로 자름), `#meter-thr` 위치 = 같은 식에 `sensitivityToThresholdDb(sens)`. 감도 변경 시 워크릿에 전송 + 저장.
  - 시작 시 마이크가 아직 없으면 `ensureMic()`가 끝난 뒤 타이머 시작.

- [ ] **Step 1: 실패하는 e2e 테스트 추가** — 헬퍼로 WAV(16bit mono 48k) 생성: 잡음 σ=0.003 바탕에 1.5초, 3.5초, 5.5초 위치에 clap(피크 0.9). 이 WAV로 새 브라우저 실행:
  - `stops by itself on a slate clap`: Space → 8초 안에 `data-phase=stopped`, 기록 1행이 "수동" 없이 생김, 기록 시간 ≥ 0.50초
  - `meter moves with sound`: 시작 후 `#meter-bar` 너비가 0보다 커짐, `#mic`="듣는 중"
  - `mic denied keeps manual play` (Review Focus 3): `--use-fake-ui-for-media-stream` 없이 실행(권한 거부) → Space → `#mic`에 "마이크를 쓸 수 없어요", `running`; Space → `stopped`, "수동" 기록
- [ ] **Step 2: 실행해서 실패 확인** — `npm run build && node --test test/e2e.test.js` → 새 테스트 fail(자동 정지 없음)
- [ ] **Step 3: `src/worklet.js` 구현, `src/app.js`에 마이크·자동 정지·미터 연결**
- [ ] **Step 4: 전체 테스트 통과 확인** — `npm run build && node --test test/` → 전부 pass
- [ ] **Step 5: 화면 확인** — Playwright로 idle/running/stopped(목표 켬) 스크린샷을 1280×720과 390×844에서 찍어 겹침·잘림 없는지 본다.
