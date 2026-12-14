import { describe, expect, it, vi } from "vitest";

const { NativeModules } = vi.hoisted(() => ({ NativeModules: {} as Record<string, unknown> }));
vi.mock("react-native", () => ({ NativeModules }));
vi.mock("expo-file-system", () => ({ File: class {}, Paths: { document: "/mock" } }));
vi.mock("expo-application", () => ({ nativeBuildVersion: "1" }));

import { describeDownloadFailure, formatApkVersion, justUpdated, parseVersionCode, shouldUpdate } from "./appUpdate";

describe("parseVersionCode", () => {
  it("coerces numbers and strings", () => {
    expect(parseVersionCode(2)).toBe(2);
    expect(parseVersionCode("3")).toBe(3);
    expect(parseVersionCode("abc")).toBe(0);
    expect(parseVersionCode(null)).toBe(0);
    expect(parseVersionCode(2.9)).toBe(2);
  });
});

describe("formatApkVersion", () => {
  it("shows both the release and build when the server supplies them", () => {
    expect(formatApkVersion({ versionName: "1.0.2", versionCode: 241 })).toBe("1.0.2 (build 241)");
    expect(formatApkVersion({ versionName: "", versionCode: 241 })).toBe("build 241");
  });
});

describe("shouldUpdate", () => {
  it("true when latest is greater", () => {
    expect(shouldUpdate(1, 2)).toBe(true);
  });
  it("false when equal or older", () => {
    expect(shouldUpdate(2, 2)).toBe(false);
    expect(shouldUpdate(3, 2)).toBe(false);
  });
});

describe("justUpdated", () => {
  it("announces only when installed is newer than last seen", () => {
    expect(justUpdated(null, 5)).toBe(false);
    expect(justUpdated(5, 5)).toBe(false);
    expect(justUpdated(5, 6)).toBe(true);
    expect(justUpdated(6, 5)).toBe(false);
  });
});

describe("describeDownloadFailure", () => {
  it("explains out-of-space, HTTP and network failures distinctly", () => {
    expect(describeDownloadFailure(1006)).toMatch(/storage/);
    expect(describeDownloadFailure(404)).toMatch(/404/);
    expect(describeDownloadFailure(1004)).toMatch(/Wi-Fi/);
    expect(describeDownloadFailure(0)).toMatch(/failed/);
  });
});
