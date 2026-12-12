-- Perfil e preferências por conta, v2: exclusões sincronizadas (marcadores), horário da edição, identificador da alteração e histórico de versões.
-- Aditiva: não altera nem apaga nenhuma linha de user_sync; aparelhos com a versão anterior do sincronizador continuam funcionando.
ALTER TABLE user_sync ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;   -- 1 = marcador de exclusão (a linha é mantida de propósito)
ALTER TABLE user_sync ADD COLUMN ut INTEGER NOT NULL DEFAULT 0;        -- horário da edição informado pelo aparelho, já limitado ao relógio do servidor
ALTER TABLE user_sync ADD COLUMN cid TEXT;                             -- identificador da alteração (torna o reenvio após falha de rede idempotente)
-- Versões substituídas ou recusadas, para recuperação sem perda (as 8 mais recentes por item). why: 'superseded' | 'stale'.
CREATE TABLE IF NOT EXISTS user_sync_hist (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  ut INTEGER NOT NULL DEFAULT 0,
  by_dev TEXT,
  cid TEXT,
  why TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS user_sync_hist_i ON user_sync_hist(sub, id, n);
