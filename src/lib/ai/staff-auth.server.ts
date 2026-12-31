// Who may use paid server features (such as AI seating). In the demo (no Supabase configured) everyone in the
// preview may; once your own Supabase is connected only signed-in owners and managers may.
import { createClient } from "@supabase/supabase-js";
import { getRequestHeader } from "@tanstack/react-start/server";

export async function staffMayUseAi(allowPlatformAdmin = false): Promise<boolean> {
  const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return true; // demo mode
  const auth = getRequestHeader("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return false;
  const db = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: user } = await db.auth.getUser(token);
  if (!user.user) return false;
  if (allowPlatformAdmin) {
    const { data: admin } = await db.rpc("is_platform_admin");
    if (admin === true) return true;
  }
  const { data } = await db.from("restaurant_members").select("role").eq("user_id", user.user.id).in("role", ["owner", "manager"]).limit(1);
  return (data ?? []).length > 0;
}
