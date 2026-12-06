# Changelog

이 프로젝트의 변경 사항을 기록합니다. 형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를, 버전은 [Semantic Versioning](https://semver.org/lang/ko/)을 따릅니다.

## [0.1.0] - 2026-12-07

KR_PATENT_SKILL의 `patent-block-diagram-app` v0.5.1(MIT)을 기반으로 한 첫 공개 버전입니다.
`.pbd` 파일 형식은 그대로 호환되어 `patent-block-diagram` / `-refine` 스킬이 만든 도면이 그대로 열리고, 여기서 저장한 도면도 원본 앱에서 열립니다.

### 원본에서 이어받은 기능
- 사각형·둥근 사각형·마름모·원기둥·구름·사용자 도형, 우하단 번짐 없는 검은 음영
- 직선/직각 화살표, 꺾임 손잡이(비율 저장), 끝점 고정, 경유점(`via`), 화살표 굵기
- 물결 지시선 도면부호 태그, 밑줄 부호, 스마트 가이드(정렬·등간격), 격자 스냅
- 점선·테두리 없음·빗금/점무늬 채움, LaTeX 수식(MathJax SVG), 이미지 삽입·투명색 지정
- 고해상도 PNG 내보내기, `window._app` 자동화 훅(스킬의 `render_pbd.mjs` 호환)

### 추가
- **폴더 사이드바** (markdown_editor 방식): 폴더 열기, 도면 목록/폴더 트리 보기, 이름 찾기, 정렬(자연·이름·수정일, 폴더별 묶기), 하단 폴더 이름 → 최근 위치, ⋮ 메뉴(새 도면·탐색기로 열기·새로고침·폴더 닫기), 폴더 변경 자동 반영, 사이드바 너비 조절
- 네이티브 메뉴(파일·편집·정렬·보기·도움말)와 단축키, 최근 파일·최근 폴더, 파일 위치 열기
- 여러 창: 창마다 자기 파일·저장 상태, 같은 파일은 이미 열린 창으로 전환
- 저장 안 된 변경 표시(제목 `•`)와 닫기·전환 전 저장 확인
- 다시 실행(Ctrl+Shift+Z / Ctrl+Y)
- 범위 선택(빈 곳에서 끌기), 방향키 이동(1px / Shift 10px)
- 정렬(왼쪽·가운데·오른쪽·위·중간·아래)과 가로/세로 등간격 분배
- 묶음 복사·잘라내기·붙여넣기(선택한 박스들 사이의 화살표·부호까지)
- 화살표 연결 중 Shift+클릭으로 이어서 연결, 화살표 점선 토글
- SVG 내보내기, PNG 2×(검토용)/3×(출원용)
- 도면 전체 보기(Ctrl+9), 화면 전용 격자, 하단 상태바, 단축키 도움말(F1), F2 제자리 편집
- **헤드리스 렌더**: `PatentDrawingTool --render in.pbd out.png [--scale N]` — 숨은 창에서 렌더하고 종료하므로 열린 편집 창을 건드리지 않음(스킬의 CDP 방식 대체)
- `.pbd` 열 때 검증·자동 복구(중복 id, nextId 충돌, 잘못된 좌표·경유점) 후 경고 표시, 알 수 없는 필드는 보존
- Windows 설치본·포터블·zip, macOS dmg/zip(Intel·Apple Silicon), Linux AppImage/tar.gz 배포와 GitHub Actions CI·릴리스
- `start.bat`(파일 인자로 열기), `verify.bat`(CI와 같은 검사 + 렌더 스모크), `build.bat`(대상 선택), `render.bat`(파일·폴더 일괄 PNG)

### 변경
- 단일 파일 `app.js`(1,700줄)를 TypeScript 모듈(형식·기하·가이드·렌더·편집기·사이드바)로 분리, electron-vite 빌드
- Electron 36 → 45, MathJax를 오프라인 번들로 동봉
- 보안 강화: `sandbox`·`contextIsolation`, CSP, 외부 이동 차단, IPC 발신자 검증, 페이지가 넘긴 경로 제한
- 원자적 저장(임시 파일 → 이름 바꾸기)
- 툴바를 기능별 두 줄로 재배치, 새 도형은 보이는 영역에 생성

### 테스트
- Vitest 단위·편집기 통합 테스트(형식, 라우팅, 가이드, 정렬, 실행 취소, 폴더, 렌더, 원본 CDP 테스트 이식)
- 실제 앱으로 예제를 렌더해 PNG/SVG를 검사하는 스모크 테스트(`npm run smoke`)
