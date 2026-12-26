alter table inscricoes
  add column eventos text[] not null default '{falta_energia,falta_agua,normalizado,previsao,programada}',
  add column silencio_inicio smallint check (silencio_inicio between 0 and 1439),
  add column silencio_fim smallint check (silencio_fim between 0 and 1439),
  add column dias smallint[] not null default '{0,1,2,3,4,5,6}',
  add column intervalo_min integer not null default 0 check (intervalo_min between 0 and 1440),
  add column pausado_ate timestamptz,
  add column resumo text not null default 'nenhum' check (resumo in ('nenhum', 'diario', 'semanal')),
  add column lembretes smallint[] not null default '{24,6,1}',
  -- O que já foi avisado, por serviço. Nulo: a próxima leitura só guarda a referência.
  add column estado jsonb not null default '{}';

create table push_assinaturas (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  criada_em timestamptz not null default now()
);

create table avisos (
  id bigint generated always as identity primary key,
  -- Identificador público, usado pelo navegador para confirmar o recebimento.
  codigo uuid not null unique default gen_random_uuid(),
  inscricao_id uuid not null references inscricoes on delete cascade,
  -- Impede o mesmo aviso de entrar duas vezes na fila.
  chave text not null,
  tipo text not null,
  servico text,
  titulo text not null,
  linhas jsonb not null,
  ocorrencias bigint[] not null default '{}',
  status text not null default 'pendente'
    check (status in ('pendente', 'enviando', 'aceito', 'entregue', 'falhou', 'cancelado')),
  tentativas integer not null default 0,
  proxima_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  tentado_em timestamptz,
  enviado_em timestamptz,
  entregue_em timestamptz,
  lido_em timestamptz,
  erro text,
  unique (inscricao_id, chave)
);
create index avisos_fila on avisos (proxima_em) where status in ('pendente', 'enviando');
create index avisos_recentes on avisos (inscricao_id, criado_em desc);

-- desfazer
drop table avisos, push_assinaturas;
delete from inscricoes where canal = 'push';
alter table inscricoes drop column eventos, drop column silencio_inicio, drop column silencio_fim, drop column dias,
  drop column intervalo_min, drop column pausado_ate, drop column resumo, drop column lembretes, drop column estado;
