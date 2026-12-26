-- Uma linha por interrupção e bairro. `fim` só é gravado depois de duas leituras seguidas sem ela.
create table ocorrencias (
  id bigint generated always as identity primary key,
  servico text not null check (servico in ('energia', 'agua')),
  codigo text not null,
  municipio text not null,
  bairro text not null,
  pontos jsonb not null default '[]',
  consumidores integer,
  consumidores_max integer,
  inicio timestamptz not null,
  previsao timestamptz,
  equipe text,
  programada boolean not null default false,
  situacao integer,
  motivo text,
  vista_em timestamptz not null,
  vista_ultima timestamptz not null,
  ausente_desde timestamptz,
  fim timestamptz,
  -- Verdadeiro quando houve lacuna de leitura entre a última vez vista e o fim.
  fim_impreciso boolean not null default false
);
create unique index ocorrencias_abertas on ocorrencias (servico, codigo, municipio, bairro) where fim is null;
create index ocorrencias_municipio on ocorrencias (municipio, servico, inicio desc);
create index ocorrencias_periodo on ocorrencias (servico, inicio);

create table ocorrencia_eventos (
  id bigint generated always as identity primary key,
  ocorrencia_id bigint not null references ocorrencias on delete cascade,
  em timestamptz not null,
  tipo text not null check (tipo in ('registrada', 'previsao', 'equipe', 'situacao', 'consumidores', 'encerrada')),
  de text,
  para text
);
create index ocorrencia_eventos_ocorrencia on ocorrencia_eventos (ocorrencia_id, em);

-- A Sanepar só responde por ponto, então a água é ligada aos locais acompanhados.
create table ocorrencia_locais (
  ocorrencia_id bigint not null references ocorrencias on delete cascade,
  escopo text not null,
  ausente_desde timestamptz,
  fim timestamptz,
  primary key (ocorrencia_id, escopo)
);
create index ocorrencia_locais_abertas on ocorrencia_locais (escopo) where fim is null;

-- Períodos em que a fonte foi realmente lida. Escopo "PR" para a Copel e o endereço (escopoDoLocal) para a Sanepar.
create table cobertura (
  fonte text not null,
  escopo text not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  primary key (fonte, escopo, inicio)
);
create table fontes (
  fonte text primary key,
  ultima_ok timestamptz,
  ultima_tentativa timestamptz not null,
  falhas_seguidas integer not null default 0,
  duracao_ms integer,
  erro text
);

-- desfazer
drop table fontes, cobertura, ocorrencia_locais, ocorrencia_eventos, ocorrencias;
