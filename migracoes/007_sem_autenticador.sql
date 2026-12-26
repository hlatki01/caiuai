-- O acesso à administração passou a ser só por senha. A coluna fica por uma versão, para a anterior funcionar depois de uma reversão.
alter table admins alter column totp drop not null;

-- desfazer
delete from admins where totp is null;
alter table admins alter column totp set not null;
