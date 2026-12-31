import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { attachStaffSession } from "./staff-token";

/** Largest room image accepted (the app shrinks photos to about 1600 px before sending). */
export const MAX_IMAGE_CHARS = 6_000_000;

const Input = z.object({
  image: z.string().max(MAX_IMAGE_CHARS).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
  hint: z.string().max(500).default(""),
  lang: z.enum(["am", "en", "ru"]).default("en"),
});

export const suggestSeating = createServerFn({ method: "POST" })
  .middleware([attachStaffSession])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data }) => {
    const { staffMayUseAi } = await import("./staff-auth.server");
    if (!(await staffMayUseAi())) return { ok: false as const, error: "forbidden" as const };
    const { suggestSeatingFromImage } = await import("./floor-ai.server");
    return suggestSeatingFromImage({ image: data.image, hint: data.hint.trim(), lang: data.lang });
  });
