# 빌드와 개발

## 준비

- Node.js 22 이상 (npm 포함)
- Windows에서는 아래 `.bat` 파일로 대부분의 작업을 할 수 있습니다.

```sh
npm install
npm run dev            # 개발 모드 실행 (핫 리로드)
npm run dev -- -- examples/system_architecture.pbd   # 파일을 열며 실행
```

## 검사

```sh
npm run lint           # ESLint
npm run format:check   # Prettier
npm run typecheck      # TypeScript
npm test               # Vitest (단위·편집기 통합 테스트)
npm run build          # out/ 에 빌드
npm run smoke          # 빌드된 앱으로 예제를 PNG/SVG 렌더해 검사
npm run verify         # 위 전부 (CI와 같음)
```

## 배포본 만들기

| 명령 | 결과 (`dist/`) |
| --- | --- |
| `npm run dist` | Windows 설치본 + 포터블 + zip |
| `npm run dist:installer` | `PatentDrawingTool-Setup-<버전>.exe` |
| `npm run dist:portable` | `PatentDrawingTool-Portable-<버전>.exe` |
| `npm run dist:zip` | `PatentDrawingTool-<버전>-win-x64.zip` |
| `npm run dist:dir` | 압축하지 않은 폴더 (빠른 확인용) |
| `npm run dist:mac` | dmg + zip (x64, arm64) — macOS에서 |
| `npm run dist:linux` | AppImage + tar.gz — Linux에서 |

배포본은 코드 서명되지 않습니다. Windows SmartScreen은 "추가 정보 → 실행"으로, macOS는 처음 한 번 우클릭 → "열기"로 실행하세요.

## Windows 배치 파일

| 파일 | 하는 일 |
| --- | --- |
| `start.bat [도면.pbd]` | 의존성 설치(처음 한 번) 후 개발 모드로 실행. 파일을 주면 그 도면을 열고 시작 |
| `verify.bat [--no-pause]` | CI와 같은 6단계 검사(lint → format → typecheck → test → build → 렌더 스모크) |
| `build.bat [all\|installer\|portable\|zip\|dir] [--no-pause]` | 타입 검사·테스트 후 배포본 생성, `dist` 폴더 열기 |
| `render.bat 도면.pbd [out.png\|out.svg] [배율]` | 도면 하나를 PNG/SVG로 렌더 (기본 3×) |
| `render.bat 폴더 [배율]` | 폴더 안의 모든 `.pbd`를 옆에 PNG로 렌더 |

## 릴리스

1. `package.json`의 `version`과 `CHANGELOG.md`의 `## [<버전>]` 절을 맞춥니다(예: `0.1.1`).
2. `git tag -a v<버전> -m v<버전> && git push origin v<버전>` (예: `git tag -a v0.1.1 -m v0.1.1 && git push origin v0.1.1`)
3. GitHub Actions `release.yml`이 검사 → Release 생성(노트는 CHANGELOG 절) → Windows·macOS·Linux 빌드를 올립니다.

## 구조

```
src/main/       메인 프로세스: 창·메뉴·IPC·폴더 감시·최근 목록·헤드리스 렌더(cli.ts)
src/preload/    contextBridge로 window.api 노출
src/shared/     .pbd 형식(pbd.ts), IPC 계약(ipc.ts), 폴더 트리 정렬·필터(folder.ts)
src/renderer/   편집기
  core/         기하·화살표 라우팅, 스마트 가이드, 실행 취소, 정렬, 그래프 식 계산(expr.ts)
  render/       SVG 장면 렌더, 글자 측정, MathJax
  editor.ts     상호작용·툴바·단축키·내보내기, window._app 자동화 훅
  sidebar.ts    폴더 사이드바
tests/          Vitest
scripts/        smoke-render.mjs
build/          아이콘 생성기, Windows 리소스 훅
```

## Troubleshooting

- **`Electron failed to install correctly`** — npm 11은 Electron 바이너리를 늦게 받습니다. `node node_modules/electron/install.js`를 실행하세요(`start.bat`은 자동으로 합니다).
- **`npm warn ... install scripts` (electron-winstaller)** — 무시해도 됩니다.
- **빌드 중 `EBUSY` / 파일 잠김** — 실행 중인 PatentDrawingTool(포터블 포함)과 `dist` 폴더를 연 탐색기를 닫고 다시 시도하세요.
- **`dist`에 이전 결과가 남음** — `dist` 폴더를 지우고 다시 빌드하세요.
- **Linux에서 렌더가 멈춤** — 디스플레이가 없으면 `xvfb-run -a`로 실행하고, 한글 글꼴(`fonts-noto-cjk`)을 설치하세요.
- **수식이 `$…$` 그대로 보임** — `out/renderer/vendor/mathjax/tex-svg.js`가 있는지 확인하고 `npm run build`를 다시 하세요.
