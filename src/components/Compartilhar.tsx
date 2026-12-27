import { useEffect, useState } from "react";
import { Copy, Download, Send, Share2 } from "lucide-react";
import { Dialogo } from "@/components/Dialogo";
import { Button } from "@/components/ui/button";
import type { Selecao, Situacao } from "@/lib/api";
import { fmtHoraCurta, fmtHoraIso, fmtNumero, tituloBairro } from "@/lib/format";
import { slugDe } from "@/lib/rota";

type Linha = { servico: string; texto: string; cor: string };

/** O cartão mostra só bairro e cidade: a rua consultada pode ser o endereço de casa. */
function resumir(selecao: Selecao, dados: Situacao) {
  const bairro = selecao.tipo === "bairro" ? selecao.rua : tituloBairro(dados.bairroAproximado);
  const local = bairro ? `${bairro}, ${selecao.municipio}` : selecao.municipio;
  const falta = dados.energia.interrupcoes.filter(i => i.afeta);
  const paradas = dados.agua.paradas;
  const semAgua = !!dados.agua.ressalva && !paradas.length;
  const { empresa } = dados.energia;
  const previsao = (v: string | null) => (v ? `previsão ${fmtHoraIso(v)}` : "sem previsão informada");
  const linhas: Linha[] = [
    { servico: "Energia", ...(!dados.energia.ok ? { texto: `${empresa?.nome ?? "Copel"} sem resposta`, cor: "#94a3b8" }
      : falta.length ? { texto: `${falta.every(i => i.programada) ? "Desligamento programado" : "Interrupção"} · ${fmtNumero(falta.reduce((t, i) => t + i.consumidores, 0))} consumidores · ${previsao(falta[0].previsao)}`, cor: "#fbbf24" }
      : empresa && !empresa.lida ? { texto: `Sem dados da ${empresa.nome}`, cor: "#94a3b8" }
      : empresa && dados.energia.interrupcoes.length ? { texto: `Interrupção em outros bairros de ${selecao.municipio}`, cor: "#fbbf24" }
      : { texto: `Sem interrupção registrada${dados.energia.ressalva ? " pela Copel" : ""}`, cor: "#34d399" }) },
    { servico: "Água", ...(semAgua ? { texto: "Sem dados: não é da Sanepar", cor: "#94a3b8" }
      : !dados.agua.ok ? { texto: "Sanepar sem resposta", cor: "#94a3b8" }
      : paradas.length ? { texto: `${paradas[0].situacaoTexto} · ${previsao(paradas[0].normalizacao ?? paradas[0].fim)}`, cor: "#fbbf24" }
      : { texto: "Sem interrupção registrada", cor: "#34d399" }) },
  ];
  return { local, linhas, fontes: `${empresa?.nome ?? "Copel"}${semAgua ? "" : " e Sanepar"}`, url: `${location.origin}/${slugDe(selecao.municipio)}${bairro ? `/${slugDe(bairro)}` : ""}` };
}

function quebrar(c: CanvasRenderingContext2D, texto: string, largura: number) {
  const linhas = [""];
  for (const palavra of texto.split(" ")) {
    const tentativa = `${linhas.at(-1)} ${palavra}`.trim();
    if (c.measureText(tentativa).width <= largura) linhas[linhas.length - 1] = tentativa;
    else linhas.push(palavra);
  }
  return linhas.filter(Boolean);
}

async function desenhar(r: ReturnType<typeof resumir>): Promise<Blob> {
  await document.fonts.ready;
  const tela = document.createElement("canvas");
  tela.width = tela.height = 1080;
  const c = tela.getContext("2d")!;
  const fonte = (peso: number, tamanho: number) => { c.font = `${peso} ${tamanho}px "Inter Variable", system-ui, sans-serif`; };
  const fundo = c.createLinearGradient(0, 0, 1080, 1080);
  fundo.addColorStop(0, "#0d1a32");
  fundo.addColorStop(1, "#12386d");
  c.fillStyle = fundo;
  c.fillRect(0, 0, 1080, 1080);
  c.fillStyle = "#fff";
  fonte(700, 54);
  c.fillText("caiu", 80, 130);
  const largura = c.measureText("caiu").width;
  c.fillStyle = "#74c2ff";
  c.fillText("ai", 80 + largura, 130);
  c.fillStyle = "#fff";
  fonte(650, 72);
  let y = 270;
  for (const l of quebrar(c, r.local, 920).slice(0, 3)) { c.fillText(l, 80, y); y += 84; }
  y += 30;
  for (const l of r.linhas) {
    c.fillStyle = l.cor;
    c.fillRect(80, y - 34, 10, 150);
    c.fillStyle = "#fff";
    fonte(650, 46);
    c.fillText(l.servico, 120, y + 6);
    c.fillStyle = "#cbd5e1";
    fonte(450, 34);
    quebrar(c, l.texto, 880).slice(0, 2).forEach((t, i) => c.fillText(t, 120, y + 62 + i * 44));
    y += 220;
  }
  c.fillStyle = "#cbd5e1";
  fonte(450, 32);
  c.fillText(`Consulta às ${fmtHoraCurta(new Date().toISOString())} de ${new Date().toLocaleDateString("pt-BR")} · ${r.fontes}`, 80, 950);
  c.fillStyle = "#74c2ff";
  c.fillText(location.host, 80, 1000);
  return new Promise((ok, falhou) => tela.toBlob(b => (b ? ok(b) : falhou(new Error("imagem"))), "image/png"));
}

export function Compartilhar({ selecao, dados }: { selecao: Selecao; dados: Situacao }) {
  const [aberto, setAberto] = useState(false);
  const [imagem, setImagem] = useState<{ url: string; arquivo: File } | null>(null);
  const [aviso, setAviso] = useState("");
  const r = resumir(selecao, dados);
  const texto = `${r.local}\n${r.linhas.map(l => `${l.servico}: ${l.texto}`).join("\n")}`;

  useEffect(() => {
    if (!aberto) return;
    let url = "";
    let vivo = true;
    desenhar(r).then(b => {
      if (!vivo) return;
      url = URL.createObjectURL(b);
      setImagem({ url, arquivo: new File([b], "caiuai.png", { type: "image/png" }) });
    }).catch(() => setAviso("Não foi possível gerar a imagem. O link e o texto continuam disponíveis."));
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); setImagem(null); };
    // A imagem retrata a consulta do momento em que a janela abriu.
  }, [aberto]);

  async function enviar() {
    try {
      const comImagem = imagem && navigator.canShare?.({ files: [imagem.arquivo] });
      await navigator.share({ title: "CaiuAI", text: texto, url: r.url, ...(comImagem && { files: [imagem.arquivo] }) });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setAviso("Não foi possível abrir o compartilhamento deste aparelho.");
    }
  }
  async function copiar() {
    try {
      await navigator.clipboard.writeText(`${texto}\n${r.url}`);
      setAviso("Texto e link copiados.");
    } catch {
      setAviso(`Copie o link: ${r.url}`);
    }
  }
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-9 bg-card" onClick={() => { setAviso(""); setAberto(true); }}><Share2 className="size-3.5" /> Compartilhar</Button>
      {aberto && (
        <Dialogo titulo="Compartilhar situação" onFechar={() => setAberto(false)}>
          {imagem ? <img src={imagem.url} alt={texto} className="mx-auto w-full max-w-90 rounded-xl" /> : <div className="skeleton mx-auto aspect-square w-full max-w-90" />}
          <p className="mt-3 text-xs text-muted-foreground">Mostra só o bairro e a cidade. A sua rua não aparece na imagem nem no link.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {"share" in navigator && <Button type="button" onClick={() => void enviar()}><Share2 /> Compartilhar</Button>}
            <Button asChild variant="outline"><a href={`https://wa.me/?text=${encodeURIComponent(`${texto}\n${r.url}`)}`} target="_blank" rel="noopener noreferrer"><Send /> WhatsApp</a></Button>
            <Button asChild variant="outline"><a href={`https://t.me/share/url?url=${encodeURIComponent(r.url)}&text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer"><Send /> Telegram</a></Button>
            <Button type="button" variant="outline" onClick={() => void copiar()}><Copy /> Copiar</Button>
            {imagem && <Button asChild variant="outline"><a href={imagem.url} download="caiuai.png"><Download /> Baixar imagem</a></Button>}
          </div>
          {aviso && <p role="status" className="mt-3 text-sm font-medium break-words">{aviso}</p>}
        </Dialogo>
      )}
    </>
  );
}
