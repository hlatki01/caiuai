let primeira = true;

function enviar(dados: object) {
  const instalado = matchMedia("(display-mode: standalone)").matches;
  // Contagem não pode atrapalhar quem usa o site: falhou, segue.
  fetch("/api/acesso", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...dados, instalado }) }).catch(() => {});
}

/** Conta a página aberta. O site de origem só vale para a primeira. A busca do endereço nunca é enviada. */
export function contarPagina(caminho: string) {
  if (caminho.startsWith("/admin")) return;
  let origem = "";
  try { origem = primeira ? new URL(document.referrer).hostname : ""; } catch { /* sem origem */ }
  primeira = false;
  enviar({ tipo: "pagina", caminho, origem });
}

/** Conta a consulta só pela cidade. */
export const contarConsulta = (municipio: string) => enviar({ tipo: "consulta", municipio });
