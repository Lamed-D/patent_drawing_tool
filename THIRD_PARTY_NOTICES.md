# Third-party notices

특허 도면 도구(patent_drawing_tool)는 아래 오픈소스 소프트웨어를 포함하거나 그 위에서 만들어졌습니다.

## KR_PATENT_SKILL — patent-block-diagram-app (MIT)

이 앱은 KR_PATENT_SKILL의 `patent-block-diagram-app`(특허 블록도 에디터)을 기반으로 한 파생 저작물입니다.
도형·화살표 라우팅·도면부호 태그·스마트 가이드·투명색·`.pbd` 형식 등 핵심 기능의 원래 설계와 구현이 그 프로젝트에서 왔습니다.

- 저장소: https://github.com/lsj4232/KR_PATENT_SKILL
- 원본 경로: `patent-block-diagram-app/`, 예제 `patent-block-diagram/examples/*.pbd`

```
MIT License

Copyright (c) 2026 KR_PATENT_SKILL contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## MathJax 3 (Apache License 2.0)

수식(LaTeX) 조판에 MathJax 3 `es5/tex-svg.js`를 앱에 동봉합니다 (`out/renderer/vendor/mathjax/`).

- https://github.com/mathjax/MathJax — Copyright (c) 2009–2023 The MathJax Consortium
- Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0

## Electron (MIT) / Chromium

배포본은 Electron 런타임을 포함합니다. Electron과 Chromium 및 그 구성 요소의 라이선스는 설치 폴더의
`LICENSE.electron.txt`, `LICENSES.chromium.html`에 들어 있습니다.

- https://github.com/electron/electron — Copyright (c) Electron contributors, Copyright (c) 2013-2020 GitHub Inc.

## 빌드 도구 (배포본에 포함되지 않음)

electron-vite, Vite, TypeScript, Vitest, ESLint, Prettier, electron-builder, resedit 등은 개발·빌드에만 쓰며
각자의 라이선스(MIT 등)를 따릅니다.
