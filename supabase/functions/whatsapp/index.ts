// Tabla's WhatsApp sender. One endpoint, two callers:
//  * Supabase Auth "Send SMS" hook: delivers phone sign-in codes with the tabla_otp template.
//  * The database minute job (migration 0056): sends queued booking messages.
// Secrets: WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, SEND_SMS_HOOK_SECRET, WHATSAPP_SITE_URL.
// Deploy with "Verify JWT" off: each caller is authenticated below.

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void } | undefined;

export type Env = (name: string) => string | undefined;
type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export class DeliveryError extends Error {
  constructor(readonly retryable: boolean) {
    super("WhatsApp delivery failed");
  }
}

const PHONE = /^\+[1-9]\d{7,14}$/;
const clean = (value: string) => value.replace(/\s+/g, " ").trim();

export async function sendTemplate(
  env: Env,
  phone: string,
  template: string,
  language: "en" | "ru",
  values: string[],
  code?: string,
  send: typeof fetch = fetch,
): Promise<string> {
  const token = env("WHATSAPP_ACCESS_TOKEN");
  const sender = env("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !sender || !PHONE.test(phone) || values.some((v) => !v)) throw new DeliveryError(false);
  const components: object[] = [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }];
  if (code) components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] });
  let response: Response;
  try {
    response = await send(`https://graph.facebook.com/v22.0/${sender}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone.slice(1),
        type: "template",
        template: { name: template, language: { code: language }, components },
      }),
      signal: AbortSignal.timeout(4_000),
    });
  } catch {
    throw new DeliveryError(true);
  }
  const result = (await response.json().catch(() => null)) as { messages?: { id?: unknown }[]; error?: { code?: unknown } } | null;
  if (!response.ok) {
    // Never log the recipient or the code.
    console.error("WhatsApp rejected a message", { status: response.status, code: result?.error?.code, template, language });
    throw new DeliveryError(response.status === 429 || response.status >= 500);
  }
  const id = result?.messages?.[0]?.id;
  if (typeof id !== "string") throw new DeliveryError(true);
  return id;
}

export type BookingMessage = {
  id: string;
  token: string;
  kind: "confirmation" | "change" | "cancellation" | "reminder";
  phone: string;
  language: string;
  restaurant: string;
  startsAt: string;
  timezone: string;
  partySize: number;
  manageToken: string;
};

const TEMPLATE: Record<BookingMessage["kind"], string> = {
  confirmation: "tabla_booking_confirmation",
  change: "tabla_booking_changed",
  cancellation: "tabla_booking_cancelled",
  reminder: "tabla_booking_reminder",
};

export function bookingTemplate(m: BookingMessage, siteUrl: string) {
  // Meta has no Armenian templates, so Armenian-language guests get the English one.
  const language = m.language === "ru" ? ("ru" as const) : ("en" as const);
  const locale = language === "ru" ? "ru-RU" : "en-GB";
  const start = new Date(m.startsAt);
  const values = [
    clean(m.restaurant),
    start.toLocaleDateString(locale, { timeZone: m.timezone, day: "2-digit", month: "2-digit", year: "numeric" }),
    start.toLocaleTimeString(locale, { timeZone: m.timezone, hour: "2-digit", minute: "2-digit", hour12: false }),
    String(m.partySize),
  ];
  if (m.kind !== "cancellation") values.push(`${siteUrl.replace(/\/+$/, "")}/m/${encodeURIComponent(m.manageToken)}`);
  return { template: TEMPLATE[m.kind], language, values };
}

export async function sendQueued(env: Env, rpc: Rpc, send: typeof fetch = fetch) {
  const siteUrl = env("WHATSAPP_SITE_URL");
  if (!siteUrl) throw new Error("WHATSAPP_SITE_URL is not set");
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < 10; i++) {
    const m = (await rpc("claim_whatsapp_message", {})) as BookingMessage | null;
    if (!m) break;
    const finish = (result: string, providerId: string | null = null) =>
      rpc("finish_whatsapp_message", { _id: m.id, _token: m.token, _result: result, _provider_id: providerId });
    try {
      const t = bookingTemplate(m, siteUrl);
      const providerId = await sendTemplate(env, m.phone, t.template, t.language, t.values, undefined, send);
      await finish("sent", providerId);
      sent++;
    } catch (error) {
      await finish(error instanceof DeliveryError && error.retryable ? "retry" : "failed");
      failed++;
    }
  }
  return { sent, failed };
}

/** Standard Webhooks signature, as used by Supabase Auth hooks. */
export async function verifyHook(secret: string, headers: Headers, body: string, now = Date.now()): Promise<boolean> {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestamp || !signatures || !(Math.abs(now / 1000 - Number(timestamp)) <= 300)) return false;
  const raw = Uint8Array.from(atob(secret.replace(/^v1,/, "").replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const data = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
  for (const part of signatures.split(" ")) {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) continue;
    const signature = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    if (await crypto.subtle.verify("HMAC", key, signature, data)) return true;
  }
  return false;
}

export async function handle(request: Request, env: Env, rpc: Rpc, send: typeof fetch = fetch): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const body = await request.text();

  const workerKey = request.headers.get("x-whatsapp-worker-key");
  if (workerKey) {
    if ((await rpc("verify_whatsapp_worker_key", { _key: workerKey })) !== true) return new Response("Unauthorized", { status: 401 });
    return Response.json(await sendQueued(env, rpc, send));
  }

  const secret = env("SEND_SMS_HOOK_SECRET");
  if (!secret || !(await verifyHook(secret, request.headers, body))) return new Response("Unauthorized", { status: 401 });
  const hookError = (status: number, message: string) => Response.json({ error: { http_code: status, message } }, { status });
  const event = JSON.parse(body) as { user?: { phone?: string; user_metadata?: { language?: string } }; sms?: { otp?: string; phone?: string } };
  const number = event.sms?.phone || event.user?.phone;
  const otp = event.sms?.otp;
  if (!number || !otp) return hookError(400, "Missing phone or code");
  const language = event.user?.user_metadata?.language === "ru" ? "ru" : "en";
  try {
    await sendTemplate(env, `+${number.replace(/^\+/, "")}`, "tabla_otp", language, [otp], otp, send);
  } catch {
    return hookError(502, "Could not send the code by WhatsApp");
  }
  return Response.json({});
}

if (typeof Deno !== "undefined") {
  const env: Env = (name) => Deno.env.get(name);
  const rpc: Rpc = async (name, args) => {
    const key = env("SUPABASE_SERVICE_ROLE_KEY")!;
    const response = await fetch(new URL(`/rest/v1/rpc/${name}`, env("SUPABASE_URL")), {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Database call ${name} failed`);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
  Deno.serve(async (request) => {
    try {
      return await handle(request, env, rpc);
    } catch (error) {
      console.error("WhatsApp function failed", error instanceof Error ? error.message : "");
      return new Response("WhatsApp function failed", { status: 500 });
    }
  });
}
