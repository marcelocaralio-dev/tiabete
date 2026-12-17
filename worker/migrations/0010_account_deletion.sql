-- GLUXO · exclusão de conta. Aditiva: não apaga nem altera dados existentes. APLIQUE ANTES de publicar o Worker que usa estas tabelas.
-- Marcadores mínimos (sem e-mail, nome ou identificador em claro) que impedem um aparelho antigo de recriar sozinho a conta excluída.
-- h = SHA-256 de "tb-del-v1|s|<sub>" (conta) ou "tb-del-v1|d|<id do aparelho>" (aparelho que estava vinculado).
CREATE TABLE IF NOT EXISTS deleted_accounts (
  h TEXT PRIMARY KEY,
  deleted_at INTEGER NOT NULL
);
