# zip-to-gif

ZIP 안 이미지 파일들을 하나의 GIF로 변환하는 CLI 도구.

## 기능

- ZIP 파일 하나 또는 디렉터리 내 여러 ZIP 일괄 변환
- 지원 확장자: `.png`, `.jpg`, `.jpeg`, `.webp`, `.bmp`, `.tiff`
- 파일명 자연 정렬 (`1.png`, `2.png`, `10.png` 순서 보장)
- 하위 디렉터리 재귀 탐색 (`--recursive`)
- 이미지 비율 유지한 채 GIF 크기에 맞춤 배치 (contain)
- EXIF 회전 정보 반영 (`autoOrient`)
- 기존 GIF 있으면 기본적으로 건너뜀 (`--overwrite`로 덮어쓰기 가능)
- `__MACOSX` 디렉터리, `._` 시작 macOS 메타데이터 파일 자동 제외

## 설치

```bash
npm install
```

## 사용법

```bash
node zip-to-gif.mjs <ZIP 파일 또는 디렉터리> [옵션]
```

### 예시

```bash
# ZIP 파일 하나 변환
node zip-to-gif.mjs ./images.zip

# 디렉터리 안 모든 ZIP 변환
node zip-to-gif.mjs ./zip-files

# 프레임 간격 200ms로 변환
node zip-to-gif.mjs ./zip-files --delay=200

# 하위 디렉터리까지 재귀 검색
node zip-to-gif.mjs ./zip-files --recursive

# 기존 GIF 덮어쓰기
node zip-to-gif.mjs ./zip-files --overwrite
```

### 옵션

| 옵션 | 설명 | 기본값 |
|---|---|---|
| `--delay=<ms>` | 프레임당 표시 시간 (ms) | `500` |
| `--recursive` | 하위 디렉터리의 ZIP까지 검색 | `false` |
| `--overwrite` | 기존 GIF 덮어쓰기 | `false` |

## 출력

ZIP 파일과 같은 디렉터리에 동일한 이름의 `.gif` 파일 생성.

예: `./images/sample.zip` → `./images/sample.gif`

GIF 크기는 ZIP 내 첫 번째 이미지(정렬 기준) 크기를 따르며, 나머지 프레임은 비율 유지한 채 중앙 배치됨.

## 의존성

- [adm-zip](https://www.npmjs.com/package/adm-zip) — ZIP 압축 해제
- [sharp](https://www.npmjs.com/package/sharp) — 이미지 포맷 통일 및 EXIF 처리
- [canvas](https://www.npmjs.com/package/canvas) — 프레임 렌더링
- [gif-encoder-2](https://www.npmjs.com/package/gif-encoder-2) — GIF 인코딩
