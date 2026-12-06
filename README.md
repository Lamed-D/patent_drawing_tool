# 특허 도면 도구 (PatentDrawingTool)

특허 출원용 **블록도·흐름도**를 그리는 데스크톱 편집기입니다. Windows · macOS · Linux.

KR_PATENT_SKILL의 [`patent-block-diagram-app`](https://github.com/lsj4232/KR_PATENT_SKILL)(MIT)을 기반으로 고도화한 파생 앱으로,
`.pbd` 파일 형식을 그대로 유지해 `patent-block-diagram` / `patent-block-diagram-refine` 스킬과 함께 쓸 수 있습니다.

![편집기 화면](docs/images/screenshot.png)

## 내려받기

[Releases](https://github.com/Lamed-D/patent_drawing_tool/releases)에서 받으세요.

| OS | 파일 |
| --- | --- |
| Windows | `PatentDrawingTool-Setup-x.y.z.exe`(설치본), `PatentDrawingTool-Portable-x.y.z.exe`(설치 없이 실행), `…-win-x64.zip` |
| macOS | `…-mac-arm64.dmg`(Apple Silicon), `…-mac-x64.dmg`(Intel) |
| Linux | `…-linux-x86_64.AppImage`, `…-linux-x64.tar.gz` |

코드 서명이 없으므로 Windows SmartScreen은 "추가 정보 → 실행", macOS는 처음 한 번 우클릭 → "열기"로 실행하세요.

## 기능

**도면 요소** — 원본 앱과 같은 모양으로 그립니다.
- 사각형·둥근 사각형·마름모·원기둥(DB)·구름(네트워크)·사람·이미지, 번짐 없는 우하단 검은 음영
- 직각/직선 화살표: 꺾임 위치 손잡이, 끝점 고정, 경유점, 굵기, 점선
- 물결 지시선 도면부호(110, 120 …)와 밑줄 부호, 빗금·점무늬 채움, 테두리 없음, LaTeX 수식
- 이미지 붙여넣기·끌어 놓기, 배경색을 투명하게

**편집**
- 스마트 가이드(가장자리·중심 정렬, 등간격)와 격자 스냅
- 범위 선택, 방향키 이동, 묶음 복사·붙여넣기(화살표·부호 포함), 실행 취소·다시 실행
- 정렬·등간격 분배, 앞으로/뒤로, F2 제자리 편집, Shift+클릭으로 화살표 이어 연결
- 도면 전체 보기, 확대·축소, 화면 전용 격자

**파일**
- 폴더 사이드바: 폴더를 열면 안의 `.pbd`가 목록/트리로 보이고, 찾기·정렬, 최근 위치, 새 도면, 바뀌면 자동 반영
- 최근 파일·폴더, 여러 창, 저장 안 된 변경 표시와 닫기 전 확인, 원자적 저장
- 내보내기: PNG 3×(출원용)·2×(검토용), SVG
- 열 때 검증·자동 복구(중복 id 등) — [형식 문서](docs/PBD_FORMAT.md)

단축키는 앱에서 **F1**로 볼 수 있습니다. 주요 단축키: `Ctrl+S` 저장, `Ctrl+O` 열기, `Ctrl+Shift+O` 폴더 열기,
`Ctrl+Z`/`Ctrl+Shift+Z` 실행 취소/다시 실행, `Ctrl+C`/`Ctrl+V` 복사/붙여넣기, `Ctrl+9` 전체 보기, `Ctrl+Shift+L` 사이드바.

## 명령줄 렌더 (스킬 연동)

창을 띄우지 않고 도면을 PNG/SVG로 렌더합니다. 열려 있는 편집 창에는 영향이 없습니다.

```sh
PatentDrawingTool --render 도면.pbd 도면.png [--scale 3]
PatentDrawingTool --render 도면.pbd 도면.svg
```

성공하면 종료 코드 0, 렌더 실패는 1, 인자 오류는 2를 돌려줍니다(오류는 stderr). 렌더 결과는 편집기의 PNG 내보내기와 같습니다.

소스에서 쓸 때는 Windows의 `render.bat`이 편합니다.

```bat
render.bat diagrams\fig1.pbd               :: fig1.png (3×)
render.bat diagrams\fig1.pbd out.svg
render.bat diagrams 2                      :: 폴더 안의 .pbd 전부 2× PNG
```

원본 앱의 `window._app` 자동화 훅(`state`, `renderPNGDataURL`, `insertImage`, `reset` 등)도 그대로 있어, 스킬의 기존 `render_pbd.mjs`(CDP 방식)도 동작합니다.

## 소스에서 실행·빌드

Node.js 22 이상이 필요합니다.

```sh
npm install
npm run dev        # 실행
npm run verify     # lint · format · typecheck · test · build · 렌더 스모크
npm run dist       # Windows 설치본 + 포터블 + zip → dist/
```

Windows에서는 `start.bat`(실행), `verify.bat`(검사), `build.bat`(배포본), `render.bat`(렌더)을 더블클릭하거나 명령줄에서 쓰면 됩니다.
자세한 내용과 문제 해결은 [docs/BUILD.md](docs/BUILD.md)를 보세요.

## 원본과 개선 사항

이 프로젝트는 **KR_PATENT_SKILL**(https://github.com/lsj4232/KR_PATENT_SKILL)의 `patent-block-diagram-app` v0.5.1을 기반으로 한 파생 저작물입니다.
도형, 화살표 라우팅, 도면부호 태그, 스마트 가이드, 투명색, `.pbd` 형식 등 핵심 설계는 원본에서 왔으며 렌더 결과가 같도록 그대로 옮겼습니다.

원본 대비 바뀐 점(자세히는 [CHANGELOG](CHANGELOG.md)):

- 단일 JS 파일 → TypeScript 모듈 구조, 단위·통합 테스트와 실제 앱 렌더 스모크 테스트
- Windows 설치본만 → Windows 설치본·포터블·zip, macOS(Intel·Apple Silicon), Linux + GitHub Actions CI·자동 릴리스
- 폴더 사이드바, 네이티브 메뉴, 최근 파일·폴더, 여러 창, 저장 확인
- 다시 실행, 범위 선택, 방향키 이동, 정렬·분배, 묶음 복사, SVG 내보내기, 전체 보기, 격자
- 창 없는 `--render` 명령줄 렌더, `.pbd` 검증·복구
- Electron 45, `sandbox`·CSP·IPC 검증 등 보안 강화, MathJax 오프라인 동봉

## 라이선스

[MIT](LICENSE). 원본 KR_PATENT_SKILL의 MIT 저작권 고지를 함께 유지합니다.
동봉된 제3자 소프트웨어(MathJax — Apache-2.0, Electron — MIT)는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 보세요.

![예제 렌더](docs/images/example-render.png)
