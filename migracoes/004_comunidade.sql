create table operadoras (
  id text primary key,
  nome text not null unique,
  -- Sugestões do público só aparecem na lista depois de aprovadas.
  aprovada boolean not null default false,
  criada_em timestamptz not null default now()
);
insert into operadoras (id, nome, aprovada) values
  ('vivo', 'Vivo', true), ('claro', 'Claro', true), ('tim', 'TIM', true), ('oi', 'Oi', true),
  ('ligga', 'Ligga', true), ('unifique', 'Unifique', true);

alter table relatos drop constraint relatos_servico_check;
alter table relatos add constraint relatos_servico_check check (servico in ('energia', 'agua', 'internet')),
  add column municipio text,
  add column bairro text,
  add column operadora text references operadoras,
  add column problema text check (problema in ('sem_conexao', 'lenta', 'oscilando')),
  add column oculto boolean not null default false,
  add constraint relatos_internet check ((servico = 'internet') = (operadora is not null and problema is not null));
drop index relatos_abertos;
create unique index relatos_abertos on relatos (local, servico, coalesce(operadora, '')) where fim is null and not oculto;
create index relatos_recentes on relatos (inicio desc);

-- Quem disse que o problema existe ou continua. `origem` é um hash do IP que muda todo dia e é apagado em 7 dias.
create table relato_confirmacoes (
  relato_id text not null references relatos on delete cascade,
  dispositivo text not null,
  origem text,
  em timestamptz not null default now(),
  primary key (relato_id, dispositivo)
);
create index relato_confirmacoes_em on relato_confirmacoes (em);

create table dispositivos_bloqueados (
  dispositivo text primary key,
  em timestamptz not null default now()
);

-- Concentrações fora do normal, abertas enquanto os relatos continuam chegando.
create table radar (
  id bigint generated always as identity primary key,
  municipio text not null,
  bairro text not null,
  servico text not null,
  operadora text references operadoras,
  inicio timestamptz not null default now(),
  fim timestamptz,
  pessoas integer not null
);
create unique index radar_aberto on radar (municipio, bairro, servico, coalesce(operadora, '')) where fim is null;

alter table inscricoes add column operadora text references operadoras;

-- desfazer
alter table inscricoes drop column operadora;
drop table radar, dispositivos_bloqueados, relato_confirmacoes;
delete from relatos where servico = 'internet' or oculto;
drop index relatos_recentes, relatos_abertos;
alter table relatos drop constraint relatos_internet, drop constraint relatos_servico_check,
  drop column municipio, drop column bairro, drop column operadora, drop column problema, drop column oculto;
alter table relatos add constraint relatos_servico_check check (servico in ('energia', 'agua'));
create unique index relatos_abertos on relatos (local, servico) where fim is null;
drop table operadoras;
