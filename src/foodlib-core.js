/* ================= Biblioteca inteligente de alimentos, etapa 1: núcleo (lógica pura, sem tela e sem banco) =================
   Converte as bases TACO e USDA FoodData Central para o formato interno do GLUXO e cuida de tudo que não depende de tela:
   - leitura dos formatos das bases (TACO em CSV/JSON; USDA Foundation Foods, SR Legacy e FNDDS em JSON);
   - padronização por 100 g, carboidratos TOTAIS (mesma convenção do app: o líquido do bolus continua sendo carb − fibras em blCalc);
   - validação, identificação de registros incompletos, remoção de duplicações e identidade estável (id da fonte) para atualizar sem duplicar;
   - busca local, cópia para a biblioteca do usuário (S.bl.foods), reconciliação sem sobrescrever alterações pessoais e fila de sincronização.
   Valor ausente é null, nunca zero. "Tr" (traço) da TACO vale 0 e fica marcado em "tr". Nada aqui altera razão, dose ou regra de cálculo. */
const FL_SCHEMA = 1;
const FL_STORE = 'foodlib';
/* fontes: prioridade na remoção de duplicações (menor = prevalece), nome e atribuição exigida na exibição */
const FL_SRC = {
  taco: { pri: 0, ref: 'TACO', ver: '4ª edição ampliada e revisada', cred: 'Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição ampliada e revisada. NEPA/UNICAMP.', conf: 'alta' },
  'usda-foundation': { pri: 1, ref: 'USDA', ver: 'FoodData Central, Foundation Foods', cred: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central (domínio público, CC0 1.0).', conf: 'alta' },
  'usda-sr': { pri: 2, ref: 'USDA', ver: 'FoodData Central, SR Legacy', cred: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central (domínio público, CC0 1.0).', conf: 'alta' },
  'usda-fndds': { pri: 3, ref: 'USDA', ver: 'FoodData Central, FNDDS', cred: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central (domínio público, CC0 1.0).', conf: 'media' }
};
const FL_GRP = ['cereal', 'pao', 'amil', 'leg', 'verd', 'fruta', 'prot', 'lat', 'beb', 'gord', 'ole', 'dce', 'sopa', 'outros'];
const FL_NUT = ['carb', 'fiber', 'prot', 'fat', 'kcal']; /* os que o app usa no cálculo e na exibição; sat é opcional */
let _fai = null;
try { _fai = typeof faiToks === 'function' ? { faiToks, faiPreps, faiNm } : require('./foodai-core.js'); } catch (e) { _fai = null; }
let _fn = null;
try { _fn = typeof fnNormalize === 'function' ? { fnNormalize, fnApplyFood, fnKey, FN_VER, fnPrepOf } : require('./foodname-core.js'); } catch (e) { _fn = null; }
const flKey = s => _fn ? _fn.fnKey(s) : String(s || '').toLowerCase();
const flNm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9.]+/g, ' ').trim();
const flToks = s => _fai && _fai.faiToks ? _fai.faiToks(s) : flNm(s).split(' ').filter(Boolean);
const flRnd = (v, d = 2) => v == null ? null : Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
const flCap = s => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
function flHash(s) { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }
const flNutSig = o => [o.carb, o.fiber, o.prot, o.fat, o.sat, o.kcal].map(v => v == null ? '' : flRnd(v, 3)).join('|');

/* ---------- CSV ---------- */
function flCsv(text, delim) {
  text = String(text || '').replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '', cnt = c => first.split(c).length - 1;
  const d = delim || (cnt(';') >= cnt('\t') && cnt(';') >= cnt(',') && cnt(';') > 0 ? ';' : cnt('\t') > cnt(',') ? '\t' : ',');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === d) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim() !== '')) rows.push(row);
  return rows;
}

/* ---------- TACO ---------- */
const FL_TACO_CAT = [
  [/preparad/, 'outros'], [/cereais/, 'cereal'], [/verduras|hortali/, 'verd'], [/frutas/, 'fruta'], [/gorduras|oleos/, 'gord'], [/pescados|carnes|ovos/, 'prot'],
  [/leite|laticin/, 'lat'], [/bebidas/, 'beb'], [/acucarad/, 'dce'], [/leguminosas/, 'leg'], [/nozes|sementes/, 'ole']
];
/* valor da TACO: "NA"/"*"/vazio = não informado (null); "Tr" = traço (0, marcado); (x) = valor estimado/imputado pela própria TACO */
function flTacoVal(v) {
  if (v && typeof v === 'object') v = v.kcal != null ? v.kcal : v.qty != null ? v.qty : v.value != null ? v.value : v.amount; /* JSON comunitário com {qty, unit} */
  if (typeof v === 'number') return isFinite(v) ? { v, tr: false, par: false } : { v: null };
  let s = String(v == null ? '' : v).trim(); if (!s || /^(na|n\/a|\*|-|—|nd)$/i.test(s)) return { v: null };
  if (/^tr$/i.test(s)) return { v: 0, tr: true, par: false };
  const par = /^\(.*\)$/.test(s); s = s.replace(/[()]/g, '').trim();
  if (/^tr$/i.test(s)) return { v: 0, tr: true, par };
  const n = parseFloat(s.replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? { v: n, tr: false, par } : { v: null };
}
/* cabeçalho/chave → campo interno (aceita o CSV exportado da TACO e JSONs comunitários com chaves em inglês) */
function flTacoField(key) {
  const k = flNm(key); if (!k || /\bkj\b/.test(k)) return null;
  if (/(numero|^id$|^n$|^cod|^codigo)/.test(k) && !/\b(proteina|energia)\b/.test(k)) return 'id';
  if (/saturad|saturat/.test(k) && !/mono|poli|insat|unsat/.test(k)) return 'sat';
  if (/descricao|^alimento$|^nome$|^name$|^description$/.test(k)) return 'name';
  if (/^(categoria|grupo|classe|category|group)\b/.test(k)) return 'cat';
  if (/(energia|energy).*kcal|^kcal$|^energia$|^energy$/.test(k)) return 'kcal';
  if (/proteina|protein/.test(k)) return 'prot';
  if (/lipid|^gordura( total)?\b|^fat\b/.test(k) && !/mono|poli|saturad|saturat|insat|unsat/.test(k)) return 'fat';
  if (/carboidrato|carbohydrate|^carb/.test(k)) return 'carb';
  if (/fibra|fiber|fibre/.test(k)) return 'fiber';
  return null;
}
function flTacoCat(cat, name) {
  const c = flNm(cat), n = flNm(name); let g = 'outros';
  for (const [re, v] of FL_TACO_CAT) if (re.test(c)) { g = v; break; }
  if (/preparad/.test(c) && /sopa|caldo/.test(n)) g = 'sopa';
  if (g === 'cereal' && /\bpao\b|\bpaes\b|torrada/.test(n)) g = 'pao';
  if (g === 'cereal' && /\bbolo|biscoito|bolacha|torta|rosca|waffle/.test(n)) g = 'dce';
  if (g === 'verd' && /batata|mandioca|aipim|inhame|cara\b|mandioquinha|macaxeira/.test(n)) g = 'amil';
  if (g === 'outros' && /\bbolo|biscoito|doce|sorvete|chocolate|geleia|pudim|brigadeiro/.test(n)) g = 'dce';
  return g;
}
const FL_PREP_WORDS = ['cru', 'cozido', 'frito', 'assado', 'grelhado', 'refogado', 'ensopado', 'mexido', 'escaldado', 'tostado', 'empanado', 'gratinado'];
function flPrepPt(name) { const t = flToks(name); return FL_PREP_WORDS.find(p => t.includes(p)) || ''; }
function flTacoName(desc) { return flCap(String(desc || '').split(',').map(x => x.trim()).filter(Boolean).join(' ')); }
/* rows: [{cabeçalho: valor}] (CSV já separado) ou objetos de um JSON. Linhas de título de categoria (sem id e sem números) definem a categoria das seguintes. */
function flFromTacoRows(rows, opt) {
  opt = opt || {}; const out = [], skipped = { semId: 0, semNome: 0 }; let cat = '';
  (rows || []).forEach(r => {
    if (!r || typeof r !== 'object') return;
    const m = {}; Object.keys(r).forEach(k => { const f = flTacoField(k); if (f && m[f] === undefined) m[f] = r[k]; });
    const hasNum = FL_NUT.concat(['sat']).some(f => m[f] !== undefined && String(m[f]).trim() !== '');
    const idRaw = m.id == null ? '' : String(m.id).trim(), name = String(m.name || '').trim();
    if (!hasNum && !/^\d+(\.0+)?$/.test(idRaw) && (name || idRaw)) { if (!idRaw || !name) { cat = name || idRaw; return; } }
    if (!idRaw && name && !hasNum) { cat = name; return; }
    if (!name) { skipped.semNome++; return; }
    if (!/^\d+$/.test(idRaw.replace(/\.0+$/, ''))) { skipped.semId++; return; }
    const get = f => flTacoVal(m[f]), val = {}, tr = [], par = [];
    ['carb', 'fiber', 'prot', 'fat', 'sat', 'kcal'].forEach(f => { const x = get(f); val[f] = x.v == null ? null : x.v; if (x.tr) tr.push(f); if (x.par) par.push(f); });
    const category = String(m.cat || cat || '').trim();
    out.push(flBuild({ ds: 'taco', sid: String(parseInt(idRaw, 10)), desc: name, name: flTacoName(name), cat: category, grp: flTacoCat(category, name), vals: val, tr, par, prep: flPrepPt(name), prepared: /preparad/.test(flNm(category)), ts: opt.ts }));
  });
  return { records: out, skipped };
}
function flParseTaco(input, opt) {
  if (typeof input === 'string' && /^\s*[\[{]/.test(input)) input = JSON.parse(input);
  if (typeof input === 'string') {
    /* o delimitador não é adivinhado só pela 1ª linha (a planilha pode começar com título): vale o que revela uma linha de cabeçalho com ≥ 3 colunas reconhecidas */
    let t = flCsv(input), hi = -1;
    for (const dl of [null, ';', '\t', ',']) { const tt = flCsv(input, dl), i = tt.findIndex(r => r.filter(c => flTacoField(c)).length >= 3); if (i >= 0) { t = tt; hi = i; break; } }
    if (t.length < 2) return { records: [], skipped: {} };
    if (hi < 0) hi = 0;
    /* a planilha oficial parte o cabeçalho em até 3 linhas ("Carbo-" / "idrato" / "(g)"; "Número do" / "Alimento"; "Energia" / "(kcal)"; o título "Descrição dos alimentos" só na última): junta as linhas do bloco, coluna a coluna */
    const full = r => (r || []).filter(c => String(c).trim() !== '').length, isNum = c => /^[-+]?\d+([.,]\d+)?$/.test(String(c).trim()), dataLike = r => (r || []).filter(isNum).length >= 2;
    const hdr = r => full(r) >= 2 && !dataLike(r);
    let b0 = hi, b1 = hi; while (b0 > 0 && hdr(t[b0 - 1])) b0--; while (b1 + 1 < t.length && hdr(t[b1 + 1])) b1++;
    const w = Math.max(...t.slice(b0, b1 + 1).map(r => r.length)), h = [];
    for (let c = 0; c < w; c++) { let k = ''; for (let i = b0; i <= b1; i++) { const x = String((t[i] || [])[c] == null ? '' : t[i][c]).replace(/\s+/g, ' ').trim(); if (!x) continue; k = !k ? x : /-$/.test(k) ? k.slice(0, -1) + x : k + ' ' + x; } h.push(k); }
    hi = b1;
    const rows = t.slice(hi + 1).map(r => { const o = {}; h.forEach((k, i) => { if (k && o[k] === undefined) o[k] = r[i]; }); return o; });
    return flFromTacoRows(rows, opt);
  }
  const arr = Array.isArray(input) ? input : Array.isArray(input && input.foods) ? input.foods : Array.isArray(input && input.alimentos) ? input.alimentos : [];
  return flFromTacoRows(arr, opt);
}

/* ---------- USDA ---------- */
/* números de nutriente do FDC: 208 energia (kcal), 203 proteína, 204 gordura total, 205 carboidrato por diferença (inclui fibras), 291 fibra, 606 saturadas.
   Reservas: 957/958 (energia Atwater, Foundation), 298 (gordura NLEA), 205.2 (carboidrato por soma, Foundation). */
const FL_USDA_NUT = { kcal: ['208', '957', '958'], prot: ['203'], fat: ['204', '298'], carb: ['205', '205.2'], fiber: ['291'], sat: ['606'] };
const FL_USDA_ID = { '1008': '208', '2047': '957', '2048': '958', '1003': '203', '1004': '204', '1085': '298', '1005': '205', '1050': '205.2', '1079': '291', '1258': '606' };
const FL_USDA_DROP_CAT = /baby foods|fast foods|restaurant foods|american indian|alaska native|meals, entrees|alcoholic|infant|formula/i;
const FL_USDA_DROP_NAME = /\b[A-Z][A-Z'’&.]{2,}\b.*\b[A-Z][A-Z'’&.]{2,}\b|\b(?:KRAFT|CAMPBELL|NESTLE|NESTLÉ|KELLOGG|GENERAL MILLS|PILLSBURY|HEINZ|MCDONALD|BURGER KING|WENDY|PIZZA HUT|TACO BELL|SUBWAY|STARBUCKS|UNCLE BEN|PEPPERIDGE|QUAKER|PEPSI|COCA-COLA|HERSHEY|MARS|LEAN CUISINE|STOUFFER|BANQUET|HORMEL|OSCAR MAYER|SARA LEE)\b/;
/* FNDDS: só categorias de alimentos naturais e preparações culinárias */
const FL_FNDDS_KEEP = /rice|pasta|noodle|bean|peas|lentil|potato|vegetable|soup|stew|egg|bread|roll|tortilla|pancake|cooked cereal|oatmeal|grits|fruit|chicken|turkey|beef|pork|fish|seafood|shellfish|yogurt|milk|cheese|salad|casserole|dumpling|mixed dish/i;
const FL_FNDDS_DROP = /baby|infant|formula|alcohol|candy|soda|energy|sports|coffee|tea\b|sweetener|dietary supplement|protein.*bar|nutrition bar|snack|chips|pizza|burger|sandwich|fast/i;
const FL_EN_PT = {
  rice: 'arroz', white: 'branco', brown: 'integral', wild: 'selvagem', cooked: 'cozido', raw: 'cru', boiled: 'cozido', fried: 'frito', roasted: 'assado', baked: 'assado', grilled: 'grelhado', broiled: 'grelhado', steamed: 'cozido',
  bean: 'feijão', beans: 'feijão', black: 'preto', pinto: 'carioca', kidney: 'feijão vermelho', lentils: 'lentilha', lentil: 'lentilha', chickpeas: 'grão-de-bico', soybeans: 'soja', peas: 'ervilha', pea: 'ervilha',
  pasta: 'macarrão', spaghetti: 'espaguete', macaroni: 'macarrão', noodles: 'macarrão', bread: 'pão', roll: 'pãozinho', rolls: 'pãozinho', toast: 'torrada', tortilla: 'tortilha', flour: 'farinha', oat: 'aveia', oats: 'aveia', corn: 'milho', cornmeal: 'fubá', wheat: 'trigo', cassava: 'mandioca', tapioca: 'tapioca',
  potato: 'batata', potatoes: 'batata', sweet: 'doce', yam: 'inhame', carrot: 'cenoura', carrots: 'cenoura', tomato: 'tomate', tomatoes: 'tomate', lettuce: 'alface', cabbage: 'repolho', broccoli: 'brócolis', cauliflower: 'couve-flor', spinach: 'espinafre', kale: 'couve', onion: 'cebola', onions: 'cebola', garlic: 'alho', pepper: 'pimentão', peppers: 'pimentão', cucumber: 'pepino', zucchini: 'abobrinha', squash: 'abóbora', pumpkin: 'abóbora', beet: 'beterraba', beets: 'beterraba', eggplant: 'berinjela', okra: 'quiabo', mushrooms: 'cogumelo', beef: 'carne bovina', pork: 'porco', chicken: 'frango', turkey: 'peru', lamb: 'cordeiro', fish: 'peixe', salmon: 'salmão', tuna: 'atum', tilapia: 'tilápia', shrimp: 'camarão', sardine: 'sardinha', sausage: 'linguiça', ham: 'presunto', bacon: 'bacon', liver: 'fígado',
  egg: 'ovo', eggs: 'ovo', milk: 'leite', whole: 'integral', skim: 'desnatado', yogurt: 'iogurte', cheese: 'queijo', mozzarella: 'muçarela', butter: 'manteiga', cream: 'creme', margarine: 'margarina', oil: 'óleo', olive: 'azeite',
  apple: 'maçã', apples: 'maçã', banana: 'banana', bananas: 'banana', orange: 'laranja', oranges: 'laranja', lemon: 'limão', lime: 'limão', grape: 'uva', grapes: 'uva', strawberries: 'morango', strawberry: 'morango', papaya: 'mamão', mango: 'manga', pineapple: 'abacaxi', watermelon: 'melancia', melon: 'melão', pear: 'pêra', pears: 'pêra', peach: 'pêssego', peaches: 'pêssego', avocado: 'abacate', kiwifruit: 'kiwi', guava: 'goiaba', coconut: 'coco', juice: 'suco', fruit: 'fruta',
  almonds: 'amêndoa', peanuts: 'amendoim', walnuts: 'noz', cashew: 'castanha-de-caju', nuts: 'castanha', seeds: 'semente', chia: 'chia', flaxseed: 'linhaça', sugar: 'açúcar', honey: 'mel', cocoa: 'cacau', chocolate: 'chocolate', cake: 'bolo', cookies: 'biscoito', crackers: 'biscoito', soup: 'sopa', salad: 'salada', stew: 'ensopado', water: 'água', coffee: 'café', tea: 'chá', cereal: 'cereal', granola: 'granola'
};
function flUsdaSyn(desc) {
  const words = String(desc || '').toLowerCase().replace(/[^a-z\s-]+/g, ' ').split(/\s+/).filter(Boolean), out = []; let hit = 0;
  words.forEach(w => { const p = FL_EN_PT[w]; if (p) { hit++; if (!out.includes(p)) out.push(p); } });
  return hit ? out.join(' ') : '';
}
function flUsdaCat(cat, desc) {
  const c = String(cat || '').toLowerCase(), d = String(desc || '').toLowerCase(); let g = 'outros';
  if (/cereal grains|breakfast cereals/.test(c)) g = 'cereal';
  else if (/baked products/.test(c)) g = /bread|roll|bun|bagel|tortilla|toast|pita|muffin, english/.test(d) ? 'pao' : 'dce';
  else if (/legume/.test(c)) g = 'leg';
  else if (/vegetable/.test(c)) g = /potato|cassava|yam|taro|sweet potato/.test(d) ? 'amil' : 'verd';
  else if (/fruit/.test(c)) g = /juice|nectar/.test(d) ? 'beb' : 'fruta';
  else if (/dairy and egg/.test(c)) g = /\begg\b|eggs/.test(d) ? 'prot' : 'lat';
  else if (/poultry|beef|pork|lamb|veal|game|finfish|shellfish|sausages|luncheon/.test(c)) g = 'prot';
  else if (/fats and oils/.test(c)) g = 'gord';
  else if (/nut and seed|nuts and seeds/.test(c)) g = 'ole';
  else if (/beverages/.test(c)) g = 'beb';
  else if (/sweets|snacks/.test(c)) g = 'dce';
  else if (/soups/.test(c)) g = /soup|broth/.test(d) ? 'sopa' : 'outros';
  else if (/pasta|rice|noodle/.test(c)) g = 'cereal';
  else if (/bean|pea|lentil/.test(c)) g = 'leg';
  else if (/potato/.test(c)) g = 'amil';
  else if (/egg|chicken|turkey|beef|pork|fish|seafood/.test(c)) g = 'prot';
  else if (/bread|roll|tortilla|pancake/.test(c)) g = 'pao';
  else if (/soup|stew/.test(c)) g = 'sopa';
  return g;
}
function flUsdaPrep(desc) {
  const d = String(desc || '').toLowerCase();
  if (/\b(fried|pan-fried|deep-fried|stir-fried)\b/.test(d)) return 'frito';
  if (/\b(grilled|broiled)\b/.test(d)) return 'grelhado';
  if (/\b(baked|roasted)\b/.test(d)) return 'assado';
  if (/\b(cooked|boiled|steamed|simmered|stewed)\b/.test(d)) return 'cozido';
  if (/\braw\b/.test(d)) return 'cru';
  return '';
}
function flUsdaVals(f) {
  const list = Array.isArray(f.foodNutrients) ? f.foodNutrients : [], by = {};
  list.forEach(n => {
    if (!n) return; const nu = n.nutrient || {}, id = nu.id != null ? nu.id : (n.nutrientId != null ? n.nutrientId : null);
    let num = nu.number != null ? String(nu.number) : n.number != null ? String(n.number) : (id != null && FL_USDA_ID[String(id)]) || '';
    const unit = String(nu.unitName || n.unitName || '').toLowerCase(), amt = n.amount != null ? n.amount : n.value;
    if (num === '' || amt == null || amt === '' || !isFinite(+amt)) return;
    if (['208', '957', '958'].includes(num) && unit && unit !== 'kcal') return; /* kJ nunca entra como kcal */
    by[num] = +amt;
  });
  const v = {}, miss = [];
  Object.keys(FL_USDA_NUT).forEach(k => { const n = FL_USDA_NUT[k].find(x => by[x] != null); v[k] = n ? by[n] : null; if (n && n !== FL_USDA_NUT[k][0]) miss.push(k + ':' + n); });
  return { v, alt: miss };
}
/* mantém só alimentos naturais e preparações culinárias: sem marcas, sem fast food/restaurante/infantil/bebida alcoólica, FNDDS só nas categorias úteis */
function flUsdaKeep(ds, cat, desc) {
  if (FL_USDA_DROP_CAT.test(cat || '')) return 'categoria';
  if (ds !== 'usda-foundation' && FL_USDA_DROP_NAME.test(String(desc || ''))) return 'marca';
  if (ds === 'usda-fndds') { if (FL_FNDDS_DROP.test(cat || '') || !FL_FNDDS_KEEP.test(cat || '')) return 'categoria'; }
  return '';
}
function flParseUsda(input, opt) {
  opt = opt || {}; if (typeof input === 'string') input = JSON.parse(input);
  const skipped = { categoria: 0, marca: 0, semId: 0 }; let ds = opt.ds || '', foods = [];
  if (input && input.BrandedFoods) return { records: [], skipped, rejected: 'Base de produtos industrializados (Branded) não é importada.' };
  if (Array.isArray(input)) foods = input;
  else if (input && input.FoundationFoods) { ds = ds || 'usda-foundation'; foods = input.FoundationFoods; }
  else if (input && input.SRLegacyFoods) { ds = ds || 'usda-sr'; foods = input.SRLegacyFoods; }
  else if (input && input.SurveyFoods) { ds = ds || 'usda-fndds'; foods = input.SurveyFoods; }
  else if (input && Array.isArray(input.foods)) foods = input.foods;
  if (!FL_SRC[ds]) return { records: [], skipped, rejected: 'Conjunto USDA não reconhecido (use Foundation, SR Legacy ou FNDDS).' };
  const out = [];
  foods.forEach(f => {
    if (!f || f.fdcId == null) { skipped.semId++; return; }
    const desc = String(f.description || '').replace(/\s+/g, ' ').trim(); if (!desc) { skipped.semId++; return; }
    const fc = f.foodCategory, wc = f.wweiaFoodCategory;
    const cat = typeof fc === 'string' ? fc : fc && fc.description ? fc.description : wc && (wc.wweiaFoodCategoryDescription || wc.description) ? (wc.wweiaFoodCategoryDescription || wc.description) : typeof wc === 'string' ? wc : '';
    const why = flUsdaKeep(ds, cat, desc); if (why) { skipped[why]++; return; }
    const u = flUsdaVals(f), syn = flUsdaSyn(desc), prep = flUsdaPrep(desc);
    out.push(flBuild({ ds, sid: String(f.fdcId), ndb: f.ndbNumber != null ? String(f.ndbNumber) : '', desc, name: desc, cat, grp: flUsdaCat(cat, desc), vals: u.v, tr: [], par: [], alt: u.alt, prep, prepared: ds === 'usda-fndds', syn: syn ? [syn] : [], ts: opt.ts }));
  });
  return { records: out, skipped, ds };
}

/* ---------- registro padronizado (catálogo) ---------- */
/* vals: por 100 g, null = ausente. Valida faixa, soma e coerência calórica; incompleto/inválido nunca é preenchido com zero. */
function flBuild(x) {
  const src = FL_SRC[x.ds], v = {}, w = [], bad = [], inc = [], ts = x.ts || 0;
  ['carb', 'fiber', 'prot', 'fat', 'sat', 'kcal'].forEach(k => { let n = x.vals ? x.vals[k] : null; n = n == null || !isFinite(n) ? null : n; if (n != null && n < 0) { bad.push(k + '<0'); n = null; } v[k] = n; });
  ['carb', 'prot', 'fat', 'sat'].forEach(k => { if (v[k] != null && v[k] > 100.5) { bad.push(k + '>100'); v[k] = null; } });
  if (v.kcal != null && v.kcal > 950) { bad.push('kcal>950'); v.kcal = null; }
  if (v.fiber != null && v.carb != null && v.fiber > v.carb) { if (v.fiber - v.carb <= 0.3) v.fiber = v.carb; else bad.push('fibra>carb'); }
  if (v.sat != null && v.fat != null && v.sat > v.fat + 0.1) { w.push('sat>gord'); v.sat = null; }
  if (v.carb != null && v.prot != null && v.fat != null && v.carb + v.prot + v.fat > 102) bad.push('soma>100');
  FL_NUT.forEach(k => { if (v[k] == null && !bad.some(b => b.indexOf(k) === 0)) inc.push(k); });
  let conf = src.conf;
  if (v.carb != null && v.prot != null && v.fat != null && v.kcal != null) {
    const f = v.fiber || 0, at = 4 * (v.carb - f) + 2 * f + 4 * v.prot + 9 * v.fat, dif = Math.abs(v.kcal - at);
    if (dif > Math.max(45, at * 0.4)) { w.push('kcal-inconsistente'); conf = 'baixa'; } else if (dif > Math.max(25, at * 0.2)) { w.push('kcal-diverge'); if (conf === 'alta') conf = 'media'; }
  }
  if ((x.par || []).length) { w.push('valor-estimado-na-fonte'); if (conf === 'alta') conf = 'media'; }
  if ((x.alt || []).length) w.push('nutriente-alternativo');
  if (inc.length || bad.length) conf = 'baixa';
  const name = String(x.name || x.desc || '').replace(/\s+/g, ' ').trim().slice(0, 120), syn = [...new Set((x.syn || []).concat([]).filter(s => s && flNm(s) !== flNm(name)))].slice(0, 6);
  const kind = (x.prepared || (x.prep && x.prep !== 'cru') || x.grp === 'sopa' || x.grp === 'pao') ? 'preparacao' : 'alimento';
  const r = {
    id: x.ds + ':' + x.sid, sid: x.sid, ds: x.ds, name, grp: FL_GRP.includes(x.grp) ? x.grp : 'outros', kind,
    basis: 'g', unit: 'g', gpu: 0, ref: 100, kcal: flRnd(v.kcal, 1), carb: flRnd(v.carb), prot: flRnd(v.prot), fat: flRnd(v.fat), sat: flRnd(v.sat), fiber: flRnd(v.fiber),
    desc: String(x.desc || '').slice(0, 160), src: { k: 'tabela', ref: src.ref, ds: x.ds, ver: src.ver, code: x.sid, item: String(x.desc || '').slice(0, 120), conf, cat: 1, ts }
  };
  if (syn.length) r.syn = syn; if (x.cat) r.cat = String(x.cat).slice(0, 80); if (x.prep) r.prep = x.prep; if (x.ndb) r.ndb = x.ndb;
  if (inc.length) r.inc = inc; if (bad.length) r.bad = bad; if ((x.tr || []).length) r.tr = x.tr; if (w.length) r.w = w;
  r.h = flHash([name, flNutSig(r)].join('#')); r.rv = 1; r.ts = ts; /* h segue a identidade ORIGINAL (nome de fonte + nutrientes): a normalização do nome não muda o hash */
  return flNormRec(r);
}
/* ---------- normalização do nome (etapa 4): usa a rotina central src/foodname-core.js; nunca toca em valores ---------- */
function flNormRec(r) {
  if (!_fn || !r || typeof r.name !== 'string') return r;
  if (r.nv === _fn.FN_VER && r.on) return r;
  const n = _fn.fnNormalize(r.on || r.name, { ds: r.ds });
  r.on = n.on; r.ol = n.ol; r.name = (n.name || r.name).slice(0, 120); r.nv = _fn.FN_VER; if (n.st === 'rev') r.nr = 1; else delete r.nr;
  return r;
}
/* biblioteca do usuário: renomeia o que precisa (idempotente). Cópia do catálogo sem edição pessoal mantém a assinatura (ps) para não parecer "editada". Devolve quantos nomes mudaram. */
function flNormLib(foods) {
  if (!_fn) return 0; let n = 0;
  (foods || []).forEach(f => { const mod = flModified(f); if (_fn.fnApplyFood(f)) { n++; if (f.cid && !mod) f.ps = flFoodSig(f); } });
  return n;
}
/* utilizável no cálculo do bolus: carboidratos e fibras presentes e sem erro de validação */
/* disponibilidade: carboidrato informado; a fibra só é dispensada quando o carboidrato é 0 (ela continua null, nada é preenchido) */
const flUsable = r => !!r && r.carb != null && (r.fiber != null || r.carb === 0) && !(r.bad && r.bad.length);

/* o registro do catálogo só sai da lista quando a biblioteca da pessoa já tem ELE (mesmo id) ou um alimento sem origem com o mesmo nome E os
   mesmos valores por 100 g. Nome parecido sozinho nunca esconde nada. */
function flMine(foods, key) {
  const ids = new Map(), sig = new Set(), s = f => [key(f.name), f.kcal, f.carb, f.prot, f.fat, f.fiber].map(v => v == null ? '' : v).join('|');
  (foods || []).forEach(f => { if (f.cid) (ids.get(f.cid) || ids.set(f.cid, []).get(f.cid)).push(f); else if ((f.basis || 'g') === 'g') sig.add(s(f)); });
  return r => (ids.get(r.id) || []).some(f => flStands(f, r)) || sig.has(s(r));
}

/* ---------- duplicações ---------- */
/* 1) mesmo id da fonte; 2) mesmo registro USDA (ndbNumber) em bases diferentes: prevalece a de maior prioridade; 3) mesmo nome e mesmos valores na mesma fonte */
function flDedupe(list) {
  const stat = { id: 0, ndb: 0, nome: 0 }, better = (a, b) => (FL_SRC[a.ds].pri - FL_SRC[b.ds].pri) || ((flUsable(b) ? 1 : 0) - (flUsable(a) ? 1 : 0)) || ((a.inc || []).length - (b.inc || []).length);
  const byId = new Map(); list.forEach(r => { const o = byId.get(r.id); if (!o) byId.set(r.id, r); else { stat.id++; if (better(r, o) < 0) byId.set(r.id, r); } });
  const byNdb = new Map(), keep = [];
  [...byId.values()].forEach(r => {
    if (!r.ndb) { keep.push(r); return; }
    const o = byNdb.get(r.ndb); if (!o) { byNdb.set(r.ndb, r); keep.push(r); return; }
    stat.ndb++; if (better(r, o) < 0) { keep[keep.indexOf(o)] = r; byNdb.set(r.ndb, r); }
  });
  const seen = new Set(), out = [];
  keep.forEach(r => { const k = r.ds + '|' + flNm(r.name) + '|' + flNutSig(r); if (seen.has(k)) { stat.nome++; return; } seen.add(k); out.push(r); });
  return { records: out, removed: stat };
}

/* ---------- arquivo do catálogo (assets/foodlib/catalog.json) ---------- */
function flManifest(records, opt) {
  opt = opt || {}; const by = {}; let inc = 0, unusable = 0;
  records.forEach(r => { by[r.ds] = (by[r.ds] || 0) + 1; if ((r.inc || []).length) inc++; if (!flUsable(r)) unusable++; });
  const srcs = {}; Object.keys(by).forEach(k => { srcs[k] = { n: by[k], ref: FL_SRC[k].ref, ver: FL_SRC[k].ver, cred: FL_SRC[k].cred }; });
  return { schema: FL_SCHEMA, ver: opt.ver || 0, builtAt: opt.builtAt || 0, n: records.length, incompletos: inc, inutilizaveis: unusable, fontes: srcs };
}
const flPack = r => { const o = {}; Object.keys(r).forEach(k => { const v = r[k]; if (v == null || (Array.isArray(v) && !v.length)) return; if ((k === 'basis' && v === 'g') || (k === 'unit' && v === 'g') || (k === 'gpu' && v === 0) || (k === 'ref' && v === 100)) return; o[k] = v; }); return o; };
function flUnpack(o) {
  if (!o || typeof o.id !== 'string' || typeof o.name !== 'string' || !FL_SRC[o.ds]) return null;
  const r = { basis: 'g', unit: 'g', gpu: 0, ref: 100, kcal: null, carb: null, prot: null, fat: null, sat: null, fiber: null, ...o };
  ['kcal', 'carb', 'prot', 'fat', 'sat', 'fiber'].forEach(k => { if (r[k] != null && (typeof r[k] !== 'number' || !isFinite(r[k]) || r[k] < 0)) r[k] = null; });
  if (!FL_GRP.includes(r.grp)) r.grp = 'outros'; if (!r.src || typeof r.src !== 'object') r.src = { k: 'tabela', ref: FL_SRC[r.ds].ref, ds: r.ds, code: r.sid, conf: 'baixa', cat: 1 };
  r.rv = r.rv > 0 ? r.rv : 1; return r;
}
function flCatalog(records, opt) { return { ...flManifest(records, opt), foods: records.map(flPack) }; }
/* valida o arquivo lido; devolve { ok, foods } ou { ok:false, msg } */
function flReadCatalog(j) {
  if (!j || typeof j !== 'object' || j.schema !== FL_SCHEMA || !Array.isArray(j.foods)) return { ok: false, msg: 'Arquivo de biblioteca inválido ou de outra versão.' };
  const foods = []; j.foods.forEach(o => { const r = flUnpack(o); if (r) foods.push(r); });
  if (!foods.length) return { ok: false, msg: 'Biblioteca vazia.' };
  return { ok: true, foods, ver: +j.ver || 0, manifest: { schema: j.schema, ver: +j.ver || 0, n: foods.length, builtAt: j.builtAt || 0, fontes: j.fontes || {} } };
}

/* ---------- atualização sem duplicar ----------
   existing: Map id → registro já gravado. Devolve o que gravar: novos, alterados (rv + 1, só se o conteúdo mudou) e iguais (nada é regravado). */
function flUpsertPlan(existing, incoming, now) {
  const add = [], upd = [], same = [];
  incoming.forEach(r => {
    const e = existing.get(r.id);
    if (!e) { add.push({ ...r, ts: now || r.ts }); return; }
    if (e.h === r.h && (e.nv || 0) === (r.nv || 0)) { same.push(e.id); return; }
    upd.push({ ...r, rv: (e.rv || 1) + 1, ts: now || r.ts });
  });
  return { add, upd, same };
}

/* ---------- busca local ----------
   Índice em memória (nome + sinônimos, sem acento, sem plural). Cada palavra digitada precisa casar com o INÍCIO de alguma palavra do alimento. */
/* empanado de verdade: "empanado retirado" (antes de comer) e "sem empanamento" não contam */
const flBreaded = n => /empanad[oa]|milanesa/.test(n) && !/empanado retirado/.test(n);
function flIndex(records) {
  return records.map(r => { const names = [r.name].concat(r.on && r.on !== r.name ? [r.on] : [], r.syn || []), t = new Set(); names.forEach(n => flToks(n).forEach(w => t.add(w))); return { r, t: [...t], f: flToks(r.name)[0] || '', n: flNm(r.name), p: r.prep || '', e: flBreaded(flNm(r.name)), v: /empanado retirado|sem empanamento|enfarinhad/.test(flNm(r.name)) }; });
}
function flSearch(idx, q, opt) {
  opt = opt || {}; const semEmp = /\bsem (o )?(empanamento|empanad[oa])\b/; const sem = semEmp.test(flNm(q)); if (sem) q = flNm(q).replace(semEmp, ' '); /* "sem empanamento" exclui os empanados */
  const qt = [...new Set(flToks(q))].filter(Boolean); if (!qt.length || !idx) return [];
  const lim = opt.limit || 20, skip = opt.skip || null, out = [];
  /* preparo pedido: preparos diferentes e empanado não pedido são "variações" e ficam abaixo dos equivalentes */
  const nq = flNm(q), qp = _fn && _fn.fnPrepOf ? _fn.fnPrepOf(q) : '', qe = flBreaded(nq);
  for (const e of idx) {
    const r = e.r; if (!opt.incomplete && !flUsable(r)) continue; if (skip && skip(r)) continue;
    let s = 0, ok = true;
    for (const w of qt) { let b = 0; for (const t of e.t) { if (t === w) { b = 3; break; } if (t.startsWith(w) && b < 2) b = 2; } if (!b) { ok = false; break; } s += b; }
    if (!ok) continue;
    if (e.f && qt[0] && (e.f === qt[0] || e.f.startsWith(qt[0]))) s += 2;
    if (e.n === nq) s += 20; else if (e.n.startsWith(nq)) s += 2;
    if (qp) s += e.p === qp ? 6 : (qp === 'cozido' && /^(ensopado|fervido|vapor)$/.test(e.p)) ? 2 : e.p ? -4 : -2; /* cozimento em líquido é parente próximo de cozido */
    if (sem && (e.e || /empanado retirado/.test(e.n))) continue;
    if (e.e !== qe && (qp || qe)) s -= 8;
    if (qe && /empanado retirado/.test(e.n)) s -= 6; /* empanado retirado: depois dos empanados de verdade */
    if (qp && !qe && !sem && e.v) s -= /empanado retirado/.test(e.n) ? 6 : 3; /* coberto (enfarinhado ou com o empanado retirado) vem depois do simples */
    s -= Math.min(flToks(r.name).length, 12) * 0.3; /* nome mais simples primeiro */
    if (qt[0] && new RegExp('^((peito|coxa|sobrecoxa|asa|file) de )?' + qt[0].replace(/[^a-z0-9]/g, '') + '\\b').test(e.n)) s += 8; /* o alimento É o pedido (não hambúrguer ou linguiça dele) */ s -= (FL_SRC[r.ds].pri) * 0.01; if (r.nr) s -= 6; /* nome ainda não traduzido: aparece depois dos traduzidos */
    out.push({ r, s });
  }
  out.sort((a, b) => (b.s - a.s) || a.r.name.localeCompare(b.r.name, 'pt-BR'));
  /* um só resultado por nome normalizado (o mesmo alimento em TACO e USDA, ou em idiomas diferentes, não aparece duas vezes) */
  const seen = new Set(), uniq = []; for (const x of out) { const k = flKey(x.r.name) + '|' + flNutSig(x.r); /* mesmo nome com valores diferentes continua separado */ if (seen.has(k)) continue; seen.add(k); uniq.push(x); if (uniq.length >= lim) break; }
  return uniq.map(x => x.r);
}

/* ---------- cópia para a biblioteca do usuário (S.bl.foods) ----------
   Mesma estrutura dos demais alimentos (por 100 g). O id local é derivado do id da fonte: copiar duas vezes nunca cria dois alimentos.
   cid/ch = alimento e conteúdo do catálogo de origem; ps = assinatura do que foi copiado (detecta edição pessoal depois). */
/* nome mostrado ao usuário (o do catálogo não muda): a mesma regra na lista, na cópia da biblioteca e no histórico */
const flShow = n => typeof ftShow === 'function' ? ftShow(n) : typeof require === 'function' ? require('./foodtag-core.js').ftShow(n) : n;
const flLogName = i => /^(usda-|taco-)/.test(String(i && i.f)) ? flShow(i.n) : i.n; /* só itens vindos do catálogo; o registro gravado não muda */
/* a cópia "faz as vezes" do registro: não foi editada, ou tem o mesmo nome e os mesmos valores por 100 g */
function flStands(f, r) {
  if (!f || !r || f.cid !== r.id) return false; if (f.ps && !flModified(f)) return true;
  return (f.basis || 'g') === 'g' && ['kcal', 'carb', 'prot', 'fat', 'fiber'].every(k => (f[k] ?? null) === (r[k] ?? null)) && flKey(flShow(f.name)) === flKey(flShow(r.name));
}
/* rótulo que separa a versão editada pela pessoa do registro original */
const flTag = (f, foods) => !f || !f.cid ? '' : flModified(f) ? 'Sua versão' : (foods || []).some(y => y !== f && y.cid === f.cid && flModified(y)) ? 'Original' : '';
const flLocalId = cid => String(cid).replace(':', '-');
const flFoodSig = f => flHash([f.name, f.basis, f.unit, f.gpu || 0, f.ref || 0, flNutSig(f)].join('#'));
function flToFood(r, now) {
  const f = { id: flLocalId(r.id), name: flShow(r.name), basis: 'g', unit: 'g', gpu: 0, kcal: r.kcal, carb: r.carb, prot: r.prot, fat: r.fat, fiber: r.fiber, est: false, ref: 100, grp: r.grp || 'outros', cid: r.id, cv: r.rv || 1, ch: r.h, src: { ...r.src, ts: r.src && r.src.ts ? r.src.ts : (now || 0) } };
  if (r.sat != null) f.sat = r.sat; if (r.syn && r.syn.length) f.syn = r.syn.slice(); if (r.prep) f.src.prep = r.prep; if (r.nv >= 2 && !r.nr) f.src.dn = 1;
  f.ps = flFoodSig(f); return f;
}
const flModified = f => !!f && !!f.cid && !!f.ps && flFoodSig(f) !== f.ps;
/* compara cada alimento copiado com o catálogo atual. NÃO altera valores: só marca "cu" (atualização disponível, e se a pessoa já editou o alimento). Devolve quantos marcadores mudaram. */
function flReconcile(foods, lookup) {
  let n = 0;
  (foods || []).forEach(f => {
    if (!f || !f.cid) return; const r = lookup(f.cid); if (!r) return;
    if (r.h !== f.ch) { const cu = { h: r.h, rv: r.rv || 1, mod: flModified(f) ? 1 : 0 }; if (!f.cu || f.cu.h !== cu.h || f.cu.mod !== cu.mod) { f.cu = cu; n++; } }
    else if (f.cu) { delete f.cu; n++; }
  });
  return n;
}
/* nome novo do catálogo chega às cópias SEM edição pessoal; valores, id, porções e favoritos não mudam */
function flRename(foods, lookup) {
  let n = 0;
  (foods || []).forEach(f => {
    if (!f || !f.cid) return; const r = lookup(f.cid); if (!r || r.nv < 2 || r.nr) return;
    const nome = flShow(r.name); if (f.name === nome) return;
    /* editado: só troca o nome se a pessoa não mexeu nele, e continua marcado como editado (ps não muda) */
    if (flModified(f)) { if (f.name === r.name) { f.name = nome; n++; } return; }
    f.name = nome; if (f.src) f.src.dn = 1; f.ps = flFoodSig(f); n++;
  });
  return n;
}
/* aplicação explícita de uma atualização (para a próxima etapa): só em alimento sem edição pessoal, a menos que force = true */
function flApplyUpdate(f, r, force) {
  if (!f || !r || f.cid !== r.id) return false; if (flModified(f) && !force) return false;
  const n = flToFood(r, f.src && f.src.ts); ['name', 'kcal', 'carb', 'prot', 'fat', 'fiber', 'cv', 'ch', 'ps', 'src', 'grp'].forEach(k => { f[k] = n[k]; });
  if (n.sat != null) f.sat = n.sat; else delete f.sat; delete f.cu; return true;
}

/* ---------- fila de sincronização pendente (preparação; nada é enviado nesta etapa) ----------
   Só mudanças PESSOAIS entram (criar/editar/remover alimento próprio). Uma entrada por alimento; a última operação vence. */
const FL_QCAP = 2000;
function flQueueAdd(q, op, id, ts) {
  q = Array.isArray(q) ? q.slice() : []; if (op !== 'upsert' && op !== 'delete' || !id) return q;
  q = q.filter(x => x && x.id !== id); q.push({ op, id: String(id), ts: ts || 0 });
  return q.length > FL_QCAP ? q.slice(-FL_QCAP) : q;
}
const flQueueClean = q => (Array.isArray(q) ? q : []).filter(x => x && (x.op === 'upsert' || x.op === 'delete') && typeof x.id === 'string' && isFinite(x.ts)).slice(-FL_QCAP);

if (typeof module !== 'undefined') module.exports = { flShow, flLogName, flStands, flTag, flMine, flNormRec, flNormLib, flKey, FL_SCHEMA, FL_STORE, FL_SRC, FL_GRP, flNm, flCsv, flTacoVal, flTacoField, flParseTaco, flParseUsda, flUsdaKeep, flBuild, flUsable, flDedupe, flManifest, flPack, flUnpack, flCatalog, flReadCatalog, flUpsertPlan, flIndex, flSearch, flToFood, flLocalId, flFoodSig, flModified, flReconcile, flRename, flApplyUpdate, flQueueAdd, flQueueClean, flHash, flNutSig };
