import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, afterEach, describe, it } from "node:test";

import AdmZip from "adm-zip";
import sharp from "sharp";

import {
  calculateContainRect,
  createDefaultOutputPath,
  createGif,
  getImageFiles,
  getZipFiles,
  parseArguments,
  resolveZipFiles,
} from "../zip-to-gif.mjs";

/**
 * 테스트에서 사용할 임시 디렉터리 루트입니다.
 */
let rootTemporaryDirectory;

before(() => {
  rootTemporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "zip-to-gif-test-"));
});

after(() => {
  fs.rmSync(rootTemporaryDirectory, {
    recursive: true,
    force: true,
  });
});

/**
 * 매 테스트마다 격리된 작업 디렉터리를 만듭니다.
 */
function makeWorkDirectory() {
  return fs.mkdtempSync(path.join(rootTemporaryDirectory, "case-"));
}

/**
 * 지정한 색상의 PNG 이미지를 만듭니다.
 *
 * @param {number} width
 * @param {number} height
 * @param {{r:number,g:number,b:number}} color
 * @returns {Promise<Buffer>}
 */
async function makePngBuffer(width, height, color) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

/**
 * 지정한 파일 목록으로 ZIP 파일을 만듭니다.
 *
 * @param {string} zipPath
 * @param {Array<{name: string, content: Buffer}>} entries
 */
function makeZip(zipPath, entries) {
  const zip = new AdmZip();

  for (const entry of entries) {
    zip.addFile(entry.name, entry.content);
  }

  zip.writeZip(zipPath);
}

describe("createDefaultOutputPath", () => {
  it("ZIP과 같은 디렉터리에 같은 이름의 .gif 경로를 만든다", () => {
    assert.equal(createDefaultOutputPath("./images/sample.zip"), path.join("images", "sample.gif"));
  });

  it("디렉터리가 없는 상대 경로도 처리한다", () => {
    assert.equal(createDefaultOutputPath("sample.zip"), "sample.gif");
  });

  it("파일명에 점이 여러 개 있어도 확장자만 바꾼다", () => {
    assert.equal(
      createDefaultOutputPath("./images/sample.v2.zip"),
      path.join("images", "sample.v2.gif"),
    );
  });
});

describe("calculateContainRect", () => {
  it("가로가 긴 이미지를 정사각형 캔버스에 letterbox로 배치한다", () => {
    const rect = calculateContainRect(200, 100, 100, 100);

    assert.equal(rect.width, 100);
    assert.equal(rect.height, 50);
    assert.equal(rect.x, 0);
    assert.equal(rect.y, 25);
  });

  it("세로가 긴 이미지를 정사각형 캔버스에 pillarbox로 배치한다", () => {
    const rect = calculateContainRect(100, 200, 100, 100);

    assert.equal(rect.width, 50);
    assert.equal(rect.height, 100);
    assert.equal(rect.x, 25);
    assert.equal(rect.y, 0);
  });

  it("비율이 같으면 캔버스 전체를 채운다", () => {
    const rect = calculateContainRect(50, 50, 100, 100);

    assert.equal(rect.width, 100);
    assert.equal(rect.height, 100);
    assert.equal(rect.x, 0);
    assert.equal(rect.y, 0);
  });

  it("이미지가 캔버스보다 작으면 확대한다", () => {
    const rect = calculateContainRect(10, 10, 100, 100);

    assert.equal(rect.width, 100);
    assert.equal(rect.height, 100);
  });
});

describe("getImageFiles", () => {
  it("지원하는 확장자만 찾는다", () => {
    const directory = makeWorkDirectory();

    fs.writeFileSync(path.join(directory, "a.png"), "x");
    fs.writeFileSync(path.join(directory, "b.txt"), "x");
    fs.writeFileSync(path.join(directory, "c.jpg"), "x");

    const result = getImageFiles(directory);

    assert.deepEqual(result.map((file) => path.basename(file)).sort(), ["a.png", "c.jpg"]);
  });

  it("숫자를 고려해 자연 정렬한다", () => {
    const directory = makeWorkDirectory();

    for (const name of ["10.png", "2.png", "1.png"]) {
      fs.writeFileSync(path.join(directory, name), "x");
    }

    const result = getImageFiles(directory).map((file) => path.basename(file));

    assert.deepEqual(result, ["1.png", "2.png", "10.png"]);
  });

  it("__MACOSX 디렉터리를 제외한다", () => {
    const directory = makeWorkDirectory();
    const macDirectory = path.join(directory, "__MACOSX");

    fs.mkdirSync(macDirectory);
    fs.writeFileSync(path.join(macDirectory, "a.png"), "x");
    fs.writeFileSync(path.join(directory, "b.png"), "x");

    const result = getImageFiles(directory).map((file) => path.basename(file));

    assert.deepEqual(result, ["b.png"]);
  });

  it("._ 로 시작하는 macOS 메타데이터 파일을 제외한다", () => {
    const directory = makeWorkDirectory();

    fs.writeFileSync(path.join(directory, "._a.png"), "x");
    fs.writeFileSync(path.join(directory, "a.png"), "x");

    const result = getImageFiles(directory).map((file) => path.basename(file));

    assert.deepEqual(result, ["a.png"]);
  });

  it("하위 디렉터리를 재귀적으로 탐색한다", () => {
    const directory = makeWorkDirectory();
    const subDirectory = path.join(directory, "sub");

    fs.mkdirSync(subDirectory);
    fs.writeFileSync(path.join(directory, "a.png"), "x");
    fs.writeFileSync(path.join(subDirectory, "b.png"), "x");

    const result = getImageFiles(directory).map((file) => path.basename(file));

    assert.deepEqual(result, ["a.png", "b.png"]);
  });
});

describe("getZipFiles", () => {
  it("디렉터리 안의 ZIP 파일만 찾는다", () => {
    const directory = makeWorkDirectory();

    fs.writeFileSync(path.join(directory, "a.zip"), "x");
    fs.writeFileSync(path.join(directory, "b.txt"), "x");

    const result = getZipFiles(directory).map((file) => path.basename(file));

    assert.deepEqual(result, ["a.zip"]);
  });

  it("recursive가 false면 하위 디렉터리를 탐색하지 않는다", () => {
    const directory = makeWorkDirectory();
    const subDirectory = path.join(directory, "sub");

    fs.mkdirSync(subDirectory);
    fs.writeFileSync(path.join(directory, "a.zip"), "x");
    fs.writeFileSync(path.join(subDirectory, "b.zip"), "x");

    const result = getZipFiles(directory, false).map((file) => path.basename(file));

    assert.deepEqual(result, ["a.zip"]);
  });

  it("recursive가 true면 하위 디렉터리까지 탐색한다", () => {
    const directory = makeWorkDirectory();
    const subDirectory = path.join(directory, "sub");

    fs.mkdirSync(subDirectory);
    fs.writeFileSync(path.join(directory, "a.zip"), "x");
    fs.writeFileSync(path.join(subDirectory, "b.zip"), "x");

    const result = getZipFiles(directory, true).map((file) => path.basename(file));

    assert.deepEqual(result.sort(), ["a.zip", "b.zip"]);
  });
});

describe("resolveZipFiles", () => {
  it("존재하지 않는 경로면 에러를 던진다", () => {
    assert.throws(() => {
      resolveZipFiles(path.join(rootTemporaryDirectory, "no-such-path"), false);
    }, /찾을 수 없습니다/);
  });

  it("ZIP 파일 하나를 입력하면 그 파일만 반환한다", () => {
    const directory = makeWorkDirectory();
    const zipPath = path.join(directory, "a.zip");

    fs.writeFileSync(zipPath, "x");

    assert.deepEqual(resolveZipFiles(zipPath, false), [zipPath]);
  });

  it("ZIP이 아닌 파일을 입력하면 에러를 던진다", () => {
    const directory = makeWorkDirectory();
    const textPath = path.join(directory, "a.txt");

    fs.writeFileSync(textPath, "x");

    assert.throws(() => {
      resolveZipFiles(textPath, false);
    }, /ZIP이어야 합니다/);
  });

  it("디렉터리를 입력하면 안의 ZIP 목록을 반환한다", () => {
    const directory = makeWorkDirectory();

    fs.writeFileSync(path.join(directory, "a.zip"), "x");
    fs.writeFileSync(path.join(directory, "b.zip"), "x");

    const result = resolveZipFiles(directory, false).map((file) => path.basename(file));

    assert.deepEqual(result, ["a.zip", "b.zip"]);
  });
});

describe("parseArguments", () => {
  let originalArgv;

  beforeEach(() => {
    originalArgv = process.argv;
  });

  afterEach(() => {
    process.argv = originalArgv;
  });

  it("입력 경로만 주면 기본값을 사용한다", () => {
    process.argv = ["node", "zip-to-gif.mjs", "./images.zip"];

    assert.deepEqual(parseArguments(), {
      inputPath: "./images.zip",
      delay: 500,
      recursive: false,
      overwrite: false,
    });
  });

  it("--delay 옵션을 파싱한다", () => {
    process.argv = ["node", "zip-to-gif.mjs", "./images.zip", "--delay=200"];

    assert.equal(parseArguments().delay, 200);
  });

  it("--recursive, --overwrite 옵션을 파싱한다", () => {
    process.argv = ["node", "zip-to-gif.mjs", "./images", "--recursive", "--overwrite"];

    const result = parseArguments();

    assert.equal(result.recursive, true);
    assert.equal(result.overwrite, true);
  });

  it("알 수 없는 인자가 있으면 에러를 던진다", () => {
    process.argv = ["node", "zip-to-gif.mjs", "./images.zip", "--unknown"];

    assert.throws(() => {
      parseArguments();
    }, /알 수 없는 인자입니다/);
  });

  it("입력 경로가 없으면 undefined를 반환한다", () => {
    process.argv = ["node", "zip-to-gif.mjs", "--recursive"];

    assert.equal(parseArguments().inputPath, undefined);
  });
});

describe("createGif", () => {
  it("존재하지 않는 ZIP이면 에러를 던진다", async () => {
    const directory = makeWorkDirectory();

    await assert.rejects(
      createGif({
        zipPath: path.join(directory, "no.zip"),
        outputPath: path.join(directory, "no.gif"),
      }),
      /찾을 수 없습니다/,
    );
  });

  it("ZIP 확장자가 아니면 에러를 던진다", async () => {
    const directory = makeWorkDirectory();
    const notZipPath = path.join(directory, "a.txt");

    fs.writeFileSync(notZipPath, "x");

    await assert.rejects(
      createGif({
        zipPath: notZipPath,
        outputPath: path.join(directory, "a.gif"),
      }),
      /ZIP 파일이 아닙니다/,
    );
  });

  it("이미지가 없는 ZIP이면 에러를 던진다", async () => {
    const directory = makeWorkDirectory();
    const zipPath = path.join(directory, "empty.zip");

    makeZip(zipPath, [{ name: "readme.txt", content: Buffer.from("x") }]);

    await assert.rejects(
      createGif({
        zipPath,
        outputPath: path.join(directory, "empty.gif"),
      }),
      /지원되는 이미지가 없습니다/,
    );
  });

  it("출력 GIF가 이미 있고 overwrite가 false면 건너뛴다", async () => {
    const directory = makeWorkDirectory();
    const zipPath = path.join(directory, "sample.zip");
    const outputPath = path.join(directory, "sample.gif");
    const png = await makePngBuffer(4, 4, { r: 255, g: 0, b: 0 });

    makeZip(zipPath, [{ name: "1.png", content: png }]);
    fs.writeFileSync(outputPath, "existing");

    const result = await createGif({
      zipPath,
      outputPath,
      overwrite: false,
    });

    assert.equal(result, "skipped");
    assert.equal(fs.readFileSync(outputPath, "utf8"), "existing");
  });

  it("ZIP 안 이미지들로 GIF 파일을 생성한다", async () => {
    const directory = makeWorkDirectory();
    const zipPath = path.join(directory, "sample.zip");
    const outputPath = path.join(directory, "sample.gif");

    const frame1 = await makePngBuffer(8, 8, {
      r: 255,
      g: 0,
      b: 0,
    });
    const frame2 = await makePngBuffer(8, 8, {
      r: 0,
      g: 255,
      b: 0,
    });

    makeZip(zipPath, [
      { name: "1.png", content: frame1 },
      { name: "2.png", content: frame2 },
    ]);

    const result = await createGif({
      zipPath,
      outputPath,
      delay: 100,
    });

    assert.equal(result, "created");
    assert.ok(fs.existsSync(outputPath));

    const gifHeader = fs.readFileSync(outputPath).subarray(0, 3).toString("ascii");

    assert.equal(gifHeader, "GIF");
  });

  it("overwrite가 true면 기존 GIF를 다시 만든다", async () => {
    const directory = makeWorkDirectory();
    const zipPath = path.join(directory, "sample.zip");
    const outputPath = path.join(directory, "sample.gif");
    const png = await makePngBuffer(4, 4, { r: 0, g: 0, b: 255 });

    makeZip(zipPath, [{ name: "1.png", content: png }]);
    fs.writeFileSync(outputPath, "old");

    const result = await createGif({
      zipPath,
      outputPath,
      overwrite: true,
    });

    assert.equal(result, "created");
    assert.notEqual(fs.readFileSync(outputPath, "utf8"), "old");
  });
});
