import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { saleRefFromQuery } from "@tapioo/shared";
import { CheckCircle2, Clock, Loader2, Lock, SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import {
  brandStyle,
  SurveyRunner,
  type RunnerBrand,
  type RunnerSurvey,
} from "@/components/survey/SurveyRunner";
import { api, ApiRequestError } from "@/lib/api";

type Closed = "not_launched" | "complete" | "ended" | "full";
interface PublicView {
  closed: Closed | null;
  org: { nameAr: string; nameEn: string | null };
  brand: RunnerBrand;
  survey?: RunnerSurvey;
}

const CLOSED_TEXT: Record<Closed, { ar: string; en: string }> = {
  not_launched: {
    ar: "هذا الاستبيان لم يُطلق بعد",
    en: "This survey hasn't started yet",
  },
  complete: {
    ar: "انتهى هذا الاستبيان، شكرًا لاهتمامك",
    en: "This survey has ended. Thank you for your interest",
  },
  ended: {
    ar: "انتهت مدة هذا الاستبيان",
    en: "This survey's time has run out",
  },
  full: {
    ar: "اكتمل عدد الردود لهذا الاستبيان",
    en: "This survey has received all the responses it needs",
  },
};

/** Public page respondents open from a link, QR or NFC stand. No sign-in. */
export function PublicSurveyPage() {
  const { code } = useParams({ strict: false }) as { code: string };
  const [{ source, invoice, sale }] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return {
      source: q.get("source") ?? "",
      invoice: q.get("invoice") ?? "",
      sale: saleRefFromQuery(q),
    };
  });
  const invoiceCheck = useQuery({
    queryKey: ["public-invoice", code, invoice],
    queryFn: () =>
      api<{ used: boolean }>(
        `/p/${encodeURIComponent(code)}/invoice/${encodeURIComponent(invoice)}`,
      ),
    enabled: !!invoice,
    retry: false,
    staleTime: Infinity,
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ["public-survey", code],
    queryFn: () => api<PublicView>(`/p/${encodeURIComponent(code)}`),
    retry: false,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (data?.survey)
      document.title =
        data.survey.title.ar || data.survey.title.en || data.org.nameAr;
  }, [data]);

  if (isLoading || invoiceCheck.isLoading)
    return (
      <div className="grid min-h-svh place-items-center bg-[#f5f7fb]">
        <Loader2 className="size-6 animate-spin text-[#2f6bfb]" />
      </div>
    );

  if (error || !data) {
    const notFound = error instanceof ApiRequestError && error.status === 404;
    return (
      <Message
        brand={null}
        icon={<SearchX className="size-7" />}
        ar={
          notFound
            ? "الرابط غير صحيح أو لم يعد متاحًا"
            : "تعذّر تحميل الاستبيان، حاول مرة أخرى"
        }
        en={
          notFound
            ? "This link is wrong or no longer available"
            : "Couldn't load the survey, please try again"
        }
      />
    );
  }

  const orgName = data.org.nameAr;
  if (data.closed || !data.survey) {
    const c = CLOSED_TEXT[data.closed ?? "not_launched"];
    return (
      <Message
        brand={data.brand}
        orgName={orgName}
        logo={data.brand.logoUrl}
        icon={
          data.closed === "ended" ? (
            <Clock className="size-7" />
          ) : (
            <Lock className="size-7" />
          )
        }
        ar={c.ar}
        en={c.en}
      />
    );
  }

  if (invoiceCheck.data?.used)
    return (
      <Message
        brand={data.brand}
        orgName={orgName}
        logo={data.brand.logoUrl}
        icon={<CheckCircle2 className="size-7" />}
        ar="تم تقييم هذه الزيارة من قبل، شكرًا لك"
        en="This visit has already been rated. Thank you"
      />
    );

  return (
    <SurveyRunner
      survey={data.survey}
      brand={data.brand}
      orgName={orgName}
      onSubmit={async (language, answers, consent) => {
        try {
          await api(
            `/p/${encodeURIComponent(code)}/submit${source ? `?source=${encodeURIComponent(source)}` : ""}`,
            {
              body: {
                language,
                answers,
                consent,
                ...(invoice ? { invoice } : sale ? { sale } : {}),
              },
            },
          );
        } catch (e) {
          // Show the server's message in Arabic; the runner shows its own English text otherwise.
          throw new Error(
            language === "ar" && e instanceof ApiRequestError
              ? e.body.message
              : "",
          );
        }
      }}
    />
  );
}

/** A closed or missing survey still shows the business's own look (Mojarib bug #20 showed a bare error). */
export function Message({
  brand,
  orgName,
  logo,
  icon,
  ar,
  en,
}: {
  brand: RunnerBrand | null;
  orgName?: string;
  logo?: string | null;
  icon: React.ReactNode;
  ar: string;
  en: string;
}) {
  const style = brand ? brandStyle(brand, "ar") : undefined;
  return (
    <div
      dir="rtl"
      lang="ar"
      style={style}
      className="grid min-h-svh place-items-center bg-[var(--s-bg,#f5f7fb)] px-4 text-[var(--s-text,#0a1220)]"
    >
      <div className="w-full max-w-md rounded-2xl bg-[var(--s-card,#fff)] p-8 text-center shadow-sm">
        {logo ? (
          <img
            src={logo}
            alt={orgName}
            className="mx-auto mb-4 h-12 object-contain"
          />
        ) : orgName ? (
          <p className="mb-4 text-sm font-semibold opacity-70">{orgName}</p>
        ) : null}
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-[var(--s-primary,#2f6bfb)]/10 text-[var(--s-primary,#2f6bfb)]">
          {icon}
        </div>
        <p className="text-lg font-bold">{ar}</p>
        <p dir="ltr" lang="en" className="mt-1 text-sm opacity-60">
          {en}
        </p>
      </div>
    </div>
  );
}

/** Where a disabled or unknown stand sends people: a short, branded explanation instead of an error. */
export function StandOffPage() {
  return (
    <Message
      brand={null}
      icon={<Lock className="size-7" />}
      ar="هذا الاستاند غير مفعّل حاليًا"
      en="This stand isn't active right now"
    />
  );
}
