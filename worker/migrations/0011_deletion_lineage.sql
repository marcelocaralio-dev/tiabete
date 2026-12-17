-- GLUXO · exclusão de conta, parte 2. Aditiva: não apaga nem altera dados. APLIQUE (depois da 0010) ANTES de publicar o Worker.
-- O marcador da conta deixa de ser apagado quando a pessoa volta a entrar:
--   deleted_at        = "geração" da identidade; aparelhos precisam tratá-la antes de sincronizar (dados antigos não voltam, nem por backup restaurado);
--   reborn_at         = quando uma conta nova foi criada pelo mesmo Google (NULL = continua excluída);
--   trial_started_at  = início do teste gratuito já usado (a conta nova não ganha outro).
-- Continua sem e-mail, nome ou identificador em claro.
ALTER TABLE deleted_accounts ADD COLUMN reborn_at INTEGER;
ALTER TABLE deleted_accounts ADD COLUMN trial_started_at INTEGER;
