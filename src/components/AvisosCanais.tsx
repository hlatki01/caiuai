import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck, Mail, MessageCircle } from "lucide-react";
import { Aceite } from "@/components/Aceite";
import { Button } from "@/components/ui/button";
import { configInscricoes, criarInscricao, type ConfigInscricoes, type Selecao } from "@/lib/api";

const classeCampo =
  "h-11 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground hover:border-foreground/25 focus:border-sky-500/60 focus:ring-4 focus:ring-sky-500/10 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100 dark:hover:border-white/20 dark:focus:border-sky-400/60 dark:focus:bg-white/[0.06] dark:focus:ring-sky-400/10";

function mascararWhatsapp(campo: HTMLInputElement, anterior: string, operacao: string) {
  const valor = campo.value;
  let numeros = valor.replace(/\D/g, "");
  let cursor = valor.slice(0, campo.selectionStart ?? valor.length).replace(/\D/g, "").length;
  // Retira o país apenas em números completos, preservando o DDD 55.
  if (numeros.startsWith("55") && numeros.length > 11 && (!anterior || !valor.startsWith("("))) {
    numeros = numeros.slice(2);
    cursor -= 2;
  }
  if (operacao.startsWith("delete") && numeros === anterior.replace(/\D/g, "")) {
    const indice = operacao === "deleteContentBackward" ? cursor - 1 : cursor;
    if (indice >= 0) {
      numeros = numeros.slice(0, indice) + numeros.slice(indice + 1);
      cursor = indice;
    }
  }
  const ddd = numeros.slice(0, 2);
  const numero = numeros.slice(2, 11);
  const corte = numero.length === 9 ? 5 : 4;
  let texto = ddd ? "(" + ddd : "";
  if (numero) texto += ") " + numero.slice(0, corte);
  if (numero.length > corte) texto += "-" + numero.slice(corte);
  campo.value = texto;
  let pos = 0;
  while (pos < texto.length && cursor > 0) {
    if (/\d/.test(texto[pos])) cursor--;
    pos++;
  }
  campo.setSelectionRange(pos, pos);
  return texto;
}

export function AvisosCanais({ selecao }: { selecao: Selecao }) {
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [aceito, setAceito] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [config, setConfig] = useState<ConfigInscricoes | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    configInscricoes(ctrl.signal)
      .then(setConfig)
      .catch(() => { if (!ctrl.signal.aborted) setConfig({ push: "", emailConfigurado: false, whatsappConfigurado: false }); });
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    setSucesso(null);
    setErro(null);
  }, [selecao.municipio, selecao.rua]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setSucesso(null);
    setErro(null);
    if (!email.trim() && !whatsapp.trim()) {
      setErro("Informe um e-mail, um WhatsApp ou os dois.");
      return;
    }
    if (!aceito) {
      setErro("Marque que você aceita a política de privacidade e os termos de uso.");
      return;
    }
    setEnviando(true);
    try {
      const resp = await criarInscricao({
        municipio: selecao.municipio,
        rua: selecao.rua,
        bairro: selecao.bairro,
        tipoLocal: selecao.tipo === "bairro" ? "bairro" : "rua",
        texto: selecao.texto,
        magicKey: selecao.magicKey,
        pontos: selecao.pontos,
        email: email.trim() || undefined,
        whatsapp: whatsapp.replace(/\D/g, "") || undefined,
        aceite: aceito,
      });
      window.dispatchEvent(new Event("canais-alterados"));
      setErro(resp.aviso || null);
      setSucesso(resp.mensagem || "Confira o link de confirmação.");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível ativar os avisos agora. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  if (!config) return <p className="px-5 pb-5 text-sm">Verificando canais…</p>;
  if (config.sitePublico) {
    return (
      <div className="px-5 pb-5 text-sm">
        <p>Para receber avisos, consulte o endereço e faça a inscrição no site público.</p>
        <a className="mt-3 inline-block font-semibold text-blue-600 underline dark:text-blue-300"
          href={config.sitePublico} target="_blank" rel="noopener noreferrer">
          Abrir CaiuAI
        </a>
      </div>
    );
  }

  return (
    <div className="px-5 pb-5">
      <p className="text-sm text-muted-foreground">Confirme cada canal em até 30 minutos. Cancele pelo link em qualquer aviso.</p>
      <form onSubmit={enviar} noValidate className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <div>
          <label htmlFor="aviso-email" className="mb-1.5 block text-xs font-medium text-muted-foreground">
            E-mail
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="aviso-email"
              disabled={config?.emailConfigurado === false}
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@email.com"
              className={classeCampo}
            />
          </div>
        </div>

        <div>
          <label htmlFor="aviso-whatsapp" className="mb-1.5 block text-xs font-medium text-muted-foreground">
            WhatsApp
          </label>
          <div className="relative">
            <MessageCircle className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="aviso-whatsapp"
              disabled={config?.whatsappConfigurado === false}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={24}
              value={whatsapp}
              onChange={e => setWhatsapp(mascararWhatsapp(
                e.currentTarget, whatsapp, (e.nativeEvent as InputEvent).inputType ?? "",
              ))}
              placeholder="(42) 99999-9999"
              className={classeCampo}
            />
          </div>
        </div>

        <div className="md:order-last md:col-span-3"><Aceite aceito={aceito} setAceito={setAceito} /></div>

        <Button type="submit" disabled={enviando || (!!config && !config.emailConfigurado && !config.whatsappConfigurado)} className="h-11 rounded-xl px-5 text-sm font-semibold">
          {enviando ? "Enviando..." : "Solicitar avisos"}
        </Button>
      </form>

      {config && (!config.emailConfigurado || !config.whatsappConfigurado) && (
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-amber-700 dark:text-amber-200/90">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {!config.emailConfigurado && !config.whatsappConfigurado
              ? "Envio por e-mail e WhatsApp indisponível."
              : !config.emailConfigurado
                ? "E-mail indisponível."
                : "WhatsApp indisponível."}
          </span>
        </p>
      )}

      {sucesso && (
        <p
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-600/25 bg-emerald-500/10 px-3.5 py-3 text-sm text-emerald-800 dark:border-emerald-400/25 dark:text-emerald-200"
        >
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{sucesso}</span>
        </p>
      )}
      {erro && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-800 dark:border-rose-400/25 dark:text-rose-100"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erro}</span>
        </p>
      )}
    </div>
  );
}
