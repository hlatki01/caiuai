let primeira = true;

const CHAVE = "contagem-de-visitas";
let escolha: string | null = null;
try { escolha = localStorage.getItem(CHAVE); } catch { /* sem armazenamento */ }
/** "sim", "nao" ou nulo, enquanto a pessoa não escolheu no aviso de privacidade. */
export const escolhaDeContagem = () => escolha;
export function guardarEscolha(aceita: boolean) {
  escolha = aceita ? "sim" : "nao";
  try { localStorage.setItem(CHAVE, escolha); } catch { /* vale até fechar a página */ }
}

function enviar(dados: object) {
  if (escolha === "nao") return;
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
