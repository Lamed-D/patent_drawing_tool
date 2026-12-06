# AGENTS.md

이 저장소에서 일하는 AI 에이전트를 위한 요약입니다. 자세한 규칙과 예시는 **[docs/AI_GUIDE.md](docs/AI_GUIDE.md)** 에 있습니다.

- 무엇: 특허 출원용 블록도·흐름도·신호 처리·회로 도면 편집기(Electron + TypeScript). 도면 파일은 `.pbd`(JSON)입니다.
- 형식: [docs/PBD_FORMAT.md](docs/PBD_FORMAT.md). **확장만 하고 바꾸지 않습니다.** 화살표 `from`/`to`와 부호 `boxId`는 항상 실제 박스를 가리켜야 합니다(원본 앱 호환). 이 조건을 깨야 하는 변경은 하지 말고 사람에게 보고하세요.
- 검증: `npm run verify` (lint · 포맷 · 타입 · 테스트 · 빌드 · 렌더 스모크). 모두 통과해야 커밋합니다.
- 렌더 확인: `npm run build` 후 `npx electron . --render <in.pbd> <out.png> [--scale N] [--rotate 0|90|270]`.
- 사용자에게 보이는 글과 문서는 한국어로, 쉬운 문장으로 씁니다.
- 사람용 사용법: [docs/USER_GUIDE.md](docs/USER_GUIDE.md). 빌드·릴리스: [docs/BUILD.md](docs/BUILD.md).
