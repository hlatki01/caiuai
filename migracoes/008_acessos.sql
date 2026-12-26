-- Visitas ao site, sem IP nem endereço. O código do visitante usa um segredo diário que nunca é gravado.
create table acessos (
  id bigint primary key generated always as identity,
  em timestamptz not null default now(),
  tipo text not null check (tipo in ('pagina', 'consulta')),
  pagina text not null,
  municipio text,
  origem text,
  aparelho text not null check (aparelho in ('celular', 'tablet', 'computador')),
  instalado boolean not null,
  visitante text not null
);
create index acessos_em on acessos (em);

-- desfazer
drop table acessos;
