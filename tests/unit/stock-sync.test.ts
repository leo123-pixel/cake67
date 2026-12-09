import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STOCK_BATCH_MS, StockSync, type StockOp, type StockOpResult, type StockView } from "@/lib/stock-sync";

type Pending = { op: StockOp; resolve: (r: StockOpResult) => void; reject: (e: unknown) => void };

function setup(quantity = 5) {
  const calls: Pending[] = [];
  const views: StockView[] = [];
  const sync = new StockSync({
    quantity,
    send: (op) => new Promise((resolve, reject) => calls.push({ op, resolve, reject })),
    onChange: (v) => views.push(v),
  });
  return { sync, calls, views, last: () => views.at(-1) ?? sync.view() };
}

const tick = () => new Promise<void>((r) => queueMicrotask(r)).then(() => undefined);
async function settle() {
  for (let i = 0; i < 5; i++) await tick();
}

describe("StockSync", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sums quick taps into one adjustment after the pause", async () => {
    const { sync, calls, last } = setup(5);
    sync.bump(-1);
    sync.bump(-1);
    sync.bump(-1);
    expect(last()).toEqual({ shown: 2, saving: true, error: null });
    expect(calls).toHaveLength(0);

    vi.advanceTimersByTime(STOCK_BATCH_MS);
    expect(calls.map((c) => c.op)).toEqual([{ kind: "delta", delta: -3 }]);

    calls[0].resolve({ ok: true, quantity: 2 });
    await settle();
    expect(last()).toEqual({ shown: 2, saving: false, error: null });
  });

  it("each tap restarts the pause", () => {
    const { sync, calls } = setup(5);
    sync.bump(1);
    vi.advanceTimersByTime(STOCK_BATCH_MS - 1);
    sync.bump(1);
    vi.advanceTimersByTime(STOCK_BATCH_MS - 1);
    expect(calls).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(calls.map((c) => c.op)).toEqual([{ kind: "delta", delta: 2 }]);
  });

  it("taps that cancel out send nothing", async () => {
    const { sync, calls, last } = setup(5);
    sync.bump(1);
    sync.bump(-1);
    vi.advanceTimersByTime(STOCK_BATCH_MS);
    await settle();
    expect(calls).toHaveLength(0);
    expect(last()).toEqual({ shown: 5, saving: false, error: null });
  });

  it("never shows below zero", () => {
    const { sync, last } = setup(1);
    sync.bump(-1);
    sync.bump(-1);
    expect(last().shown).toBe(0);
  });

  it("sends one write at a time, in order", async () => {
    const { sync, calls, last } = setup(5);
    sync.bump(1);
    vi.advanceTimersByTime(STOCK_BATCH_MS);
    sync.bump(1);
    vi.advanceTimersByTime(STOCK_BATCH_MS);
    expect(calls).toHaveLength(1);
    expect(last().shown).toBe(7);

    calls[0].resolve({ ok: true, quantity: 6 });
    await settle();
    expect(calls.map((c) => c.op)).toEqual([
      { kind: "delta", delta: 1 },
      { kind: "delta", delta: 1 },
    ]);
    expect(last()).toEqual({ shown: 7, saving: true, error: null });

    calls[1].resolve({ ok: true, quantity: 7 });
    await settle();
    expect(last()).toEqual({ shown: 7, saving: false, error: null });
  });

  it("a typed quantity replaces taps not sent yet", async () => {
    const { sync, calls, last } = setup(5);
    sync.bump(1);
    sync.set(12);
    vi.advanceTimersByTime(STOCK_BATCH_MS * 2);
    expect(calls.map((c) => c.op)).toEqual([{ kind: "set", quantity: 12 }]);
    calls[0].resolve({ ok: true, quantity: 12 });
    await settle();
    expect(last()).toEqual({ shown: 12, saving: false, error: null });
  });

  it("taps after a typed quantity build on it", async () => {
    const { sync, calls, last } = setup(5);
    sync.set(10);
    sync.bump(-1);
    expect(last().shown).toBe(9);
    calls[0].resolve({ ok: true, quantity: 10 });
    await settle();
    vi.advanceTimersByTime(STOCK_BATCH_MS);
    expect(calls.map((c) => c.op)).toEqual([
      { kind: "set", quantity: 10 },
      { kind: "delta", delta: -1 },
    ]);
  });

  it("shows the database value and the error when a write fails", async () => {
    const { sync, calls, last } = setup(5);
    sync.bump(1);
    vi.advanceTimersByTime(STOCK_BATCH_MS);
    calls[0].resolve({ ok: false, message: "Você não pode mexer no estoque desta loja." });
    await settle();
    expect(last()).toEqual({ shown: 5, saving: false, error: "Você não pode mexer no estoque desta loja." });

    sync.bump(1);
    expect(last().error).toBeNull();
  });

  it("a thrown error also falls back to the database value", async () => {
    const { sync, calls, last } = setup(5);
    sync.set(8);
    calls[0].reject(new Error("network"));
    await settle();
    expect(last()).toEqual({ shown: 5, saving: false, error: "Não foi possível salvar. Tente de novo." });
  });

  it("flush sends pending taps right away (row leaving the page)", () => {
    const { sync, calls } = setup(5);
    sync.bump(1);
    sync.flush();
    expect(calls.map((c) => c.op)).toEqual([{ kind: "delta", delta: 1 }]);
    vi.advanceTimersByTime(STOCK_BATCH_MS);
    expect(calls).toHaveLength(1);
  });

  it("adopts a server refresh only when idle", async () => {
    const { sync, calls, last } = setup(5);
    sync.adopt(9);
    expect(last().shown).toBe(9);

    sync.bump(1);
    sync.adopt(3);
    expect(last().shown).toBe(10);
    vi.advanceTimersByTime(STOCK_BATCH_MS);
    calls[0].resolve({ ok: true, quantity: 10 });
    await settle();
    expect(last()).toEqual({ shown: 10, saving: false, error: null });
  });
});
