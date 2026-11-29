import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createResumeScheduler,
  createRefreshQueue,
  createTrackedRefresh,
  initialRefreshStatus,
  type RefreshStatus,
  pollGrantResults,
  resumeRealtime,
  type PbLike,
  type RealtimeLike,
} from "./realtime";

function fakePb(hooks: Partial<RealtimeLike> = {}): PbLike & {
  connectCalls: number;
} {
  const pb = {
    connectCalls: 0,
    realtime: {
      connect: () => {
        pb.connectCalls += 1;
        return hooks.connect ? hooks.connect() : Promise.resolve();
      },
    },
  };
  return pb;
}

describe("resumeRealtime", () => {
  it("calls connect exactly once", () => {
    const pb = fakePb();
    resumeRealtime(pb);
    expect(pb.connectCalls).toBe(1);
  });

  it("handles a void return (SDK mid-reconnect-loop)", () => {
    const pb = fakePb({ connect: () => undefined });
    expect(() => resumeRealtime(pb)).not.toThrow();
    expect(pb.connectCalls).toBe(1);
  });

  it("swallows an async connect rejection (offline is fine)", async () => {
    const pb = fakePb({
      connect: () => Promise.reject(new Error("connect timed out")),
    });

    expect(() => resumeRealtime(pb)).not.toThrow();
    // The internal .catch owns the rejection; give it a microtask to run.
    await Promise.resolve();
    expect(pb.connectCalls).toBe(1);
  });
});

describe("createResumeScheduler", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fires on transition into active, not on staying active", () => {
    const onResume = vi.fn();
    const s = createResumeScheduler(onResume, { initialAppState: "active" });

    s.notifyAppState("active");
    vi.runAllTimers();
    expect(onResume).not.toHaveBeenCalled();

    s.notifyAppState("background");
    s.notifyAppState("active");
    vi.runAllTimers();
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("fires on the very first transition away from the seeded state", () => {
    const onResume = vi.fn();
    const s = createResumeScheduler(onResume, { initialAppState: "background" });

    s.notifyAppState("active");
    vi.runAllTimers();
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("fires on offline → online but not on staying online", () => {
    const onResume = vi.fn();
    const s = createResumeScheduler(onResume, { initialReachability: "online" });

    s.notifyReachability("online");
    vi.runAllTimers();
    expect(onResume).not.toHaveBeenCalled();

    s.notifyReachability("offline");
    s.notifyReachability("online");
    vi.runAllTimers();
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("does not fire on online → offline", () => {
    const onResume = vi.fn();
    const s = createResumeScheduler(onResume, { initialReachability: "online" });

    s.notifyReachability("offline");
    vi.runAllTimers();
    expect(onResume).not.toHaveBeenCalled();
  });

  it("coalesces simultaneous app-activity and reconnect triggers into one resume", () => {
    const onResume = vi.fn();
    const s = createResumeScheduler(onResume, {
      initialAppState: "background",
      initialReachability: "offline",
    });

    // Coming back to the foreground: both fire in the same tick.
    s.notifyAppState("active");
    s.notifyReachability("online");
    vi.runAllTimers();
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("fires again for a later, separate reconnect", () => {
    const onResume = vi.fn();
    const s = createResumeScheduler(onResume, {
      initialAppState: "active",
      initialReachability: "online",
    });

    s.notifyReachability("offline");
    s.notifyReachability("online");
    vi.runAllTimers();

    s.notifyReachability("offline");
    s.notifyReachability("online");
    vi.runAllTimers();

    expect(onResume).toHaveBeenCalledTimes(2);
  });

  it("dispose cancels a pending resume and ignores later notifies", () => {
    const onResume = vi.fn();
    const s = createResumeScheduler(onResume, { initialAppState: "background" });

    s.notifyAppState("active");
    s.dispose();
    vi.runAllTimers();
    expect(onResume).not.toHaveBeenCalled();

    s.notifyAppState("background");
    s.notifyAppState("active");
    vi.runAllTimers();
    expect(onResume).not.toHaveBeenCalled();
  });
});


describe("screen refresh bursts", () => {
  it("runs one refresh at a time and preserves changes received during a refresh", async () => {
    const releases: Array<() => void> = [];
    let active = 0;
    let peak = 0;
    let calls = 0;
    const refresh = createRefreshQueue(async () => {
      calls++;
      peak = Math.max(peak, ++active);
      await new Promise<void>((resolve) => releases.push(resolve));
      active--;
    });
    const first = refresh();
    await Promise.resolve();
    const burst = Array.from({ length: 30 }, () => refresh());
    expect(calls).toBe(1);
    releases.shift()!();
    await vi.waitFor(() => expect(calls).toBe(2));
    // A mutation during the trailing read still needs a subsequent read.
    const last = refresh();
    releases.shift()!();
    await Promise.all([first, ...burst]);
    await vi.waitFor(() => expect(calls).toBe(3));
    releases.shift()!();
    await Promise.all([first, ...burst, last]);
    expect(peak).toBe(1);
    expect(calls).toBe(3);
  });

  it("recovers after a failed read without dropping the queued refresh", async () => {
    let fail!: (error: Error) => void;
    const load = vi.fn().mockImplementationOnce(() => new Promise<void>((_, reject) => { fail = reject; })).mockResolvedValue(undefined);
    const refresh = createRefreshQueue(load);
    const first = refresh();
    await Promise.resolve();
    const second = refresh();
    const results = Promise.allSettled([first, second]);
    fail(new Error("offline"));
    expect((await results).map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
    await refresh();
    expect(load).toHaveBeenCalledTimes(3);
  });
});

describe("queued grant polling", () => {
  it("polls in foreground, avoids overlapping work, recovers errors and stops", async () => {
    vi.useFakeTimers();
    let active = false;
    let release!: () => void;
    const refresh = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; })).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const stop = pollGrantResults(refresh, () => active);
    try {
      await vi.advanceTimersByTimeAsync(5000);
      expect(refresh).not.toHaveBeenCalled();
      active = true;
      await vi.advanceTimersByTimeAsync(5000);
      expect(refresh).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(15000);
      expect(refresh).toHaveBeenCalledTimes(1);
      release();
      await vi.advanceTimersByTimeAsync(10000);
      expect(refresh).toHaveBeenCalledTimes(3);
      active = false;
      await vi.advanceTimersByTimeAsync(5000);
      expect(refresh).toHaveBeenCalledTimes(3);
      stop(); active = true;
      await vi.advanceTimersByTimeAsync(10000);
      expect(refresh).toHaveBeenCalledTimes(3);
    } finally { stop(); vi.useRealTimers(); }
  });
});


it("keeps the last good snapshot and a successful action separate from a failed read", async () => {
  const snapshots: RefreshStatus[] = [];
  let server = ["original row"];
  let displayed: string[] = [];
  let available = true;
  const refresh = createTrackedRefresh(async () => {
    if (!available) throw new Error("Read unavailable");
    displayed = [...server];
  }, (status) => snapshots.push(status));

  await refresh();
  const previous = snapshots.at(-1)!;
  expect(previous).toMatchObject({ refreshing: false, failed: false });
  expect(previous.lastSuccess).toEqual(expect.any(String));

  server = ["original row", "saved action"];
  available = false;
  await expect(refresh()).resolves.toBeUndefined();
  expect(displayed).toEqual(["original row"]);
  expect(snapshots.at(-1)).toEqual({ ...previous, failed: true });
  await refresh();
  expect(snapshots.at(-2)).toEqual({ ...previous, failed: true, refreshing: true });
  expect(snapshots.at(-1)).toEqual({ ...previous, failed: true });

  available = true;
  await refresh();
  expect(displayed).toEqual(server);
  expect(snapshots.at(-1)).toMatchObject({ failed: false, refreshing: false, lastSuccess: expect.any(String) });
});

it("does not show a last successful refresh before the first successful load", async () => {
  const snapshots: RefreshStatus[] = [];
  const refresh = createTrackedRefresh(async () => { throw new Error("Read unavailable"); }, (status) => snapshots.push(status));
  await refresh();
  expect(snapshots.at(-1)).toEqual({ ...initialRefreshStatus, failed: true });
});
