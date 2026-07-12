// zip-to-gif.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import AdmZip from "adm-zip";
import GIFEncoder from "gif-encoder-2";
import sharp from "sharp";
import { createCanvas, loadImage } from "canvas";

/**
 * GIF 프레임으로 사용할 이미지 확장자입니다.
 */
const supportedImageExtensions = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".bmp",
  ".tiff",
]);

/**
 * 파일명을 숫자까지 고려해 자연 정렬합니다.
 *
 * 예:
 * 1.png
 * 2.png
 * 10.png
 */
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/**
 * ZIP 파일과 같은 디렉터리에 동일한 이름의 GIF 경로를 만듭니다.
 *
 * 예:
 * ./images/sample.zip
 * → ./images/sample.gif
 *
 * @param {string} zipPath
 * @returns {string}
 */
function createDefaultOutputPath(zipPath) {
  const parsedPath = path.parse(zipPath);

  return path.join(parsedPath.dir, `${parsedPath.name}.gif`);
}

/**
 * 지정한 디렉터리 안의 이미지 파일을 재귀적으로 찾습니다.
 *
 * @param {string} directory
 * @returns {string[]}
 */
function getImageFiles(directory) {
  const results = [];

  /**
   * 디렉터리를 재귀적으로 탐색합니다.
   *
   * @param {string} currentDirectory
   */
  function walk(currentDirectory) {
    const entries = fs.readdirSync(currentDirectory, {
      withFileTypes: true,
    });

    for (const entry of entries) {
      const fullPath = path.join(currentDirectory, entry.name);

      if (entry.isDirectory()) {
        // macOS ZIP 메타데이터 디렉터리는 제외합니다.
        if (entry.name !== "__MACOSX") {
          walk(fullPath);
        }

        continue;
      }

      const extension = path.extname(entry.name).toLowerCase();

      // 지원하는 이미지이면서 macOS 메타데이터 파일이 아닌 경우만 추가합니다.
      if (
        supportedImageExtensions.has(extension) &&
        !entry.name.startsWith("._")
      ) {
        results.push(fullPath);
      }
    }
  }

  walk(directory);

  // ZIP 내부의 상대 경로를 기준으로 자연 정렬합니다.
  return results.sort((fileA, fileB) => {
    const relativePathA = path.relative(directory, fileA);
    const relativePathB = path.relative(directory, fileB);

    return collator.compare(relativePathA, relativePathB);
  });
}

/**
 * 지정한 디렉터리 안의 ZIP 파일을 찾습니다.
 *
 * @param {string} directory
 * @param {boolean} recursive
 * @returns {string[]}
 */
function getZipFiles(directory, recursive = false) {
  const results = [];

  /**
   * 디렉터리를 탐색합니다.
   *
   * @param {string} currentDirectory
   */
  function walk(currentDirectory) {
    const entries = fs.readdirSync(currentDirectory, {
      withFileTypes: true,
    });

    for (const entry of entries) {
      const fullPath = path.join(currentDirectory, entry.name);

      if (entry.isDirectory()) {
        if (recursive) {
          walk(fullPath);
        }

        continue;
      }

      if (path.extname(entry.name).toLowerCase() === ".zip") {
        results.push(fullPath);
      }
    }
  }

  walk(directory);

  return results.sort((fileA, fileB) =>
    collator.compare(fileA, fileB),
  );
}

/**
 * 스트림이 파일 쓰기를 완료할 때까지 기다립니다.
 *
 * @param {NodeJS.ReadableStream} encoderStream
 * @param {fs.WriteStream} outputStream
 * @returns {Promise<void>}
 */
function waitForOutput(encoderStream, outputStream) {
  return new Promise((resolve, reject) => {
    outputStream.once("finish", resolve);
    outputStream.once("error", reject);
    encoderStream.once("error", reject);
  });
}

/**
 * 이미지를 캔버스 크기에 맞추기 위한 위치와 크기를 계산합니다.
 *
 * 원본 비율은 유지하며 contain 방식으로 배치합니다.
 *
 * @param {number} sourceWidth
 * @param {number} sourceHeight
 * @param {number} targetWidth
 * @param {number} targetHeight
 */
function calculateContainRect(
  sourceWidth,
  sourceHeight,
  targetWidth,
  targetHeight,
) {
  const scale = Math.min(
    targetWidth / sourceWidth,
    targetHeight / sourceHeight,
  );

  const width = Math.round(sourceWidth * scale);
  const height = Math.round(sourceHeight * scale);

  const x = Math.floor((targetWidth - width) / 2);
  const y = Math.floor((targetHeight - height) / 2);

  return {
    x,
    y,
    width,
    height,
  };
}

/**
 * ZIP 내부 이미지를 GIF로 변환합니다.
 *
 * @param {object} options
 * @param {string} options.zipPath
 * @param {string} options.outputPath
 * @param {number} options.delay
 * @param {number} options.loop
 * @param {boolean} options.overwrite
 * @returns {Promise<"created" | "skipped">}
 */
async function createGif({
  zipPath,
  outputPath,
  delay = 500,
  loop = 0,
  overwrite = false,
}) {
  if (!fs.existsSync(zipPath)) {
    throw new Error(`ZIP 파일을 찾을 수 없습니다: ${zipPath}`);
  }

  if (path.extname(zipPath).toLowerCase() !== ".zip") {
    throw new Error(`ZIP 파일이 아닙니다: ${zipPath}`);
  }

  // 이미 출력 GIF가 있고 overwrite가 꺼져 있으면 변환하지 않습니다.
  if (fs.existsSync(outputPath) && !overwrite) {
    console.log(`\n건너뜀: ${path.resolve(outputPath)}`);

    return "skipped";
  }

  fs.mkdirSync(path.dirname(outputPath), {
    recursive: true,
  });

  // ZIP 압축을 풀 임시 디렉터리입니다.
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "zip-to-gif-"),
  );

  try {
    const zip = new AdmZip(zipPath);

    zip.extractAllTo(temporaryDirectory, true);

    const imageFiles = getImageFiles(temporaryDirectory);

    if (imageFiles.length === 0) {
      throw new Error(
        `ZIP 안에 지원되는 이미지가 없습니다: ${zipPath}`,
      );
    }

    console.log(`\n변환 시작: ${path.basename(zipPath)}`);
    console.log(`프레임 수: ${imageFiles.length}`);

    imageFiles.forEach((imageFile, index) => {
      const frameNumber = String(index + 1).padStart(3, "0");
      const relativePath = path.relative(
        temporaryDirectory,
        imageFile,
      );

      console.log(`  ${frameNumber}: ${relativePath}`);
    });

    /**
     * 첫 번째 이미지 크기를 GIF 전체 크기로 사용합니다.
     *
     * autoOrient()는 EXIF 회전 정보를 실제 픽셀 방향에 반영합니다.
     */
    const firstMetadata = await sharp(imageFiles[0])
      .autoOrient()
      .metadata();

    const width = firstMetadata.width;
    const height = firstMetadata.height;

    if (!width || !height) {
      throw new Error(
        `첫 이미지의 크기를 확인할 수 없습니다: ${imageFiles[0]}`,
      );
    }

    console.log(`GIF 크기: ${width}x${height}`);
    console.log(`프레임 간격: ${delay}ms`);

    /**
     * gif-encoder-2에는 raw Buffer가 아니라
     * CanvasRenderingContext2D를 전달해야 합니다.
     */
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");

    const encoder = new GIFEncoder(width, height);
    const encoderStream = encoder.createReadStream();
    const outputStream = fs.createWriteStream(outputPath);

    encoderStream.pipe(outputStream);

    const outputCompleted = waitForOutput(
      encoderStream,
      outputStream,
    );

    encoder.start();

    // 0은 무한 반복입니다.
    encoder.setRepeat(loop);

    // 프레임당 표시 시간입니다.
    encoder.setDelay(delay);

    // 1이 최고 품질이며 느리고, 30이 낮은 품질이며 빠릅니다.
    encoder.setQuality(10);

    for (const imageFile of imageFiles) {
      /**
       * sharp로 이미지를 PNG로 통일합니다.
       *
       * 이렇게 하면 JPEG, WebP, TIFF 등의 입력도 canvas가
       * 일관된 방식으로 읽을 수 있습니다.
       */
      const pngBuffer = await sharp(imageFile)
        .autoOrient()
        .png()
        .toBuffer();

      const image = await loadImage(pngBuffer);

      /**
       * 매우 중요:
       * 이전 프레임이 남지 않도록 캔버스 전체를 먼저 지웁니다.
       */
      context.clearRect(0, 0, width, height);

      /**
       * 투명 배경 대신 흰색 배경을 매 프레임 전체에 그립니다.
       *
       * GIF 투명색과 disposal 처리 차이로 인해
       * 이전 프레임이 겹쳐 보이는 현상을 방지합니다.
       */
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);

      const drawRect = calculateContainRect(
        image.width,
        image.height,
        width,
        height,
      );

      /**
       * 원본 비율을 유지하면서 캔버스 중앙에 이미지를 그립니다.
       */
      context.drawImage(
        image,
        drawRect.x,
        drawRect.y,
        drawRect.width,
        drawRect.height,
      );

      /**
       * Canvas의 2D Context 자체를 프레임으로 추가합니다.
       *
       * raw RGBA Buffer를 전달하면 gif-encoder-2가
       * 픽셀 데이터를 잘못 해석할 수 있습니다.
       */
      encoder.addFrame(context);
    }

    encoder.finish();

    await outputCompleted;

    console.log(`생성 완료: ${path.resolve(outputPath)}`);

    return "created";
  } catch (error) {
    // 실패하면서 만들어진 불완전한 GIF를 제거합니다.
    if (fs.existsSync(outputPath)) {
      fs.rmSync(outputPath, {
        force: true,
      });
    }

    throw error;
  } finally {
    // 임시 압축 해제 디렉터리를 제거합니다.
    fs.rmSync(temporaryDirectory, {
      recursive: true,
      force: true,
    });
  }
}

/**
 * 파일 또는 디렉터리 입력을 ZIP 파일 목록으로 변환합니다.
 *
 * @param {string} inputPath
 * @param {boolean} recursive
 * @returns {string[]}
 */
function resolveZipFiles(inputPath, recursive) {
  if (!fs.existsSync(inputPath)) {
    throw new Error(`입력 경로를 찾을 수 없습니다: ${inputPath}`);
  }

  const stat = fs.statSync(inputPath);

  if (stat.isFile()) {
    if (path.extname(inputPath).toLowerCase() !== ".zip") {
      throw new Error(
        `입력 파일은 ZIP이어야 합니다: ${inputPath}`,
      );
    }

    return [inputPath];
  }

  if (stat.isDirectory()) {
    return getZipFiles(inputPath, recursive);
  }

  throw new Error(
    `파일 또는 디렉터리만 지정할 수 있습니다: ${inputPath}`,
  );
}

/**
 * 명령행 옵션을 분석합니다.
 *
 * 지원 옵션:
 * --delay=200
 * --recursive
 * --overwrite
 */
function parseArguments() {
  const argumentList = process.argv.slice(2);

  let inputPath;
  let delay = 500;
  let recursive = false;
  let overwrite = false;

  for (const argument of argumentList) {
    if (argument.startsWith("--delay=")) {
      delay = Number(argument.slice("--delay=".length));
      continue;
    }

    if (argument === "--recursive") {
      recursive = true;
      continue;
    }

    if (argument === "--overwrite") {
      overwrite = true;
      continue;
    }

    if (!inputPath) {
      inputPath = argument;
      continue;
    }

    throw new Error(`알 수 없는 인자입니다: ${argument}`);
  }

  return {
    inputPath,
    delay,
    recursive,
    overwrite,
  };
}

/**
 * 프로그램의 메인 처리입니다.
 */
async function main() {
  const {
    inputPath,
    delay,
    recursive,
    overwrite,
  } = parseArguments();

  if (!inputPath) {
    console.error(`
사용법:
  node zip-to-gif.mjs <ZIP 파일 또는 디렉터리> [옵션]

예:
  node zip-to-gif.mjs ./images.zip
  node zip-to-gif.mjs ./zip-files
  node zip-to-gif.mjs ./zip-files --delay=200
  node zip-to-gif.mjs ./zip-files --recursive
  node zip-to-gif.mjs ./zip-files --overwrite

옵션:
  --delay=<ms>  프레임당 표시 시간. 기본값: 500
  --recursive   하위 디렉터리의 ZIP까지 검색
  --overwrite   기존 GIF 덮어쓰기
`);

    process.exit(1);
  }

  if (!Number.isFinite(delay) || delay <= 0) {
    throw new Error(
      "--delay 값은 0보다 큰 숫자여야 합니다.",
    );
  }

  const zipFiles = resolveZipFiles(inputPath, recursive);

  if (zipFiles.length === 0) {
    console.log("변환할 ZIP 파일을 찾지 못했습니다.");
    return;
  }

  console.log(`변환 대상: ${zipFiles.length}개`);

  let createdCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  // 메모리 사용량을 줄이기 위해 ZIP 파일을 순차 처리합니다.
  for (const zipPath of zipFiles) {
    const outputPath = createDefaultOutputPath(zipPath);

    try {
      const result = await createGif({
        zipPath,
        outputPath,
        delay,
        loop: 0,
        overwrite,
      });

      if (result === "created") {
        createdCount += 1;
      } else {
        skippedCount += 1;
      }
    } catch (error) {
      failedCount += 1;

      console.error(`\n변환 실패: ${path.basename(zipPath)}`);
      console.error(
        `원인: ${
          error instanceof Error
            ? error.message
            : String(error)
        }`,
      );
    }
  }

  console.log("\n처리 결과");
  console.log(`생성: ${createdCount}개`);
  console.log(`건너뜀: ${skippedCount}개`);
  console.log(`실패: ${failedCount}개`);

  if (failedCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(
    `오류: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );

  process.exit(1);
});
