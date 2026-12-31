import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Every table, view, function and storage bucket the own-Supabase adapter uses must be
// prepared in database/migrations, so connecting your own Supabase needs no extra setup.
const root = path.resolve(__dirname, "../..");
const adapter = readFileSync(path.join(root, "src/lib/data/supabase-adapter.ts"), "utf8");
const dir = path.join(root, "database/migrations");
const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n").toLowerCase();

const used = (re: RegExp) => [...new Set([...adapter.matchAll(re)].map((m) => m[1] ?? ""))].filter(Boolean).sort();
const created = (re: RegExp) => new Set([...sql.matchAll(re)].map((m) => m[1] ?? ""));

describe("database placeholders", () => {
  it("has a table or view for everything the app reads and writes", () => {
    const tables = created(/create (?:table|(?:or replace )?view)(?: if not exists)? (?:public\.)?([a-z_]+)/g);
    const missing = used(/\.from\("([a-z_]+)"\)/g).filter((t) => !tables.has(t));
    expect(missing).toEqual([]);
  });

  it("has a database function for every action the app calls", () => {
    const functions = created(/create (?:or replace )?function (?:public\.)?([a-z_]+)/g);
    const missing = used(/\.rpc\("([a-z_]+)"/g).filter((f) => !functions.has(f));
    expect(missing).toEqual([]);
  });

  it("has storage for uploads and guest imports", () => {
    for (const bucket of ["restaurant-media", "guest-imports"]) {
      expect(adapter).toContain(`"${bucket}"`);
      expect(sql).toContain(`'${bucket}'`);
    }
  });
});
