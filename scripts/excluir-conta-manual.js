#!/usr/bin/env node
// Exclusão de conta pedida por e-mail (gluxoapp@gmail.com). NÃO executa nada: só imprime comandos e SQL para o responsável revisar e rodar.
// O SQL sai da mesma função da rota /v1/account/delete (purgeAccount), para as regras de exclusão e retenção não divergirem.
// Uso e verificação de titularidade: docs/CONFIGURACAO-EXCLUSAO-DE-CONTA.md
const path = require('path');
const { pathToFileURL } = require('url');
const lit = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
async function gerarSql(sub, aparelhos, now) {
  if (!/^[\w-]{3,64}$/.test(sub)) throw new Error('sub inválido');
  if (!aparelhos.every(a => /^[\w-]{8,80}$/.test(a))) throw new Error('id de aparelho inválido');
  const { purgeAccount } = await import(pathToFileURL(path.resolve(__dirname, '..', 'worker', 'src', 'index.js')).href);
  let lote = [];
  const DB = { prepare: sql => ({ bind: (...a) => ({ sql, a, all: async () => ({ results: aparelhos.map(id => ({ id })) }) }) }), batch: async l => { lote = l; } };
  await purgeAccount({ env: { DB }, now: () => now || Date.now() }, sub);
  return lote.map(s => { let i = 0; return s.sql.replace(/\?/g, () => lit(s.a[i++])) + ';'; }).join('\n') + '\n';
}
module.exports = { gerarSql };
if (require.main === module) (async () => {
  const [a, b, c, d] = process.argv.slice(2), cmd = sql => `npx wrangler d1 execute tiabete-licenses --remote --command "${sql}"`;
  if (a === '--email' && /^[\w.+-]+@[\w.-]+$/.test(b || '')) console.log('1) Ache a conta (rode em worker/):\n' + cmd(`SELECT sub FROM accounts WHERE lower(email)=lower('${b}')`) + '\n2) Liste os aparelhos (troque SUB):\n' + cmd(`SELECT id FROM devices WHERE sub='SUB'`) + '\n3) Gere o SQL:\nnode ../scripts/excluir-conta-manual.js --sub SUB --aparelhos ID1,ID2 > excluir.sql\n4) Revise e execute:\nnpx wrangler d1 execute tiabete-licenses --remote --file excluir.sql');
  else if (a === '--sub' && b) process.stdout.write(await gerarSql(b, c === '--aparelhos' && d ? d.split(',').filter(Boolean) : []));
  else { console.error('Uso: --email pessoa@dominio  |  --sub SUB [--aparelhos ID1,ID2]'); process.exit(2); }
})().catch(e => { console.error(e.message); process.exit(1); });
