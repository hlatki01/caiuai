import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Props<T> = {
  id: string;
  value: string;
  onChange: (valor: string) => void;
  open: boolean;
  onOpenChange: (aberta: boolean) => void;
  items: T[];
  onSelect: (item: T) => void;
  getLabel: (item: T) => string;
  getMeta?: (item: T) => string | null;
  getKey: (item: T, index: number) => string;
  icon?: ReactNode;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  emptyMessage?: string;
  ariaLabel: string;
  inputRef?: RefObject<HTMLInputElement | null>;
};

export function Combobox<T>({
  id,
  value,
  onChange,
  open,
  onOpenChange,
  items,
  onSelect,
  getLabel,
  getMeta,
  getKey,
  icon,
  placeholder,
  disabled,
  loading,
  emptyMessage = "Nenhum resultado encontrado.",
  ariaLabel,
  inputRef,
}: Props<T>) {
  const [ativo, setAtivo] = useState(-1);
  const listId = `${id}-lista`;

  useEffect(() => {
    setAtivo(-1);
  }, [items, open]);

  useEffect(() => {
    if (open && ativo >= 0) document.getElementById(`${id}-op-${ativo}`)?.scrollIntoView({ block: "nearest" });
  }, [ativo, id, open]);

  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        onOpenChange(true);
        return;
      }
      if (!items.length) return;
      setAtivo((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open || !items.length) return;
      setAtivo((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      if (open && items.length) {
        e.preventDefault();
        if (ativo >= 0 || items.length === 1) onSelect(items[Math.max(ativo, 0)]);
      }
    } else if (e.key === "Escape") {
      onOpenChange(false);
    }
  }

  return (
    <div className="relative">
      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground">
            {icon}
          </span>
        )}
        <input
          id={id}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={ativo >= 0 && open ? `${id}-op-${ativo}` : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={90}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => !disabled && onOpenChange(true)}
          onBlur={() => onOpenChange(false)}
          onKeyDown={aoTeclar}
          className={cn(
            "h-12 w-full rounded-xl border border-border bg-card pl-10 pr-9 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70",
            "hover:border-foreground/25 focus:border-sky-500/60 focus:ring-4 focus:ring-sky-500/10",
            "disabled:cursor-not-allowed disabled:opacity-50",
            "dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-white/20 dark:focus:border-sky-400/60 dark:focus:bg-white/[0.06] dark:focus:ring-sky-400/10",
          )}
        />
        {loading && (
          <span className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-border border-t-sky-600 dark:border-white/20 dark:border-t-sky-300" />
        )}
      </div>

      {open && !disabled && (
        <ul
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 max-h-72 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-[0_24px_60px_-12px_rgba(15,23,42,0.2)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1020] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.8)]"
        >
          {items.length === 0 ? (
            <li className="px-3 py-3 text-sm text-muted-foreground" role="presentation">
              {loading ? "Buscando..." : emptyMessage}
            </li>
          ) : (
            items.map((item, i) => {
              const meta = getMeta ? getMeta(item) : null;
              return (
                <li
                  key={getKey(item, i)}
                  id={`${id}-op-${i}`}
                  role="option"
                  aria-selected={i === ativo}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelect(item);
                  }}
                  onMouseEnter={() => setAtivo(i)}
                  className={cn(
                    "flex cursor-pointer flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors",
                    i === ativo
                      ? "bg-secondary text-foreground dark:bg-white/10 dark:text-white"
                      : "text-foreground/85 hover:bg-muted dark:text-slate-200 dark:hover:bg-white/5",
                  )}
                >
                  <span className="min-w-0 max-w-full sm:flex-1">{getLabel(item)}</span>
                  {meta && <span className="shrink-0 text-xs text-muted-foreground/80 dark:text-slate-500">{meta}</span>}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
