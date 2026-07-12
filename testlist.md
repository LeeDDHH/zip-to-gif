# 테스트 목록

대상: [zip-to-gif.mjs](zip-to-gif.mjs)
테스트 파일: [test/zip-to-gif.test.mjs](test/zip-to-gif.test.mjs)
실행: `npm test` (Node 내장 테스트 러너, `node --test --experimental-test-isolation=none test/zip-to-gif.test.mjs`)

> `--experimental-test-isolation=none` 필요: 기본 process 격리 모드에서 `createGif`의 대량 `console.log` 출력이 테스트 러너 내부 IPC 프레임을 깨뜨려 `ERR_TEST_FAILURE(uncaughtException)`이 발생함. 인프라 이슈이며 코드 결함 아님.

## createDefaultOutputPath

| # | 항목 | 기대 결과 |
|---|---|---|
| 1 | ZIP과 같은 디렉터리에 같은 이름의 .gif 경로 생성 | `./images/sample.zip` → `images/sample.gif` |
| 2 | 디렉터리 없는 상대 경로 | `sample.zip` → `sample.gif` |
| 3 | 파일명에 점이 여러 개 | `sample.v2.zip` → `sample.v2.gif` (확장자만 교체) |

## calculateContainRect

| # | 항목 | 기대 결과 |
|---|---|---|
| 4 | 가로가 긴 이미지 → 정사각형 캔버스 | letterbox (상하 여백), 중앙 정렬 |
| 5 | 세로가 긴 이미지 → 정사각형 캔버스 | pillarbox (좌우 여백), 중앙 정렬 |
| 6 | 이미지·캔버스 비율 동일 | 여백 없이 캔버스 전체 채움 |
| 7 | 이미지가 캔버스보다 작음 | 확대되어 캔버스 채움 |

## getImageFiles

| # | 항목 | 기대 결과 |
|---|---|---|
| 8 | 지원 확장자만 수집 | `.png`, `.jpg`만 포함, `.txt` 제외 |
| 9 | 자연 정렬 | `1.png, 2.png, 10.png` 순서 (문자열 정렬 아님) |
| 10 | `__MACOSX` 디렉터리 제외 | 해당 디렉터리 내 파일 미포함 |
| 11 | `._`로 시작하는 macOS 메타데이터 파일 제외 | `._a.png` 제외, `a.png`만 포함 |
| 12 | 하위 디렉터리 재귀 탐색 | 서브 디렉터리 이미지도 포함 |

## getZipFiles

| # | 항목 | 기대 결과 |
|---|---|---|
| 13 | 디렉터리 안 `.zip`만 검색 | `.txt` 등 제외 |
| 14 | `recursive=false` | 하위 디렉터리 ZIP 미포함 |
| 15 | `recursive=true` | 하위 디렉터리 ZIP까지 포함 |

## resolveZipFiles

| # | 항목 | 기대 결과 |
|---|---|---|
| 16 | 존재하지 않는 경로 | 에러 던짐 ("찾을 수 없습니다") |
| 17 | ZIP 파일 하나 입력 | 해당 파일 하나만 담은 배열 반환 |
| 18 | ZIP 아닌 파일 입력 | 에러 던짐 ("ZIP이어야 합니다") |
| 19 | 디렉터리 입력 | 내부 ZIP 목록 반환 (getZipFiles 위임) |

## parseArguments

| # | 항목 | 기대 결과 |
|---|---|---|
| 20 | 입력 경로만 지정 | `delay=500, recursive=false, overwrite=false` 기본값 |
| 21 | `--delay=200` | `delay=200` 반영 |
| 22 | `--recursive --overwrite` | 두 플래그 모두 `true` |
| 23 | 알 수 없는 인자 | 에러 던짐 ("알 수 없는 인자입니다") |
| 24 | 입력 경로 미지정 | `inputPath === undefined` |

## createGif (통합 테스트, 실제 sharp/canvas/gif-encoder-2 사용)

| # | 항목 | 기대 결과 |
|---|---|---|
| 25 | 존재하지 않는 ZIP | 에러 던짐 ("찾을 수 없습니다") |
| 26 | ZIP 확장자 아닌 입력 | 에러 던짐 ("ZIP 파일이 아닙니다") |
| 27 | 이미지 없는 ZIP | 에러 던짐 ("지원되는 이미지가 없습니다") |
| 28 | 출력 GIF 존재 + `overwrite=false` | `"skipped"` 반환, 기존 파일 그대로 유지 |
| 29 | 정상 ZIP(이미지 2장) 변환 | `"created"` 반환, GIF 파일 생성, `GIF` 시그니처 확인 |
| 30 | 출력 GIF 존재 + `overwrite=true` | `"created"` 반환, 기존 파일 새 내용으로 교체 |

## 다루지 않은 항목 (커버리지 제외 사유)

- CLI 진입점(`main()`) 전체 흐름 (여러 ZIP 순차 처리, 콘솔 요약 출력) — 단위 함수(`resolveZipFiles`, `createGif`, `parseArguments`)로 분해되어 각각 테스트됨. 별도 E2E 필요 시 `node zip-to-gif.mjs`를 자식 프로세스로 실행하는 테스트 추가 가능.
- `--delay <= 0` 유효성 검사 (`main()` 내부, 직접 export 안 됨).
- EXIF 회전 반영 정확도 — sharp/canvas 라이브러리 자체 동작에 의존, 통합 테스트로 대체 불가능한 범위.
