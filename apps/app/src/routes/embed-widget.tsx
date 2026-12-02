import { useQuery } from "@tanstack/react-query";
import type { EmbedItem } from "@tapioo/shared";
import { useParams } from "@tanstack/react-router";
import { Loader2, MessageSquareQuote, Star } from "lucide-react";
import { useEffect, useRef } from "react";
import { brandStyle, type RunnerBrand } from "@/components/survey/SurveyRunner";
import { api } from "@/lib/api";

interface EmbedView {
  org: { nameAr: string; nameEn: string | null };
  brand: RunnerBrand;
  language: "ar" | "en" | "both";
  summary: { count: number; average: number | null };
  items: EmbedItem[];
}

const TEXT = {
  ar: { reviews: (n: number) => (n === 1 ? "تقييم واحد" : n === 2 ? "تقييمان" : n >= 3 && n <= 10 ? `${n} تقييمات` : `${n} تقييم`), empty: "لا توجد آراء لعرضها بعد", error: "تعذّر تحميل الآراء", guest: "عميل" },
  en: { reviews: (n: number) => (n === 1 ? "1 review" : `${n} reviews`), empty: "No reviews to show yet", error: "Couldn't load reviews", guest: "Customer" },
};

/** Height messages let the host page size the iframe to its content (see the embed snippet). */
export const EMBED_HEIGHT_MESSAGE = "tapioo:embed-height";

function Stars({ value, size = "size-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`${size} ${i <= Math.round(value) ? "fill-[var(--s-primary)] text-[var(--s-primary)]" : "fill-current text-current opacity-15"}`} />
      ))}
    </span>
  );
}

/** The reviews widget a business puts on its own website, inside an iframe. No sign-in, no personal data. */
export function EmbedWidgetPage() {
  const { token } = useParams({ strict: false }) as { token: string };
  const params = new URLSearchParams(window.location.search);
  const root = useRef<HTMLDivElement>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["embed", token],
    queryFn: () => api<EmbedView>(`/embed/${encodeURIComponent(token)}`),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const asked = params.get("lang");
  const lang: "ar" | "en" = asked === "en" || asked === "ar" ? asked : data?.language === "en" ? "en" : "ar";
  const tx = TEXT[lang];

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el || window.parent === window) return;
    const send = () => window.parent.postMessage({ type: EMBED_HEIGHT_MESSAGE, token, height: Math.ceil(el.getBoundingClientRect().height) }, "*");
    const ro = new ResizeObserver(send);
    ro.observe(el);
    send();
    return () => ro.disconnect();
  }, [token, data, isLoading]);

  const style = data ? brandStyle(data.brand, lang) : undefined;
  const orgName = data ? (lang === "en" ? data.org.nameEn || data.org.nameAr : data.org.nameAr) : "";
  const dateFmt = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div ref={root} dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} style={{ ...style, background: "transparent" }} className="p-3 text-[var(--s-text,#0a1220)]">
      {isLoading ? (
        <div className="grid h-40 place-items-center">
          <Loader2 className="size-5 animate-spin text-[#2f6bfb]" />
        </div>
      ) : error || !data ? (
        <p className="py-10 text-center text-sm opacity-60">{tx.error}</p>
      ) : (
        <>
          <header className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-center gap-2">
              {data.brand.logoUrl && <img src={data.brand.logoUrl} alt="" className="h-8 w-auto max-w-24 object-contain" />}
              <p className="truncate font-bold">{orgName}</p>
            </div>
            {data.summary.average !== null && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-lg font-bold tabular-nums">{data.summary.average.toFixed(1)}</span>
                <Stars value={data.summary.average} />
                <span className="opacity-60">{tx.reviews(data.summary.count)}</span>
              </div>
            )}
          </header>
          {data.items.length === 0 ? (
            <div className="grid place-items-center gap-2 rounded-2xl bg-[var(--s-card)] px-4 py-10 text-center text-sm opacity-70">
              <MessageSquareQuote className="size-6 opacity-50" />
              {tx.empty}
            </div>
          ) : (
            <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
              {data.items.map((it) => (
                <li key={it.id} className="flex flex-col gap-2 rounded-2xl bg-[var(--s-card)] p-4 shadow-[0_1px_2px_rgb(0_0_0/0.06)] ring-1 ring-black/5">
                  <Stars value={it.stars} />
                  <p dir="auto" className="line-clamp-6 text-sm leading-relaxed whitespace-pre-line">
                    {it.text}
                  </p>
                  <p className="mt-auto flex items-center justify-between gap-2 pt-1 text-xs opacity-60">
                    <bdi className="truncate font-medium">{it.name ?? tx.guest}</bdi>
                    {it.date && <time dateTime={it.date}>{dateFmt.format(new Date(it.date))}</time>}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {!params.has("nobrand") && (
            <p className="mt-2 text-center text-[11px] opacity-40">
              <a href="https://tapioo.app" target="_blank" rel="noopener" className="hover:underline">
                Tapioo
              </a>
            </p>
          )}
        </>
      )}
    </div>
  );
}
