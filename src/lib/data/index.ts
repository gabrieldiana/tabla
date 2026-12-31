import type { Repository } from "./repository";
import { demoRepository } from "./demo-adapter";
import { supabaseRepository } from "./supabase-adapter";
import { supabaseConfigured } from "./supabase-client";
import { DEMO_RESTAURANT_ID } from "./demo-seed";

/** Demo data until your own Supabase keys are set in the environment. */
export function repo(): Repository {
  return supabaseConfigured() ? supabaseRepository : demoRepository;
}

/** Only the built-in sample restaurant is a demo; restaurants created from scratch are real clients. */
export const isDemoRestaurant = (restaurantId: string | undefined) =>
  repo().mode === "demo" && restaurantId === DEMO_RESTAURANT_ID;

export * from "./repository";
