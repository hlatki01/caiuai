-- Quando e qual versão da política e dos termos a pessoa aceitou. Nulo: pedido anterior a este registro, ou notificação do navegador.
alter table inscricoes add column aceite_em timestamptz, add column aceite_versao text;
alter table conta_links add column aceite_versao text;
alter table contas add column aceite_em timestamptz, add column aceite_versao text;

-- desfazer
alter table inscricoes drop column aceite_em, drop column aceite_versao;
alter table conta_links drop column aceite_versao;
alter table contas drop column aceite_em, drop column aceite_versao;
