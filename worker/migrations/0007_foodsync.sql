-- Biblioteca de alimentos, etapa 2: sincronização entre aparelhos da mesma conta e atualização incremental do catálogo.
-- Só dados de alimentos (nome e valores nutricionais). Nada de glicemia, insulina ou refeições registradas.
-- food_sync: um registro por alimento da conta (sub). rev sobe a cada gravação aceita; seq é o cursor incremental da conta.
-- Exclusão = lápide (deleted=1, data nula): evita que um aparelho desatualizado faça o alimento reaparecer.
CREATE TABLE IF NOT EXISTS food_sync (
  sub TEXT NOT NULL,
  id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  data TEXT,
  updated_at INTEGER NOT NULL,
  by_dev TEXT,
  PRIMARY KEY (sub, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS food_sync_seq ON food_sync(sub, seq);
-- food_catalog: catálogo oficial (TACO/USDA) publicado por scripts/foodlib-publish.js. cver = versão do catálogo em que o registro mudou por último.
CREATE TABLE IF NOT EXISTS food_catalog (
  id TEXT PRIMARY KEY,
  cver INTEGER NOT NULL,
  h TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS food_catalog_cver ON food_catalog(cver, id);
