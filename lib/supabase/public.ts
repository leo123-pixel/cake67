import "server-only";
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cached } from "@/lib/catalog-cache";
import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";

// A refresh that takes longer than this gives up; the old value keeps serving.
const CATALOG_TIMEOUT_MS = 10_000;

type Snapshot = { status: number; statusText: string; headers: [string, string][]; body: string };

// An error answer is handed to the caller but never cached.
class UncachedAnswer extends Error {
  constructor(readonly snapshot: Snapshot) {
    super(`HTTP ${snapshot.status}`);
  }
}

function toResponse(snapshot: Snapshot) {
  return new Response(snapshot.body, {
    status: snapshot.status,
    statusText: snapshot.statusText,
    headers: snapshot.headers,
  });
}

function requestUrl(input: RequestInfo | URL) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

// Catalog reads (GET: tables and STABLE rpcs called with { get: true }) go
// through the in-memory catalog cache. Anything else (order rpcs are POST) is
// never cached.
const catalogFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "GET") return fetch(input, { ...init, cache: "no-store" });

  const headers = new Headers(init?.headers);
  // .single() and count options change the answer for the same URL.
  const key = `${requestUrl(input)}|${headers.get("accept") ?? ""}|${headers.get("prefer") ?? ""}`;
  try {
    const snapshot = await cached(key, async (): Promise<Snapshot> => {
      const res = await fetch(input, { ...init, cache: "no-store", signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS) });
      const answer = {
        status: res.status,
        statusText: res.statusText,
        headers: [...res.headers.entries()],
        body: await res.text(),
      };
      if (!res.ok) throw new UncachedAnswer(answer);
      return answer;
    });
    return toResponse(snapshot);
  } catch (error) {
    if (error instanceof UncachedAnswer) return toResponse(error.snapshot);
    throw error;
  }
};

// Anonymous client for the public site: never carries a staff session, so a
// signed-in admin browsing the site sees exactly what customers see.
// connection() keeps the calling route dynamic; the data itself is cached above.
export async function createPublicClient() {
  await connection();
  const { supabaseUrl, supabaseAnonKey } = publicEnv();
  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: catalogFetch },
  });
}
