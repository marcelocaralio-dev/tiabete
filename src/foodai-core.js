/* ================= Biblioteca inteligente de alimentos: núcleo (lógica pura, sem tela) =================
   Busca de alimento que não existe na biblioteca: a IA já configurada no app (window.claude 'sample', ver native/ai-core.js) identifica o alimento
   e devolve a composição de 100 g. Aqui ficam só as regras que protegem o cálculo de bolus:
   - o pedido enviado e a validação da resposta (nada é aceito sem passar pelas conferências);
   - a origem dos dados (tabela, fabricante ou estimativa da IA) e a confiabilidade, nunca escondidas;
   - a prevenção de duplicações (nunca substitui um alimento já cadastrado);
   - o cache dos resultados (a IA não é chamada de novo para o que já foi obtido).
   Estrutura nutricional igual à do GLUXO: carb = carboidratos TOTAIS (g/100 g), fiber = fibras, e o líquido do bolus continua sendo carb − fibras (blCalc).
   Nada aqui altera razão, dose ou regra de cálculo. */
const FAI_GRP = ['cereal', 'pao', 'amil', 'leg', 'verd', 'fruta', 'prot', 'lat', 'beb', 'gord', 'ole', 'dce', 'sopa', 'outros'];
const FAI_TABLES = { taco: 'TACO', tbca: 'TBCA', usda: 'USDA' };
const FAI_TTL = 30 * 864e5, FAI_CAP = 40, FAI_MINQ = 3;
const FAI_STOP = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'a', 'o', 'as', 'os', 'em', 'no', 'na', 'ao', 'para', 'tipo', 'um', 'uma']);
const FAI_SYN = { macaxeira: 'mandioca', aipim: 'mandioca', bolacha: 'biscoito', mexerica: 'tangerina', bergamota: 'tangerina', poncan: 'tangerina', batatinha: 'batata', jerimum: 'abobora', refri: 'refrigerante' };
const FAI_PREP = { cozid: 'cozido', cru: 'cru', frit: 'frito', assad: 'assado', grelhad: 'grelhado', refogad: 'refogado', mexid: 'mexido', escaldad: 'escaldado', tostad: 'tostado', empanad: 'empanado', ensopad: 'ensopado', gratinad: 'gratinado', preparad: 'preparado' };
const faiNm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const faiNum = v => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).trim().replace(',', '.')); return isFinite(n) ? n : null; };
const faiR = (v, d = 2) => Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
/* nome vindo da IA: corta em palavra inteira (nunca no meio) e descarta parêntese que ficou sem fechar */
function faiName(s, max = 60) {
  let t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (t.length > max) { t = t.slice(0, max + 1); t = t.slice(0, t.lastIndexOf(' ') > 0 ? t.lastIndexOf(' ') : max); }
  const open = []; for (let i = 0; i < t.length; i++) { if (t[i] === '(') open.push(i); else if (t[i] === ')') open.pop(); }
  if (open.length && open[0] > 0) t = t.slice(0, open[0]);
  return t.replace(/[\s,;:(–-]+$/, '');
}
/* palavras canônicas: sem artigos, sem plural, com o gênero do preparo unificado e sinônimos regionais reduzidos a um só */
function faiToks(s) {
  return faiNm(s).split(' ').filter(w => w && !FAI_STOP.has(w)).map(w => {
    if (w.length > 3) {
      if (/(oes|aes)$/.test(w)) w = w.slice(0, -3) + 'ao'; else if (/ais$/.test(w)) w = w.slice(0, -2) + 'al';
      else { if (/eses$/.test(w)) w = w.slice(0, -2); const t = w.replace(/(es|s|e)$/, ''); if (t.length >= 3) w = t; } /* plural e "e" final saem: tomate = tomates, francês = franceses */
    }
    const pm = /^(.*?)(o|a)$/.exec(w); if (pm && FAI_PREP[pm[1]]) return FAI_PREP[pm[1]];
    return FAI_SYN[w] || w;
  });
}
const faiPreps = t => t.filter(w => Object.values(FAI_PREP).includes(w));
const faiSet = s => new Set(faiToks(s));
const faiSetEq = (a, b) => a.size === b.size && a.size > 0 && [...a].every(x => b.has(x));
const faiSubset = (a, b) => a.size > 0 && a.size < b.size && [...a].every(x => b.has(x));
/* chave do cache e do controle de pedidos repetidos: mesmas palavras em qualquer ordem = mesmo alimento */
const faiKey = q => [...new Set(faiToks(q))].sort().join(' ');
/* busca local: o nome ou um sinônimo contém o texto, ou todas as palavras dele aparecem (em qualquer ordem) */
function faiLocalMatch(f, q) {
  const s = faiNm(q); if (!s || !f) return false;
  const hay = [f.name, f.on, f.src && f.src.item].filter(Boolean).concat(Array.isArray(f.syn) ? f.syn : []).map(faiNm);
  if (hay.some(h => h.includes(s))) return true;
  const t = [...new Set(faiToks(q))]; if (!t.length) return false;
  const all = hay.map(h => new Set(faiToks(h))), joined = new Set(); all.forEach(x => x.forEach(w => joined.add(w)));
  return t.every(w => joined.has(w) || hay.some(h => h.includes(w)));
}
const faiLocalAny = (foods, q) => (foods || []).some(f => faiLocalMatch(f, q));

/* ---- pedido à IA ---- */
function faiPrompt(q, hints) {
  const text = String(q || '').replace(/["\n\r]+/g, ' ').trim().slice(0, 80);
  return `Você é um assistente de composição de alimentos de um aplicativo de diabetes no Brasil. Os valores entram no cálculo de carboidratos, então precisão e honestidade valem mais que completude.
Pedido do usuário: "${text}".
Tarefa: identificar o alimento (nomes populares e regionais, erros de digitação e abreviações: macaxeira = aipim = mandioca; cuscuz nordestino = cuscuz de milho; pode ser industrializado, natural ou preparação culinária brasileira) e informar a composição de 100 g dele, no preparo pedido.
Regras:
1. Fontes, em ordem de preferência: TACO, TBCA, USDA FoodData Central e, só se o pedido citar marca ou produto industrializado, o rótulo do fabricante. Use SOMENTE valores que você conhece dessas fontes para o item. Nunca invente valores nem os ajuste para parecerem coerentes. Se não houver um item correspondente confiável, devolva uma estimativa e marque fonte.tipo = "estimativa".
2. Não confunda alimentos parecidos: cru, cozido, frito e assado são diferentes; integral e branco são diferentes; feijão carioca e feijão preto são diferentes. Se o preparo não foi citado e muda de forma relevante os carboidratos ou as calorias, NÃO escolha por conta própria: responda status "confirmar" com 2 a 4 "opcoes" curtas (ex.: ["cozido", "frito"]). Se o preparo mais comum no Brasil é óbvio, use-o e informe em "preparo".
3. carb = carboidrato TOTAL em g por 100 g (inclui as fibras). Se a fonte só traz carboidrato disponível (como a TBCA), some as fibras e explique em "obs". fibras = fibra alimentar em g por 100 g. Não confunda total com disponível.
4. Alimentos já cadastrados que podem ser o mesmo: ${hints || 'nenhum'}. Se o pedido for o MESMO alimento, no MESMO preparo, de um deles, devolva em "equivalente" exatamente o nome cadastrado; caso contrário, null.
5. marca: preencha SOMENTE se o pedido citar a marca ou se o produto industrializado for inequivocamente de uma marca; caso contrário null. acucares = açúcares totais em g por 100 g e sodio_mg = sódio em mg por 100 g: informe só se você conhece o valor da fonte, senão null (nunca estime nem complete com zero).
Responda SOMENTE com um objeto JSON neste formato:
{"status": "ok", "nome": "nome curto em português com o preparo", "marca": null, "preparo": "cozido", "sinonimos": ["nome popular"], "grupo": "${FAI_GRP.join('|')}", "equivalente": null, "fonte": {"tipo": "tabela|fabricante|estimativa", "nome": "TACO|TBCA|USDA|nome da marca|null", "codigo": "código do item na tabela ou null", "item": "nome do item na fonte ou null"}, "confianca": "alta|media|baixa", "por100g": {"kcal": 0, "carb": 0, "fibras": 0, "prot": 0, "gord": 0, "gord_sat": 0, "acucares": null, "sodio_mg": null}, "obs": "", "opcoes": []}
status: "ok", "confirmar" (preparo ambíguo; preencha "opcoes") ou "nao_alimento" (o texto não é um alimento ou bebida). Use null para qualquer valor que você não conheça.`;
}

/* ---- validação da resposta: nada que falhe aqui chega à biblioteca ---- */
const faiErr = (code, msg) => ({ ok: false, code, msg });
function faiValidate(raw, q) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return faiErr('formato', 'A IA respondeu em formato inesperado. Tente de novo.');
  const st = String(raw.status || (raw.erro ? 'nao_alimento' : 'ok')).toLowerCase();
  if (st === 'nao_alimento' || raw.erro) return { ok: true, status: 'nao_alimento' };
  if (st === 'confirmar') {
    const op = [...new Set((Array.isArray(raw.opcoes) ? raw.opcoes : []).map(x => String(x || '').trim().slice(0, 24)).filter(Boolean))].slice(0, 4);
    if (op.length >= 2) return { ok: true, status: 'confirmar', opcoes: op };
    return faiErr('ambiguo', 'Não consegui definir o preparo. Escreva-o junto ao nome (por exemplo, “cozido” ou “frito”).');
  }
  if (st !== 'ok') return faiErr('formato', 'A IA respondeu em formato inesperado. Tente de novo.');
  const p = raw.por100g && typeof raw.por100g === 'object' ? raw.por100g : raw;
  const v = { carb: faiNum(p.carb), fiber: faiNum(p.fibras != null ? p.fibras : p.fiber), prot: faiNum(p.prot), fat: faiNum(p.gord != null ? p.gord : p.fat), kcal: faiNum(p.kcal), sat: faiNum(p.gord_sat != null ? p.gord_sat : p.sat), sug: faiNum(p.acucares != null ? p.acucares : p.sug), na: faiNum(p.sodio_mg != null ? p.sodio_mg : p.na) };
  const warn = [];
  /* sem carboidrato ou fibra o bolus não pode ser calculado: nunca se completa com zero */
  if (v.carb == null || v.fiber == null) return faiErr('incompleto', 'A IA não trouxe os carboidratos e as fibras deste alimento. Cadastre à mão com os valores do rótulo.');
  if (v.prot == null || v.fat == null) return faiErr('incompleto', 'A IA não trouxe todos os dados nutricionais deste alimento. Cadastre à mão com os valores do rótulo.');
  if ([v.carb, v.fiber, v.prot, v.fat, v.kcal].some(x => x != null && (x < 0 || x > 1000))) return faiErr('invalido', 'Os valores devolvidos não são válidos. Tente de novo ou cadastre à mão.');
  if (v.carb > 100 || v.prot > 100 || v.fat > 100 || v.carb + v.prot + v.fat > 102) return faiErr('invalido', 'Os valores devolvidos não cabem em 100 g de alimento. Tente de novo ou cadastre à mão.');
  if (v.fiber > v.carb) { if (v.fiber - v.carb <= 0.3) v.fiber = v.carb; else return faiErr('invalido', 'As fibras vieram maiores que os carboidratos totais (possível confusão entre total e disponível). Tente de novo ou cadastre à mão.'); }
  /* calorias: sem o dado, calcula-se pelos nutrientes e isso fica avisado; com o dado, ele precisa bater com os nutrientes (fibra ≈ 2 kcal/g) */
  const at = 4 * (v.carb - v.fiber) + 2 * v.fiber + 4 * v.prot + 9 * v.fat; let kc = 0;
  if (v.kcal == null) { v.kcal = faiR(at, 0); warn.push('Calorias calculadas a partir dos nutrientes (a fonte não informou).'); kc = 1; }
  else {
    const dif = Math.abs(v.kcal - at), tol = Math.max(25, at * 0.2);
    if (dif > Math.max(45, at * 0.4)) return faiErr('invalido', 'As calorias não batem com os nutrientes informados. Tente de novo ou cadastre à mão.');
    if (dif > tol) { warn.push('As calorias não batem bem com os nutrientes: confira com o rótulo.'); kc = 1; }
  }
  if (v.sat != null && (v.sat < 0 || v.sat > v.fat + 0.1)) { v.sat = null; warn.push('Gordura saturada descartada por inconsistência.'); }
  /* açúcares e sódio são opcionais: valor impossível é descartado (nunca corrigido) e avisado */
  if (v.sug != null && (v.sug < 0 || v.sug > v.carb + 0.3)) { v.sug = null; warn.push('Açúcares descartados por inconsistência.'); }
  if (v.na != null && (v.na < 0 || v.na > 40000)) { v.na = null; warn.push('Sódio descartado por inconsistência.'); }
  /* origem: só tabelas conhecidas contam como tabela; fabricante precisa de nome; o resto é estimativa da IA */
  const f0 = raw.fonte && typeof raw.fonte === 'object' ? raw.fonte : {}, tn = faiNm(f0.nome); let tipo = String(f0.tipo || '').toLowerCase(), ref = '';
  const tab = Object.keys(FAI_TABLES).find(k => tn === k || tn.startsWith(k + ' '));
  if (tipo === 'tabela' && tab) ref = FAI_TABLES[tab];
  else if (tipo === 'fabricante' && String(f0.nome || '').trim().length >= 2) ref = String(f0.nome).trim().slice(0, 40);
  else tipo = 'estimativa';
  const code = f0.codigo != null && String(f0.codigo).trim() && !/^null$/i.test(String(f0.codigo).trim()) ? String(f0.codigo).trim().slice(0, 30) : '', item = f0.item != null && !/^null$/i.test(String(f0.item).trim()) ? String(f0.item).trim().slice(0, 80) : '';
  let lv = { alta: 3, media: 2, baixa: 1 }[String(raw.confianca || '').toLowerCase().replace('é', 'e')] || 1;
  if (tipo === 'estimativa') lv = Math.min(lv, 2);
  if (tipo !== 'estimativa' && !code && !item) lv = Math.min(lv, 2);
  if (kc) lv = 1;
  const nome = faiName(raw.nome) || faiName(q);
  if (!nome) return faiErr('formato', 'A IA não informou o nome do alimento. Tente de novo.');
  const syn = [...new Set((Array.isArray(raw.sinonimos) ? raw.sinonimos : []).map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 40)).filter(x => x.length >= 2 && faiNm(x) !== faiNm(nome)))].slice(0, 5);
  const grupo = FAI_GRP.includes(raw.grupo) ? raw.grupo : 'outros';
  const preparo = String(raw.preparo || '').trim().slice(0, 30), obs = String(raw.obs || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const out = { ok: true, status: 'ok', nome, preparo, syn, grupo, equiv: raw.equivalente ? String(raw.equivalente).trim().slice(0, 60) : '', tipo, ref, code, item, lv, conf: lv >= 3 ? 'alta' : lv === 2 ? 'media' : 'baixa', warn, obs, vals: { kcal: faiR(v.kcal, 1), carb: faiR(v.carb), fiber: faiR(v.fiber), prot: faiR(v.prot), fat: faiR(v.fat) } };
  if (v.sat != null) out.vals.sat = faiR(v.sat);
  if (v.sug != null) out.vals.sug = faiR(v.sug);
  if (v.na != null) out.vals.na = faiR(v.na, 0);
  const brand = raw.marca != null ? String(raw.marca).replace(/\s+/g, ' ').trim().slice(0, 40) : ''; if (brand.length >= 2 && !/^(null|nenhuma?|n\/a)$/i.test(brand)) out.brand = brand;
  return out;
}

/* ---- duplicações: nunca cria duplicata nem altera o que já existe ----
   exact = mesmo alimento (mesmas palavras, ou nome/sinônimo igual): usa-se o registro existente.
   similar = parecido (a IA aponta o equivalente, ou um nome contém o outro, sem conflito de preparo, com nutrição próxima): oferece-se o existente e o usuário decide. */
function faiNear(a, b) {
  const c = x => x == null || isNaN(x) ? null : x;
  const ac = c(a.carb), bc = c(b.carb), ak = c(a.kcal), bk = c(b.kcal); if (ac == null || bc == null) return false;
  if (Math.abs(ac - bc) > Math.max(2, 0.12 * Math.max(ac, bc))) return false;
  if (ak != null && bk != null && Math.abs(ak - bk) > Math.max(20, 0.15 * Math.max(ak, bk))) return false;
  return true;
}
function faiDupe(foods, cand) {
  const list = (foods || []).filter(f => f && typeof f.name === 'string'), A = faiSet(cand.nome), an = faiNm(cand.nome), pa = faiPreps([...A]);
  const names = f => [f.name].concat(Array.isArray(f.syn) ? f.syn : []);
  const syns = (cand.syn || []).concat([cand.q || '']).filter(Boolean);
  let hit = list.find(f => names(f).some(n => faiNm(n) === an || faiSetEq(faiSet(n), A)));
  if (hit) return { kind: 'exact', food: hit };
  /* o que o usuário digitou também vale, se for o nome inteiro de um cadastrado (ex.: digitou "aipim cozido" e existe "Mandioca cozida") */
  hit = list.find(f => syns.some(s => faiSetEq(faiSet(s), faiSet(f.name)) && faiPreps(faiToks(s)).join() === faiPreps(faiToks(f.name)).join() && (faiPreps(faiToks(s)).length || faiSet(s).size > 1)));
  if (hit && faiNear(cand.vals, hit)) return { kind: 'exact', food: hit };
  const eq = cand.equiv ? faiNm(cand.equiv) : '';
  const sim = list.filter(f => {
    const B = faiSet(f.name), pb = faiPreps([...B]);
    if (eq && faiNm(f.name) === eq) return faiNear(cand.vals, f);
    const prepOk = !pa.length || !pb.length || pa.join() === pb.join();
    return prepOk && (faiSubset(A, B) || faiSubset(B, A)) && faiNear(cand.vals, f);
  });
  if (sim.length) return { kind: 'similar', food: sim[0], more: sim.slice(1, 3) };
  return { kind: null };
}

/* ---- registro na biblioteca: a mesma estrutura dos demais alimentos (S.bl.foods), por 100 g ---- */
function faiBuildFood(res, q, id, now, verified) {
  const v = res.vals, f = { id, name: (typeof fnNormalize === 'function' ? fnNormalize(res.nome, { user: true }).name : res.nome) || res.nome, basis: 'g', unit: 'g', gpu: 0, kcal: v.kcal, carb: v.carb, prot: v.prot, fat: v.fat, fiber: v.fiber, est: true, ref: 100, grp: res.grp || res.grupo || 'outros', at: now, usr: true };
  if (v.sat != null) f.sat = v.sat;
  /* "est" fica ligado em todo alimento vindo da IA: ela não consulta a tabela ao vivo, só informa o que conhece dela. A origem fica em "src". */
  f.src = { k: res.tipo === 'tabela' ? 'tabela' : res.tipo === 'fabricante' ? 'fabricante' : 'ia', ref: res.ref || '', conf: res.conf, ts: now, q: String(q || '').slice(0, 60) };
  /* marca, açúcares e sódio ficam dentro de "src" (já sincronizado pela nuvem): não criam campo novo nem exigem mudança no servidor. "ok" = a pessoa conferiu com rótulo/tabela. */
  if (res.brand) f.src.brand = res.brand; if (v.sug != null) f.src.sug = v.sug; if (v.na != null) f.src.na = v.na; if (verified) f.src.ok = 1;
  if (res.code) f.src.code = res.code; if (res.item) f.src.item = res.item; if (res.preparo) f.src.prep = res.preparo;
  /* o que a pessoa digitou (e os nomes populares) viram sinônimos, para a próxima busca achar o registro local sem nova consulta à IA */
  const syn = (res.syn || []).slice(); if (q && !faiLocalMatch({ name: res.nome, syn }, q)) syn.push(String(q).replace(/\s+/g, ' ').trim().slice(0, 40));
  if (syn.length) f.syn = [...new Set(syn)].slice(0, 6);
  return f;
}
const FAI_CONF = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
function faiOrigin(src) {
  if (!src || typeof src !== 'object') return '';
  return src.k === 'tabela' && src.cat ? `Tabela ${src.ref || ''}${src.ver ? ' · ' + src.ver : ''}`.trim() /* biblioteca nutricional local (src/foodlib.js): dado da própria tabela */ : src.k === 'tabela' ? `Tabela ${src.ref || ''} (informada pela IA)`.replace('  ', ' ') : src.k === 'fabricante' ? `Fabricante${src.ref ? ': ' + src.ref : ''} (informado pela IA)` : 'Estimativa da IA';
}

/* ---- dado da IA ainda não conferido pela pessoa: nunca entra no bolus em silêncio (a tela de bolus lista estes alimentos) ---- */
function faiUnverified(f) {
  const s = f && f.src; return !!(s && typeof s === 'object' && f.est && !s.cat && !s.ok && typeof s.q === 'string' && ['ia', 'tabela', 'fabricante'].includes(s.k));
}
/* consulta equivalente com sinônimos regionais (macaxeira → mandioca), para tentar a biblioteca nutricional local antes de chamar a IA; '' = nada a trocar */
function faiAltQuery(q) {
  const w = faiNm(q).split(' ').filter(Boolean), m = w.map(x => FAI_SYN[x] || x); return m.join(' ') !== w.join(' ') ? m.join(' ') : '';
}

/* ---- identificação por foto ou descrição: sem valores nutricionais; só diz o que parece ser, com a confiança à vista ---- */
function faiPhotoPrompt() {
  return `Você identifica alimentos em fotos para um aplicativo de diabetes no Brasil. A pessoa vai conferir sua resposta, então honestidade vale mais que palpite.
Tarefa: dizer o que aparece na foto (alimento, prato, embalagem ou rótulo). NÃO informe calorias, carboidratos nem peso da porção.
Regras:
1. Marca: só se estiver legível na embalagem ou no rótulo; nunca deduza marca pelo formato. Sem marca legível, "marca" = null.
2. Se a foto não permite ter certeza (ângulo ruim, prato misturado, alimento parecido com outro), use confianca "baixa" ou "media", status "incerto" e liste até 3 "candidatos" alternativos. Só use confianca "alta" quando a identificação for evidente.
3. "preparo" (cozido, frito, assado, cru...) só se estiver visível ou escrito; senão null. "variacoes" = variações plausíveis que mudam bastante os valores (ex.: integral, com açúcar, frito).
4. Se não houver alimento ou bebida na imagem, status "nao_alimento".
Responda SOMENTE com um objeto JSON neste formato:
{"status": "ok|incerto|nao_alimento", "nome": "nome curto em português", "marca": null, "preparo": null, "grupo": "${FAI_GRP.join('|')}", "variacoes": [], "candidatos": [], "confianca": "alta|media|baixa", "obs": ""}`;
}
function faiValidateId(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return faiErr('formato', 'A IA respondeu em formato inesperado. Tente de novo.');
  const st = String(raw.status || 'ok').toLowerCase();
  if (st === 'nao_alimento' || raw.erro) return { ok: true, status: 'nao_alimento' };
  if (st !== 'ok' && st !== 'incerto') return faiErr('formato', 'A IA respondeu em formato inesperado. Tente de novo.');
  const cl = x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim(), nome = faiName(raw.nome);
  if (nome.length < 2) return faiErr('formato', 'Não consegui identificar o alimento na foto. Tente outra foto ou escreva o nome.');
  /* certeza só quando a IA disse "alta" e não marcou incerto; qualquer outra coisa é apresentada como incerta */
  let lv = { alta: 3, media: 2, baixa: 1 }[cl(raw.confianca).toLowerCase().replace('é', 'e')] || 1; if (st === 'incerto') lv = Math.min(lv, 2);
  const list = a => [...new Set((Array.isArray(a) ? a : []).map(x => cl(x).slice(0, 40)).filter(x => x.length >= 2 && faiNm(x) !== faiNm(nome)))];
  const brand = cl(raw.marca).slice(0, 40), prep = cl(raw.preparo).slice(0, 30), nul = /^(null|nenhuma?|n\/a)$/i;
  return { ok: true, status: 'ok', nome, brand: brand.length >= 2 && !nul.test(brand) ? brand : '', preparo: prep && !nul.test(prep) ? prep : '', grupo: FAI_GRP.includes(raw.grupo) ? raw.grupo : 'outros', vari: list(raw.variacoes).slice(0, 4), cands: list(raw.candidatos).slice(0, 3), lv, conf: lv >= 3 ? 'alta' : lv === 2 ? 'media' : 'baixa', uncertain: lv < 3, obs: cl(raw.obs).slice(0, 160) };
}
/* correspondências já cadastradas para o que a IA identificou: "igual" (mesmas palavras) antes de "parecido" (um nome contém o outro, sem conflito de preparo) */
function faiMatchLocal(foods, id) {
  const list = (foods || []).filter(f => f && typeof f.name === 'string'), A = faiSet(id.nome), pa = faiPreps([...A]), names = f => [f.name].concat(Array.isArray(f.syn) ? f.syn : []);
  const eq = list.filter(f => names(f).some(n => faiNm(n) === faiNm(id.nome) || faiSetEq(faiSet(n), A)));
  const sim = list.filter(f => { if (eq.includes(f)) return false; const B = faiSet(f.name), pb = faiPreps([...B]); return (!pa.length || !pb.length || pa.join() === pb.join()) && (faiSubset(A, B) || faiSubset(B, A)); });
  return eq.map(f => ({ food: f, kind: 'igual' })).concat(sim.map(f => ({ food: f, kind: 'parecido' }))).slice(0, 4);
}
/* texto de busca montado a partir da identificação (a opção escolhida pela pessoa vale mais que o nome provável) */
function faiIdQuery(id, pick) {
  const n = String(pick || id.nome), p = id.preparo && !faiToks(n).includes(faiToks(id.preparo)[0]) ? ' ' + id.preparo : '';
  return (n + p + (id.brand ? ' ' + id.brand : '')).replace(/\s+/g, ' ').trim().slice(0, 80);
}

/* ---- cache: resultados já obtidos por alimento pedido; validade de 30 dias, no máximo 40.
   Guarda a resposta normalizada e a revalida a cada leitura: um cache (ou backup) adulterado nunca injeta valores na biblioteca. ---- */
function faiToRaw(r) {
  if (!r || !r.ok) return null;
  if (r.status !== 'ok') return r.status === 'confirmar' ? { status: 'confirmar', opcoes: r.opcoes } : { status: 'nao_alimento' };
  const v = r.vals;
  return { status: 'ok', nome: r.nome, marca: r.brand || null, preparo: r.preparo, sinonimos: r.syn, grupo: r.grupo, equivalente: r.equiv || null, fonte: { tipo: r.tipo, nome: r.ref || null, codigo: r.code || null, item: r.item || null }, confianca: r.conf, obs: r.obs, por100g: { kcal: v.kcal, carb: v.carb, fibras: v.fiber, prot: v.prot, gord: v.fat, gord_sat: v.sat != null ? v.sat : null, acucares: v.sug != null ? v.sug : null, sodio_mg: v.na != null ? v.na : null } };
}
function faiCacheGet(cache, key, now, q) {
  const c = cache && typeof cache === 'object' ? cache[key] : null;
  if (!c || !c.raw || typeof c.ts !== 'number' || now - c.ts >= FAI_TTL) return null;
  const r = faiValidate(c.raw, q); return r && r.ok ? r : null;
}
function faiCachePut(cache, key, res, now) {
  const raw = faiToRaw(res); cache = cache && typeof cache === 'object' ? cache : {}; if (!raw) return cache;
  cache[key] = { ts: now, raw };
  Object.keys(cache).filter(k => !cache[k] || typeof cache[k].ts !== 'number' || now - cache[k].ts >= FAI_TTL).forEach(k => { delete cache[k]; });
  Object.keys(cache).sort((a, b) => cache[b].ts - cache[a].ts).slice(FAI_CAP).forEach(k => { delete cache[k]; });
  return cache;
}
/* ao carregar do armazenamento ou de um backup: só entradas com a forma certa; vazio = sem cache */
function faiCacheClean(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return undefined; const o = {};
  Object.keys(c).slice(0, 200).forEach(k => { const x = c[k]; if (x && typeof x.ts === 'number' && isFinite(x.ts) && x.raw && typeof x.raw === 'object') o[k] = { ts: x.ts, raw: x.raw }; });
  const ks = Object.keys(o).sort((a, b) => o[b].ts - o[a].ts); ks.slice(FAI_CAP).forEach(k => { delete o[k]; });
  return Object.keys(o).length ? o : undefined;
}
if (typeof module !== 'undefined') module.exports = { faiName, faiNm, faiToks, faiKey, faiLocalMatch, faiLocalAny, faiPrompt, faiValidate, faiDupe, faiNear, faiBuildFood, faiOrigin, faiCacheGet, faiCachePut, faiCacheClean, faiToRaw, faiUnverified, faiAltQuery, faiPhotoPrompt, faiValidateId, faiMatchLocal, faiIdQuery, FAI_GRP, FAI_MINQ };
