import { maxAchievableScore, questionSchema, scoreResponse } from "@tapioo/shared";
import { Hono } from "hono";
import { z } from "zod";

const previewBody = z.object({
  questions: z.array(questionSchema).min(1),
  answers: z.record(z.string(), z.unknown()).default({}),
});

/** Lets the editor show the live score and warn when weights cap it below 5. */
export const scoring = new Hono().post("/scoring/preview", async (c) => {
  const body = previewBody.parse(await c.req.json());
  const result = scoreResponse(body.questions, body.answers as never);
  return c.json({ ...result, maxAchievable: maxAchievableScore(body.questions) });
});
