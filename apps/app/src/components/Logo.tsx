import { cn } from "@/lib/utils";

/** Tapioo logo: full wordmark (light or dark surface) or the infinity mark alone. */
export function Logo({
  variant = "light",
  className,
}: {
  variant?: "light" | "dark" | "mark";
  className?: string;
}) {
  const src = variant === "mark" ? "/brand/tapioo-mark.svg" : variant === "dark" ? "/brand/tapioo-dark.svg" : "/brand/tapioo.svg";
  return <img src={src} alt="Tapioo تابيو" className={cn("block h-auto select-none", className)} draggable={false} />;
}
