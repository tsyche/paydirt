import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextApkVersion } from "./bump-apk-version.mjs";

describe("nextApkVersion", () => {
  it("defaults to a patch release", () => {
    expect(nextApkVersion("1.0.1")).toBe("1.0.2");
  });

  it("resets lower components for minor and major releases", () => {
    expect(nextApkVersion("1.2.3", "minor")).toBe("1.3.0");
    expect(nextApkVersion("1.2.3", "major")).toBe("2.0.0");
  });

  it("rejects invalid versions and bump types", () => {
    expect(() => nextApkVersion("1.02.3")).toThrow("Expected a stable version");
    expect(() => nextApkVersion("1.2.3", "feature")).toThrow("Expected patch, minor, or major");
  });
});

it("uses the Expo version as Android's version name", () => {
  const gradle = readFileSync(new URL("../android/app/build.gradle", import.meta.url), "utf8");
  expect(gradle).toMatch(/versionName\s+new groovy\.json\.JsonSlurper\(\)\.parse\(file\("\.\.\/\.\.\/app\.json"\)\)\.expo\.version/);
});
