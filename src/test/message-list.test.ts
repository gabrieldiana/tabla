import { expect, it } from "vitest";
import { messagePage } from "@/lib/domain/message-list";

const messages = Array.from({ length: 32 }, (_, id) => ({ id, channel: "sms" as const, kind: "reminder" as const, sendAt: new Date(2026, 11, 27, 12).toISOString() }));

it("shows 15 messages per page and keeps the final two without truncating history", () => {
  expect(messagePage(messages, {}).list.map((m) => m.id)).toEqual(Array.from({ length: 15 }, (_, i) => i));
  expect(messagePage(messages, { page: 2 }).list.map((m) => m.id)).toEqual(Array.from({ length: 15 }, (_, i) => i + 15));
  expect(messagePage(messages, { page: 3 }).list.map((m) => m.id)).toEqual([30, 31]);
  expect(messagePage(messages, { page: 99 }).page).toBe(3);
  expect(messagePage(messages, { page: -1 }).page).toBe(1);
});

it("filters on message date inclusively and combines date, channel and type", () => {
  const items = [
    ...messages,
    { id: 32, channel: "email" as const, kind: "reminder" as const, sendAt: new Date(2026, 11, 27, 23, 59).toISOString() },
    { id: 33, channel: "sms" as const, kind: "confirmation" as const, sendAt: new Date(2026, 11, 28, 0).toISOString() },
    { id: 34, channel: "sms" as const, kind: "reminder" as const, sendAt: new Date(2026, 11, 26, 23, 59).toISOString() },
  ];
  expect(messagePage(items, { from: "2026-12-27", to: "2026-12-27" }).total).toBe(33);
  expect(messagePage(items, { from: "2026-12-27", to: "2026-12-28", channel: "sms", kind: "reminder" }).total).toBe(32);
  expect(messagePage(items, { from: "2026-12-29", page: 2 })).toMatchObject({ total: 0, page: 1, pages: 1, list: [] });
});