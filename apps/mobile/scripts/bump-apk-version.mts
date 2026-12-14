import { readFileSync, writeFileSync } from "node:fs";

export function nextApkVersion(version: string, bump = "patch"): string {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!match) throw new Error(`Expected a stable version (major.minor.patch), received ${version}.`);
  const [major, minor, patch] = match.slice(1).map(BigInt);

  switch (bump) {
    case "patch": return `${major}.${minor}.${patch + 1n}`;
    case "minor": return `${major}.${minor + 1n}.0`;
    case "major": return `${major + 1n}.0.0`;
    default: throw new Error(`Expected patch, minor, or major, received ${bump}.`);
  }
}

if (import.meta.main) {
  try {
    const file = new URL("../app.json", import.meta.url);
    const config = JSON.parse(readFileSync(file, "utf8"));
    const previous = config.expo.version;
    config.expo.version = nextApkVersion(previous, process.argv[2]);
    writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
    console.log(`PayDirt ${previous} → ${config.expo.version}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
