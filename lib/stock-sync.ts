// Client-side write queue for one stock row (one product in one store).
//
// Quick taps on +/− are summed and sent as one adjustment after a short pause,
// and a typed quantity is sent as an absolute value. Writes for the row go out
// one at a time, in order, so the database never sees them reordered. The
// shown number is optimistic while anything is queued or in flight; once the
// row is idle it is exactly what the database last returned.

export type StockOp = { kind: "delta"; delta: number } | { kind: "set"; quantity: number };
export type StockOpResult = { ok: boolean; quantity?: number; message?: string };
export type StockView = { shown: number; saving: boolean; error: string | null };

type Options = {
  quantity: number;
  send: (op: StockOp) => Promise<StockOpResult>;
  onChange: (view: StockView) => void;
  delayMs?: number;
};

export const STOCK_BATCH_MS = 400;
const FAILED = "Não foi possível salvar. Tente de novo.";

export class StockSync {
  private confirmed: number;
  private optimistic: number | null = null;
  private queued = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ops: StockOp[] = [];
  private running = false;
  private error: string | null = null;
  private readonly send: Options["send"];
  private readonly onChange: Options["onChange"];
  private readonly delayMs: number;

  constructor({ quantity, send, onChange, delayMs = STOCK_BATCH_MS }: Options) {
    this.confirmed = quantity;
    this.send = send;
    this.onChange = onChange;
    this.delayMs = delayMs;
  }

  view(): StockView {
    return { shown: this.optimistic ?? this.confirmed, saving: !this.idle(), error: this.error };
  }

  // +1 / −1 tap. Never goes below zero on screen.
  bump(delta: number) {
    const next = this.view().shown + delta;
    if (next < 0) return;
    this.error = null;
    this.optimistic = next;
    this.queued += delta;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delayMs);
    this.emit();
  }

  // Typed quantity. Replaces taps that were not sent yet.
  set(quantity: number) {
    this.error = null;
    this.cancelTimer();
    this.queued = 0;
    this.ops = [{ kind: "set", quantity }];
    this.optimistic = quantity;
    this.emit();
    void this.pump();
  }

  // Sends pending taps now (the pause ended, or the row is going away).
  flush() {
    this.cancelTimer();
    if (this.queued !== 0) {
      this.ops.push({ kind: "delta", delta: this.queued });
      this.queued = 0;
    }
    void this.pump();
    this.settle();
  }

  // A fresh server render (someone else's change). Ignored while busy: the
  // row's own write returns the database value anyway.
  adopt(quantity: number) {
    if (!this.idle() || quantity === this.confirmed) return;
    this.confirmed = quantity;
    this.emit();
  }

  private idle() {
    return !this.running && this.ops.length === 0 && this.queued === 0 && this.timer === null;
  }

  private cancelTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async pump() {
    if (this.running) return;
    const op = this.ops.shift();
    if (!op) return;
    this.running = true;
    try {
      const result = await this.send(op);
      if (result.ok && result.quantity !== undefined) this.confirmed = result.quantity;
      else this.error = result.message ?? FAILED;
    } catch {
      this.error = FAILED;
    }
    this.running = false;
    if (this.ops.length > 0) {
      void this.pump();
      return;
    }
    this.settle();
  }

  private settle() {
    if (this.idle()) this.optimistic = null;
    this.emit();
  }

  private emit() {
    this.onChange(this.view());
  }
}
