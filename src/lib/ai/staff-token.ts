import { createMiddleware } from "@tanstack/react-start";
import { getSupabase, supabaseConfigured } from "@/lib/data/supabase-client";

/** Sends the signed-in staff member's session with a server function call (only when your own Supabase is connected). */
export const attachStaffSession = createMiddleware({ type: "function" }).client(async ({ next }) => {
  if (!supabaseConfigured()) return next();
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  return token ? next({ headers: { Authorization: `Bearer ${token}` } }) : next();
});
