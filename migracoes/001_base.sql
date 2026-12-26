create table inscricoes (
  id uuid primary key,
  canal text not null check (canal in ('email', 'whatsapp', 'push')),
  destino text not null,
  chave_rua text not null,
  tipo_local text not null check (tipo_local in ('rua', 'bairro')),
  municipio text not null,
  rua text not null,
  bairro text,
  pontos jsonb not null,
  controles text[] not null default '{}',
  ativo boolean not null default false,
  confirmado boolean not null default false,
  token text unique,
  codigo text unique,
  solicitado_em timestamptz,
  expira timestamptz,
  confirmado_em timestamptz,
  revisao integer not null default 0,
  unique (canal, destino, chave_rua)
);
create index inscricoes_controles on inscricoes using gin (controles);
create index inscricoes_chave_rua on inscricoes (chave_rua) where confirmado and ativo;

create table comunidade_locais (
  chave text primary key,
  nome text not null,
  bairro text,
  bairro_postal text,
  lat double precision not null,
  lon double precision not null,
  geocodificada boolean not null default false
);
create table relatos (
  id text primary key,
  local text not null,
  servico text not null check (servico in ('energia', 'agua')),
  inicio timestamptz not null,
  fim timestamptz
);
create index relatos_local on relatos (local, servico, inicio desc);
create unique index relatos_abertos on relatos (local, servico) where fim is null;
create table relato_votos (
  relato_id text not null references relatos on delete cascade,
  dispositivo text not null,
  voto text not null check (voto in ('cima', 'baixo')),
  primary key (relato_id, dispositivo)
);
create table relato_voltou (
  relato_id text not null references relatos on delete cascade,
  dispositivo text not null,
  primary key (relato_id, dispositivo)
);
create table sintoma_votos (
  local text not null,
  servico text not null,
  sintoma text not null,
  dispositivo text not null,
  em timestamptz,
  primary key (local, servico, sintoma, dispositivo)
);

create table configuracoes (
  chave text primary key,
  valor jsonb not null
);

-- desfazer
drop table configuracoes, sintoma_votos, relato_voltou, relato_votos, relatos, comunidade_locais, inscricoes;
