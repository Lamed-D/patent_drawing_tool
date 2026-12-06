# AI 작업 안내 (AI_GUIDE)

> 대상: 이 앱의 `.pbd` 도면을 **만들거나 고치는 AI**(예: KR_PATENT_SKILL `patent-block-diagram` / `-refine` 스킬, Claude·Codex 같은 에이전트)와 이 **저장소 코드를 고치는 AI**.
> 사람용 설명은 [USER_GUIDE.md](USER_GUIDE.md), 필드 전체 표는 [PBD_FORMAT.md](PBD_FORMAT.md)에 있습니다. 이 문서는 지켜야 할 규칙과 바로 쓸 수 있는 예시를 모았습니다.

---

## A. 도면(`.pbd`)을 만들거나 고칠 때

### A1. 반드시 지킬 것

1. **형식은 확장만 한다.** 기존 필드의 뜻을 바꾸거나, 원본 앱이 못 읽는 구조를 만들지 않는다.
   - 모든 화살표의 `from`과 `to`는 **존재하는 박스 id**여야 한다. 빈 곳에서 끝나는 선도 `anchor` 박스를 만들어 가리킨다.
   - 모든 부호의 `boxId`는 **존재하는 박스 id**여야 한다. 선 부호도 `boxId`를 채우고(`from` 박스) `arrowId`를 추가한다.
2. **id는 박스·화살표·부호가 하나의 번호 공간을 같이 쓴다.** 겹치지 않게 하고, `nextId`는 쓰인 가장 큰 id보다 크게 둔다.
3. 모르는 필드는 지우지 않는다. 앱과 원본 앱 모두 보존한다.
4. 좌표는 px이다. 원점은 왼쪽 위이고 y는 아래로 커진다. 5px 격자에 맞추면 깔끔하다.
5. 글자는 한국어 명세서 용어와 같게 쓰고, 도면부호는 명세서의 부호와 맞춘다(예: 100, 110, 120 …, 전체 장치는 `ul: true` 밑줄).

### A2. 기본 배치 값

| 항목 | 권장 값 |
| --- | --- |
| 일반 블록 | `w: 160–220`, `h: 60`, 블록 사이 간격 80–120 |
| 묶음 상자(점선 테두리 그룹) | `dash: true`, `textTop: true`, 안쪽 블록보다 `z`를 작게 |
| 화살표 | `style: "ortho"`(블록도), 굵기 기본 4. 전기 회로 배선은 `lw: 2` |
| 부호 | 박스 오른쪽 위에 `dx: w + 45, dy: -18` 정도. 서로 겹치지 않게 |
| 글자 크기 | 기본 15(`fs` 생략). 큰 도면은 18–22 |

### A3. 바로 쓰는 예시

**블록 둘을 직각 화살표로 잇고 부호 달기**

```json
{
  "boxes": [
    { "id": 1, "x": 100, "y": 100, "w": 180, "h": 60, "text": "수신부" },
    { "id": 2, "x": 100, "y": 240, "w": 180, "h": 60, "text": "처리부" }
  ],
  "arrows": [{ "id": 3, "from": 1, "to": 2, "style": "ortho" }],
  "tags": [
    { "id": 4, "boxId": 1, "label": "110", "dx": 225, "dy": -18 },
    { "id": 5, "boxId": 2, "label": "120", "dx": 225, "dy": -18 }
  ],
  "nextId": 6
}
```

**빈 곳에서 들어오는 입력 신호 `x(t)`** — 끝마다 `anchor` 박스(4×4, `noFrame`, 글자 없음)를 둔다. 선은 기준점 중심에서 끝난다.

```json
{ "id": 10, "x": 38, "y": 148, "w": 4, "h": 4, "text": "", "shape": "anchor", "noFrame": true, "noShadow": true },
{ "id": 11, "from": 10, "to": 2, "label": "$x(t)$" }
```

중심을 (cx, cy)에 두려면 `x = cx - 2`, `y = cy - 2`로 둔다.

**꺾은선(박스 없이)** — 기준점을 이어 쓰고, 마지막 조각만 화살촉을 남긴다.

```json
"arrows": [
  { "id": 20, "from": 30, "to": 31, "head": "none" },
  { "id": 21, "from": 31, "to": 32, "head": "none" },
  { "id": 22, "from": 32, "to": 33 }
]
```

**선 부호** — `boxId`는 화살표의 `from`, `dx`/`dy`는 그 박스 왼쪽 위 기준이다.

```json
{ "id": 40, "boxId": 1, "arrowId": 3, "label": "130", "dx": 240, "dy": 110 }
```

**오른쪽을 향한 증폭기 삼각형, 세로로 선 커패시터**

```json
{ "id": 50, "x": 130, "y": 110, "w": 100, "h": 80, "text": "", "shape": "triangle", "rot": 90 },
{ "id": 51, "x": 495, "y": 230, "w": 50, "h": 70, "text": "", "shape": "capacitor", "rot": 90 }
```

`rot`은 틀(x, y, w, h)을 바꾸지 않는다. 90°에서는 도형을 h×w로 그린 다음 돌려서 같은 틀을 채운다. 위 커패시터는 `w: 50, h: 70`이고 단자가 위·아래에 있다.

**곡선 화살표(되먹임)**

```json
{ "id": 60, "from": 4, "to": 2, "style": "curve", "curve": 0.35, "label": "$\\beta$" }
```

`curve`의 부호가 휘는 쪽을 정한다. 화면에서 시작 → 끝으로 갈 때 **오른쪽**이 양(+)이다. 예를 들어 오른쪽으로 가는 선은 +면 아래로, 왼쪽으로 가는 선은 +면 위로 휜다.

**펜 곡선** — `pts`는 틀 안의 비율(0–1)이다.

```json
{ "id": 70, "x": 250, "y": 610, "w": 300, "h": 70, "text": "", "shape": "free", "noFrame": true,
  "pts": [[0, 0.5], [0.25, 0], [0.5, 0.5], [0.75, 1], [1, 0.5]] }
```

**가로로 긴 도면을 세로 용지에** — 최상위에 `"pageRot": 270`(반시계) 또는 `90`(시계).

**그래프**

```json
{ "id": 80, "x": 100, "y": 400, "w": 380, "h": 140, "text": "sin(t) + 0.3sin(7t) + 0.2noise(6t)",
  "shape": "plot", "xLabel": "$t$", "yLabel": "$x(t)$" }
```

### A4. 도형 고르기

| 명세서의 대상 | `shape` |
| --- | --- |
| 장치·모듈·부(部) | `rect` (기본) |
| 저장소·DB | `cylinder` |
| 네트워크·망 | `cloud` |
| 이용자 | `person` |
| 판단·분기 단계 | `diamond` |
| 시작·끝 단계 | `terminal` |
| 입출력 단계 | `parallelogram` |
| 문서·보고서 | `document` |
| 서브루틴 | `predefined` |
| 신호 합산·곱셈 | `sum` / `mul` |
| 증폭기·버퍼 | `triangle` + `rot: 90` |
| 다중화기(MUX) | `trapezoid` + `rot: 90` |
| 회로 소자 | `resistor` `capacitor` `inductor` `diode` `battery` `ground` `antenna` |
| 신호 파형·좌표 평면 | `plot` |
| 서버·장비 입체 | `cube` |

### A5. 렌더해서 확인하기

도면을 만든 뒤에는 반드시 렌더해 눈으로 확인한다.

```sh
PatentDrawingTool --render 도면.pbd 도면.png --scale 2          # 설치본
npx electron . --render 도면.pbd 도면.png --scale 2              # 소스 (npm run build 뒤)
PatentDrawingTool --render 도면.pbd 도면.png --rotate 270        # 용지 회전 덮어쓰기
```

종료 코드는 0이 성공, 1이 렌더 실패, 2가 인자 오류다. 파일을 열 때 고친 내용이 있으면 앱 상태바에 경고가 나온다. 경고가 없도록 만드는 것이 목표다.

### A6. 넘기기 전 점검표

- [ ] 모든 `from`/`to`/`boxId`/`arrowId`가 실제 요소를 가리킨다.
- [ ] id가 겹치지 않고 `nextId`가 가장 큰 id보다 크다.
- [ ] 부호 글자가 다른 도형·글자와 겹치지 않는다(렌더해서 확인).
- [ ] 명세서의 구성요소마다 부호가 있고, 부호 번호가 명세서와 같다.
- [ ] 화살표 방향이 신호·데이터 흐름과 같다.
- [ ] 원본 앱으로 열어야 하면 새 기능이 어떻게 보이는지 [PBD_FORMAT.md](PBD_FORMAT.md)의 호환 표로 확인했다.

---

## B. 이 저장소 코드를 고칠 때

### B1. 구조

| 위치 | 내용 |
| --- | --- |
| `src/shared/pbd.ts` | 형식 타입, `SHAPES`, 열 때 검증·복구(`parsePbd`), 저장(`serializePbd`) |
| `src/renderer/core/geometry.ts` | 테두리 점, 직각·곡선 경로, 기준점, 폴리라인 계산 |
| `src/renderer/render/scene.ts` | 박스·화살표·부호 SVG, 회전, 손잡이 |
| `src/renderer/render/shapes.ts` | 0.1.2 도형 모음(흐름도·기하 외곽선, 전기 기호, 펜 곡선) |
| `src/renderer/editor.ts` | 마우스·툴바·단축키·연결 도구·펜·복사·내보내기, `window._app` 자동화 훅 |
| `src/main/` | Electron 메인: 창·메뉴(`menu.ts`)·IPC·`--render`(`cli.ts`, `renderArgs.ts`) |
| `tests/` | Vitest. `editor.test.ts`·`free-lines.test.ts`·`shapes-pen-curve.test.ts`는 jsdom에서 실제 `index.html`과 편집기를 띄움 |
| `scripts/smoke-render.mjs` | 빌드된 앱으로 예제를 실제 렌더해 검사 |

### B2. 규칙

- **형식 변경 금지, 확장만.** 새 기능은 선택 필드나 새 `shape`·`style` 값으로 저장한다. 원본 앱이 읽는 조건(화살표 `from`/`to`, 부호 `boxId`가 실제 박스를 가리킴)을 깨야 한다면 구현하지 말고 사람에게 보고한다.
- 예전 예제는 읽고 저장해도 같은 내용이어야 한다(`tests/pbd.test.ts`의 왕복 테스트).
- 렌더는 문자열 SVG를 만드는 순수 함수로 유지한다. 화면·PNG·SVG·테스트가 같은 코드를 쓴다.
- 화면 전용 표시(선택, 손잡이, 기준점 고리)는 `ctx.screen`이나 선택 상태일 때만 그린다. 내보내기에 섞이면 안 된다.
- 사용자에게 보이는 글은 한국어로 쓴다. 문서는 쉬운 문장으로 쓴다.

### B3. 새 도형 넣는 순서

1. `src/shared/pbd.ts`의 `Shape`와 `SHAPES`에 값을 추가한다(전기 기호면 `ELECTRIC_SHAPES`에도).
2. `src/renderer/render/shapes.ts`의 `outline()`(채움 도형)이나 `electricSVG()`(선 기호)에 그리는 코드를 넣는다. 반드시 틀 `x, y, w, h` 안에만 그린다.
3. `src/renderer/editor.ts`의 `SHAPE_DEFAULTS`(기본 크기)와 `initialText()`(처음 글자)에 값을 넣는다.
4. `src/renderer/index.html`의 `sel-shape` 목록에 항목을 추가한다.
5. `tests/shapes-pen-curve.test.ts`에 테스트를 넣고, [PBD_FORMAT.md](PBD_FORMAT.md)의 도형 목록과 [USER_GUIDE.md](USER_GUIDE.md)를 고친다.

### B4. 검증과 릴리스

```sh
npm run verify     # lint, 포맷, 타입, 단위·통합 테스트, 빌드, 렌더 스모크 (CI와 같음)
```

릴리스는 `package.json` 버전 → `CHANGELOG.md` → 커밋 → `git tag -a v<버전>` → main과 태그 push 순서로 한다. 태그를 push하면 GitHub Actions가 Windows·macOS·Linux 배포본을 만든다. 자세한 내용은 [BUILD.md](BUILD.md)를 보라.
