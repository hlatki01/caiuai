import { useEffect, useRef, useState } from "react";
import { LoaderCircle, MapPin, Navigation, ArrowRight } from "lucide-react";
import { Combobox } from "@/components/Combobox";
import { Button } from "@/components/ui/button";

import { buscarLocais, localizarPorCoordenadas, type Selecao, type SugestaoLocal } from "@/lib/api";
import { tituloBairro } from "@/lib/format";

type Props = {
  atual: SugestaoLocal | null;
  onMapa: (cidade: string) => void;
  onConsultar: (sel: Selecao) => void;
  onAviso: (msg: string | null) => void;
  carregando: boolean;
};

export function SearchPanel({ atual, onMapa, onConsultar, onAviso, carregando }: Props) {
  const [texto, setTexto] = useState(atual ? (atual.tipo === "cidade" ? atual.municipio : `${atual.rua}, ${atual.municipio}`) : "");
  const [escolha, setEscolha] = useState<SugestaoLocal | null>(atual);
  const [aberta, setAberta] = useState(false);
  const [lista, setLista] = useState<SugestaoLocal[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [localizando, setLocalizando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const termo = texto.trim();

  useEffect(() => {
    if (termo.length < 2 || escolha) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const dados = await buscarLocais(termo, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setLista(dados.locais.map(l => l.tipo === "bairro" ? { ...l, rua: tituloBairro(l.rua) } : l));
        setAviso(dados.aviso || "");
      } catch {
        if (!ctrl.signal.aborted) setAviso("Não foi possível buscar endereços. Tente novamente.");
      } finally {
        if (!ctrl.signal.aborted) setBuscando(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [texto, escolha, termo]);

  function escolher(local: SugestaoLocal) {
    setEscolha(local);
    setTexto(local.tipo === "cidade" ? local.municipio : `${local.rua}, ${local.municipio}`);
    setAberta(false);
    setBuscando(false);
    setLista([]);
    setAviso("");
    onAviso(null);
    if (local.tipo === "cidade") onMapa(local.municipio);
    else onConsultar(local);
  }

  function submeter() {
    if (escolha) return escolher(escolha);
    if (lista.length === 1 && !aviso) return escolher(lista[0]);
    campo.current?.focus();
    setAberta(true);
    if (termo.length < 2) onAviso("Digite pelo menos duas letras do local.");
  }

  function usarLocalizacao() {
    onAviso(null);
    if (!("geolocation" in navigator)) {
      onAviso("Seu navegador não oferece localização. Digite a rua ou o bairro.");
      return;
    }
    setLocalizando(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const dados = await localizarPorCoordenadas(latitude, longitude);
          if ("foraDeCobertura" in dados) {
            onAviso("Sua localização está fora do Paraná. Por enquanto a consulta cobre só municípios paranaenses.");
            return;
          }
          escolher({
            municipio: dados.municipio,
            rua: dados.rua || "Minha localização",
            tipo: "rua",
            pontos: dados.pontos,
          });
        } catch (e) {
          onAviso(e instanceof Error ? e.message : "Não foi possível usar sua localização. Tente novamente.");
        } finally {
          setLocalizando(false);
        }
      },
      (erro) => {
        setLocalizando(false);
        if (erro.code === 1) {
          onAviso("Permissão de localização negada. Digite a rua ou o bairro.");
        } else if (erro.code === 3) {
          onAviso("A localização demorou demais para responder. Tente novamente.");
        } else {
          onAviso("Não foi possível obter sua localização. Digite a rua ou o bairro.");
        }
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
    );
  }

  return (
    <form onSubmit={e => { e.preventDefault(); submeter(); }}>
      <div className="busca-principal">
      <Combobox
        id="local"
        ariaLabel="Rua, bairro ou cidade"
        inputRef={campo}
        value={texto}
        disabled={localizando}
        onChange={valor => {
          setTexto(valor);
          setEscolha(null);
          setLista([]);
          setAviso("");
          setBuscando(valor.trim().length >= 2);
          setAberta(true);
          onAviso(null);
        }}
        open={aberta && !escolha && termo.length >= 2}
        onOpenChange={setAberta}
        items={lista}
        onSelect={escolher}
        getLabel={l => l.rua}
        getMeta={l => l.tipo === "cidade" ? "Mapa da cidade · PR" : `${l.tipo === "bairro" ? "Bairro" : "Rua"} · ${l.municipio}, PR`}
        getKey={l => `${l.tipo}|${l.rua}|${l.municipio}`}
        icon={<MapPin className="h-4 w-4" />}
        placeholder="Digite uma rua, bairro ou cidade"
        loading={buscando}
        emptyMessage={aviso || "Nenhum local encontrado. Confira o nome ou inclua a cidade após uma vírgula."}
      />
        <Button type="submit" disabled={carregando || buscando || localizando}
          className="h-11 cursor-pointer gap-2 rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700">
          {carregando ? "Consultando…" : escolha?.tipo === "cidade" ? "Ver mapa" : "Consultar"}
          {buscando || carregando ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
        </Button>
      </div>
      {aviso && lista.length > 0 && <p className="mt-2 text-xs text-amber-200">{aviso}</p>}
      <button type="button" onClick={usarLocalizacao} disabled={localizando}
        className="mt-3 inline-flex min-h-8 cursor-pointer items-center gap-2 text-sm font-medium text-blue-100 hover:text-white hover:underline">
        {localizando ? <LoaderCircle size={15} className="animate-spin" /> : <Navigation size={15} />}
        {localizando ? "Localizando…" : "Usar minha localização"}
      </button>
    </form>
  );
}
