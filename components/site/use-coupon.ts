"use client";

import { useEffect, useState } from "react";
import { quoteCoupon, type CouponPart, type CouponQuote } from "@/app/(site)/actions";

export type CouponParts = { ready?: CouponPart; made?: CouponPart };

export type CouponState =
  | { status: "idle" }
  | { status: "loading"; code: string }
  | { status: "ok"; code: string; quote: Extract<CouponQuote, { ok: true }> }
  | { status: "error"; code: string; message: string };

// Stage 21 (AD-037): the coupon the customer applied, checked by the database
// again whenever the cart parts, stores or fulfillment change. Stale answers
// are ignored.
export function useCoupon(code: string | null, parts: CouponParts): CouponState {
  const signature = code && (parts.ready || parts.made) ? JSON.stringify([code, parts]) : null;
  const [state, setState] = useState<CouponState>({ status: "idle" });

  useEffect(() => {
    if (!signature) return;
    const [current, currentParts] = JSON.parse(signature) as [string, CouponParts];
    let active = true;
    setState({ status: "loading", code: current });
    quoteCoupon(current, currentParts)
      .then((quote) => {
        if (!active) return;
        setState(quote.ok ? { status: "ok", code: quote.code, quote } : { status: "error", code: current, message: quote.message });
      })
      .catch(() => {
        if (active) setState({ status: "error", code: current, message: "Sem conexão. Tente de novo." });
      });
    return () => {
      active = false;
    };
  }, [signature]);

  return signature ? state : { status: "idle" };
}
