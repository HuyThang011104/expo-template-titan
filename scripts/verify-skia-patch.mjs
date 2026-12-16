#!/usr/bin/env node
/**
 * Guard the react-native-skia 3.7.4 patch required by
 * react-native-skia-webgpu-video.
 *
 * `pnpm install` applies `patches/react-native-skia@3.7.4.patch`; this script
 * verifies the three patched C++ headers still contain the expected symbols
 * and match their recorded SHA-256. If Skia is upgraded without porting the
 * patch, fail CI instead of producing a broken native build.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const EXPECTED = [
  {
    file: "cpp/rnskia/RNDawnContext.h",
    symbols: ["submitRecordingChecked"],
    sha256: "1533568226c016dda21246162d820ec9ebdc86542c36acb749ffd30418ef0ac3",
  },
  {
    file: "cpp/api/JsiSkSurface.h",
    symbols: ["enableCheckedSubmissions", "submitRecordingChecked"],
    sha256: "ae783ac7df593463126b92bd029832b27b7636e0b2dc05908fe530ef80ca8dc4",
  },
  {
    file: "cpp/api/JsiSkApi.h",
    symbols: ["__rnskvTrimRecorderCache", "submitRecordingChecked"],
    sha256: "e9b3b99cf7bc4524a887cb8a80f9a8748a7fffb85e45d1e2445a5778f871c3e5",
  },
];

const packageRoot = path.resolve(process.cwd(), "node_modules/react-native-skia");

if (!existsSync(packageRoot)) {
  console.error("[verify-skia-patch] react-native-skia is not installed.");
  console.error("[verify-skia-patch] Run `pnpm install` first.");
  process.exit(1);
}

let failed = false;

for (const entry of EXPECTED) {
  const file = path.join(packageRoot, entry.file);

  if (!existsSync(file)) {
    console.error(`[verify-skia-patch] Missing ${entry.file}`);
    failed = true;
    continue;
  }

  const contents = readFileSync(file, "utf8");

  for (const symbol of entry.symbols) {
    if (!contents.includes(symbol)) {
      console.error(
        `[verify-skia-patch] ${entry.file} is missing symbol "${symbol}".`,
      );
      failed = true;
    }
  }

  const actual = createHash("sha256").update(contents).digest("hex");
  if (actual !== entry.sha256) {
    console.error(`[verify-skia-patch] ${entry.file} checksum mismatch.`);
    console.error(`  expected ${entry.sha256}`);
    console.error(`  actual   ${actual}`);
    failed = true;
  }
}

if (failed) {
  console.error(
    "[verify-skia-patch] Port patches/react-native-skia@3.7.4.patch to the new Skia version.",
  );
  process.exit(1);
}

console.log("[verify-skia-patch] OK react-native-skia@3.7.4");
