import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { getJson, postJson } from "@/lib/api";
import { jaEntrouNoAdmin } from "@/lib/admin";

/** Só o admin vê. O servidor confere a sessão e manda para os contatos dele, nunca para os de quem usa o site. */
export function TesteDoAdmin() {
  const [admin, setAdmin] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  useEffect(() => {
    // Sem esta marca, todo visitante receberia uma recusa do servidor à toa.
    if (jaEntrouNoAdmin()) getJson<{ papel: string }>("/api/admin/eu").then(e => setAdmin(e.papel === "admin")).catch(() => {});
  }, []);
  if (!admin) return null;
  async function testar(canal: string) {
    setEnviando(true);
    setAviso("Enviando o teste…");
    try {
      await postJson("/api/admin/testar", { canal });
      setAviso(`Teste enviado por ${canal}${canal === "Desktop" ? " para este aparelho" : " para o seu contato de admin"}.`);
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }
  return (
    <div role="group" aria-label="Testes do administrador" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border p-3 text-sm">
      <p className="mr-1 text-xs text-muted-foreground">Só você vê, como admin</p>
      {["E-mail", "WhatsApp", "Desktop"].map(c => <Button key={c} type="button" size="sm" variant="outline" className="h-10" disabled={enviando} onClick={() => void testar(c)}>Testar {c}</Button>)}
      <p role="status" className="basis-full font-medium empty:hidden">{aviso}</p>
    </div>
  );
}
