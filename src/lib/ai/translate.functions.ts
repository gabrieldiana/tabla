import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { attachStaffSession } from "./staff-token";
const Input = z.object({ text: z.string().min(1).max(5000), language: z.enum(["am", "en", "ru"]), maxLength: z.number().int().min(1).max(5000) });
export const translateText = createServerFn({ method: "POST" })
  .middleware([attachStaffSession])
  .inputValidator((data: unknown) => Input.parse(data))
  .handler(async ({ data }) => {
    const { staffMayUseAi } = await import("./staff-auth.server");
    if (!(await staffMayUseAi(true))) return { ok: false as const, error: "forbidden" as const };
    const { translateFields } = await import("./translate.server");
    return translateFields(data);
  });
