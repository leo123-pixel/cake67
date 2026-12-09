import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cached, catalogCacheSize, clearCatalogCache, FRESH_MS, LOAD_TIMEOUT_MS, RETRY_MS, STALE_MS } from "@/lib/catalog-cache";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("catalog cache", () => {
  beforeEach(() => {
    clearCatalogCache();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("loads once for many concurrent readers", async () => {
    const gate = deferred<string>();
    const load = vi.fn(() => gate.promise);
    const readers = Array.from({ length: 200 }, () => cached("k", load));
    gate.resolve("v1");
    expect(await Promise.all(readers)).toEqual(Array(200).fill("v1"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("serves the cached value while fresh", async () => {
    const load = vi.fn(async () => "v1");
    await cached("k", load);
    vi.advanceTimersByTime(FRESH_MS - 1);
    expect(await cached("k", load)).toBe("v1");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps a null value (no own delivery) cached", async () => {
    const load = vi.fn(async () => null);
    await cached("k", load);
    expect(await cached("k", load)).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("when stale, serves the old value and refreshes once in the background", async () => {
    await cached("k", async () => "v1");
    vi.advanceTimersByTime(FRESH_MS + 1);

    const gate = deferred<string>();
    const load = vi.fn(() => gate.promise);
    const answers = await Promise.all(Array.from({ length: 500 }, () => cached("k", load)));
    expect(answers).toEqual(Array(500).fill("v1"));
    expect(load).toHaveBeenCalledTimes(1);

    gate.resolve("v2");
    await vi.waitFor(async () => expect(await cached("k", load)).toBe("v2"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps the old value when a refresh fails and waits before retrying", async () => {
    await cached("k", async () => "v1");
    vi.advanceTimersByTime(FRESH_MS + 1);

    const failing = vi.fn(async () => {
      throw new Error("522");
    });
    expect(await cached("k", failing)).toBe("v1");
    await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
    for (let i = 0; i < 100; i++) expect(await cached("k", failing)).toBe("v1");
    expect(failing).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(RETRY_MS + 1);
    expect(await cached("k", failing)).toBe("v1");
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it("after a failed first load, fails fast for RETRY_MS and then loads again", async () => {
    await expect(cached("k", async () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    const load = vi.fn(async () => "v1");
    for (let i = 0; i < 100; i++) await expect(cached("k", load)).rejects.toThrow("down");
    expect(load).not.toHaveBeenCalled();

    vi.advanceTimersByTime(RETRY_MS + 1);
    expect(await cached("k", load)).toBe("v1");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a load that never answers times out and frees the key", async () => {
    await cached("k", async () => "v1");
    vi.advanceTimersByTime(FRESH_MS + 1);

    const hanging = vi.fn(() => new Promise<string>(() => {}));
    expect(await cached("k", hanging)).toBe("v1");
    await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS + 1);
    expect(console.error).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(RETRY_MS + 1);
    const load = vi.fn(async () => "v2");
    expect(await cached("k", load)).toBe("v1");
    await vi.waitFor(async () => expect(await cached("k", load)).toBe("v2"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a first load that never answers fails every waiting reader after the timeout", async () => {
    const readers = Array.from({ length: 50 }, () => cached("k", () => new Promise<string>(() => {})));
    const settled = Promise.allSettled(readers);
    await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS + 1);
    const results = await settled;
    expect(results.every((r) => r.status === "rejected")).toBe(true);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it("gives up on an old value after STALE_MS", async () => {
    await cached("k", async () => "v1");
    vi.advanceTimersByTime(STALE_MS + 1);
    const gate = deferred<string>();
    const reader = cached("k", () => gate.promise);
    gate.resolve("v2");
    expect(await reader).toBe("v2");
  });

  it("clearCatalogCache makes the next read load again", async () => {
    const load = vi.fn(async () => "v1");
    await cached("k", load);
    clearCatalogCache();
    expect(catalogCacheSize()).toBe(0);
    await cached("k", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps keys apart", async () => {
    expect(await cached("a", async () => 1)).toBe(1);
    expect(await cached("b", async () => 2)).toBe(2);
    expect(await cached("a", async () => 3)).toBe(1);
  });
});
