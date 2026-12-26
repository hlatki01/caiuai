import { Droplets, Info, MapPin, Zap } from "lucide-react";
import { BlurFade } from "@/components/ui/blur-fade";
import { BentoCard, BentoGrid } from "@/components/ui/bento-grid";
import { GridPattern } from "@/components/ui/grid-pattern";

function FundoCartao({ cor }: { cor: string }) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <GridPattern
        width={26}
        height={26}
        className="fill-transparent stroke-slate-900/[0.08] [mask-image:radial-gradient(240px_circle_at_15%_0%,white,transparent)] dark:stroke-white/[0.07]"
      />
      <div className={`absolute -right-10 top-6 h-36 w-36 rounded-full blur-3xl ${cor}`} />
    </div>
  );
}

export function ComoFunciona() {
  return (
    <section id="como-funciona" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-16 pt-4 sm:px-8">
      <BlurFade inView inViewMargin="-80px">
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700 dark:text-sky-300/80">Como funciona</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Três camadas de dados, uma resposta simples
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Localizamos sua rua, cruzamos com as ocorrências da Copel e com os polígonos de parada da Sanepar, e
            mostramos o status por serviço.
          </p>
        </div>
      </BlurFade>

      <BlurFade inView inViewMargin="-60px" delay={0.08}>
        <BentoGrid className="auto-rows-[19rem] grid-cols-1 md:grid-cols-3">
          <BentoCard
            name="Localize sua rua"
            description="Escolha o município, digite a rua com autocompletar ou use o GPS. Endereços localizados pela base do OpenStreetMap e pelo geocodificador da Esri."
            href="#consulta"
            cta="Consultar agora"
            Icon={MapPin}
            className="md:col-span-1"
            background={<FundoCartao cor="bg-emerald-400/15" />}
          />
          <BentoCard
            name="Energia elétrica (Copel)"
            description="Interrupções em andamento do painel público da Copel, agrupadas por bairro, com consumidores afetados, início, previsão de retorno e status da equipe."
            href="https://cdn.copel.com/aneel-informacoes/index.html"
            cta="Ver painel oficial"
            Icon={Zap}
            className="md:col-span-1"
            background={<FundoCartao cor="bg-amber-400/15" />}
          />
          <BentoCard
            name="Água e esgoto (Sanepar)"
            description="Paradas do mapa oficial da Sanepar, lidas por cidade e cruzadas com o ponto da sua rua: motivo, situação e previsão de normalização."
            href="https://www.sanepar.com.br/esta-sem-agua"
            cta="Ver mapa oficial"
            Icon={Droplets}
            className="md:col-span-1"
            background={<FundoCartao cor="bg-sky-400/15" />}
          />
        </BentoGrid>
      </BlurFade>

      <BlurFade inView inViewMargin="-60px" delay={0.1}>
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-border bg-card/70 p-5 text-sm text-muted-foreground sm:flex-row sm:items-start dark:border-white/8 dark:bg-white/[0.025]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary/70 text-sky-700 dark:border-white/10 dark:bg-white/5 dark:text-sky-300">
            <Info className="h-4 w-4" />
          </span>
          <div className="space-y-1.5">
            <p className="font-medium text-foreground dark:text-slate-200">Transparência sobre os dados</p>
            <p className="leading-relaxed">
              A Copel divulga falhas por bairro. O bairro da sua rua é estimado pela proximidade com os bairros
              cadastrados na própria base da Copel, e uma interrupção a até 600 m também é sinalizada. O mapa
              oficial de manobras da Sanepar é lido por cidade e cruzado com o ponto da rua. Se a luz ou a água acabou de cair, a
              concessionária pode levar alguns minutos para registrar a ocorrência.
            </p>
            <p className="leading-relaxed">
              Esta página é um projeto independente e não é um serviço oficial. Contatos oficiais: Copel 0800 51 00
              116 · Sanepar 0800 200 0115.
            </p>
          </div>
        </div>
      </BlurFade>
    </section>
  );
}
