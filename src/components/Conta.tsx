import { useState, type FormEvent } from "react";
import { Aceite } from "@/components/Aceite";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api";
import { getDispositivo } from "@/lib/dispositivo";
import { apagarDadosOffline, cancelarPush, excluirDados, exportarDados } from "@/lib/pwa";
import type { Conta as DadosConta } from "@/lib/useLocais";

/** Conta opcional por link no e-mail, e o controle dos dados deste navegador. */
export function Conta({ conta, ocupado, onSair }: { conta: DadosConta | null; ocupado: boolean; onSair: () => void }) {
  const [email, setEmail] = useState("");
  const [aceito, setAceito] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");

  async function tentar(tarefa: () => Promise<string>) {
    setEnviando(true);
    setAviso("");
    setErro("");
    try { setAviso(await tarefa()); } catch (e) { setErro(e instanceof Error ? e.message : "Tente novamente."); } finally { setEnviando(false); }
  }
  const entrar = (e: FormEvent) => {
    e.preventDefault();
    void tentar(async () => {
      await postJson("/api/conta/entrar", { email: email.trim(), aceite: aceito });
      return "Enviamos um link para o seu e-mail. Abra neste aparelho em até 15 minutos.";
    });
  };
  const baixar = () => tentar(async () => {
    const dados = await exportarDados(getDispositivo());
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...dados as object, nesteNavegador: { ...localStorage } }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "meus-dados-caiuai.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "Arquivo com os seus dados gerado.";
  });
  function excluir() {
    if (!window.confirm(`Apagar ${conta ? "a conta, " : ""}os locais, os avisos e os votos ligados a este navegador? Não é possível desfazer.`)) return;
    void tentar(async () => {
      await excluirDados(getDispositivo());
      await cancelarPush().catch(() => {});
      apagarDadosOffline();
      localStorage.clear();
      location.assign("/");
      return "Dados apagados.";
    });
  }

  return (
    <details className="mt-4 rounded-xl border border-border bg-card">
      <summary className="cursor-pointer px-5 py-4 text-sm font-semibold">{conta ? `Conta: ${conta.email}` : "Usar em outros aparelhos e meus dados"}</summary>
      <div className="space-y-4 px-5 pb-5 text-sm">
        {conta ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">Locais e avisos confirmados aparecem em todos os aparelhos em que você entrar.</p>
            <Button type="button" variant="outline" disabled={ocupado} onClick={onSair}>Sair neste aparelho</Button>
          </div>
        ) : (
          <form onSubmit={entrar}>
            <p className="text-muted-foreground">Opcional e sem senha: receba um link por e-mail para ver seus locais e avisos também no celular ou no computador.</p>
            <div className="mt-3"><Aceite aceito={aceito} setAceito={setAceito} /></div>
            <div className="mt-3 flex flex-wrap gap-2">
              <input type="email" required maxLength={254} autoComplete="email" aria-label="E-mail da conta" placeholder="voce@email.com" value={email} onChange={e => setEmail(e.target.value)}
                className="h-10 min-w-0 flex-1 basis-56 rounded-lg border border-border bg-card px-3" />
              <Button type="submit" className="h-10" disabled={enviando}>Receber link</Button>
            </div>
          </form>
        )}
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={enviando} onClick={() => void baixar()}>Baixar meus dados</Button>
          <Button type="button" variant="outline" disabled={enviando} onClick={excluir} className="text-rose-700 dark:text-rose-300">Apagar meus dados</Button>
        </div>
        {aviso && <p role="status" className="font-medium">{aviso}</p>}
        {erro && <p role="alert" className="font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
      </div>
    </details>
  );
}
