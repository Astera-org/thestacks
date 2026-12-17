import { defineSidecarHandler } from "@/components/sidecars/handler";
import { lazy } from "react";
import { z } from "zod";

const arcadiaGapsSchema = z.object({
  gaps: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        description: z.string().trim().min(1)
      })
    )
    .min(1)
    .max(3)
});

export type ArcadiaGaps = z.infer<typeof arcadiaGapsSchema>;

export const arcadiaGapsHandler = defineSidecarHandler({
  type: "org.arcadia.gaps/v1",
  slot: "page-overlay",
  scope: "version",
  schema: arcadiaGapsSchema,
  Component: lazy(() => import("./ArcadiaGapsBanner"))
});
