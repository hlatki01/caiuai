import { useId } from "react";

import { cn } from "@/lib/utils";

/** Símbolo do caiuai: pino de localização com um raio dentro, em degradê verde-azul. */
export function LogoMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const gradiente = `caiuai-${id}`;
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("h-9 w-9 shrink-0", className)}>
      <defs>
        <linearGradient id={gradiente} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="55%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill={`url(#${gradiente})`} />
      <path
        d="M32 11c-9.4 0-17 7.4-17 16.6C15 38.8 32 55 32 55s17-16.2 17-27.4C49 18.4 41.4 11 32 11Z"
        fill="#ffffff"
      />
      <path
        d="M35.8 16.5 21.5 35.6h8.6l-2.2 14.2 15.6-21.9h-8.8l1.1-11.4Z"
        fill={`url(#${gradiente})`}
        transform="translate(32 28) scale(0.78) translate(-32 -32)"
      />
    </svg>
  );
}

export function Logo({ compacto = false }: { compacto?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark
        className={cn(compacto ? "h-8 w-8" : "h-9 w-9")}
      />
      <span
        className={cn(
          "font-bold tracking-[-0.045em] text-foreground",
          compacto ? "text-[15px]" : "text-xl",
        )}
      >
        caiu<span className="text-blue-600 dark:text-blue-400">ai</span>
      </span>
    </span>
  );
}
