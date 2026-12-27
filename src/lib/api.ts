export type Selecao = {
  municipio: string;
  rua: string;
  bairro?: string;
  tipo?: "rua" | "bairro";
  pontos?: [number, number][];
  texto?: string;
  magicKey?: string;
};

export type Interrupcao = {
  id: number;
  bairro: string;
  consumidores: number;
  inicio: string | null;
  previsao: string | null;
  statusEquipe: string | null;
  programada: boolean;
  distancia: number | null;
  noBairro: boolean;
  afeta: boolean;
  empresa?: string;
};

/** Empresa principal da cidade quando não é a Copel. `lida`: temos os dados dela. */
export type Empresa = { nome: string; telefone: string; lida: boolean };

export type Energia = {
  empresa?: Empresa | null;
  /** Parte da cidade é de outra empresa, que não lemos. */
  ressalva?: string | null;
  ok: boolean;
  erro: string | null;
  atualizadoEm: string | null;
  bairroAproximado?: string | null;
  interrupcoes: Interrupcao[];
};

export type Parada = {
  codigo: string;
  situacao: number;
  situacaoTexto: string;
  motivo: string | null;
  inicio: string | null;
  fim: string | null;
  normalizacao: string | null;
};

export type Agua = {
  ok: boolean;
  erro: string | null;
  atualizadoEm: string | null;
  /** A água não é da Sanepar: sem parada, não quer dizer normal. */
  ressalva?: string | null;
  paradas: Parada[];
};

export type Situacao = {
  municipio: string;
  rua: string | null;
  bairroAproximado: string | null;
  energia: Energia;
  agua: Agua;
  foraDeCobertura?: boolean;
};

export type Localizacao =
  | {
      municipio: string;
      rua: string | null;
      pontos: [number, number][];
      bairroAproximado: string | null;
    }
  | { foraDeCobertura: true };

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const resp = await fetch(url, { signal });
  // O service worker marca as respostas que vieram do aparelho por falta de conexão.
  const guardado = resp.headers.get("X-Sem-Conexao") && resp.headers.get("X-Guardado-Em");
  dispatchEvent(new CustomEvent("origem-dos-dados", { detail: guardado || null }));
  // Resposta cortada no meio também é falha: vazia, ela quebraria a tela que espera os dados.
  const dados = (await resp.json().catch(() => null)) as (T & { erro?: string }) | null;
  if (!resp.ok || !dados) throw new Error(dados?.erro || "Não foi possível concluir a consulta.");
  return dados;
}

export type SugestaoLocal = Selecao | { tipo: "cidade"; municipio: string; rua: string };

export type MapaDados = {
  centro: [number, number];
  pontos: {
    tipo: "rua" | "bairro";
    nome: string;
    bairro: string;
    bairroPostal?: string;
    ponto: [number, number];
    servicos: {
      servico: Servico;
      aberta: boolean;
      abertas: number;
      encerradas: number;
      sintomas: { rotulo: string; total: number; recente: boolean; quando?: number }[];
    }[];
  }[];
};

export function buscarMapa(municipio: string, signal: AbortSignal) {
  return getJson<MapaDados>(`/api/mapa?municipio=${encodeURIComponent(municipio)}`, signal);
}

export function buscarLocais(q: string, signal: AbortSignal) {
  return getJson<{ locais: SugestaoLocal[]; aviso?: string }>(`/api/locais?q=${encodeURIComponent(q)}`, signal);
}

export function consultarSituacao(sel: Selecao, signal?: AbortSignal): Promise<Situacao> {
  return getJson<Situacao>(`/api/situacao?${parametros(sel)}`, signal);
}

export function localizarPorCoordenadas(lat: number, lon: number, signal?: AbortSignal): Promise<Localizacao> {
  return getJson<Localizacao>(`/api/localizacao?lat=${lat}&lon=${lon}`, signal);
}

export type ConfigInscricoes = { sitePublico?: string; push: string; emailConfigurado: boolean; whatsappConfigurado: boolean };

export type RespostaInscricao = { ok: boolean; aviso?: string; mensagem?: string };

export function configInscricoes(signal?: AbortSignal): Promise<ConfigInscricoes> {
  return getJson<ConfigInscricoes>("/api/inscricoes/config", signal);
}

export function criarInscricao(
  dados: {
    municipio: string;
    rua: string;
    bairro?: string;
    tipoLocal?: "rua" | "bairro";
    texto?: string;
    magicKey?: string;
    pontos?: [number, number][];
    email?: string;
    whatsapp?: string;
    aceite: boolean;
  }): Promise<RespostaInscricao> {
  return postJson("/api/inscricoes", dados);
}

/* --------------------------- Comunidade ------------------------------- */

export type Servico = "energia" | "agua" | "internet";
export type VotoRelato = "cima" | "baixo";

export type RelatoComunidade = {
  origem: string;
  direto: boolean;
  id: string;
  servico: Servico;
  inicio: string;
  fim: string | null;
  duracaoMs: number | null;
  votosCima: number;
  votosBaixo: number;
  meuVoto: VotoRelato | null;
  euVoltei: boolean;
  pessoas: number;
  euConfirmei: boolean;
  confirmadoEm: string;
  recente: boolean;
  operadora: { id: string; nome: string } | null;
  problema: string | null;
};

export type SintomaContagem = {
  origens?: string[];
  chave: string;
  rotulo: string;
  total: number;
  votou: boolean;
};

export type PontoGrafico = {
  rotulo: string;
  agua: number;
  energia: number;
  internet: number;
};

export type GraficoFaltas = {
  dia: PontoGrafico[];
  mes: PontoGrafico[];
  ano: PontoGrafico[];
};

export type ComunidadeDados = {
  abertos: RelatoComunidade[];
  historico: RelatoComunidade[];
  sintomas: Record<"energia" | "agua", SintomaContagem[]>;
  grafico: GraficoFaltas;
};

export type LocalComunidade = {
  tipoLocal: "rua" | "bairro";
  municipio: string;
  nome: string;
  dispositivo: string;
};

export async function postJson<T>(url: string, corpo: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const json = (await resp.json().catch(() => null)) as (T & { erro?: string }) | null;
  if (!resp.ok || !json) throw new Error(json?.erro || "Não foi possível concluir a ação.");
  return json;
}

export function buscarComunidade(local: LocalComunidade, signal?: AbortSignal): Promise<ComunidadeDados> {
  const params = new URLSearchParams({
    tipoLocal: local.tipoLocal,
    municipio: local.municipio,
    nome: local.nome,
    dispositivo: local.dispositivo,
  });
  return getJson<ComunidadeDados>(`/api/comunidade?${params}`, signal);
}

export function relatarComunidade(
  dados: LocalComunidade & { servico: Servico; acao: "sem" | "voltou"; inicio?: string; operadora?: string; problema?: string },
): Promise<{ ok: boolean; jaRegistrado?: boolean; relato: RelatoComunidade }> {
  return postJson("/api/comunidade/relato", dados);
}

export function votarRelato(
  dados: { relatoId: string; voto: VotoRelato; dispositivo: string },
): Promise<{ ok: boolean; votosCima: number; votosBaixo: number; meuVoto: VotoRelato | null }> {
  return postJson("/api/comunidade/voto", dados);
}

export function votarSintoma(
  dados: LocalComunidade & { servico: Servico; sintoma: string },
): Promise<{ ok: boolean; sintomas: SintomaContagem[] }> {
  return postJson("/api/comunidade/sintoma", dados);
}

export type Canal = "E-mail" | "WhatsApp" | "Desktop";

export type Evento = "falta_energia" | "falta_agua" | "falta_internet" | "normalizado" | "previsao" | "programada" | "agravamento" | "comunidade";

export type Preferencias = {
  eventos: Evento[];
  operadora: string | null;
  silencioInicio: number | null;
  silencioFim: number | null;
  dias: number[];
  intervaloMin: number;
  resumo: "nenhum" | "diario" | "semanal";
  lembretes: number[];
};

export type CanalLocal = Selecao & {
  copiavel: boolean;
  canal: Canal;
  ativo: boolean;
  pendente: boolean;
  pausadoAte: string | null;
  preferencias: Preferencias;
};

export function copiarAvisos(origem: Selecao, destino: Selecao) {
  return postJson<{ canais: CanalLocal[] }>("/api/inscricoes/meus", {
    acao: "copiar",
    origem: { municipio: origem.municipio, nome: origem.rua, tipoLocal: origem.tipo },
    ...destino, tipoLocal: destino.tipo,
  });
}

export function meusCanais() {
  return getJson<{ canais: CanalLocal[] }>("/api/inscricoes/meus");
}

type Gerencia = { canais: CanalLocal[]; vinculados: number };
const doLocal = (l: Selecao) => ({ municipio: l.municipio, nome: l.rua, tipoLocal: l.tipo });

/** Sem `local`, vale para todos os locais deste navegador. */
export function gerenciarAvisos(local: Selecao | null, acao: "pausar" | "retomar" | "remover", canal?: Canal, horas?: number) {
  return postJson<Gerencia>("/api/inscricoes/meus", { ...(local ? doLocal(local) : { todos: true }), acao, canal, horas });
}

export function salvarPreferencias(local: Selecao | null, preferencias: Preferencias, canal?: Canal) {
  return postJson<Gerencia>("/api/inscricoes/meus", { ...(local ? doLocal(local) : { todos: true }), acao: "configurar", canal, preferencias });
}

export function assinarPush(local: Selecao, assinatura: PushSubscriptionJSON) {
  return postJson<{ canais: CanalLocal[] }>("/api/push/assinar", { ...local, tipoLocal: local.tipo, assinatura });
}

/* ---------------------------- Central de avisos ------------------------ */

export type AvisoRecebido = {
  ids: number[];
  tipo: string;
  servico: Servico | null;
  titulo: string;
  linhas: string[];
  em: string;
  lido: boolean;
  local: Selecao;
  canais: { canal: Canal; status: "pendente" | "enviando" | "aceito" | "entregue" | "falhou"; em: string | null; erro: string | null }[];
};

export const buscarAvisos = (servico: string, dias: number, signal?: AbortSignal) =>
  getJson<{ itens: AvisoRecebido[]; naoLidas: number }>(`/api/avisos?dias=${dias}${servico ? `&servico=${servico}` : ""}`, signal);
export const marcarLidas = (ids?: number[]) => postJson<{ ok: true }>("/api/avisos/lidas", { ids });

/* ------------------------- Histórico e ocorrência ---------------------- */

export type Resumo = {
  quantidade: number;
  programadas: number;
  mediaMs: number | null;
  maiorMs: number | null;
  semServicoMs: number;
  monitoradoMs: number;
  disponibilidade: number | null;
};

export type Historico = Resumo & {
  monitoradoDesde: string | null;
  lacunas: { inicio: string; fim: string }[];
  anterior: Resumo | null;
  porHora: number[];
  porSemana: number[];
  serie: { rotulo: string; total: number }[];
  ocorrencias: {
    id: number; bairro: string; inicio: string; fim: string | null; emAndamento: boolean; fimImpreciso: boolean;
    duracaoMs: number | null; programada: boolean; motivo: string | null; consumidores: number | null;
  }[];
};

export type Ocorrencia = {
  id: number; servico: "energia" | "agua"; municipio: string; bairro: string; inicio: string; previsao: string | null; equipe: string | null;
  programada: boolean; situacao: number | null; motivo: string | null; consumidores: number | null; vista_em: string; vista_ultima: string; fim: string | null;
  fim_impreciso: boolean;
  eventos: { em: string; tipo: "registrada" | "previsao" | "equipe" | "situacao" | "consumidores" | "encerrada"; de: string | null; para: string | null }[];
};

export const buscarOcorrencia = (id: number, signal?: AbortSignal) => getJson<Ocorrencia>(`/api/ocorrencia?id=${id}`, signal);

function parametros(sel: Selecao) {
  const params = new URLSearchParams({ municipio: sel.municipio, rua: sel.rua });
  if (sel.bairro) params.set("bairro", sel.bairro);
  if (sel.pontos?.length) params.set("pts", sel.pontos.map(([lat, lon]) => `${lat},${lon}`).join(";"));
  else {
    params.set("texto", sel.texto || sel.rua);
    if (sel.magicKey) params.set("magicKey", sel.magicKey);
  }
  return params;
}

export function buscarHistorico(sel: Selecao, servico: "energia" | "agua", periodo: { periodo: string } | { de: string; ate: string }, signal?: AbortSignal) {
  const params = parametros(sel);
  params.set("servico", servico);
  for (const [k, v] of Object.entries(periodo)) params.set(k, v);
  return getJson<Historico>(`/api/historico?${params}`, signal);
}

/* ------------------------------ Estado todo ---------------------------- */

export type AlertaRadar = { id: number; municipio: string; bairro: string; servico: Servico; operadora: string | null; pessoas: number; inicio: string; confirmado: boolean };

export type DadosPainel = {
  energia: { ok: boolean; atual: boolean; atualizadoEm: string | null; interrupcoes: number; consumidores: number; municipios: number };
  agua: { cidades: number; total: number; atual: boolean; atualizadoEm: string | null; interrupcoes: number; programadas: number };
  relatos24h: number;
  radar: AlertaRadar[];
};
export const buscarPainel = (signal?: AbortSignal) => getJson<DadosPainel>("/api/painel", signal);

export type ItemMapa = {
  id: number; municipio: string; bairro: string; ponto: [number, number] | null; consumidores?: number; inicio: string; previsao: string | null;
  programada: boolean; equipe?: string; situacao?: number;
};
export type DadosMapaEstado = {
  energia: { ok: boolean; atual: boolean; atualizadoEm: string | null; itens: ItemMapa[] };
  agua: { cidades: number; total: number; atual: boolean; atualizadoEm: string | null; itens: ItemMapa[] };
  semEnergia?: { municipio: string; empresa: string }[];
  semAgua?: string[];
  relatos: { municipio: string; bairro: string; servico: Servico; operadora: string | null; pessoas: number; inicio: string; ponto: [number, number] | null }[];
  radar: (AlertaRadar & { ponto: [number, number] | null })[];
};
export const buscarMapaEstado = (signal?: AbortSignal) => getJson<DadosMapaEstado>("/api/mapa-estado", signal);

export type DadosCidade = {
  municipio: string; slug: string; bairro: { nome: string; slug: string; ponto: [number, number] } | null;
  energia: { empresa?: Empresa | null; ressalva?: string | null; ok: boolean; atual: boolean; atualizadoEm: string | null; abertas: { id: number; bairro: string; slug: string | null; consumidores: number; inicio: string; previsao: string | null; equipe: string | null; programada: boolean }[] };
  agua: { bairro: string; inicio: string; previsao: string | null; situacao: number; motivo: string | null }[];
  aguaEm: string | null; aguaRessalva?: string | null;
  radar: AlertaRadar[]; relatos24h: number;
  mes: { quantidade: number; mediaMs: number | null; maiorMs: number | null; monitoradoMs: number };
  bairros: { nome: string; slug: string; registros: number }[];
};
export const buscarCidade = (cidade: string, bairro?: string, signal?: AbortSignal) =>
  getJson<DadosCidade>(`/api/cidade?${new URLSearchParams({ cidade, ...(bairro && { bairro }) })}`, signal);

export type DadosRanking = {
  dias: number; disponivel: boolean; monitoradoMs: number; exigidoMs: number;
  cidades: { nome: string; slug: string; populacao: number; interrupcoes: number; programadas: number; horas: number; indice: number }[];
};
export const buscarRanking = (dias: number, signal?: AbortSignal) => getJson<DadosRanking>(`/api/ranking?dias=${dias}`, signal);

export const buscarOperadoras = () => getJson<{ operadoras: { id: string; nome: string }[] }>("/api/operadoras").then(r => r.operadoras);
export const sugerirOperadora = (nome: string) => postJson<{ ok: true }>("/api/operadoras", { nome });
