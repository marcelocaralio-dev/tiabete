-- Perfil e preferências por conta Google (identificador "sub"), sincronizados entre aparelhos.
-- SOMENTE perfil pessoal (nome, foto, nascimento, sexo, altura, peso) e preferências visuais. Nada de glicemia, refeições, registros de saúde,
-- diabetes, tratamento, insulina ou bolus, e nada de licença (licenças continuam nas tabelas próprias). Quem decide o que é aceito é src/contasync-core.js.
-- user_sync: um registro por item (id) da conta. rev sobe a cada gravação aceita (controle de concorrência otimista); seq é o cursor incremental.
CREATE TABLE IF NOT EXISTS user_sync (
  sub TEXT NOT NULL,
  id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  by_dev TEXT,
  PRIMARY KEY (sub, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS user_sync_seq ON user_sync(sub, seq);
