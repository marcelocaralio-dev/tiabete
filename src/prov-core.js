/* Comprovação de origem: o texto exato que o aparelho assina e o servidor confere. O mesmo código roda no app e no Worker/testes. Sem rede, sem banco. */
const pvCanon = v => v === null || typeof v !== 'object' ? JSON.stringify(v === undefined ? null : v) : Array.isArray(v) ? '[' + v.map(pvCanon).join(',') + ']' : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + pvCanon(v[k])).join(',') + '}';
const pvSync = (path, c, g, k, n, items) => pvCanon(['gluxo-sync-v1', path, c, g, k, n, JSON.parse(JSON.stringify(items))]);
const pvMan = m => pvCanon(['gluxo-backup-v1', m.v, m.c, m.g, m.k, m.t, m.items]);
if (typeof module !== 'undefined' && module.exports) module.exports = { pvCanon, pvSync, pvMan };
