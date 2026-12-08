// Stage 16 (AD-031): an attendant with "Pode cadastrar produtos" manages only
// the products sold only in their store, through the real API. Creates
// throwaway users and products (random password kept in memory only) and
// removes everything it created in afterAll.
import { existsSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const configured = Boolean(url && anonKey && serviceKey);

type Client = SupabaseClient<Database>;
type Store = { id: string; accepts_made_to_order: boolean };
const options = { auth: { persistSession: false, autoRefreshToken: false } };

const run = randomUUID().slice(0, 8);
const service = configured ? createClient<Database>(url!, serviceKey!, options) : null;
const created = { users: [] as string[], products: [] as string[], files: [] as string[] };

async function attendantOf(store: Store, canManageProducts: boolean): Promise<{ client: Client; userId: string }> {
  const email = `qa-products-${canManageProducts ? "on" : "off"}-${run}@cake67.test`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  created.users.push(data.user.id);

  const { error: staffError } = await service!.from("staff").insert({
    user_id: data.user.id,
    name: "QA produtos",
    role: "atendente",
    store_id: store.id,
    can_manage_products: canManageProducts,
  });
  if (staffError) throw staffError;

  const client = createClient<Database>(url!, anonKey!, options);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { client, userId: data.user.id };
}

function productRow(storeIds: string[], extra: Partial<Database["public"]["Tables"]["products"]["Insert"]> = {}) {
  return {
    slug: `qa-${run}-${randomUUID().slice(0, 6)}`,
    name: `QA produto ${run}`,
    category_id: categoryId,
    type: "vitrine" as const,
    price_cents: 500,
    store_ids: storeIds,
    active: false,
    ...extra,
  };
}

// Made as the service role: products the attendant must not touch.
async function serviceProduct(storeIds: string[]) {
  const { data, error } = await service!.from("products").insert(productRow(storeIds)).select("id").single();
  if (error) throw error;
  created.products.push(data.id);
  return data.id;
}

let store: Store;
let otherStore: Store;
let categoryId: string;
let manager: Client;
let plain: Client;
let ownId: string;

beforeAll(async () => {
  if (!configured) return;
  const { data: stores } = await service!.from("stores").select("id, accepts_made_to_order").order("sort");
  // Prefer a store without made-to-order (the Jeribá case); any store works.
  store = stores!.find((s) => !s.accepts_made_to_order) ?? stores![0];
  otherStore = stores!.find((s) => s.id !== store.id)!;
  const { data: category } = await service!.from("categories").select("id").eq("kind", "vitrine").limit(1).single();
  categoryId = category!.id;
  ({ client: manager } = await attendantOf(store, true));
  ({ client: plain } = await attendantOf(store, false));
});

afterAll(async () => {
  if (!configured) return;
  if (created.files.length) await service!.storage.from("produtos").remove(created.files);
  if (created.products.length) await service!.from("products").delete().in("id", created.products);
  // Deleting the auth user cascades to staff.
  for (const id of created.users) await service!.auth.admin.deleteUser(id);
});

describe.skipIf(!configured)("attendant who manages their store's products", () => {
  it("creates, reads and edits a product sold only in their store", async () => {
    const { data, error } = await manager.from("products").insert(productRow([store.id])).select("id").single();
    expect(error).toBeNull();
    ownId = data!.id;
    created.products.push(ownId);

    const { data: updated } = await manager.from("products").update({ price_cents: 650 }).eq("id", ownId).select("id, price_cents");
    expect(updated).toEqual([{ id: ownId, price_cents: 650 }]);
  });

  it("cannot create products of every store, another store or several stores", async () => {
    const attempts = await Promise.all([
      manager.from("products").insert(productRow([])),
      manager.from("products").insert(productRow([otherStore.id])),
      manager.from("products").insert(productRow([store.id, otherStore.id])),
    ]);
    for (const { error } of attempts) expect(error?.code).toBe("42501");
  });

  it("creates made-to-order products only where the store takes orders", async () => {
    const { data, error } = await manager
      .from("products")
      .insert(productRow([store.id], { type: "cento", min_qty: 25, step_qty: 25 }))
      .select("id")
      .maybeSingle();
    if (data) created.products.push(data.id);
    if (store.accepts_made_to_order) expect(error).toBeNull();
    else expect(error?.code).toBe("42501");
  });

  it("cannot move their product to other stores", async () => {
    const { error } = await manager.from("products").update({ store_ids: [] }).eq("id", ownId);
    expect(error?.code).toBe("42501");
  });

  it("does not see or change products of other stores or of every store", async () => {
    const otherId = await serviceProduct([otherStore.id]);
    const globalId = await serviceProduct([]);

    const { data: seen } = await manager.from("products").select("id").eq("id", otherId);
    expect(seen).toEqual([]);
    const { data: updated } = await manager.from("products").update({ price_cents: 1 }).in("id", [otherId, globalId]).select("id");
    expect(updated).toEqual([]);
    const { error: imageError } = await manager.from("product_images").insert({ product_id: globalId, path: `products/${globalId}/x.webp` });
    expect(imageError?.code).toBe("42501");
  });

  it("cannot delete products, not even their own", async () => {
    const { data } = await manager.from("products").delete().eq("id", ownId).select("id");
    expect(data).toEqual([]);
    const { error } = await manager.rpc("delete_product", { p_product_id: ownId });
    expect(error?.code).toBe("42501");
  });

  it("uploads photos only into their own product's folder", async () => {
    const globalId = await serviceProduct([]);
    const bytes = new Uint8Array([82, 73, 70, 70]);
    const ownPath = `products/${ownId}/${randomUUID()}.webp`;
    const { error: ownError } = await manager.storage.from("produtos").upload(ownPath, bytes, { contentType: "image/webp" });
    expect(ownError).toBeNull();
    created.files.push(ownPath);
    const { error: imageError } = await manager.from("product_images").insert({ product_id: ownId, path: ownPath });
    expect(imageError).toBeNull();

    const otherPath = `products/${globalId}/${randomUUID()}.webp`;
    const { error: otherError } = await manager.storage.from("produtos").upload(otherPath, bytes, { contentType: "image/webp" });
    expect(otherError).not.toBeNull();
    created.files.push(otherPath);
    const { error: seedError } = await manager.storage.from("produtos").upload(`seed/qa-${run}.webp`, bytes, { contentType: "image/webp" });
    expect(seedError).not.toBeNull();
    created.files.push(`seed/qa-${run}.webp`);
  });

  it("cannot change categories", async () => {
    const { error } = await manager.from("categories").insert({ slug: `qa-${run}`, name: "x", kind: "vitrine" });
    expect(error?.code).toBe("42501");
  });
});

describe.skipIf(!configured)("attendant without the option", () => {
  it("cannot create or edit products of their store", async () => {
    const { error } = await plain.from("products").insert(productRow([store.id]));
    expect(error?.code).toBe("42501");
    const { data } = await plain.from("products").update({ price_cents: 1 }).eq("id", ownId).select("id");
    expect(data).toEqual([]);
  });
});
