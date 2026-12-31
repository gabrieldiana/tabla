import type { OutboxMessage } from "./types";
import { atMinutes, dateKey } from "./time";

export const MESSAGE_PAGE_SIZE = 15;

export function messageDate(value?: string): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(atMinutes(value, 0)) === value ? value : undefined;
}

export function messagePage<T extends Pick<OutboxMessage, "channel" | "kind" | "sendAt">>(
  messages: T[], filters: { channel?: string | undefined; kind?: string | undefined; from?: string | undefined; to?: string | undefined; page?: number | undefined },
) {
  const from = messageDate(filters.from);
  const to = messageDate(filters.to);
  const filtered = messages.filter((m) => {
    const day = dateKey(new Date(m.sendAt));
    return (!filters.channel || m.channel === filters.channel) && (!filters.kind || m.kind === filters.kind)
      && (!from || day >= from) && (!to || day <= to);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / MESSAGE_PAGE_SIZE));
  const requested = filters.page ?? 1;
  const page = Math.max(1, Math.min(pages, Number.isFinite(requested) ? Math.trunc(requested) : 1));
  const start = (page - 1) * MESSAGE_PAGE_SIZE;
  return { list: filtered.slice(start, start + MESSAGE_PAGE_SIZE), total: filtered.length, pages, page, start };
}