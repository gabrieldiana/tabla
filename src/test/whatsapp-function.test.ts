import { createHmac } from "node:crypto";
import { bookingTemplate, handle, type BookingMessage } from "../../supabase/functions/whatsapp/index";

const secretBytes = Buffer.from("tabla-test-secret");
const env = (name: string) =>
  ({
    WHATSAPP_ACCESS_TOKEN: "t",
    WHATSAPP_PHONE_NUMBER_ID: "123",
    WHATSAPP_SITE_URL: "https://tabla.example/",
    SEND_SMS_HOOK_SECRET: `v1,whsec_${secretBytes.toString("base64")}`,
  })[name];

const message: BookingMessage = {
  id: "1", token: "lock", kind: "confirmation", phone: "+37491000000", language: "am", restaurant: "Areni\nHouse",
  startsAt: "2026-11-20T15:00:00Z", timezone: "Asia/Yerevan", partySize: 4, manageToken: "abc",
};

const sent: { template: { name: string; language: { code: string }; components: unknown[] }; to: string }[] = [];
const send = (async (_url: unknown, init?: RequestInit) => {
  sent.push(JSON.parse(String(init?.body)));
  return Response.json({ messages: [{ id: "wamid.1" }] });
}) as typeof fetch;

describe("WhatsApp function", () => {
  beforeEach(() => sent.splice(0));

  it("sends Armenian-language guests the English template in the restaurant's time", () => {
    expect(bookingTemplate(message, "https://tabla.example/")).toEqual({
      template: "tabla_booking_confirmation",
      language: "en",
      values: ["Areni House", "20/11/2026", "19:00", "4", "https://tabla.example/m/abc"],
    });
    expect(bookingTemplate({ ...message, kind: "cancellation", language: "ru" }, "x").values).toHaveLength(4);
  });

  it("sends queued messages only with the database key and records the result", async () => {
    const calls: [string, Record<string, unknown>][] = [];
    let queue: BookingMessage[] = [message];
    const rpc = async (name: string, args: Record<string, unknown>) => {
      calls.push([name, args]);
      if (name === "verify_whatsapp_worker_key") return args["_key"] === "good";
      if (name === "claim_whatsapp_message") return queue.shift() ?? null;
      return null;
    };
    const request = (key: string) => new Request("https://f/whatsapp", { method: "POST", headers: { "x-whatsapp-worker-key": key }, body: "{}" });
    expect((await handle(request("bad"), env, rpc, send)).status).toBe(401);
    expect(sent).toHaveLength(0);
    expect(await (await handle(request("good"), env, rpc, send)).json()).toEqual({ sent: 1, failed: 0 });
    expect(calls).toContainEqual(["finish_whatsapp_message", { _id: "1", _token: "lock", _result: "sent", _provider_id: "wamid.1" }]);
  });

  it("delivers a sign-in code only for a signed Supabase hook call", async () => {
    const body = JSON.stringify({ user: { user_metadata: { language: "ru" } }, sms: { otp: "123456", phone: "37491000000" } });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", secretBytes).update(`m1.${timestamp}.${body}`).digest("base64");
    const request = (sig: string) =>
      new Request("https://f/whatsapp", { method: "POST", headers: { "webhook-id": "m1", "webhook-timestamp": timestamp, "webhook-signature": `v1,${sig}` }, body });
    const rpc = async () => null;
    expect((await handle(request(Buffer.from("wrong").toString("base64")), env, rpc, send)).status).toBe(401);
    expect((await handle(request(signature), env, rpc, send)).status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "37491000000", template: { name: "tabla_otp", language: { code: "ru" } } });
    expect(sent[0]?.template.components).toHaveLength(2);
  });
});
