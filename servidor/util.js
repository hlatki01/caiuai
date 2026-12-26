export function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .toUpperCase();
}

export const compacto = texto => normalizar(texto).replace(/ /g, "");

/** "Village Solaris" -> "village-solaris" */
export const slug = texto => normalizar(texto).toLowerCase().replace(/ /g, "-");

export function escapar(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function distanciaMetros(lat1, lon1, lat2, lon2) {
  const rad = g => (g * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

export async function buscarJson(url, { cabecalhos = {}, timeout = 15000 } = {}) {
  const resp = await fetch(url, {
    headers: { Accept: "application/json", ...cabecalhos },
    signal: AbortSignal.timeout(timeout),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

/** Registro em JSON, uma linha por evento. Nunca passe e-mail, telefone, token ou endereço aqui. */
export function registrar(nivel, evento, dados = {}) {
  const linha = JSON.stringify({ em: new Date().toISOString(), nivel, evento, ...dados });
  if (nivel === "erro") console.error(linha);
  else console.log(linha);
}

const fmtQuando = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});
export const formatarQuando = valor => (valor ? fmtQuando.format(new Date(valor)).replace(",", " às") : null);

/** Repete uma tarefa sem sobrepor execuções. Devolve a função que encerra a repetição. */
export function repetir(nome, ms, tarefa) {
  let parado = false;
  let timer;
  async function rodar() {
    try {
      await tarefa();
    } catch (erro) {
      registrar("erro", "tarefa_falhou", { tarefa: nome, erro: erro.message });
    }
    if (!parado) timer = setTimeout(rodar, ms);
  }
  void rodar();
  return () => { parado = true; clearTimeout(timer); };
}

/** Número do ambiente dentro de um mínimo, ou o padrão. */
export function inteiroDoAmbiente(nome, padrao, minimo) {
  const n = Number(process.env[nome]);
  return Number.isFinite(n) && n >= minimo ? n : padrao;
}

/** Guarda o resultado por alguns segundos. */
export function memorizar(ms, montar) {
  let em = 0;
  let valor;
  return () => {
    if (!valor || Date.now() - em > ms) {
      em = Date.now();
      valor = montar();
      valor.catch(() => { valor = null; });
    }
    return valor;
  };
}
