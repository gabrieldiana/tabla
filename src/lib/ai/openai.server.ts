// Server only: calls the OpenAI Responses API with your own OPENAI_API_KEY.
export class AiError extends Error {
  constructor(
    readonly reason: "busy" | "credits" | "unreadable" | "failed",
    detail: string,
  ) {
    super(detail);
  }
}

type OpenAiReply = {
  status?: string;
  error?: { code?: string } | null;
  output?: { type: string; content?: { type: string; text?: string }[] }[];
};

/** Returns the reply text, or "" when the model did not finish a usable answer. */
export async function askOpenAi(request: Record<string, unknown>): Promise<string> {
  const key = process.env["OPENAI_API_KEY"];
  if (!key) throw new AiError("failed", "OPENAI_API_KEY is not set");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env["OPENAI_MODEL"] || "gpt-6.1-sol",
      store: false,
      ...request,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const reply = (await response.json().catch(() => ({}))) as OpenAiReply;
  if (!response.ok) {
    const code = reply.error?.code ?? "";
    const detail = `OpenAI ${response.status} ${code}`;
    if (code === "insufficient_quota") throw new AiError("credits", detail);
    if (response.status === 429) throw new AiError("busy", detail);
    if (code.includes("content_policy") || code === "content_filter")
      throw new AiError("unreadable", detail);
    throw new AiError("failed", detail);
  }
  if (reply.status !== "completed") return "";
  return (reply.output ?? [])
    .flatMap((item) => item.content ?? [])
    .map((part) => (part.type === "output_text" ? (part.text ?? "") : ""))
    .join("");
}
