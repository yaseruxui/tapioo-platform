import { Check, Copy, Download, ExternalLink } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { shareUrl } from "@/lib/surveys";

/** Short link plus a QR code (the QR link is tagged so results show "QR" as the source). */
export function ShareDialog({ code, name, open, onOpenChange }: { code: string; name: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const link = shareUrl(code);
  const qrLink = shareUrl(code, "qr");
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    void QRCode.toDataURL(qrLink, { width: 640, margin: 2, errorCorrectionLevel: "M" }).then(setQr);
  }, [open, qrLink]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard can be blocked; the field is still selectable */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("share.title")}</DialogTitle>
          <DialogDescription>{t("share.hint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("share.link")}</p>
          <div className="flex gap-2">
            <Input readOnly value={link} dir="ltr" className="h-10 font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
            <Button type="button" variant="outline" size="icon" className="size-10 shrink-0" onClick={copy} aria-label={t("share.copy")}>
              {copied ? <Check className="text-success" /> : <Copy />}
            </Button>
            <Button asChild variant="outline" size="icon" className="size-10 shrink-0" aria-label={t("share.open")}>
              <a href={link} target="_blank" rel="noreferrer">
                <ExternalLink />
              </a>
            </Button>
          </div>
        </div>
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-muted/30 p-4">
          {qr ? <img src={qr} alt={t("share.qrAlt")} className="size-48 rounded-lg bg-white p-1" /> : <div className="size-48" />}
          <Button asChild variant="secondary" size="sm" disabled={!qr}>
            <a href={qr ?? undefined} download={`${name || "survey"}-qr.png`}>
              <Download />
              {t("share.downloadQr")}
            </a>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
