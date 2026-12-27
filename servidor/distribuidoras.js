// Cidades em que a energia da maioria dos moradores não é da Copel (Aneel, "Distribuidora por município").
// `lida`: a empresa publica as faltas e nós as lemos. Sem isso, a cidade aparece como "sem dados".
const CPFL = { nome: "CPFL Santa Cruz", telefone: "0800 772 2196", lida: false };
export const DISTRIBUIDORAS = {
  "Campo Largo": { nome: "Cocel", telefone: "0800 726 2121", lida: true },
  "Guarapuava": { nome: "Energisa Sul-Sudeste", telefone: "0800 701 0326", lida: false },
  "Rio Negro": { nome: "Celesc", telefone: "0800 048 0196", lida: false },
  "Coronel Vivida": { nome: "Pacto Energia", telefone: "0800 046 1244", lida: false },
  "Jacarezinho": CPFL,
  "Ribeirão Claro": CPFL,
  "Barra do Jacaré": CPFL,
};
/** Nulo quando a principal é a Copel. */
export const distribuidora = municipio => DISTRIBUIDORAS[municipio] ?? null;

// Cidades em que a maioria é da Copel e uma parte é de quem não lemos. Aneel, 12/2026; nas cooperativas rurais, base de 12/2025.
const PARTE = Object.entries({
  "da Energisa Sul-Sudeste": ["Candói", "Campina do Simão", "Inácio Martins"],
  "da Ceral-Dis": ["Arapoti", "Jaguariaíva", "São José da Boa Vista"],
  "da Castro-Dis": ["Castro", "Carambeí", "Doutor Ulysses"],
  "da Ceral-Dis ou da Castro-Dis": ["Piraí do Sul"],
  "da Celesc": ["Guaratuba", "Palmas", "General Carneiro"],
  "de cooperativa rural": ["Marechal Cândido Rondon", "Quatro Pontes", "Mercedes", "Pato Bragado",
    "Palotina", "Maripá", "Assis Chateaubriand", "Nova Santa Rosa", "Terra Roxa",
    "Medianeira", "Missal", "Serranópolis do Iguaçu", "Santa Helena", "Matelândia", "Ramilândia", "São Miguel do Iguaçu",
    "Chopinzinho", "Sulina", "Saudade do Iguaçu", "São João",
    "Santo Antônio da Platina", "Abatiá", "Bandeirantes", "Guapirama"],
});
/** Aviso para quem não é cliente da Copel; nulo onde ela atende quase todos ou onde `distribuidora` já responde. */
export function ressalvaDaEnergia(municipio) {
  const parte = PARTE.find(([, cidades]) => cidades.includes(municipio));
  return parte ? `Vale só para clientes da Copel: parte de ${municipio} recebe energia ${parte[0]}, sem dados aqui.` : null;
}

// Cidades em que a água não é da Sanepar (SINISA, ano de 2023). Doutor Ulysses e Santo Antônio do Paraíso não
// responderam ao SINISA e vêm da dissertação de J. Stulp (Unioeste, 2025).
export const SEM_SANEPAR = ["Abatiá", "Alvorada do Sul", "Andirá", "Ângulo", "Antonina", "Bandeirantes", "Barracão", "Boa Ventura de São Roque",
  "Colorado", "Doutor Ulysses", "Entre Rios do Oeste", "Flórida", "Ibiporã", "Iguaraçu", "Itambaracá", "Jaguapitã", "Jaguariaíva", "Japurá",
  "Jardim Olinda", "Jataizinho", "Jussara", "Kaloré", "Lobato", "Marechal Cândido Rondon", "Marialva", "Mariluz", "Marumbi", "Mercedes",
  "Miraselva", "Munhoz de Melo", "Nossa Senhora das Graças", "Nova Fátima", "Nova Santa Bárbara", "Paranaguá", "Paranapoema", "Pato Bragado",
  "Peabiru", "Pitangueiras", "Porto Barreiro", "Prado Ferreira", "Presidente Castelo Branco", "Quatro Pontes", "Ribeirão Claro",
  "Santa Cecília do Pavão", "Santa Isabel do Ivaí", "Santa Mônica", "Santo Antônio do Paraíso", "São Jerônimo da Serra", "São Jorge do Ivaí",
  "Sarandi", "Sertaneja", "Sertanópolis", "Tapejara", "Terra Rica", "Tupãssi"];
/** Por que não há dados de água na cidade; nulo onde a Sanepar atende. */
export const ressalvaDaAgua = municipio => (SEM_SANEPAR.includes(municipio)
  ? `A água de ${municipio} não é da Sanepar, e ainda não lemos os dados do serviço que atende a cidade.` : null);

export const CODIGO_COCEL = "cocel-";
export const daCocel = o => o.codigo.startsWith(CODIGO_COCEL);
export const empresaDa = o => (daCocel(o) ? "Cocel" : "Copel");
