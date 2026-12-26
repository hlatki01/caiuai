create table admins (
  id integer primary key generated always as identity,
  nome text not null unique,
  senha text not null,
  totp text not null,
  papel text not null check (papel in ('admin', 'moderador')),
  -- Último código usado: o mesmo não vale duas vezes.
  ultimo_passo bigint not null default 0,
  criado_em timestamptz not null default now()
);
create table admin_sessoes (
  hash text primary key,
  admin_id integer not null references admins on delete cascade,
  expira timestamptz not null
);
create table auditoria (
  id bigint primary key generated always as identity,
  admin text not null,
  acao text not null,
  detalhe jsonb not null default '{}',
  em timestamptz not null default now()
);

-- desfazer
drop table auditoria, admin_sessoes, admins;
