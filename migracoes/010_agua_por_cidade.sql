-- A água passa a ser lida por cidade, e cada parada guarda a área afetada. O endereço é conferido aqui, sem ir para a Sanepar.
-- shortcut: ocorrencia_locais fica sem uso para a versão anterior ainda funcionar; remover na próxima migração.
alter table ocorrencias add column area jsonb;

-- desfazer
alter table ocorrencias drop column area;
