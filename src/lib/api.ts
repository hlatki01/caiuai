export type Municipio = {
  nome: string;
  pop?: number | null;
};

export type SugestaoRua = {
  rua: string;
  texto: string;
  magicKey: string;
};

export type Selecao = {
  municipio: string;
  rua: string;
  bairro?: string;
  tipo?: "rua" | "bairro";
  pontos?: [number, number][];
  texto?: string;
  magicKey?: string;
};

export type Bairro = {
  nome: string;
  lat: number;
  lon: number;
};

export type Interrupcao = {
  id: string;
  bairro: string;
  consumidores: number;
  inicio: string | null;
  previsao: string | null;
  statusEquipe: string | null;
  programada: boolean;
  tipo: string | null;
  tipoEvento: string | null;
  distancia: number | null;
  noBairro: boolean;
  afeta: boolean;
};

export type Energia = {
  ok: boolean;
  erro: string | null;
  atualizadoEm: string | null;
  bairroAproximado?: string | null;
  interrupcoes: Interrupcao[];
};

export type Parada = {
  protocolo: string;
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

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const resp = await fetch(url, { signal });
  const dados = (await resp.json().catch(() => ({}))) as T & { erro?: string };
  if (!resp.ok) throw new Error(dados.erro || "Não foi possível concluir a consulta.");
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

export async function buscarMunicipios(q: string, signal?: AbortSignal): Promise<Municipio[]> {
  const dados = await getJson<{ municipios: Municipio[] }>(
    `/api/municipios?q=${encodeURIComponent(q)}`,
    signal,
  );
  return dados.municipios || [];
}

export async function buscarRuas(q: string, municipio: string, signal?: AbortSignal): Promise<SugestaoRua[]> {
  const dados = await getJson<{ ruas: SugestaoRua[] }>(
    `/api/ruas?q=${encodeURIComponent(q)}&municipio=${encodeURIComponent(municipio)}`,
    signal,
  );
  return dados.ruas || [];
}

export async function buscarBairros(municipio: string, signal?: AbortSignal): Promise<Bairro[]> {
  const dados = await getJson<{ bairros: Bairro[] }>(
    `/api/bairros?municipio=${encodeURIComponent(municipio)}`,
    signal,
  );
  return dados.bairros || [];
}

export function consultarSituacao(sel: Selecao, signal?: AbortSignal): Promise<Situacao> {
  const params = new URLSearchParams();
  params.set("municipio", sel.municipio);
  params.set("rua", sel.rua);
  if (sel.bairro) params.set("bairro", sel.bairro);
  if (sel.pontos && sel.pontos.length) {
    params.set("pts", sel.pontos.map(([lat, lon]) => `${lat},${lon}`).join(";"));
  } else {
    params.set("texto", sel.texto || sel.rua);
    if (sel.magicKey) params.set("magicKey", sel.magicKey);
  }
  return getJson<Situacao>(`/api/situacao?${params}`, signal);
}

export function localizarPorCoordenadas(lat: number, lon: number, signal?: AbortSignal): Promise<Localizacao> {
  return getJson<Localizacao>(`/api/localizacao?lat=${lat}&lon=${lon}`, signal);
}

export type ConfigInscricoes = { sitePublico?: string; emailConfigurado: boolean; whatsappConfigurado: boolean };

export type RespostaInscricao = { ok: boolean; aviso?: string; mensagem?: string };

export function configInscricoes(signal?: AbortSignal): Promise<ConfigInscricoes> {
  return getJson<ConfigInscricoes>("/api/inscricoes/config", signal);
}

export async function criarInscricao(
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
  },
  signal?: AbortSignal,
): Promise<RespostaInscricao> {
  const resp = await fetch("/api/inscricoes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
    signal,
  });
  const json = (await resp.json().catch(() => ({}))) as RespostaInscricao & { erro?: string };
  if (!resp.ok) throw new Error(json.erro || "Não foi possível ativar os avisos.");
  return json;
}

/* --------------------------- Comunidade ------------------------------- */

export type Servico = "energia" | "agua";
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
};

export type GraficoFaltas = {
  dia: PontoGrafico[];
  mes: PontoGrafico[];
  ano: PontoGrafico[];
};

export type ComunidadeDados = {
  abertos: RelatoComunidade[];
  historico: RelatoComunidade[];
  sintomas: Record<Servico, SintomaContagem[]>;
  grafico: GraficoFaltas;
};

export type LocalComunidade = {
  tipoLocal: "rua" | "bairro";
  municipio: string;
  nome: string;
  dispositivo: string;
};

async function postJson<T>(url: string, corpo: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const json = (await resp.json().catch(() => ({}))) as T & { erro?: string };
  if (!resp.ok) throw new Error(json.erro || "Não foi possível concluir a ação.");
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
  dados: LocalComunidade & { servico: Servico; acao: "sem" | "voltou"; inicio?: string },
): Promise<{ ok: boolean; jaRegistrado?: boolean; relato?: RelatoComunidade }> {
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

export type CanalLocal = Selecao & {
  copiavel: boolean;
  canal: "E-mail" | "WhatsApp";
  ativo: boolean;
  pendente: boolean;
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

export function gerenciarAvisos(local: Selecao, acao: "pausar" | "retomar" | "remover", canal?: CanalLocal["canal"]) {
  return postJson<{ canais: CanalLocal[]; vinculados: number }>("/api/inscricoes/meus", {
    municipio: local.municipio, nome: local.rua, tipoLocal: local.tipo, acao, canal,
  });
}
