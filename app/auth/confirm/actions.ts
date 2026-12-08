"use server";

import { redirect } from "next/navigation";
import { confirmDestination, isAuthLinkType } from "@/lib/auth-links";
import { createClient } from "@/lib/supabase/server";

// Uses the one-time token only on a POST from the button, so link previews
// (WhatsApp, Gmail, browser prefetch) that only GET the page do not burn it.
export async function confirmLink(formData: FormData) {
  const tokenHash = formData.get("token_hash");
  const type = formData.get("type");
  const next = formData.get("next");

  if (typeof tokenHash === "string" && tokenHash && isAuthLinkType(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect(confirmDestination(typeof next === "string" ? next : null));
    console.warn("verifyOtp failed:", error.message);
  }

  redirect("/admin/login?erro=link");
}
