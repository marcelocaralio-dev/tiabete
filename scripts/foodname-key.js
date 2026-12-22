/* chave da tabela de nomes: descrição sem os detalhes que não entram no nome curto */
const DROP = /^(all grades|choice|select|prime|usda (choice|select|prime)|trimmed to [^,]*fat|boneless|drained|mature seeds|broilers? or fryers|unenriched|enriched|without salt|without salt added|all varieties|all commercial varieties|all areas)$/i;
module.exports = s => String(s).split(',').map(x => x.trim()).filter(x => !DROP.test(x)).join(', ');
