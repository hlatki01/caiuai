import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** Janela sobre a página com o <dialog> nativo: foco preso, Esc e leitor de tela já vêm prontos. */
export function Dialogo({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onFechar} onCancel={onFechar}
      onClick={e => { if (e.target === e.currentTarget) onFechar(); }}
      className="m-auto max-h-[min(88dvh,760px)] w-[min(100vw-24px,560px)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover p-0 text-foreground shadow-2xl backdrop:bg-slate-950/60">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-popover px-5 py-3.5">
        <h2 id={id} className="text-base font-semibold tracking-tight">{titulo}</h2>
        <button type="button" onClick={onFechar} aria-label="Fechar"
          className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground">
          <X size={18} />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
