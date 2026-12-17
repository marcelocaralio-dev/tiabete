-- Comprovação de origem: chave PÚBLICA de assinatura de cada aparelho autorizado, por conta. Nenhum dado pessoal; some com a conta.
CREATE TABLE IF NOT EXISTS prov_keys (
  kid TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  device_id TEXT NOT NULL,
  pub TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_user INTEGER NOT NULL DEFAULT 0,  -- contador do último envio aceito de perfil e preferências (repetição é recusada)
  last_food INTEGER NOT NULL DEFAULT 0   -- idem para a biblioteca de alimentos
);
CREATE INDEX IF NOT EXISTS prov_keys_sub ON prov_keys(sub, device_id);
