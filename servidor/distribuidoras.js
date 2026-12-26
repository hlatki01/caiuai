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

export const CODIGO_COCEL = "cocel-";
export const daCocel = o => o.codigo.startsWith(CODIGO_COCEL);
export const empresaDa = o => (daCocel(o) ? "Cocel" : "Copel");
