import type { ReactNode } from "react";
import { aoNavegar } from "@/lib/rota";

const link = "font-medium text-blue-700 underline dark:text-blue-300";
function Pagina({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-8 leading-relaxed sm:px-8 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{titulo}</h1>
      <p className="text-sm text-muted-foreground">Em vigor desde 26 de dezembro de 2026.</p>
      {children}
    </article>
  );
}
const Contato = () => <a className={link} href="https://github.com/hlatki01/caiuai/issues" target="_blank" rel="noopener noreferrer">página pública do projeto</a>;

export function Privacidade() {
  return (
    <Pagina titulo="Política de privacidade">
      <p>Você pode consultar sem se identificar. Só guardamos dados pessoais quando você pede avisos ou cria uma conta.</p>
      <h2>O que guardamos e por quê</h2>
      <ul>
        <li><strong>Avisos:</strong> e-mail ou WhatsApp, endereço acompanhado e preferências, para enviar o que você pediu. Vale o seu consentimento: você aceita esta política no pedido e depois confirma cada canal. Guardamos a data e a versão aceita. Pedidos não confirmados são apagados quando o prazo vence.</li>
        <li><strong>Notificações do aparelho:</strong> o endereço de entrega gerado pelo seu navegador.</li>
        <li><strong>Conta opcional:</strong> e-mail e locais salvos, para usar em outros aparelhos. Não há senha.</li>
        <li><strong>Relatos:</strong> serviço, rua ou bairro informado e horário. São públicos e não mostram quem relatou. Não guardamos a sua posição.</li>
        <li><strong>Visitas:</strong> página aberta, cidade consultada, site de onde você veio e tipo de aparelho, para saber o que melhorar. Não guardamos o IP, a rua nem o bairro. Um código que muda todo dia evita contar você duas vezes, e o segredo que o gera nunca é gravado. Você pode recusar essa contagem no aviso que aparece ao entrar ou depois, em “Cookies”, no rodapé.</li>
        <li><strong>Segurança:</strong> um código aleatório do navegador e um código derivado do endereço IP, que muda todo dia e é apagado em 7 dias, para conter abuso nos relatos.</li>
      </ul>
      <h2>O que fica no seu aparelho</h2>
      <p>Locais salvos, tema, operadora e as últimas consultas, para funcionar sem conexão. Quem só consulta não recebe cookies nossos. Ao pedir avisos ou entrar na conta, um cookie passa a reconhecer o seu navegador e outro a sua conta. Não há publicidade.</p>
      <h2>Quem mais participa</h2>
      <ul>
        <li>Copel, Cocel e Sanepar recebem do nosso servidor a consulta às interrupções. A Sanepar recebe só a área da cidade, nunca o seu endereço.</li>
        <li>Esri, Photon e ViaCEP recebem o texto da busca de endereço ou as coordenadas, quando você usa a localização, também sem identificação.</li>
        <li>OpenStreetMap entrega as imagens do mapa direto ao seu navegador e, por isso, vê o seu endereço IP.</li>
        <li>Cloudflare protege o site e mede visitas de forma agregada.</li>
        <li>O provedor de e-mail, o WhatsApp e o serviço de notificações do seu navegador entregam as mensagens que você pediu.</li>
      </ul>
      <p>Alguns desses serviços funcionam fora do Brasil. Não vendemos dados.</p>
      <h2>Por quanto tempo</h2>
      <ul>
        <li>Inscrições e conta: até você cancelar ou apagar.</li>
        <li>Avisos enviados: 90 dias.</li>
        <li>Visitas: 12 meses.</li>
        <li>Cópias de segurança: 30 dias. Um dado apagado some delas nesse prazo.</li>
        <li>Histórico oficial de interrupções: sem prazo, porque não tem dados pessoais.</li>
      </ul>
      <h2>Seus direitos</h2>
      <p>Em <a className={link} href="/#notificacoes" onClick={aoNavegar}>Meus locais</a>, abra “Usar em outros aparelhos e meus dados” para baixar tudo em um arquivo ou apagar. Todo aviso também traz um link de cancelamento. Dúvidas podem ser enviadas pela <Contato />. Ela é pública: não escreva dados pessoais lá.</p>
    </Pagina>
  );
}

export function Termos() {
  return (
    <Pagina titulo="Termos de uso">
      <p>O CaiuAI é um serviço gratuito e independente. Não tem vínculo com a Copel, a Sanepar ou operadoras de internet.</p>
      <h2>O que esperar</h2>
      <ul>
        <li>Mostramos dados publicados pela Copel, pela Cocel e pela Sanepar, que podem atrasar, mudar ou estar incompletos.</li>
        <li>“Sem interrupção registrada” quer dizer que a fonte não informou uma falta. Não garante que o serviço está funcionando no seu endereço.</li>
        <li>Relatos são de moradores e podem estar errados. Eles aparecem separados dos dados oficiais.</li>
        <li>Os avisos dependem de outros serviços e podem atrasar ou não chegar. Não dependa só deles se a energia ou a água forem essenciais para a sua saúde.</li>
      </ul>
      <h2>Em caso de perigo</h2>
      <p>Fio caído ou risco de choque: afaste-se e ligue para a Copel, 0800 51 00 116, ou para os bombeiros, 193. O CaiuAI não registra chamados nas concessionárias.</p>
      <h2>Uso dos relatos</h2>
      <p>Relate só o que acontece com você e não inclua dados de outras pessoas. Relatos falsos podem ser ocultados, e o aparelho que os envia pode ser bloqueado.</p>
      <h2>Mudanças</h2>
      <p>O serviço pode mudar ou ser encerrado. Se estes termos mudarem, a data no início da página muda junto. Dúvidas: <Contato />.</p>
    </Pagina>
  );
}
