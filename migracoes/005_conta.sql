create table contas (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  locais jsonb not null default '[]',
  revisao integer not null default 0,
  criada_em timestamptz not null default now(),
  ultimo_acesso timestamptz not null default now()
);
-- Só o hash dos segredos é guardado.
create table conta_links (
  hash text primary key,
  email text not null,
  expira timestamptz not null
);
create table conta_sessoes (
  hash text primary key,
  conta_id uuid not null references contas on delete cascade,
  criada_em timestamptz not null default now(),
  expira timestamptz not null
);

-- desfazer
update inscricoes set controles = array(select c from unnest(controles) c where c not like 'conta:%');
drop table conta_sessoes, conta_links, contas;
