import { afterEach, describe, expect, it, vi } from "vitest";
import { askOpenAi } from "@/lib/ai/openai.server";

const reply = (status: number, body: unknown) => {
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("OpenAI requests", () => {
  it("joins the text of a completed reply and ignores other output", async () => {
    reply(200, {
      status: "completed",
      output: [
        { type: "reasoning" },
        { type: "message", content: [{ type: "output_text", text: '{"a":1}' }] },
      ],
    });
    await expect(askOpenAi({})).resolves.toBe('{"a":1}');
  });

  it("returns nothing for an unfinished reply", async () => {
    reply(200, {
      status: "incomplete",
      output: [{ type: "message", content: [{ type: "output_text", text: "{" }] }],
    });
    await expect(askOpenAi({})).resolves.toBe("");
  });

  it("tells an empty balance apart from a rate limit", async () => {
    reply(429, { error: { code: "insufficient_quota" } });
    await expect(askOpenAi({})).rejects.toMatchObject({ reason: "credits" });
    reply(429, { error: { code: "rate_limit_exceeded" } });
    await expect(askOpenAi({})).rejects.toMatchObject({ reason: "busy" });
  });

  it("does not call OpenAI without a key", async () => {
    const request = vi.fn();
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubGlobal("fetch", request);
    await expect(askOpenAi({})).rejects.toMatchObject({ reason: "failed" });
    expect(request).not.toHaveBeenCalled();
  });
});
