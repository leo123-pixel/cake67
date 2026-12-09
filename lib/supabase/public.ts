import "server-only";
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import type { Database } from "@/lib/database.types";
import { publicEnv } from "@/lib/env";

// Tag on every cached catalog read. Panel actions and checkout call
// revalidateTag(CATALOG_TAG) so a change shows up on the next visit.
export const CATALOG_TAG = "catalog";
// Upper bound for changes that skip the app (stock released by an expired
// order, edits made straight in the database).
const CATALOG_SECONDS = 60;

// Catalog reads (GET: tables and STABLE rpcs called with { get: true }) go
// through the Next data cache, so a traffic spike hits the database once a
// minute instead of once per visit. Anything else (order rpcs are POST) is
// never cached. create_checkout still checks stock and price in the database.
const catalogFetch: typeof fetch = (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "GET") return fetch(input, { ...init, cache: "no-store" });
  return fetch(input, { ...init, next: { revalidate: CATALOG_SECONDS, tags: [CATALOG_TAG] } });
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
