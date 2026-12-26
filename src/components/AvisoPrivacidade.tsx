import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { escolhaDeContagem, guardarEscolha } from "@/lib/acessos";
import { aoNavegar } from "@/lib/rota";

const ABRIR = "abrir-privacidade";
export const abrirPrivacidade = () => window.dispatchEvent(new Event(ABRIR));

/** Aparece até a pessoa escolher. Fica preso à borda de baixo, mas ocupa lugar no fim da página, para não cobrir o rodapé. */
export function AvisoPrivacidade() {
  const [aberto, setAberto] = useState(() => escolhaDeContagem() === null);
  useEffect(() => {
    const abrir = () => setAberto(true);
    window.addEventListener(ABRIR, abrir);
    return () => window.removeEventListener(ABRIR, abrir);
  }, []);
  if (!aberto) return null;
  const escolher = (aceita: boolean) => { guardarEscolha(aceita); setAberto(false); };
  const link = "font-medium text-blue-700 underline dark:text-blue-300";
  return (
    <aside aria-label="Privacidade e cookies" className="sticky bottom-0 z-50 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] text-sm shadow-[0_-8px_24px_rgb(0_0_0/0.12)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:px-8 md:flex-row md:items-center md:gap-8">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Privacidade e cookies</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">
            Usamos cookies só para reconhecer quem ativa avisos ou entra na conta. Contamos as visitas sem cookie e sem guardar o seu IP, e isso você pode recusar. Veja a <a href="/privacidade" onClick={aoNavegar} className={link}>política de privacidade</a> e os <a href="/termos" onClick={aoNavegar} className={link}>termos de uso</a>.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" className="h-11 flex-1 px-4" onClick={() => escolher(false)}>Recusar contagem</Button>
          <Button type="button" className="h-11 flex-1 px-6" onClick={() => escolher(true)}>Aceitar</Button>
        </div>
      </div>
    </aside>
  );
}
