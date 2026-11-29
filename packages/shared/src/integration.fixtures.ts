import { readdirSync } from "node:fs";
import { join } from "node:path";

// Shared fixtures for the live integration suites.

/** 1x1 px JPEG. */
export const TINY_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAAAAAAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==",
  "base64",
);

/** Multipart body that marks an assignment completed with photo proof —
 *  the same shape the mobile app sends. */
export function completionFormWithPhoto(): FormData {
  const formData = new FormData();
  formData.append("status", "completed");
  formData.append("completed_at", new Date().toISOString());
  formData.append("photo", new Blob([TINY_JPEG], { type: "image/jpeg" }), "proof.jpg");
  return formData;
}

/** Number of app migrations to roll back, including the named timestamp. */
export function rollbackCount(repo: string, from: number): string {
  const files = readdirSync(join(repo, "pocketbase/pb_migrations"));
  return String(files.filter((name) => /^\d+_.*\.js$/.test(name) && Number(name.split("_")[0]) >= from).length);
}
