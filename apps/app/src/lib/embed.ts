import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { EmbedSettings } from "@tapioo/shared";
import { api } from "./api";

export interface EmbedWidget extends EmbedSettings {
  token: string;
  updatedAt: string;
}

export const embedQuery = (surveyId: string) =>
  queryOptions({ queryKey: ["surveys", surveyId, "embed"], queryFn: () => api<{ widget: EmbedWidget | null }>(`/surveys/${surveyId}/embed`).then((r) => r.widget) });

export const embedUrl = (token: string, lang?: "ar" | "en") => `${window.location.origin}/w/${token}${lang ? `?lang=${lang}` : ""}`;

/** Paste-ready code: an iframe, plus a tiny listener that grows it to fit the reviews. */
export function embedSnippet(token: string, lang?: "ar" | "en") {
  const origin = window.location.origin;
  return [
    `<iframe src="${embedUrl(token, lang)}" data-tapioo="${token}" title="Reviews" loading="lazy" style="width:100%;height:420px;border:0;"></iframe>`,
    `<script>addEventListener("message",function(e){if(e.origin!=="${origin}"||!e.data||e.data.type!=="tapioo:embed-height")return;var f=document.querySelector('iframe[data-tapioo="'+e.data.token+'"]');if(f)f.style.height=e.data.height+"px";});</script>`,
  ].join("\n");
}

export function useSaveEmbed(surveyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: EmbedSettings) => api<{ widget: EmbedWidget }>(`/surveys/${surveyId}/embed`, { method: "PUT", body }).then((r) => r.widget),
    onSuccess: (w) => qc.setQueryData(embedQuery(surveyId).queryKey, w),
  });
}

export function useResetEmbedToken(surveyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ widget: EmbedWidget }>(`/surveys/${surveyId}/embed/token`, { method: "POST" }).then((r) => r.widget),
    onSuccess: (w) => qc.setQueryData(embedQuery(surveyId).queryKey, w),
  });
}
