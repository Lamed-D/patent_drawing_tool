# 특허 도면 도구 (PatentDrawingTool)

특허 출원용 **블록도·흐름도·신호 처리·회로 도면** 편집기입니다(Windows · macOS · Linux 데스크톱 앱).
KR_PATENT_SKILL의 [`patent-block-diagram-app`](https://github.com/lsj4232/KR_PATENT_SKILL)(MIT)을 기반으로 고도화한 파생 앱입니다.
`.pbd` 파일 형식을 그대로 유지하므로 `patent-block-diagram` / `patent-block-diagram-refine` 스킬과 함께 쓸 수 있습니다.

![편집기 화면](docs/images/screenshot.png)

---

## 문서

읽는 사람에 맞춰 문서를 나눴습니다.

| 누가 | 문서 | 내용 |
| :--- | :--- | :--- |
| 🧑 앱을 쓰는 사람 | **[사용 설명서](docs/USER_GUIDE.md)** | 도형 넣기, 선 긋기(자유 끝점·곡선), 부호, 펜, 회전, 내보내기, 자주 묻는 질문 |
| 🤖 도면을 만드는 AI·스킬 | **[AI 작업 안내](docs/AI_GUIDE.md)** | 꼭 지킬 규칙, 바로 쓰는 JSON 예시, 도형 고르기, 렌더 확인, 점검표 |
| 🤖 코드를 고치는 AI | [AGENTS.md](AGENTS.md) → [AI 작업 안내 B장](docs/AI_GUIDE.md#b-이-저장소-코드를-고칠-때) | 구조, 형식 확장 규칙, 새 도형 넣는 순서, 검증 |
| 📄 형식 레퍼런스 | **[.pbd 파일 형식](docs/PBD_FORMAT.md)** | 필드 전체 표, 원본 앱 호환 표, 열 때의 검증·복구 |
| 🛠 빌드·배포 | [BUILD.md](docs/BUILD.md) · [CHANGELOG](CHANGELOG.md) | 빌드, 릴리스, 문제 해결, 변경 기록 |

---

## 내려받기

[Releases](https://github.com/Lamed-D/patent_drawing_tool/releases)에서 내려받으세요. 파일 이름의 `<버전>`은 릴리스 번호입니다(예: `0.1.2`).

| OS | 파일 |
| :--- | :--- |
| Windows | `PatentDrawingTool-Setup-<버전>.exe`(설치본), `PatentDrawingTool-Portable-<버전>.exe`(설치 없이 실행), `PatentDrawingTool-<버전>-win-x64.zip` |
| macOS | `PatentDrawingTool-<버전>-mac-arm64.dmg`(Apple Silicon), `PatentDrawingTool-<버전>-mac-x64.dmg`(Intel) |
| Linux | `PatentDrawingTool-<버전>-linux-x86_64.AppImage`, `PatentDrawingTool-<버전>-linux-x64.tar.gz` |

코드 서명이 없습니다. Windows SmartScreen이 막으면 "추가 정보 → 실행"을 누르세요. macOS에서는 처음 한 번 우클릭 → "열기"로 실행하세요.

---

## 주요 기능

- **특허 도면 요소**: 원본 앱과 같은 모양으로 그립니다.
  - 사각형·둥근 사각형·마름모·원기둥(DB)·구름(네트워크)·사람·이미지와 번짐 없는 우하단 검은 음영
  - 직각/직선 화살표: 꺾임 위치 손잡이, 끝점 고정, 경유점, 굵기, 점선
  - 물결 지시선 도면부호(110, 120 …)와 밑줄 부호, 빗금·점무늬 채움, 테두리 없음, LaTeX 수식 박스
  - 이미지 붙여넣기·끌어 놓기, 이미지의 특정 색을 투명하게
- **자유롭게 그리기** (0.1.2)
  - **자유 끝점 선**: `화살표 연결` 중 빈 곳을 클릭하면 그 점이 선의 끝이 됩니다. 입력 `x(t)→`, 출력 `→y(t)`, 박스 없는 선, Shift로 이어 그리는 꺾은선과 분기를 그릴 수 있습니다.
  - **곡선 화살표**: `선:` 버튼으로 직선 → 직각 → 곡선. 주황 손잡이로 휘는 정도를 바꿉니다.
  - **펜**: 끌어서 자유 곡선을 그립니다. 손떨림은 매끄럽게 정리되고, 시작점으로 돌아오면 닫힌 모양이 됩니다.
  - **도형 회전**: `회전 90°`(Ctrl+R)로 오른쪽을 향한 증폭기 삼각형, 세로 글자, 세로 소자를 만듭니다.
  - **용지 회전**: 가로로 긴 도면을 내보낼 때 90°/270° 돌려 세로 용지에 맞춥니다(화면은 그대로).
  - **선 도면부호**: 화살표·선에도 부호를 달고, 지시선이 선을 가리킵니다.
  - **도형 더보기 20종**: 흐름도(단말·입출력·문서·미리 정의된 처리·준비·수동 조작·지연·메모), 기하(오각형·팔각형·별·입체 상자·굵은 화살표), 전기 기호(저항·커패시터·인덕터·다이오드·전지·접지·안테나)
- **신호 처리·수식 도면** (0.1.1)
  - **그래프** 도형: 편집칸에 `t`의 식을 쓰면 축과 곡선을 그립니다.
    - 예: 잡음 섞인 신호 `sin(t) + 0.3sin(7t) + 0.2noise(6t)`, 감쇠 진동 `exp(-0.3t) sin(4t)`
    - `축 이름`으로 `$t$ | $x(t)$ | O`처럼 축 이름을 정하고, `축 위치`로 가로축을 가운데(파형)나 아래(좌표 평면)에 둡니다.
  - **연산·기호 도형**: 원, ⊕ 덧셈 결합점, ⊗ 곱셈 결합점, 삼각형, 점. 화살표가 원 둘레에 붙습니다.
  - **화살표 글자**: 화살표를 더블클릭해 `S_d1~S_dn`, `"0110"` 같은 신호 이름을 적고, 글자를 끌어 위치를 맞춥니다.
  - **화살촉**: 끝 → 양쪽 → 없음(연결선) → 시작 순으로 바꿉니다.
  - **수식 라벨**: 부호·화살표 글자·축 이름을 `$S_{d1}$`, `$\alpha_1$`처럼 `$…$`로 감싸면 LaTeX로 조판합니다.
- **편집**
  - 스마트 가이드(가장자리·중심 정렬, 등간격)와 격자 스냅
  - 범위 선택, 방향키 이동, 묶음 복사·붙여넣기(화살표·부호 포함), 실행 취소·다시 실행
  - 정렬·등간격 분배, 앞으로/뒤로, F2 제자리 편집, Shift+클릭으로 화살표 이어 연결
  - 도면 전체 보기, 확대·축소, 화면 전용 격자
- **파일**
  - 폴더 사이드바: 폴더 안의 `.pbd`를 목록/트리로 보여 줍니다. 찾기·정렬, 최근 위치, 새 도면을 지원하고, 폴더가 바뀌면 자동으로 반영합니다.
  - 최근 파일·폴더, 여러 창, 저장 안 된 변경 표시와 닫기 전 확인, 원자적 저장
  - 내보내기: PNG 3×(출원용)·2×(검토용), SVG
  - 열 때 검증·자동 복구(중복 id 등). 자세한 내용은 [형식 문서](docs/PBD_FORMAT.md)를 보세요.

![신호 처리 도면 예제](docs/images/example-signal.png)

위 그림은 [`examples/signal_processing.pbd`](examples/signal_processing.pbd)를 렌더한 결과입니다.

![자유 끝점·회전·곡선·도형 더보기·펜 예제](docs/images/example-free.png)

위 그림은 [`examples/free_drawing.pbd`](examples/free_drawing.pbd)입니다. 빈 곳에서 들어오고 나가는 신호선, 90° 돌린 증폭기, 저항·커패시터·접지, 곡선 되먹임 화살표, 선 부호(120), 흐름도 도형, 펜 곡선(200)이 들어 있습니다.

---

## 주요 단축키

앱에서 **F1**을 누르면 전체 목록이 나옵니다. macOS에서는 `Ctrl` 대신 `⌘`를 씁니다.

| 기능 | 단축키 |
| :--- | :--- |
| 새 창 / 열기 / 폴더 열기 | `Ctrl+N` / `Ctrl+O` / `Ctrl+Shift+O` |
| 저장 / 다른 이름으로 저장 / PNG(3×) 내보내기 | `Ctrl+S` / `Ctrl+Shift+S` / `Ctrl+E` |
| 실행 취소 / 다시 실행 | `Ctrl+Z` / `Ctrl+Shift+Z`, `Ctrl+Y` |
| 복사 / 잘라내기 / 붙여넣기 / 화면 캡처 붙여넣기 | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+Shift+V` |
| 전체 선택 / 삭제 / 선택 해제 | `Ctrl+A` / `Delete` / `Esc` |
| 제자리 편집(박스 글자·부호·화살표 글자) | `F2`, 더블클릭 |
| 이동 (1px / 10px) | 방향키 / `Shift+방향키` |
| 맨 앞으로 / 맨 뒤로 | `Ctrl+]` / `Ctrl+[` |
| 도형 90° 회전 | `Ctrl+R` |
| 연결·펜 도구 끝내기 | `Esc` |
| 확대 / 축소 / 100% / 전체 보기 | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` / `Ctrl+9` |
| 사이드바 | `Ctrl+Shift+L` |

---

## 명령줄 렌더 (스킬 연동)

창을 띄우지 않고 도면을 PNG/SVG로 렌더합니다. 열려 있는 편집 창에는 영향이 없습니다.

```sh
PatentDrawingTool --render 도면.pbd 도면.png [--scale 3]
PatentDrawingTool --render 도면.pbd 도면.svg
PatentDrawingTool --render 도면.pbd 도면.png --rotate 270   # 용지 회전 덮어쓰기 (0 | 90 | 270)
```

- 종료 코드: 성공 0, 렌더 실패 1, 인자 오류 2(오류 내용은 stderr)
- 결과는 편집기의 PNG 내보내기와 같습니다. 수식·`$…$` 라벨이 있으면 MathJax가 준비될 때까지 기다립니다.

소스에서 쓸 때는 Windows의 `render.bat`이 편합니다.

```bat
render.bat diagrams\fig1.pbd               :: fig1.png (3×)
render.bat diagrams\fig1.pbd out.svg
render.bat diagrams 2                      :: 폴더 안의 .pbd 전부 2× PNG
```

원본 앱의 `window._app` 자동화 훅(`state`, `renderPNGDataURL`, `insertImage`, `reset` 등)도 그대로 있습니다. 그래서 스킬의 기존 `render_pbd.mjs`(CDP 방식)도 동작합니다.

---

## 시작하기

### 요구 사항

- Node.js 22 이상
- npm

### 설치 및 실행

Windows에서는 [start.bat](./start.bat)을 더블 클릭하면 바로 실행됩니다. [verify.bat](./verify.bat)은 검사 전체를 한 번에 돌립니다.

```bash
# 1. 의존성 설치
npm install

# 2. 개발 모드 실행 (또는 start.bat)
npm run dev
```

### 검증

```bash
npm run lint           # ESLint
npm run format:check   # Prettier 형식 검사 (자동 정리: npm run format)
npm run typecheck      # TypeScript 타입 검사
npm test               # Vitest 단위·편집기 통합 테스트
npm run build          # 프로덕션 빌드 (out/)
npm run smoke          # 빌드된 앱으로 예제를 PNG/SVG 렌더해 검사
npm run verify         # 위 전부 (CI와 같음)
```

### 배포본 만들기

**`build.bat`을 더블 클릭**하면 검사 후 배포본을 만들고 `dist` 폴더를 열어 줍니다.

```bash
npm run dist            # 설치 파일 + 포터블 exe + zip
npm run dist:installer  # 설치 파일만  → dist/PatentDrawingTool-Setup-<버전>.exe
npm run dist:portable   # 포터블만     → dist/PatentDrawingTool-Portable-<버전>.exe
npm run dist:zip        # zip만        → dist/PatentDrawingTool-<버전>-win-x64.zip
npm run dist:dir        # 설치하지 않은 폴더만 (빠른 확인용) → dist/win-unpacked/
npm run dist:mac        # macOS dmg + zip (macOS에서)
npm run dist:linux      # Linux AppImage + tar.gz (Linux에서)
```

릴리스, 문제 해결 등 자세한 내용은 **[docs/BUILD.md](docs/BUILD.md)** 를 참고하세요.

---

## 프로젝트 구조

```text
patent_drawing_tool/
├── src/
│   ├── main/                 # Electron 메인 프로세스: 창·메뉴·IPC·폴더 감시·최근 목록·헤드리스 렌더(cli.ts)
│   ├── preload/index.ts      # contextBridge로 window.api 노출
│   ├── shared/               # .pbd 형식(pbd.ts), IPC 계약(ipc.ts), 폴더 트리 정렬·필터(folder.ts)
│   └── renderer/
│       ├── core/             # 기하·화살표 라우팅, 스마트 가이드, 실행 취소, 정렬, 그래프 식 계산(expr.ts)
│       ├── render/           # SVG 장면 렌더(scene.ts), 도형 모음(shapes.ts), 글자 측정, MathJax
│       ├── editor.ts         # 상호작용·툴바·단축키·내보내기, window._app 자동화 훅
│       └── sidebar.ts        # 폴더 사이드바
├── examples/                 # 예제 도면 (.pbd)
├── tests/                    # Vitest 테스트
├── scripts/smoke-render.mjs  # 실제 앱 렌더 스모크 테스트
├── docs/
│   ├── USER_GUIDE.md         # 사람용 사용 설명서
│   ├── AI_GUIDE.md           # AI용 작업 안내 (도면 생성 규칙·코드 기여)
│   ├── PBD_FORMAT.md         # .pbd 파일 형식 레퍼런스
│   └── BUILD.md              # 빌드·릴리스·문제 해결
├── AGENTS.md                 # AI 에이전트 요약 (CLAUDE.md가 불러옴)
├── CHANGELOG.md
├── LICENSE
└── THIRD_PARTY_NOTICES.md
```

---

## 원본과 개선 사항

이 프로젝트는 **KR_PATENT_SKILL**(https://github.com/lsj4232/KR_PATENT_SKILL)의 `patent-block-diagram-app` v0.5.1을 기반으로 한 파생 저작물입니다.
도형, 화살표 라우팅, 도면부호 태그, 스마트 가이드, 투명색, `.pbd` 형식 등 핵심 설계는 원본에서 왔습니다. 렌더 결과가 같도록 그대로 옮겼습니다.

원본 대비 바뀐 점(자세히는 [CHANGELOG](CHANGELOG.md)):

- 단일 JS 파일 → TypeScript 모듈 구조, 단위·통합 테스트와 실제 앱 렌더 스모크 테스트
- Windows 설치본만 → Windows 설치본·포터블·zip, macOS(Intel·Apple Silicon), Linux + GitHub Actions CI·자동 릴리스
- 폴더 사이드바, 네이티브 메뉴, 최근 파일·폴더, 여러 창, 저장 확인
- 다시 실행, 범위 선택, 방향키 이동, 정렬·분배, 묶음 복사, SVG 내보내기, 전체 보기, 격자
- 그래프·⊕/⊗ 결합점·원·삼각형·점 도형, 화살표 글자와 화살촉 방향, `$…$` 수식 라벨
- 자유 끝점 선·꺾은선, 곡선 화살표, 펜, 도형 회전·용지 회전, 선 도면부호, 흐름도·기하·전기 기호 20종
- 창 없는 `--render` 명령줄 렌더, `.pbd` 검증·복구
- Electron 45, `sandbox`·CSP·IPC 검증 등 보안 강화, MathJax 오프라인 동봉

새 기능은 형식을 **바꾸지 않고 확장만** 해서 저장하므로, 이 앱에서 저장한 도면도 원본 앱에서 열립니다.
다만 원본 앱에서는 새 도형이 사각형으로 보이고, 회전·곡선·펜은 적용되지 않습니다. 자세한 내용은 [호환 표](docs/PBD_FORMAT.md#호환-원칙-확장만-한다)를 보세요.

---

## 라이선스

- 이 프로젝트는 [MIT License](LICENSE)로 배포됩니다. 원본 KR_PATENT_SKILL의 MIT 저작권 고지를 함께 유지합니다.
- 동봉된 제3자 소프트웨어(MathJax: Apache-2.0, Electron: MIT)의 고지는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 참고하세요.

![예제 렌더](docs/images/example-render.png)
