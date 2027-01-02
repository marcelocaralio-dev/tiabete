/* ================= Armazenamento local (IndexedDB) ================= */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const Store = {
  db: null, persistent: false, metaOk: true, initError: null,
  /* Abre o banco com novas tentativas: numa abertura fria (app encerrado à força, aparelho lento) a primeira tentativa pode demorar.
     Só cai para a memória se todas falharem; nesse caso nada é gravado nem apagado no banco real. */
  _open(ms) {
    return new Promise((res, rej) => {
      let settled = false;
      const finish = (err, value) => {
        if (settled) { if (!err && value) { try { value.close(); } catch (e) { } } return; }
        settled = true; clearTimeout(t);
        if (err) rej(err); else res(value);
      };
      const t = setTimeout(() => finish(new Error('timeout')), ms);
      let rq;
      try { rq = indexedDB.open('glicotrack', SCHEMA_VERSION); }
      catch (e) { finish(e); return; }
      /* Migrações só ADICIONAM stores. Nunca apagam dados. Próximas versões: novo bloco "if (old < N)". */
      rq.onupgradeneeded = e => {
        const db = rq.result, old = e.oldVersion;
        ['records', 'hba1c', 'schemes', 'meta', 'exams', 'events', 'inslog', 'foodlib'].forEach(n => { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: 'id' }); });
      };
      rq.onsuccess = () => {
        const db = rq.result;
        if (settled) { try { db.close(); } catch (e) { } return; }
        db.onversionchange = () => { try { db.close(); } catch (e) { } if (Store.db === db) Store.db = null, Store._reopen = null; };
        db.onclose = () => { if (Store.db === db) Store.db = null; };
        finish(null, db);
      };
      rq.onerror = () => finish(rq.error || new Error('indexeddb-open-failed'));
      rq.onblocked = () => finish(new Error('blocked'));
    });
  },
  async init() {
    /* Sem IndexedDB não existe persistência segura. Não habilita modo em memória: ele poderia
       parecer funcional, mas perderia glicemias, refeições e tratamentos ao encerrar o app. */
    if (typeof indexedDB === 'undefined' || !indexedDB || typeof indexedDB.open !== 'function') {
      this.db = null; this.persistent = false; this.initError = new Error('indexeddb-unavailable'); return false;
    }
    const waits = [6000, 10000, 15000];
    for (let i = 0; i < waits.length && !this.db; i++) {
      try { this.db = await this._open(waits[i]); } catch (e) { this.db = null; this.initError = e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
    }
    this.persistent = !!this.db;
    if (this.db) { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { } }
    else this.initError = this.initError || new Error('indexeddb-open-failed');
    this.metaOk = true;
    return this.persistent;
  },
  /* Conexão fechada pelo sistema (pouca memória, atualização): reabre uma vez e usa de novo, em vez de perder a gravação. */
  async _db() {
    if (this.db) return this.db;
    if (!this.persistent) throw new Error('persistent-storage-unavailable');
    if (!this._reopen) this._reopen = this._open(10000).then(d => { this.db = d; this._reopen = null; return d; }, e => { this._reopen = null; throw e; });
    return this._reopen;
  },
  async _run(store, mode, f) {
    for (let k = 0; ; k++) {
      try {
        const db = await this._db();
        return await new Promise((res, rej) => {
          let t; try { t = mode === 'readwrite' ? db.transaction(store, mode, { durability: 'strict' }) : db.transaction(store, mode); } catch (e) { rej(e); return; }
          const out = f(t.objectStore(store)); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abort'));
        });
      } catch (e) { if (k >= 1) { if (mode === 'readwrite') this.wfail++; throw e; } this.db = null; await new Promise(r => setTimeout(r, 150)); }
    }
  },
  /* Transação ÚNICA sobre vários stores (tudo grava ou nada grava). `f` recebe { store: objectStore } e só enfileira operações (put/delete/clear).
     Usada pela restauração segura e pela recuperação; ignora o congelamento de gravações (`frozen`), que só bloqueia o resto do app. Idempotente: pode repetir uma vez. */
  async atomic(names, f) {
    if (!this.persistent) throw new Error('not-persistent');
    for (let k = 0; ; k++) {
      try {
        const db = await this._db();
        return await new Promise((res, rej) => {
          let t; try { t = db.transaction(names, 'readwrite', { durability: 'strict' }); } catch (e) { rej(e); return; }
          const o = {}; names.forEach(n => { o[n] = t.objectStore(n); });
          try { f(o); } catch (e) { try { t.abort(); } catch (x) { } rej(e); return; }
          t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abort'));
        });
      } catch (e) { if (k >= 1) { this.wfail++; throw e; } this.db = null; await new Promise(r => setTimeout(r, 150)); }
    }
  },
  wfail: 0, frozen: false, /* wfail: gravações que falharam nesta sessão (a restauração confere se aumentou); frozen: recusa gravações comuns enquanto uma recuperação termina */
  all(store) {
    if (!this.persistent) return Promise.reject(new Error('persistent-storage-unavailable'));
    return this._run(store, 'readonly', s => s.getAll());
  },
  putMany(store, arr) {
    if (!Array.isArray(arr) || !arr.every(o => storeItemValid(store, o))) { this.wfail++; return Promise.reject(new Error('invalid-' + store + '-data')); }
    if (!this.persistent) { this.wfail++; return Promise.reject(new Error('persistent-storage-unavailable')); }
    /* Se as configurações salvas não puderam ser lidas na abertura, não grava por cima (evita trocar o que está salvo pelos valores padrão). */
    if (this.frozen) { this.wfail++; return Promise.reject(new Error('frozen')); }
    if (store === 'meta' && !this.metaOk) { this.wfail++; return Promise.reject(new Error('meta-unreadable')); }
    return this._run(store, 'readwrite', s => { arr.forEach(o => s.put(o)); return null; });
  },
  get(store, id) { if (!this.persistent) return Promise.reject(new Error('persistent-storage-unavailable')); return this._run(store, 'readonly', s => s.get(id)); },
  put(store, o) { return this.putMany(store, [o]); },
  del(store, id) { return this.delMany(store, [id]); },
  delMany(store, ids) {
    if (!this.persistent) { this.wfail++; return Promise.reject(new Error('persistent-storage-unavailable')); }
    if (this.frozen) { this.wfail++; return Promise.reject(new Error('frozen')); }
    if (store === 'meta' && !this.metaOk) { this.wfail++; return Promise.reject(new Error('meta-unreadable')); }
    return this._run(store, 'readwrite', s => { ids.forEach(i => s.delete(i)); return null; });
  }
};

/* ================= Estado ================= */
const S = {
  records: [], hba: [], schemes: [], route: 'painel', period: 30, day: null, ruleN: 180, ruleMode: 'horario',
  hist: { q: '', from: '', to: '', band: '', ctx: '', meal: '', mark: '', limit: 60, ym: '', day: '', cats: [], anchor: '', tail: [], fday: '' },
  ana: { range: 'all', agg: 'week', A: { from: '', to: '' }, B: { from: '', to: '' } },
  rep: { from: '', to: '' }, a1cT: A1C_TARGET_DEFAULT, est: false, imp: null, rest: null
};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const isEx = o => o && (o.source === 'exemplo' || o.example === true);
const hasExamples = () => S.records.some(isEx) || S.hba.some(isEx) || S.schemes.some(isEx);

function runtimeDate(value) { return typeof value === 'string' && !!parseDate(value); }
function runtimeRows(rows) { return Array.isArray(rows) ? rows.filter(r => r && typeof r === 'object' && !Array.isArray(r)) : []; }
function runtimeHbaRows(rows) { return runtimeRows(rows).filter(r => runtimeDate(r.date) && typeof r.value === 'number' && Number.isFinite(r.value) && r.value >= 0 && r.value <= 30).sort((a, b) => a.date.localeCompare(b.date)); }
// Validação na entrada impede que novos dados incompletos contaminem o histórico local.
function storeItemValid(store, r) {
  if (!r || typeof r !== 'object' || Array.isArray(r) || r.id == null || r.id === '') return false;
  if (store === 'records') return runtimeDate(r.date) && typeof r.glucose === 'number' && Number.isFinite(r.glucose) && r.glucose >= GLU_MIN && r.glucose <= GLU_MAX;
  if (store === 'hba1c') return runtimeDate(r.date) && typeof r.value === 'number' && Number.isFinite(r.value) && r.value >= 0 && r.value <= 30;
  if (store === 'schemes') return typeof r.name === 'string' && !!r.name.trim() && runtimeDate(r.start);
  if (store === 'exams') return Array.isArray(r.items);
  if (store === 'events') return runtimeDate(r.date) && typeof r.text === 'string' && !!r.text.trim();
  if (store === 'inslog') return ['basal', 'fast', 'lunch', 'dinner', 'extra'].includes(r.kind) && typeof r.ts === 'number' && Number.isFinite(r.ts) && r.ts > 0;
  return true;
}
async function loadAll() {
  // Dados antigos, importações interrompidas ou backups podem conter linhas incompletas.
  // Filtramos apenas a cópia em memória: nenhum registro é apagado ou regravado automaticamente.
  const rawRecords = await Store.all('records');
  S.records = runtimeRows(rawRecords).filter(r => runtimeDate(r.date) && typeof r.glucose === 'number' && Number.isFinite(r.glucose) && r.glucose >= GLU_MIN && r.glucose <= GLU_MAX)
    .map(r => Number.isFinite(r.ts) ? r : { ...r, ts: mkTs(r.date, parseTime(r.time) ? r.time : '00:00') })
    .sort((a, b) => a.ts - b.ts);
  S.hba = runtimeHbaRows(await Store.all('hba1c'));
  S.schemes = runtimeRows(await Store.all('schemes')).filter(r => typeof r.name === 'string' && r.name.trim() && runtimeDate(r.start)).sort((a, b) => a.start.localeCompare(b.start));
  S.exams = runtimeRows(await Store.all('exams')).filter(r => Array.isArray(r.items)).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  S.events = runtimeRows(await Store.all('events')).filter(r => runtimeDate(r.date) && typeof r.text === 'string');
  S.inslog = runtimeRows(await Store.all('inslog')).filter(r => ['basal', 'fast', 'lunch', 'dinner', 'extra'].includes(r.kind) && typeof r.ts === 'number' && Number.isFinite(r.ts) && r.ts > 0).sort((a, b) => a.ts - b.ts);
  if (typeof insSync === 'function') insSync();
  try { if (typeof heAfterLoad === 'function') heAfterLoad(); } catch (e) { }
  if (typeof syncExamA1c === 'function' && await syncExamA1c()) S.hba = runtimeHbaRows(await Store.all('hba1c'));
}
async function removeExamples() {
  await Store.delMany('records', S.records.filter(isEx).map(r => r.id));
  await Store.delMany('hba1c', S.hba.filter(isEx).map(r => r.id));
  await Store.delMany('schemes', S.schemes.filter(isEx).map(r => r.id));
  await loadAll();
}

/* ---------- dados de exemplo (marcados, removidos no primeiro registro real) ---------- */
function makeExamples() {
  let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(0.5); };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const slots = [
    { t: '06:50', c: 'jejum', m: '', b: 116 }, { t: '09:50', c: 'depois', m: 'cafe', b: 148 },
    { t: '12:10', c: 'antes', m: 'almoco', b: 122 }, { t: '14:20', c: 'depois', m: 'almoco', b: 166 },
    { t: '19:00', c: 'antes', m: 'jantar', b: 126 }, { t: '22:15', c: 'deitar', m: '', b: 136 }
  ];
  const recs = [];
  for (let i = 119; i >= 0; i--) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    const drift = i > 60 ? 15 : 0;
    slots.forEach(s => {
      if (rnd() < 0.2) return;
      if (i === 0 && s.t > nowHM()) return;
      let v = s.b + drift + gauss() * 25;
      if (rnd() < 0.05) v -= 48; if (rnd() < 0.05) v += 75;
      v = Math.round(Math.max(38, Math.min(340, v)));
      const date = isoDate(d), r = { id: uid(), date, time: s.t, glucose: v, context: s.c, source: 'exemplo' };
      if (s.m) r.meal = s.m;
      if (s.c === 'antes') { r.carbs = 30 + Math.round(rnd() * 12) * 5; r.insMeal = 3 + Math.round(rnd() * 8) / 2; }
      r.ts = mkTs(date, s.t); recs.push(r);
    });
  }
  const dA = new Date(today); dA.setDate(dA.getDate() - 119); const dAe = new Date(today); dAe.setDate(dAe.getDate() - 61); const dB = new Date(today); dB.setDate(dB.getDate() - 60);
  const schemes = [
    { id: uid(), example: true, name: 'Esquema A (exemplo)', basalInsulin: 'Basal exemplo', basalDose: '16 U à noite', rapidInsulin: 'Rápida exemplo', mealDoses: 'Café, almoço e jantar (valores de exemplo)', times: '22:00 basal', extraMeds: '', start: isoDate(dA), end: isoDate(dAe), notes: 'Esquema fictício para demonstração.' },
    { id: uid(), example: true, name: 'Esquema B (exemplo)', basalInsulin: 'Basal exemplo', basalDose: '18 U à noite', rapidInsulin: 'Rápida exemplo', mealDoses: 'Café, almoço e jantar (valores de exemplo)', times: '22:00 basal', extraMeds: '', start: isoDate(dB), end: '', notes: 'Esquema fictício para demonstração.' }
  ];
  const d1 = new Date(today); d1.setDate(d1.getDate() - 104), d2 = new Date(today); d2.setDate(d2.getDate() - 14);
  const hba = [
    { id: uid(), example: true, date: isoDate(d1), value: 7.9, lab: 'Laboratório de exemplo', notes: 'Resultado fictício.' },
    { id: uid(), example: true, date: isoDate(d2), value: 7.3, lab: 'Laboratório de exemplo', notes: 'Resultado fictício.' }
  ];
  return { recs, schemes, hba };
}

/* ================= Utilidades de interface ================= */
/* Recursos que dependem do Claude (perguntas, leitura de exames, cópia no Drive) só existem quando o app roda dentro do Claude. */
const HAS_CLAUDE = !!(window.claude && window.claude.use);
const IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const IC = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', chart: '<path d="M4 20V11M10 20V4M16 20v-7M22 20H2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', chev: '<path d="M9 6l6 6-6 6"/>'
};
/* ---------- ícones de refeição / insulina / cuidado (somente nas 90 medições mais recentes) ---------- */
const MIC = {
  jejum: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/>',
  cafe: '<path d="M4 9h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9zM16 10h2a2 2 0 0 1 0 4h-2M7 3v2.5M11 3v2.5"/>',
  almoco: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  jantar: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>',
  ceia: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5zM16 4v3M14.5 5.5h3"/>',
  lanche: '<circle cx="12" cy="12" r="9"/><path d="M8.5 9h.01M14 8h.01M15.5 13h.01M10 14.5h.01M12.5 17h.01"/>',
  refeicao: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-3 4-3 7h3v11"/>',
  deitar: '<path d="M3 19v-9M3 15.5h18V19M21 15.5v-3a3 3 0 0 0-3-3h-7v6"/>',
  madrugada: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  outro: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  seringa: '<path d="m18 2 4 4M17 7l3-3M19 9 8.5 19.5a2.12 2.12 0 0 1-3-3L16 6M9 11l4 4M5 19l-3 3M14 4l6 6"/>'
};
let ICON_CUT = 0;
function iconCutSet() { const t = S.records.map(r => r.ts || 0).sort((x, y) => y - x); ICON_CUT = t.length >= 90 ? t[89] : 0; }
function mealIcon(r) {
  if (!r || (r.ts || 0) < ICON_CUT) return '';
  const c = r.context, ph = c === 'antes' ? 'Pré' : c === 'depois' ? 'Pós' : c === 'jejum' ? 'Jejum' : '';
  const k = c === 'jejum' ? 'jejum' : (c === 'antes' || c === 'depois') ? (r.meal && MIC[r.meal] ? r.meal : 'refeicao') : (MIC[c] ? c : 'outro');
  return `<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${MIC[k]}</svg>${ph ? `<i class="mi-l">${ph}</i>` : ''}`;
}
function insIcon(x) { return (x.ts || 0) < ICON_CUT ? '' : `<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${MIC.seringa}</svg><i class="mi-l">${x.kind === 'basal' ? 'Basal' : x.kind === 'extra' ? 'Extra' : 'Rápida'}</i>`; }
const ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const TITLES = { seguranca: 'Bloqueio e proteção', privacidade: 'Privacidade e armazenamento', alertashist: 'Histórico de alertas', config: 'Configurações', perfil: 'Meu perfil', aparencia: 'Aparência', painel: 'Início', historico: 'Histórico', analise: 'Análise', mais: 'Mais', hba1c: 'Hemoglobina glicada', esquemas: 'Meu tratamento', importar: 'Importar de outros aplicativos', classificar: 'Classificar medições', relatorios: 'Relatórios', backup: 'Cópia de segurança', sobre: 'Sobre o GLUXO', exames: 'Exames laboratoriais', eventos: 'Eventos', exame: 'Exame', comparar: 'Comparar exames', conquistas: 'Conquistas',  lembretes: 'Alertas e lembretes', padroes: 'Padrões', perguntas: 'Perguntar ao Claude', insulinas: 'Histórico de insulinas', };
const navGroup = r => ['painel', 'historico', 'analise'].includes(r) ? r : (r === 'metricas' || r === 'metrica') ? 'painel' : 'mais';
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], HD_WD = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
/* Comparação visual (Design System) da média entre períodos; só apresenta números já calculados acima. */
function dsCmpMean(sc, sp, cmp, cur, prev) {
  if (!window.TBDS || !sc.n || !sp.n) return '';
  const pe = r => `${fmtDM(r[0])}–${fmtDM(r[1])}`;
  const foot = '<span>Média</span>' + TBDS.delta(sc.mean, sp.mean, { goodWhen: 'down', text: fsign(cmp.diff, 0) + ' mg/dL' }) + (cmp.pct == null ? '' : TBDS.delta(sc.mean, sp.mean, { goodWhen: 'down', text: fsign(cmp.pct, 0) + '%' }));
  return `<div style="margin:0 0 14px">${TBDS.cmp({ label: 'Atual', period: pe(cur), value: fm(sc.mean), unit: 'mg/dL' }, { label: 'Anterior', period: pe(prev), value: fm(sp.mean), unit: 'mg/dL' }, foot).replace('ds-card ds-cmp', 'ds-card is-compact ds-cmp')}</div>`;
}
function toast(msg) {
  try { if (acToast(msg)) return; } catch (e) { }
  const old = $('.toast'); if (old) old.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}
/* Fecha por toque externo só quando o toque COMEÇA e TERMINA fora do conteúdo (card). O fechamento acontece no "click", com o fundo ainda na tela:
   o mesmo toque não tem como chegar ao que está atrás. Arrastar ou rolar (pointercancel) não gera "click" e não fecha. */
function outsideClose(bg, close, card = '.sheet') {
  const out = t => bg.contains(t) && !t.closest(card); let began = false;
  bg.addEventListener('pointerdown', e => { began = !(e.button > 0) && out(e.target); });
  bg.addEventListener('click', e => { const ok = began && out(e.target); began = false; if (!ok) return; e.preventDefault(); e.stopPropagation(); close(); });
}
/* Nova/Editar medição: nada digitado se perde por um toque só. */
const recState = f => JSON.stringify([...f.elements].filter(e => e.type !== 'button' && e.type !== 'submit').map(e => e.type === 'checkbox' ? e.checked : e.value));
const recDirty = () => { const f = document.querySelector('#sheet-bg #rec-form'); return !!f && f.dataset.ini !== undefined && recState(f) !== f.dataset.ini; };
/* Cancelar e Voltar: com alterações, o primeiro toque só avisa; o segundo descarta. */
function recMayClose() {
  if (!recDirty()) return true;
  const b = document.querySelector('#rec-form [data-act="close"]'); if (b.dataset.ask) return true;
  const lb = b.textContent; b.dataset.ask = '1'; b.textContent = 'Toque de novo para descartar'; b.classList.add('danger'); b.scrollIntoView({ block: 'nearest' });
  setTimeout(() => { if (b.isConnected) { delete b.dataset.ask; b.textContent = lb; b.classList.remove('danger'); } }, 4000);
  return false;
}
function openSheet(html) {
  closeSheet();
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  outsideClose(bg, () => { if (!recDirty()) closeSheet(); });
  document.body.appendChild(bg); document.body.style.overflow = 'hidden';
  try { glInit(bg); } catch (e) { }
  const rf = bg.querySelector('#rec-form'); if (rf) rf.dataset.ini = recState(rf);
  const f = bg.querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 60);
}
function closeSheet() { const b = $('#sheet-bg'); if (b) b.remove(); document.body.style.overflow = (typeof pmOpenNow === 'function' && pmOpenNow()) ? 'hidden' : ''; }
function relTime(ms) {
  const d = Date.now() - ms, h = d / 3600000;
  if (d < 0) return 'agora';
  if (h < 1) return `há ${Math.max(1, Math.round(d / 60000))} min`;
  if (h < 24) return `há ${Math.round(h)} h`;
  const days = Math.round(h / 24); return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}
const a1cBadge = v => { const b = a1cEval(v, S.a1cT); return b ? `<span class="badge ${b.k}">${b.sym} ${b.txt}</span>` : ''; };
function badge(v, ctx, hiFlag) { const b = bandOf(v, ctx); if (hiFlag && v > 600) return `<span class="badge vhigh">${b.sym} HI · acima de 600</span>`; return `<span class="badge ${b.k}">${b.sym} ${b.txt}</span>`; }
function emptyBlock(t, d, extra = '') { return `<div class="empty"><b>${t}</b>${d}${extra}</div>`; }
function recChipTexts(r, noIns) {
  const c = [];
  if (r.context) c.push(CONTEXTS[r.context]); if (r.meal) c.push(MEALS[r.meal]);
  if (r.carbs != null) c.push(fn(r.carbs) + ' g carb.');
  if (!noIns) {
    if (r.insMeal != null) c.push(fn(r.insMeal) + ' Ui rápida'); if (r.insCorr != null) c.push(fn(r.insCorr) + ' Ui correção');
    if (r.insBasal != null) c.push(fn(r.insBasal) + ' Ui basal'); if (r.insPen != null) c.push(fn(r.insPen) + ' Ui caneta'); if (r.insPump != null) c.push(fn(r.insPump) + ' Ui bomba');
  }
  if (r.actMin != null || r.actDesc) c.push('Atividade' + (r.actMin != null ? ' ' + fn(r.actMin) + ' min' : ''));
  return c;
}
function recChips(r, noIns) {
  return recChipTexts(r, noIns).map(x => `<span class="tag">${esc(x)}</span>`).join('') + markTxt(r).map(x => `<span class="tag warn">${esc(x)}</span>`).join('');
}
const curRange = () => periodRanges(S.period, Date.now());

/* ================= Telas ================= */
function banners() {
  /* Avisos dentro das telas desligados (escolha em Alertas e lembretes). Com a bolha ligada, ela leva todos os avisos (os de segurança abrem a bolha mesmo escondida) e as telas ficam sem faixas, como sempre foi.
     Sem a bolha, ficam só as faixas de segurança (hipoglicemia, glicemia muito alta, insulina, basal, armazenamento): proteção nunca depende de canal. */
  if (!S._acCollect && typeof alInapp === 'function' && !alInapp()) {
    if (typeof acBubbleOn === 'function' && acBubbleOn()) return '';
    let live = []; try { live = acSources().filter(x => typeof gxSafe === 'function' && gxSafe(x)); } catch (e) { }
    return live.length ? `<div class="banners">${live.map(x => x.html).join('')}</div>` : '';
  }
  let h = '';
  if (!Store.persistent) h += `<div class="banner warn"><span>O armazenamento do navegador não está disponível aqui. Os dados valem só nesta sessão. Exporte uma cópia antes de sair.</span></div>`;
  h += hypoBanner() + hyperBanner() + rwBanner() + drvBanner() + backupBanner() + basalBanner() + remBanner() + planBanner() + irBanner() + caBanner() + (typeof gmBanner === 'function' ? gmBanner() : '') + (typeof licBanner === 'function' ? licBanner() : '');
  if (hasExamples()) h += `<div class="banner"><span><b>Dados de exemplo.</b> Eles somem sozinhos quando você importar ou registrar a primeira medição real.</span><button class="btn sm" data-act="rm-examples">Remover agora</button></div>`;
  return h ? `<div class="banners">${h}</div>` : '';
}

/* ---------- Painel: medições do dia e HbA1c ---------- */
function dayRecs(iso) { const a = mkTs(iso, '00:00'); return inRange(S.records, a, endOfDay(a)); }
function stepFmt(d) { const v = +d.toFixed(1); return fsign(v, Number.isInteger(v) ? 0 : 1); }
function gapFmt(min) { const m = Math.round(min); if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + ' h' + (r ? ' ' + r + ' min' : ''); }
function todayBlock() {
  iconCutSet();
  const todayIso = isoDate(new Date()), iso = S.day || todayIso, isToday = iso === todayIso;
  const d = new Date(mkTs(iso, '12:00')), rs = dayRecs(iso), st = stats(rs);
  const lab = (isToday ? 'Hoje' : iso === isoDate(new Date(addDays(Date.now(), -1))) ? 'Ontem' : WD[d.getDay()]) + ' · ' + fmtDate(iso);
  let h = `<div class="row sp" style="margin:22px 0 10px"><h2 class="sec" style="margin:0">${lab}</h2><div class="day-nav">${isToday ? '' : '<button class="btn sm" data-act="day-today">Hoje</button>'}<button class="btn sm" data-act="day-prev" aria-label="Dia anterior">‹</button><button class="btn sm" data-act="day-next" aria-label="Próximo dia" ${isToday ? 'disabled' : ''}>›</button></div></div>`;
  if (!rs.length) {
    const prevRec = [...S.records].reverse().find(r => r.ts < mkTs(iso, '00:00'));
    return h + `<div class="card">${emptyBlock(isToday ? 'Nenhuma medição hoje' : 'Nenhuma medição neste dia', prevRec ? `Última medição: ${fn(prevRec.glucose, 1)} mg/dL em ${fmtDate(prevRec.date)}.` : 'Registre uma medição para começar.', isToday ? '<br><br><button class="btn pri" data-act="new">Nova medição</button>' : '')}</div>`;
  }
  const spread = st.max - st.min;
  h += `<div class="card"><div class="day-g"><div class="lb">Média do dia</div><div class="gauge-box gauge-md">${gaugeSvg(st.mean, false, 'Média do dia: ' + fn(st.mean, 1) + ' mg/dL.', 'dia')}</div></div>
    <div class="sum day-sum">
    <div class="tile"><div class="lb">Medições</div><div class="v num" style="font-size:32px">${st.n}</div><div class="sub">${st.hypo ? st.hypo + ' abaixo de 70 · ' : ''}${st.hyper ? st.hyper + ' acima da faixa' : (st.hypo ? '' : 'todas dentro da faixa')}</div></div>
    <div class="tile"><div class="lb">Variação</div>${st.n > 1 ? `<div class="v num" style="font-size:32px">${stepFmt(spread).replace('+', '')}<small>mg/dL</small></div><div class="sub">Maior ${fn(st.max, 1)} · menor ${fn(st.min, 1)}</div>` : `<div class="v num" style="font-size:32px">—</div><div class="sub">Precisa de 2 medições</div>`}</div>
  </div>`;
  if (rs.length > 1) h += `<div style="margin-top:16px">${glucoseChart(rs, mkTs(iso, '00:00'), endOfDay(mkTs(iso, '00:00')), { day: true, h: 170 })}</div><div class="legend"><span><i class="lg-dot"></i>medição</span><span><i class="lg-line"></i>sequência do dia</span><span><i class="lg-dash"></i>70 e 180 mg/dL</span></div>`;
  h += `</div><div style="margin-top:10px">`;
  rs.forEach((r, i) => {
    let delta;
    if (!i) delta = '<span class="tag first">1ª do dia</span>';
    else {
      const dv = r.glucose - rs[i - 1].glucose, sym = dv > 0 ? '▲' : dv < 0 ? '▼' : '■', gap = (!r.noTime && !rs[i - 1].noTime) ? ' · ' + gapFmt((r.ts - rs[i - 1].ts) / 60000) + ' depois' : '';
      delta = `<span class="tag ${dv > 0 ? 'up' : ''}">${sym} ${stepFmt(dv)} mg/dL${gap}</span>`;
    }
    h += `<button class="rec g-${bandOf(r.glucose, r.context).k}" data-act="open" data-id="${r.id}"><span class="tm num${mealIcon(r) ? ' ic' : ''}">${mealIcon(r)}<b>${r.noTime ? '—:—' : r.time}</b></span><span class="info">${badge(r.glucose, r.context)}<span class="chips">${delta}${recChips(r)}</span></span><span class="gl num">${fn(r.glucose, 1)}<small>mg/dL</small></span></button>`;
  });
  return h + `</div>`;
}
function est90() {
  const r = /* @publico:pubEstAmostra( */inRange(S.records, startOfDay(addDays(Date.now(), -89)), endOfDay(Date.now()))/* @publico:) */, st = stats(r), days = new Set(r.map(x => x.date)).size;
  return { st, days, ok: st.n >= 30 && days >= 20/* @publico: && pubEstDistrib(r) */, value: st.n ? estimatedA1c(st.mean) : null };
}
function hbaCard() {
  const e = est90(), h = `<h2 class="sec">Hemoglobina glicada · estimativa</h2>`;
  const note = '<div class="sub" style="margin-top:8px">Estimativa aproximada. Não é exame de laboratório e não é o GMI (estimativa de sensor contínuo).</div>';
  if (!e.ok) return h + `<div class="card soft" style="border-style:dashed"><div class="eyebrow">Últimos 90 dias</div><div class="tile"><div class="v num" style="font-size:30px">—</div><div class="sub">Sem estimativa: precisa de 30 medições em 20 dias diferentes. Há ${e.st.n} medições em ${e.days} dias.${''/* @publico:+pubEstFalta() */}</div></div>${note}</div>`;
  const ev = a1cEval(e.value, S.a1cT), key = 'e' + e.value.toFixed(2) + '|' + S.a1cT, an = S.a1mKey !== key; S.a1mKey = key;
  return h + `<div class="card hba2 hb-${ev.k}"><div class="hr-top"><div class="eyebrow">Estimada · últimos 90 dias</div></div>
    <div class="hba2-v"><span class="num">≈ ${fn(e.value, 1)}</span><small>%</small></div><div class="hr-state" style="margin-top:6px">${a1cBadge(e.value)}</div>
    ${a1cMeter(e.value, S.a1cT, an)}
    <div class="sub" style="margin-top:12px">Média de ${fm(e.st.mean)} mg/dL em ${e.st.n} medições capilares, ao longo de ${e.days} dias. Meta definida: ${fn(S.a1cT, 1)}%.</div>${note}
    <button class="btn sm" data-act="go" data-r="hba1c" style="margin-top:12px">Limites e exames</button></div>`;
}

function lastExtremes(all) {
  const real = all.filter(r => r.source !== 'exemplo'), src = real.length ? real : all;
  const find = fn => { for (let i = src.length - 1; i >= 0; i--) if (fn(src[i])) return src[i]; return null; };
  const item = (lab, r, col) => `<div class="lx"><div class="lx-l" style="color:${col}">${lab}</div>${r ? `<b class="num">${fn(r.glucose, 0)}<small> mg/dL</small></b><div class="lx-d num">${fmtDate(r.date).slice(0, 5)}${r.noTime ? '' : ' · ' + r.time}</div>` : '<div class="lx-d">nenhuma registrada</div>'}</div>`;
  const w7 = stats(inRange(src, startOfDay(addDays(Date.now(), -6)), endOfDay(Date.now())));
  const avg = `<div class="lx"><div class="lx-l" style="color:var(--fg)">● Média 7 dias</div>${w7.n ? `<b class="num">${fn(w7.mean, 0)}<small> mg/dL</small></b><div class="lx-d num">${w7.n} medi${w7.n > 1 ? 'ções' : 'ção'}</div>` : '<div class="lx-d">sem medições</div>'}</div>`;
  return `<div class="lxs">${item('▼ Última baixa (<' + LIM.low + ')', find(r => r.glucose < LIM.low), 'var(--red-t)')}${item('▲ Última alta (>' + LIM.high + ')', find(r => r.glucose > LIM.high), 'var(--warn, var(--red-t))')}${avg}</div>`;
}
function viewPainelClassic() {
  let h = banners() + labelBanner() + pfInvite();
  const all = S.records;
  if (!all.length) {
    return h + `<div class="card red"><div class="eyebrow">Bem-vindo</div><div class="hero-n" style="font-size:30px;margin:12px 0 8px">Comece por aqui</div><p class="hint" style="color:var(--fg);margin:0 0 16px">Importe o arquivo de outro aplicativo de glicemia ou registre uma medição. Os dados ficam só neste aparelho.</p>
    <div class="big-cta"><button class="btn pri full" data-act="go" data-r="importar">Importar de outros aplicativos</button><button class="btn full" data-act="new">Nova medição</button></div></div>` + (typeof treatmentCard === 'function' ? treatmentCard() : '');
  }
  h += prNotice('painel');
  const last = all[all.length - 1];
  const gKey = last.id + '|' + last.glucose, gAnim = S.gaugeKey !== gKey; S.gaugeKey = gKey;
  const bnd = bandOf(last.glucose, last.context), gLbl = `Glicemia de ${fn(last.glucose, 1)} mg/dL, ${bnd.txt}.`;
  h += `<div class="card red hero hero2 b-${bnd.k}${(last.glucose < LIM.low || last.glucose > LIM.high) ? ' oor' : ''}"><div class="hr-top"><div class="eyebrow">Glicemia mais recente</div><span class="hr-when">${relTime(last.ts)}</span></div>
    <div class="gauge-box">${gaugeSvg(last.glucose, gAnim, gLbl, 'ult')}</div>
    <div class="hr-state">${badge(last.glucose, last.context, true)}</div>
    <div class="hr-info"><div class="hr-d num">${WD[new Date(last.ts).getDay()]} · ${fmtDate(last.date)}${last.noTime ? '' : ' · ' + last.time}</div><div class="chips" style="justify-content:center">${recChips(last)}</div></div>${lastExtremes(all)}</div>`;
  h += (gxhAuth() ? todayBlock() : '') + treatmentCard() + hbaCard();
  const { cur, prev } = curRange();
  const rc = inRange(all, cur[0], cur[1]), rp = inRange(all, prev[0], prev[1]);
  const sc = stats(rc), sp = stats(rp), cmp = compareStats(sc, sp);
  const selBar = `<div class="row sp" style="margin:0 0 12px;flex-wrap:wrap;gap:8px"><div class="seg" role="group" aria-label="Período">${[7, 30, 90].map(p => `<button data-act="period" data-p="${p}" aria-pressed="${S.period === p}">${p} dias</button>`).join('')}</div><span class="eyebrow">${fmtDM(cur[0])} – ${fmtDM(cur[1])}</span></div>`;
  h += `<h2 class="sec">Evolução da glicemia</h2><div class="card">${selBar}`;
  h += rc.length ? glucoseChart(rc, cur[0], cur[1]) + `<div class="legend"><span><i class="lg-dot"></i>medição</span><span><i class="lg-line"></i>média diária</span><span><i class="lg-dash"></i>70 e 180 mg/dL</span></div><p class="hint">Pontilhado: limite de 130 mg/dL em jejum. Cada ponto é uma medição real. Toque para ver o valor.</p>` : emptyBlock('Sem medições', 'Nenhuma medição nos últimos ' + S.period + ' dias.');
  h += `</div>${eventLegend(cur[0], cur[1])}`;
  h += `<div class="stack" style="margin-top:14px">
    <div class="card tile big"><div class="lb">Média no período</div><div class="v num">${fm(sc.mean)}<small>mg/dL</small></div>
      <div class="sub">${inDiffText(sc, sp, cmp, S.period)}</div></div>
    <div class="grid3">
      <div class="card tile"><div class="lb">Menor</div><div class="v num">${f0(sc.min)}</div></div>
      <div class="card tile"><div class="lb">Maior</div><div class="v num">${f0(sc.max)}</div></div>
      <div class="card tile"><div class="lb">Medições</div><div class="v num">${sc.n}</div></div>
    </div>
    <div class="grid2">
      <div class="card tile ${sc.hypo ? 'alert' : ''}"><div class="lb">Hipoglicemias</div><div class="v num">${sc.hypo}<small>${sc.hypo === 1 ? 'medição' : 'medições'}</small></div><div class="sub">${sc.n ? (sc.hypo / sc.n * 100).toFixed(0) + '% das medições' : '—'}</div></div>
      <div class="card tile ${sc.hyper ? 'alert' : ''}"><div class="lb">Hiperglicemias</div><div class="v num">${sc.hyper}<small>${sc.hyper === 1 ? 'medição' : 'medições'}</small></div><div class="sub">${sc.n ? (sc.hyper / sc.n * 100).toFixed(0) + '% das medições' : '—'}</div></div>
    </div></div>`;
  const row = (lb, a, b, d, cls = '') => `<tr><td>${lb}</td><td>${a}</td><td class="dim">${b}</td><td class="${cls}">${d}</td></tr>`;
  const few = (sc.n && sc.n < 5) || (sp.n && sp.n < 5);
  h += `<h2 class="sec">Comparação com o período anterior</h2><div class="card">${dsCmpMean(sc, sp, cmp, cur, prev)}<div class="tbl-wrap"><table class="t"><thead><tr><th></th><th>Atual<small>${fmtDM(cur[0])}–${fmtDM(cur[1])}</small></th><th>Anterior<small>${fmtDM(prev[0])}–${fmtDM(prev[1])}</small></th><th>Diferença<small>&nbsp;</small></th></tr></thead><tbody>
    ${row('Média (mg/dL)', fm(sc.mean), fm(sp.mean), fsign(cmp.diff), cmp.diff > 0 ? 'delta-up' : '')}
    ${row('Variação %', '', '', cmp.pct == null ? '—' : fsign(cmp.pct) + '%', cmp.pct > 0 ? 'delta-up' : '')}
    ${row('Medições', sc.n, sp.n, fsign(sc.n - sp.n, 0))}
    ${row('Hipoglicemia (&lt; 70)', `${sc.hypo}<small>${sc.n ? (sc.hypo / sc.n * 100).toFixed(0) + '%' : '—'}</small>`, `${sp.hypo}<small>${sp.n ? (sp.hypo / sp.n * 100).toFixed(0) + '%' : '—'}</small>`, fsign(sc.hypo - sp.hypo, 0))}
    ${row('Hiperglicemia (acima da faixa)', `${sc.hyper}<small>${sc.n ? (sc.hyper / sc.n * 100).toFixed(0) + '%' : '—'}</small>`, `${sp.hyper}<small>${sp.n ? (sp.hyper / sp.n * 100).toFixed(0) + '%' : '—'}</small>`, fsign(sc.hyper - sp.hyper, 0))}
    </tbody></table></div>${few ? '<p class="hint"><b>Poucas medições</b> em um dos períodos. Compare com cautela.</p>' : ''}
    <p class="hint">As contagens dependem de quantas medições há em cada período; compare pelos percentuais.</p></div>`;
  if (gxhAuth()) h += `<h2 class="sec">Distribuição por faixa</h2><div class="card">${distBars(rc)}</div>`;
  return h;
}

/* ---------- Histórico ---------- */
/* busca do histórico: sem acento, e "4,5" e "4.5" valem a mesma coisa */
const histNorm = s => norm(s).replace(/(\d),(?=\d)/g, '$1.');
const histActive = () => ['from', 'to', 'band', 'ctx', 'meal', 'mark'].filter(k => S.hist[k]).length;
function filteredRecs(src) {
  const f = S.hist, q = histNorm(f.q);
  return (src || S.records).filter(r => {
    if (f.from && r.date < f.from) return false; if (f.to && r.date > f.to) return false;
    if (f.band === 'baixa' && !(r.glucose < LIM.low)) return false;
    if (f.band === 'inter' && !(r.glucose >= LIM.low && r.glucose <= highOf(r))) return false;
    if (f.band === 'alta' && !(r.glucose > highOf(r))) return false;
    if (f.mark && !(r.marks || []).includes(f.mark)) return false;
    if (f.ctx && r.context !== f.ctx) return false; if (f.meal && r.meal !== f.meal) return false;
    if (q) { const hay = histNorm([r.glucose, fmtDate(r.date), r.date, r.time, r.notes, r.tags, r.mealDesc, r.actDesc, r.medication, ...recChipTexts(r), ...markTxt(r)].join(' ')); if (!hay.includes(q)) return false; }
    return true;
  }).reverse();
}
/* itens do histórico: medições + registros do card de insulinas, do mais novo para o mais antigo */
function histInsItems(src) {
  const f = S.hist; if (f.band || f.ctx || f.meal || f.mark) return [];
  const q = histNorm(f.q);
  return (src || S.inslog || []).filter(x => {
    if (f.from && x.date < f.from) return false; if (f.to && x.date > f.to) return false;
    if (q) { const v = icView(x), hay = histNorm(['insulina', insLabel(x), v.type, v.name, v.brand, v.pres, v.ctxTxt, x.name, x.insulin, fmtDate(x.date), x.date, insHM(x), x.units != null ? x.units + ' ui unidades' : ''].join(' ')); if (!hay.includes(q)) return false; }
    return true;
  });
}
function insLabel(x) { return x.kind === 'basal' ? 'Insulina basal aplicada' : x.kind === 'extra' ? 'Outra insulina aplicada · ' + (x.name || '') : 'Insulina de ação rápida aplicada · ' + { fast: 'jejum', lunch: 'pré-almoço', dinner: 'pré-jantar' }[x.kind]; }
/* doses puladas: continuam visíveis, mas fora de qualquer contagem de aplicações e de unidades */
function histSkipItems(src) {
  const f = S.hist; if (f.band || f.ctx || f.meal || f.mark) return [];
  const q = histNorm(f.q);
  return (src || skLog()).filter(x => {
    if (f.from && x.day < f.from) return false; if (f.to && x.day > f.to) return false;
    if (q) { const hay = histNorm(['insulina dose pulada', x.name, INS_KIND[x.kind] || '', skCat(x), fmtDate(x.day), x.day, x.time].join(' ')); if (!hay.includes(q)) return false; }
    return true;
  });
}
/* tomadas de medicamento, mudanças de tratamento e observações: como as insulinas, ficam fora dos filtros que são só de glicemia */
function histOthers(src, hay) {
  const f = S.hist; if (f.band || f.ctx || f.meal || f.mark) return [];
  const q = histNorm(f.q);
  return (src || []).filter(x => !(f.from && x.date < f.from) && !(f.to && x.date > f.to) && (!q || histNorm([...hay(x), fmtDate(x.date), x.date].join(' ')).includes(q)));
}
const histTakeItems = src => histOthers(src, k => ['medicamento tomada', k.x.name, k.x.qty, HM(k.ts)]);
const histThItems = src => histOthers(src, h => ['tratamento alteracao', TH_CATS[h.e.cat] || '', thDesc(h.e), h.e.note]);
const histEvItems = src => histOthers(src, v => ['observacao evento', v.x.text]);
const histNoteCard = (cls, key, ts, icon, badge, text, sub, hora, act) => `<${act ? 'button' : 'div'} class="rec note ${cls}" data-key="${esc(key)}" data-ts="${ts}"${act || ''}><span class="tm ic"><svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${HC_IC[icon]}</svg></span><span class="info"><span class="badge">${esc(badge)}</span><span class="nt">${esc(text)}</span>${sub ? `<span class="ns">${esc(sub)}</span>` : ''}</span><span class="nh num">${hora}</span></${act ? 'button' : 'div'}>`;
const takeCardHTML = i => histNoteCard('take', 'k' + i.x.id, i.ts, 'medicamento', 'Medicamento tomado', i.x.name || 'Medicamento', i.x.qty, HM(i.ts));
const thCardHTML = i => histNoteCard('trat', 'h' + i.e.id, i.ts, 'tratamento', TH_CATS[i.e.cat] || 'Tratamento', thDesc(i.e), i.e.note, i.e.dateOnly ? 'sem horário' : HM(i.ts));
const evCardHTML = i => histNoteCard('obs', 'v' + i.x.id, i.ts, 'observacao', 'Observação', i.x.text, '', '', ` data-act="ev-edit" data-id="${esc(i.x.id)}"`);
const skCat = x => x.role === 'basal' || x.kind === 'basal' ? 'Basal' : x.role === 'rapida' || ['fast', 'lunch', 'dinner'].includes(x.kind) ? 'Rápida' : trRoleTxt(x.role);
/* se a dose daquele horário acabou sendo aplicada e registrada, vale a aplicação */
function skApplied(x) {
  const it = ((S.plan && S.plan.insulin) || []).find(i => i.id === x.insId), single = !it || (it.times || []).length <= 1;
  return (S.inslog || []).some(r => r.insId === x.insId && (r.refDay || r.date) === x.day && (!x.time || (r.slot || r.sched) === x.time || (!r.slot && !r.sched && single)));
}
const skTs = x => x.time ? mkTs(x.day, x.time) : x.at || mkTs(x.day, '23:59');
function skCardHTML(x) {
  const u = parseUnits(x.dose), ok = typeof u === 'number' && u > 0;
  const ico = `<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${MIC.seringa}</svg><i class="mi-l">${skCat(x)}</i>`;
  const ctx = { fast: 'Jejum', lunch: 'Pré-almoço', dinner: 'Pré-jantar' }[x.kind];
  const tags = `<span class="tag ic-nome">${esc(x.name || 'Insulina não identificada')}</span>${ctx ? `<span class="tag ic-ctx">${ctx}</span>` : ''}`;
  const extra = (!ok && x.dose ? `<span class="tag">Cadastrado: ${esc(x.dose)}</span>` : '') + (!ok && x.lastU ? `<span class="tag">Última dose: ${fn(x.lastU, 1)} Ui</span>` : '');
  return `<div class="rec ins skip" data-key="s${esc(x.id)}" data-ts="${skTs(x)}"><span class="tm num ic">${ico}</span><span class="info"><span class="badge ins-b">Dose de insulina pulada</span><span class="chips">${tags}</span>${extra ? `<span class="chips">${extra}</span>` : ''}</span><span class="gl num">${ok ? fn(u, 1) : '—'}<small>${ok ? 'Ui previstas' : 'Ui não informada'}</small><small class="ic-hora">${x.time || 'sem horário'}</small></span></div>`;
}
/* histItems() (a consulta por mês, dia e categoria) fica em histcal.js */
const itKey = i => i.t === 'r' ? 'r' + i.r.id : i.t === 'e' ? 'e' + i.e.id : i.t === 'm' ? 'm' + i.m.id : i.t === 's' ? 's' + i.k.id : i.t === 'h' ? 'h' + i.e.id : i.t === 'k' || i.t === 'v' ? i.t + i.x.id : 'i' + i.x.id;
const itRecs = its => its.flatMap(i => i.t === 'r' ? [i.r] : i.t === 'e' ? i.match : []);
function epiHTML(e, day) {
  /* day: no Histórico, o card de cada dia lista só as medições daquele dia */
  const ms = day ? e.members.filter(m => m.date === day) : e.members, dm = ts => fmtDate(isoDate(new Date(ts))).slice(0, 5);
  const cross = ms.length < e.members.length ? `<div class="epi-c">Atravessa a meia-noite: começou em ${dm(e.start)} e terminou em ${dm(e.end)}</div>` : '';
  const n = e.members.length, dur = n > 1 ? ` → ${HM(e.end)} · ${gapFmt((e.end - e.start) / 60000)}` : '';
  /* sem recuperação dentro do episódio (mais de 1 h sem medir): mostra a próxima medição de 70+ que existir */
  const nx = e.rec ? null : S.records.find(r => !r.noTime && r.ts > e.end && r.glucose >= LIM.low);
  const nxDay = nx && nx.date !== isoDate(new Date(e.end)) ? ` de ${fmtDate(nx.date).slice(0, 5)}` : '';
  const foot = e.rec ? `✓ Voltou a ${f0(e.rec.glucose)} mg/dL às ${HM(e.rec.ts)}` : nx ? `Sem medição de 70 mg/dL ou mais em até 1 h. A próxima foi ${f0(nx.glucose)} mg/dL às ${HM(nx.ts)}${nxDay}` : 'Sem medição de 70 mg/dL ou mais registrada depois';
  return `<div class="rec epi" data-key="e${e.id}" data-ts="${e.ts}"><div class="epi-h"><svg class="epi-x" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="M12 6.5v11M6.5 12h11"/></svg><div><div class="epi-t">Episódio de hipoglicemia</div><div class="epi-s num">${HM(e.start)}${dur}</div></div><div class="epi-min num">${f0(e.min)}<small>menor</small></div></div>
    ${cross}<div class="epi-ms">${ms.map(r => `<button class="epi-m" data-act="open" data-id="${r.id}"><span class="num">${r.time}</span>${badge(r.glucose, r.context)}<span class="epi-g num">${fn(r.glucose, 1)}<small>mg/dL</small></span></button>`).join('')}</div>
    <div class="epi-f ${e.rec ? 'ok' : 'no'}">${foot}</div>${typeof heEpiLink === 'function' ? heEpiLink(e) : ''}</div>`;
}
/* cabeçalho do dia: o resumo é do dia inteiro da consulta (all), mesmo que a lista ainda não o mostre todo */
function histDayHeadHTML(date, all) {
  const rs = itRecs(all), st = stats(rs), d = new Date(mkTs(date, '12:00')), ni2 = all.filter(i => i.t === 'i').length, nm2 = all.filter(i => i.t === 'm').length, ns2 = all.filter(i => i.t === 's').length;
    const dbc = rs.length ? bandCounts(rs) : null, dseg = dbc ? TBCards.seg([{ v: dbc.low + (dbc.vlow || 0), tone: 'neg', label: 'baixas' }, { v: dbc.ok, tone: 'pos', label: 'na faixa' }, { v: dbc.high + (dbc.vhigh || 0), tone: 'warn', label: 'elevadas' }], { thin: true, label: `${rs.length} ${rs.length === 1 ? 'medição' : 'medições'}: ${dbc.ok} na faixa` }) : '';
    const dhc = (cls, v, l) => `<span class="dh-c${cls ? ' ' + cls : ''}"><b class="num">${v}</b> <small>${l}</small></span>`; /* só apresentação: os números vêm dos mesmos cálculos de antes (stats, contagens do dia) */
    return `<div class="day-h gx-dh" data-d="${date}"><span class="dh-d">${HD_WD[d.getDay()]}, ${fmtDate(date)}</span><div class="dh-r">${rs.length ? dhc('avg', f0(st.mean), 'mg/dL · média') + dhc('', rs.length, rs.length === 1 ? 'medição' : 'medições') : ''}${ni2 ? dhc('', ni2, ni2 === 1 ? 'aplicação' : 'aplicações') : ''}${ns2 ? dhc('skip', ns2, ns2 === 1 ? 'pulada' : 'puladas') : ''}${nm2 ? dhc('', nm2, nm2 === 1 ? 'refeição' : 'refeições') : ''}</div>${dseg}</div>`;
}
/* Card único de insulina: a origem do registro (cartão, aviso, notificação, histórico) não muda a aparência. */
function insCardHTML(x) {
  const v = icView(x), ico = `<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">${MIC.seringa}</svg><i class="mi-l">${v.type === 'Basal aplicada' ? 'Basal' : x.kind === 'extra' ? 'Extra' : 'Rápida'}</i>`;
  const med = v.brand || v.name ? `<span class="tag ic-nome">${esc(v.brand || v.name)}</span>${v.pres ? `<span class="tag ic-marca">${esc(v.pres)}</span>` : ''}${v.ambiguous ? '<span class="tag ic-pend">Confirmar insulina</span>' : ''}` : '<span class="tag ic-marca">Insulina não identificada</span>';
  const ctx = (v.ctxTxt ? `<span class="tag ${v.ctx === 'extra' ? 'ic-extra' : 'ic-ctx'}">${v.ctxTxt}</span>` : '') + (v.pending ? '<span class="tag ic-pend">Dose não informada</span>' : '');
  return `<button class="rec ins" data-key="i${x.id}" data-ts="${x.ts}" data-act="ins-log-edit" data-id="${x.id}"><span class="tm num ic">${ico}</span><span class="info"><span class="badge ins-b">${v.type}</span><span class="chips">${med}</span>${ctx ? `<span class="chips">${ctx}</span>` : ''}</span><span class="gl num">${v.pending ? '—' : fn(x.units, 1)}<small>Ui</small><small class="ic-hora">${insHM(x)}</small></span></button>`;
}
function histItemHTML(i) {
  if (i.t === 'e') return epiHTML(i.e, i.date);
  if (i.t === 'k') return takeCardHTML(i);
  if (i.t === 'h') return thCardHTML(i);
  if (i.t === 'v') return evCardHTML(i);
  if (i.t === 'm') return mealLogHTML(i.m, 'hist');
  if (i.t === 'r') { const r = i.r; return `<button class="rec g-${bandOf(r.glucose, r.context).k}" data-key="r${r.id}" data-ts="${r.ts}" data-act="open" data-id="${r.id}"><span class="tm num${mealIcon(r) ? ' ic' : ''}">${mealIcon(r)}<b>${r.noTime ? '—:—' : r.time}</b></span><span class="info">${badge(r.glucose, r.context)}<span class="chips">${recChips(r, true)}</span></span><span class="gl num">${fn(r.glucose, 1)}<small>mg/dL</small></span></button>`; }
  if (i.t === 's') return skCardHTML(i.k);
  return insCardHTML(i.x);
}
const hcEmpty = () => { const V = hcView(), n = hcCatFilter(V.base, []).length, c = V.f.cats.length; return V.mode === 'search' ? ['Nada encontrado', 'Nenhum registro de todo o histórico combina com a busca e os filtros.'] : n && c ? ['Nada nesta categoria', 'Há ' + n + (n === 1 ? ' acontecimento' : ' acontecimentos') + ' neste período em outras categorias. Toque em “Todas” para ver tudo.'] : V.mode === 'day' ? ['Sem registros neste dia', 'Escolha outro dia ou toque em “mês todo”.'] : V.mode === 'month' ? ['Sem registros neste mês', 'Escolha outro mês na faixa acima.'] : ['Nada encontrado', 'Ajuste a busca ou os filtros.']; };
function histListHTML() {
  HC.shown = 0;
  if (!S.records.length && !(S.inslog || []).length && !(S.bl.meals || []).length && !skLog().length && !hcTakes().length && !hcEvs().length && !hcTreat().length) return emptyBlock('Nenhum registro ainda', 'Registre uma medição ou importe o arquivo de outro aplicativo.');
  const items = histItems();
  if (!items.length) { const [t, d] = hcEmpty(); return emptyBlock(t, d); }
  iconCutSet();
  const contig = hcContig(items), shown = contig ? Math.min(items.length, S.hist.limit) : items.length, nr = itRecs(items).length, ni = items.filter(i => i.t === 'i').length, nm = items.filter(i => i.t === 'm').length, ns = items.filter(i => i.t === 's').length, no = items.filter(i => i.t === 'k' || i.t === 'h' || i.t === 'v').length;
  const hint = `<p class="hint" style="margin:0 2px 4px"><span class="num">${nr}</span> ${nr === 1 ? 'medição' : 'medições'}${ni ? ` · <span class="num">${ni}</span> registro${ni === 1 ? '' : 's'} de insulina` : ''}${ns ? ` · <span class="num">${ns}</span> ${ns === 1 ? 'dose pulada' : 'doses puladas'}` : ''}${nm ? ` · <span class="num">${nm}</span> ${nm === 1 ? 'refeição' : 'refeições'}` : ''}${no ? ` · <span class="num">${no}</span> ${no === 1 ? 'outro acontecimento' : 'outros acontecimentos'}` : ''}</p>`;
  HC.shown = shown;
  return hint + histRowsHTML(items, 0, shown) + histTailHTML(items, shown);
}
function viewHistorico() {
  const f = S.hist;
  const opt = (obj, cur, all) => `<option value="">${all}</option>` + Object.entries(obj).map(([k, v]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${v}</option>`).join('');
  const active = histActive();
  return banners() + labelBanner() + `<h2 class="sec">Buscar e filtrar</h2><input class="in" id="h-q" type="search" placeholder="Buscar valor, nota, etiqueta, refeição…" value="${esc(f.q)}" aria-label="Buscar registros">
  <details class="more" style="margin-top:10px" ${active ? 'open' : ''}><summary>Filtros${active ? ` · ${active} ativo${active > 1 ? 's' : ''}` : ''}</summary><div class="form-grid">
    <div class="field"><label class="fl" for="h-from">De</label><input class="in" type="date" id="h-from" value="${f.from}"></div>
    <div class="field"><label class="fl" for="h-to">Até</label><input class="in" type="date" id="h-to" value="${f.to}"></div>
    <div class="field"><label class="fl" for="h-band">Faixa</label><select class="in" id="h-band"><option value="">Todas</option><option value="baixa" ${f.band === 'baixa' ? 'selected' : ''}>Baixas (&lt; 70)</option><option value="inter" ${f.band === 'inter' ? 'selected' : ''}>Dentro da faixa (70–180; jejum 70–130)</option><option value="alta" ${f.band === 'alta' ? 'selected' : ''}>Elevadas (&gt; 180; jejum &gt; 130)</option></select></div>
    <div class="field"><label class="fl" for="h-ctx">Contexto</label><select class="in" id="h-ctx">${opt(CONTEXTS, f.ctx, 'Todos')}</select></div>
    <div class="field"><label class="fl" for="h-meal">Refeição</label><select class="in" id="h-meal">${opt({ ...MEALS, ceia: 'Ceia' }, f.meal, 'Todas')}</select></div>
    <div class="field"><label class="fl" for="h-mark">Marcação</label><select class="in" id="h-mark">${opt(MARKS, f.mark, 'Todas')}</select></div>
    <div class="full"><button class="btn sm" data-act="clear-filters">Limpar filtros</button></div></div></details>
  <h2 class="sec">Registros</h2>${hcNavHTML()}<div id="h-list" style="margin-top:6px">${histListHTML()}</div>`;
}

/* ---------- Registro (formulário) ---------- */
const MARKS = { hipo: 'Reavaliação de hipoglicemia', fora: 'Comi fora', semtreino: 'Dia sem treino', perna: 'Dia de perna', alcool: 'Bebi álcool', estresse: 'Estresse', doente: 'Doente', sono: 'Dormi mal', atraso: 'Refeição atrasada', viagem: 'Viagem', superiores: 'Dia de membros superiores', ativ: 'Atividade física prolongada' };
const MARKS_OLD = { treino: 'Treino' }; // marcação antiga: só aparece em registros que já a tinham
const markTxt = r => (r.marks || []).map(k => MARKS[k] || MARKS_OLD[k]).filter(Boolean);
const numAttr = v => v == null ? '' : String(v).replace('.', ',');
function recordForm(rec, pref) {
  const nw = new Date(), today = isoDate(nw); /* um só instante: data e horário nunca caem em dias diferentes na virada da meia-noite */
  const r = rec || { date: today, time: pad(nw.getHours()) + ':' + pad(nw.getMinutes()), ...(pref || {}) };
  const opts = (obj, cur) => Object.entries(cur && !obj[cur] ? { ...obj, [cur]: cur === 'ceia' ? 'Ceia' : cur } : obj) /* valor fora da lista não é apagado ao editar */.map(([k, v]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${v}</option>`).join('');
  const hasMore = ['carbs', 'insMeal', 'insBasal', 'insCorr', 'actMin', 'actDesc'].some(k => r[k] != null && r[k] !== '');
  const sch = S.schemes.map(s => `<option value="${s.id}" ${r.scheme === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  return `<h2>${rec ? 'Editar medição' : 'Nova medição'}</h2><form id="rec-form" data-id="${rec ? rec.id : ''}" novalidate>
  <label class="fl" for="f-glu">Glicemia</label>
  <div class="glu-in"><input id="f-glu" inputmode="decimal" autocomplete="off" placeholder="000" value="${numAttr(r.glucose)}" ${rec ? '' : 'autofocus'}><span>mg/dL</span></div>
  <div class="form-grid" style="margin-top:12px">
    <div class="field"><label class="fl" for="f-date">Data</label><input class="in" type="date" id="f-date" value="${r.date}" max="${today}"></div>
    <div class="field"><label class="fl" for="f-time">Horário</label><input class="in" type="time" id="f-time" value="${r.noTime ? '' : r.time}"></div>
    <div class="field"><label class="fl" for="f-ctx">Contexto</label><select class="in" id="f-ctx"><option value="">—</option>${opts(CONTEXTS, r.context)}</select></div>
    <div class="field"><label class="fl" for="f-meal">Refeição</label><select class="in" id="f-meal"><option value="">—</option>${opts(MEALS, r.meal)}</select></div>
  </div>
  ${mealChips()}<details class="more" style="margin-top:12px" ${hasMore ? 'open' : ''}><summary>Carboidratos, insulina e atividade</summary><div class="form-grid">
    <div class="field full"><label class="fl" for="f-mdesc">Descrição da refeição</label><input class="in" id="f-mdesc" maxlength="120" value="${esc(r.mealDesc || '')}" placeholder="opcional"></div>
    <div class="field"><label class="fl" for="f-carbs">Carboidratos (g)</label><input class="in" id="f-carbs" inputmode="decimal" value="${numAttr(r.carbs)}"></div>
    <div class="field full"><label class="fl">Insulina (Ui) · gire para escolher</label><div class="uip-grid">
      <div><span class="uip-lb">Rápida</span>${uipHTML({ id: 'f-ins-meal', value: r.insMeal, rows: 3, label: 'Insulina rápida' })}</div>
      <div><span class="uip-lb">Basal</span>${uipHTML({ id: 'f-ins-basal', value: r.insBasal, rows: 3, label: 'Insulina basal' })}</div>
      <div><span class="uip-lb">Correção</span>${uipHTML({ id: 'f-ins-corr', value: r.insCorr, rows: 3, label: 'Insulina de correção' })}</div></div></div>
    <div class="field"><label class="fl" for="f-act-desc">Atividade física</label><input class="in" id="f-act-desc" placeholder="Ex.: caminhada" value="${esc(r.actDesc || '')}"></div>
    <div class="field"><label class="fl" for="f-act-min">Duração (min)</label><input class="in" id="f-act-min" inputmode="numeric" value="${numAttr(r.actMin)}"></div>
  </div></details>
  <div class="form-grid" style="margin-top:12px">
    <div class="field full"><label class="fl">Marcações rápidas</label><div class="mks">${Object.entries({ ...MARKS, ...((r.marks || []).includes('treino') ? MARKS_OLD : {}) }).map(([k, t]) => `<label class="mk"><input type="checkbox" name="mk" value="${k}" ${(r.marks || []).includes(k) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
    <div class="field full"><label class="fl" for="f-notes">Observações</label><textarea class="in" id="f-notes">${esc(r.notes || '')}</textarea></div>
    ${S.schemes.length ? `<div class="field full"><label class="fl" for="f-scheme">Esquema</label><select class="in" id="f-scheme"><option value="">Automático pela data</option>${sch}</select></div>` : ''}
  </div>
  <div class="rec-foot"><p class="err" id="f-err" role="alert"></p>
  <div class="row"><button class="btn pri grow" type="submit">Salvar</button><button class="btn" type="button" data-act="close">Cancelar</button></div></div>
  ${rec ? `<button class="btn danger full" type="button" style="margin-top:10px" data-act="del-ask" data-id="${rec.id}">Excluir registro</button>` : ''}</form>`;
}
async function saveRecord(form) {
  const v = id => $('#' + id, form)?.value.trim() ?? '';
  const err = m => { $('#f-err').textContent = m; return false; };
  const glucose = parseNum(v('f-glu'));
  if (glucose === null || glucose < GLU_MIN || glucose > GLU_MAX) return err(`Informe a glicemia entre ${GLU_MIN} e ${GLU_MAX} mg/dL.`);
  const date = parseDate(v('f-date')); if (!date) return err('Informe uma data válida.');
  let time = v('f-time') ? parseTime(v('f-time')) : null; if (v('f-time') && !time) return err('Horário inválido.');
  /* Glicemia baixa nova, de hoje e sem horário: usa o horário do toque para o protocolo e o cronômetro funcionarem. */
  if (!time && !form.dataset.id && glucose < LIM.low && date === isoDate(new Date())) time = nowHM();
  const id = form.dataset.id, old = id ? S.records.find(r => r.id === id) : null;
  const sameWhen = !!old && date === old.date && (time || '00:00') === (old.time || '00:00') && !time === !!old.noTime;
  if (!sameWhen && mkTs(date, time || '00:00') > Date.now() + 60000) return err('A data e o horário não podem estar no futuro.');
  const opt = (id, label, max) => { const raw = v(id); if (!raw) return undefined; const n = parseNum(raw); if (n === null || n < 0 || n > max) { err(`${label}: valor inválido (0 a ${max}).`); return false; } return n; };
  const carbs = opt('f-carbs', 'Carboidratos', 500), insMeal = opt('f-ins-meal', 'Insulina rápida', 200), insBasal = opt('f-ins-basal', 'Insulina basal', 300), insCorr = opt('f-ins-corr', 'Insulina de correção', 200), actMin = opt('f-act-min', 'Duração da atividade', 720);
  if ([carbs, insMeal, insBasal, insCorr, actMin].includes(false)) return false;
  const rec = { ...(old || {}), id: id || uid(), date, time: time || '00:00', glucose, source: old ? old.source : 'manual' };
  if (!time) rec.noTime = true; else delete rec.noTime;
  /* a roleta mostra uma casa decimal: se não foi mexida, mantém a dose original (ex.: 3,25 importada) */
  const dose = (k, val) => old && old[k] != null && val !== undefined && uipTenths(old[k]) === uipTenths(val) ? old[k] : val;
  const dMeal = dose('insMeal', insMeal);
  if (old && old.insFrom && dMeal !== old.insMeal) delete rec.insFrom;
  const setOr = (k, val) => { if (val === undefined || val === '') delete rec[k]; else rec[k] = val; };
  setOr('context', v('f-ctx')); setOr('meal', v('f-meal')); setOr('mealDesc', v('f-mdesc')); setOr('carbs', carbs); setOr('insMeal', dMeal); setOr('insBasal', dose('insBasal', insBasal)); setOr('insCorr', dose('insCorr', insCorr));
  setOr('actMin', actMin); setOr('actDesc', v('f-act-desc')); setOr('notes', v('f-notes')); { const mk = [...form.querySelectorAll('input[name=mk]:checked')].map(x => x.value); if (mk.length) rec.marks = mk; else delete rec.marks; } if ($('#f-scheme')) setOr('scheme', v('f-scheme'));
  if (old && old.cls && (rec.context !== old.context || rec.meal !== old.meal)) { delete rec.cls; delete rec.prev; }
  rec.ts = sameWhen && Number.isFinite(old.ts) ? old.ts : mkTs(rec.date, rec.time); delete rec.key; /* editar outros campos não muda o instante da medição */
  if (!old && rec.time) { const nw = new Date(); if (rec.date === isoDate(nw) && rec.time === pad(nw.getHours()) + ':' + pad(nw.getMinutes())) rec.ts = nw.getTime(); } /* medição feita agora: guarda o segundo exato, para o cronômetro de reavaliação (hipoglicemia) começar cheio */
  hypoStamp(rec);
  let note = '';
  if (hasExamples() && !old) { await removeExamples(); note = ' Dados de exemplo removidos.'; }
  await Store.put('records', rec); await loadAll(); closeSheet(); render(); toast('Medição salva.' + note);
  await hypoAfterSave(rec);
  if (!old) { try { gxGreet(rec); } catch (e) { } } /* saudação visual (saudacao.js): só medição nova, só depois de salvar */
}
function openRecord(id) {
  const r = S.records.find(x => x.id === id); if (!r) return;
  const kv = [];
  const add = (k, v) => { if (v != null && v !== '') kv.push(`<dt>${k}</dt><dd>${esc(v)}</dd>`); };
  add('Glicemia', fn(r.glucose, 1) + ' mg/dL'); add('Data e hora', fmtDate(r.date) + (r.noTime ? ' (sem horário)' : ' ' + r.time));
  add('Contexto', CONTEXTS[r.context]); add('Refeição', MEALS[r.meal]); add('Carboidratos', r.carbs != null ? fn(r.carbs) + ' g' : null);
  add('Insulina rápida', r.insMeal != null ? fn(r.insMeal) + ' Ui' : null); add('Correção', r.insCorr != null ? fn(r.insCorr) + ' Ui' : null); add('Basal', r.insBasal != null ? fn(r.insBasal) + ' Ui' : null);
  add('Caneta', r.insPen != null ? fn(r.insPen) + ' Ui' : null); add('Bomba', r.insPump != null ? fn(r.insPump) + ' Ui' : null);
  add('Basal temporária', r.tbPct != null ? fn(r.tbPct) + '%' + (r.tbMin != null ? ' por ' + fn(r.tbMin) + ' min' : '') : null);
  add('Atividade', [r.actDesc, r.actMin != null ? fn(r.actMin) + ' min' : '', r.actInt ? INTENSITY[r.actInt] : ''].filter(Boolean).join(' · '));
  add('Passos', r.steps); add('Refeição (descrição)', r.mealDesc); add('Tipo de alimento', r.foodType); add('Medicação', r.medication);
  add('Marcações', markTxt(r).join(', ')); add('Etiquetas', r.tags); add('Pressão', r.bp); add('Peso', r.weight != null ? fn(r.weight) + ' kg' : null); add('Cetonas', r.ketones);
  add('Observações', r.notes);
  const sch = S.schemes.find(s => s.id === schemeOf(r, S.schemes)); add('Esquema', sch ? sch.name : null);
  add('Origem', { manual: 'Registro manual', mysugr: 'Importado do mySugr', glooko: 'Importado do Glooko', diabetesm: 'Importado do Diabetes:M', importado: 'Importado de outro aplicativo', libre: 'Importado do FreeStyle Libre', dexcom: 'Importado do Dexcom Clarity', exemplo: 'Exemplo' }[r.source] || r.source);
  openSheet(`<h2>${badge(r.glucose, r.context)}</h2><dl class="kv">${kv.join('')}</dl><div class="row" style="margin-top:18px"><button class="btn pri grow" data-act="edit" data-id="${r.id}">Editar</button><button class="btn danger" data-act="del-ask" data-id="${r.id}">Excluir</button></div>`);
}

/* ---------- Análise ---------- */
function meanBars(rows) {
  const ok = rows.filter(r => r.n >= MIN_BUCKET);
  if (!rows.some(r => r.n)) return '<div class="empty">Sem dados.</div>';
  return rows.map(r => r.n >= MIN_BUCKET
    ? `<div class="hbar wide ${r.mean > (r.hi || LIM.high) ? 'high' : r.mean < LIM.low ? 'low' : 'ok'}"><span class="lab">${esc(r.label)}</span><span class="trk"><span class="fil" style="display:block;width:${Math.min(100, r.mean / 260 * 100).toFixed(1)}%"></span></span><span class="val num">${fm(r.mean)}<small>n=${r.n}</small></span></div>`
    : `<div class="hbar wide"><span class="lab">${esc(r.label)}</span><span class="trk"></span><span class="val dim">${r.n ? 'n=' + r.n + ' · insuficiente' : '—'}</span></div>`).join('') + chartLegend([
      { k: 'txt', c: '135,2', t: '<b>Número grande:</b> média das glicemias, em mg/dL (miligramas por decilitro).' },
      { k: 'txt', c: 'n=18', t: '<b>n:</b> quantidade de medições usadas na média (n=18 significa 18 medições).' },
      { k: 'box', c: 'var(--good-fill)', t: `<b>Barra verde:</b> média dentro da faixa de referência (até ${LIM.high} mg/dL; em jejum, até ${FAST.high}).` },
      { k: 'box', c: 'var(--red)', t: '<b>Barra vermelha:</b> média acima da faixa de referência.' },
      { k: 'box', c: 'var(--red-l)', t: `<b>Barra vermelha clara:</b> média abaixo de ${LIM.low} mg/dL.` },
      { k: 'txt', c: '↔', t: '<b>Comprimento da barra:</b> proporcional à média, numa escala de 0 a 260 mg/dL.' },
      { k: 'txt', c: '—', t: `<b>Sem barra:</b> menos de ${MIN_BUCKET} medições; a média não é mostrada porque seria pouco confiável.` }
    ]);
}
function statsBlock(label, rs) {
  const s = stats(rs);
  return { s, html: `<tr><td>${label}</td><td>${fm(s.mean)}</td><td>${s.n ? f0(s.min) + '–' + f0(s.max) : '—'}</td><td>${s.n}</td><td>${s.hypo}<small>${s.n ? (s.hypo / s.n * 100).toFixed(0) + '%' : '—'}</small></td><td>${s.hyper}<small>${s.n ? (s.hyper / s.n * 100).toFixed(0) + '%' : '—'}</small></td></tr>` };
}
/* compareCardHTML() agora está em analise.js (comparação com atalhos, avisos e visual novo). */
const fmDMY = ms => fmtDM(ms) + '/' + String(new Date(ms).getFullYear()).slice(2);
/* viewAnalise() agora está em analise.js (seções temáticas). Os cálculos de meanBars/statsBlock/mealDeltaCard/heatmapCard continuam aqui e em extras.js. */

/* ---------- HbA1c ---------- */
function hbaForm(x) {
  x = x || { date: isoDate(new Date()) };
  return `<h2>${x.id ? 'Editar resultado' : 'Novo resultado laboratorial'}</h2><form id="hba-form" data-id="${x.id || ''}" novalidate><div class="form-grid">
    <div class="field"><label class="fl" for="hb-v">HbA1c (%)</label><input class="in" id="hb-v" inputmode="decimal" placeholder="7,0" value="${numAttr(x.value)}" autofocus></div>
    <div class="field"><label class="fl" for="hb-d">Data da coleta</label><input class="in" type="date" id="hb-d" value="${x.date}"></div>
    <div class="field full"><label class="fl" for="hb-l">Laboratório</label><input class="in" id="hb-l" value="${esc(x.lab || '')}"></div>
    <div class="field full"><label class="fl" for="hb-n">Observações</label><textarea class="in" id="hb-n">${esc(x.notes || '')}</textarea></div></div>
    <p class="err" id="hb-err" role="alert"></p><div class="row"><button class="btn pri grow" type="submit">Salvar</button><button class="btn" type="button" data-act="close">Cancelar</button></div>
    ${x.id ? `<button class="btn danger full" type="button" style="margin-top:10px" data-act="del-ask-hba" data-id="${x.id}">Excluir resultado</button>` : ''}</form>`;
}
function viewHba() {
  let h = banners() + prNotice('hba1c');
  h += `<p class="hint" style="margin:0 0 12px">Resultados de <b>exames de laboratório</b>. Estimativas calculadas ficam separadas, mais abaixo.</p><button class="btn pri full" data-act="hba-new">Adicionar resultado</button>`;
  h += lastExamBox({ hba: false });
  if (S.hba.length) { const L = S.hba[S.hba.length - 1], ev = a1cEval(L.value, S.a1cT), key = 'l' + L.id + L.value + '|' + S.a1cT, an = S.a1mKey2 !== key; S.a1mKey2 = key; h += `<h2 class="sec">Último exame de laboratório</h2><div class="card hba2 hb-${ev.k}"><div class="hr-top"><div class="eyebrow">${fmtDate(L.date)}${L.lab ? ' · ' + esc(L.lab) : ''}</div></div><div class="hba2-v"><span class="num">${fn(L.value, 1)}</span><small>%</small></div><div class="hr-state" style="margin-top:6px">${a1cBadge(L.value)}</div>${a1cMeter(L.value, S.a1cT, an)}</div>`; }
  h += `<div style="height:16px"></div>` + TBCards.g({ title: 'Avaliador · meta de HbA1c (MODY)', sub: 'Meta atual: ' + fn(S.a1cT, 1) + '%', tone: 'brand' }, `<div class="row" style="align-items:flex-end"><div class="field grow"><label class="fl" for="a1c-t">Meta (%)</label><input class="in" id="a1c-t" inputmode="decimal" value="${numAttr(S.a1cT)}"></div><button class="btn pri" data-act="a1c-save">Salvar</button></div><p class="hint">O avaliador compara a HbA1c com esta meta: até ela, <b>Dentro da faixa</b>; acima, <b>Acima da faixa</b>. O padrão do app é 7,0%. No MODY a meta depende do subtipo (por exemplo, no MODY 2 a HbA1c costuma ficar levemente elevada e estável). Defina o valor junto com seu médico.</p>`);
  h += `<h2 class="sec">Resultados laboratoriais</h2>`;
  if (!S.hba.length) h += `<div class="card">${emptyBlock('Nenhum resultado', 'Adicione o valor, a data da coleta e o laboratório.')}</div>`;
  else {
    h += `<div class="card">${lineSimple(S.hba.map(x => ({ ts: mkTs(x.date, '12:00'), value: x.value, tip: `<b>${fn(x.value, 1)}%</b><br><span>${fmtDate(x.date)}${x.lab ? ' · ' + esc(x.lab) : ''}</span>` })), { label: 'Evolução da HbA1c laboratorial' })}`;
    if (S.hba.length > 1) { const a = S.hba[S.hba.length - 2], b = S.hba[S.hba.length - 1]; h += `<p class="hint">Entre os dois últimos exames (${fmtDate(a.date)} e ${fmtDate(b.date)}): <b>${fsign(b.value - a.value)} ponto percentual</b>.</p>`; }
    const hv = [...S.hba].reverse(), hTone = k => k === 'ok' ? 'pos' : k === 'vhigh' ? 'neg' : 'warn';
    h += `</div>` + (hv.length > 1 ? `<div style="height:12px"></div>` + TBCards.d([{ label: 'Último', period: fmtDate(hv[0].date), value: fn(hv[0].value, 1), unit: '%', tone: hTone(a1cEval(hv[0].value, S.a1cT).k) }, { label: 'Anterior', period: fmtDate(hv[1].date), value: fn(hv[1].value, 1), unit: '%' }], `Variação entre os dois últimos: <b>${fsign(hv[0].value - hv[1].value)} ponto percentual</b>`, { cls: 'gx-hb' }) : '') + `<div class="stack" style="margin-top:12px">` + hv.map((x, ix) => {
      const ev = a1cEval(x.value, S.a1cT), pv = hv[ix + 1], dl = pv ? fsign(x.value - pv.value) + ' pp' : 'primeiro';
      return TBCards.c({ el: 'button', cls: 'gx-hb', tone: hTone(ev.k), attrs: `data-act="hba-edit" data-id="${x.id}"`, title: fmtDate(x.date),
        chipsHtml: `${a1cBadge(x.value)}${x.lab ? `<span class="tag">${esc(x.lab)}</span>` : ''}${(x.source && SOURCE_NAMES[x.source] && x.source !== 'exame') ? '<span class="tag">Importado ' + (x.source === 'importado' ? 'de outro aplicativo' : 'do ' + esc(SOURCE_NAMES[x.source])) + '</span>' : ''}${x.source === 'exame' ? '<span class="tag">Do exame enviado</span>' : ''}${x.example ? '<span class="tag warn">Exemplo</span>' : ''}`, metaHtml: x.notes ? esc(x.notes) : '', right: { value: fn(x.value, 1) + '%', sub: dl } });
    }).join('') + `</div>`;
  }
  h += `<h2 class="sec">Estimativa (opcional)</h2><div class="card soft" style="border-style:dashed">`;
  if (!S.est) h += `<p class="hint" style="margin:0 0 12px">Calcula um valor aproximado a partir da média das suas glicemias capilares. <b>Não é um exame</b> e não é o GMI (estimativa de sensor contínuo).</p><button class="btn" data-act="est-on">Mostrar estimativa</button>`;
  else {
    const E = est90(), st = E.st, days = E.days;
    if (st.n < 30 || days < 20/* @publico: || !E.ok */) h += `<div class="eyebrow">Estimativa indisponível</div><p class="hint">Faltam dados: precisa de 30 medições em 20 dias diferentes nos últimos 90 dias. Há ${st.n} medições em ${days} dias.${''/* @publico:+pubEstFalta() */}</p>`;
    else { const ee = a1cEval(estimatedA1c(st.mean), S.a1cT); h += TBCards.a({ label: 'Estimativa aproximada', value: '≈ ' + fn(estimatedA1c(st.mean), 1), unit: '% estimada', tone: ee.k === 'ok' ? 'pos' : ee.k === 'vhigh' ? 'neg' : 'warn', badge: ee.sym + ' ' + ee.txt }) + `<div style="height:8px"></div><p class="hint" style="margin:0">Fórmula aplicada à média de ${fm(st.mean)} mg/dL em ${st.n} medições capilares (${days} dias, últimos 90 dias).</p>`; }
    h += `<ul class="plain"><li>Não é HbA1c de laboratório e não deve ser comparada a ele como equivalente.</li><li>Não é GMI, que depende de monitorização contínua de glicose.</li><li>Medições pontuais costumam se concentrar em certos horários e podem enviesar a média.</li><li>Anemias, hemoglobinas variantes e outras condições alteram a HbA1c real.</li></ul><button class="btn sm" style="margin-top:12px" data-act="est-off">Ocultar estimativa</button>`;
  }
  return h + `</div>`;
}

/* ---------- Esquemas ---------- */
function schemeForm(x) {
  x = x || { start: isoDate(new Date()) };
  const f = (id, lb, v, full, ph = '') => `<div class="field ${full ? 'full' : ''}"><label class="fl" for="${id}">${lb}</label><input class="in" id="${id}" value="${esc(v || '')}" placeholder="${ph}"></div>`;
  return `<h2>${x.id ? 'Editar esquema' : 'Novo esquema'}</h2><form id="sch-form" data-id="${x.id || ''}" novalidate><div class="form-grid">
    ${f('s-name', 'Nome do esquema', x.name, true)}${f('s-bi', 'Insulina basal', x.basalInsulin)}${f('s-bd', 'Dose basal', x.basalDose, false, 'Ex.: 16 U à noite')}
    ${f('s-ri', 'Insulina rápida', x.rapidInsulin, true)}
    <div class="field full"><label class="fl" for="s-md">Doses por refeição</label><textarea class="in" id="s-md" placeholder="Ex.: café 4 U · almoço 6 U · jantar 5 U">${esc(x.mealDoses || '')}</textarea></div>
    ${f('s-t', 'Horários', x.times, true, 'Ex.: basal 22:00')}${f('s-em', 'Medicamentos adicionais', x.extraMeds, true)}
    <div class="field"><label class="fl" for="s-st">Início</label><input class="in" type="date" id="s-st" value="${x.start}"></div>
    <div class="field"><label class="fl" for="s-en">Encerramento</label><input class="in" type="date" id="s-en" value="${x.end || ''}"></div>
    <div class="field full"><label class="fl" for="s-no">Observações</label><textarea class="in" id="s-no">${esc(x.notes || '')}</textarea></div></div>
    <p class="hint" style="margin:0 0 8px">Só para organizar. O app não sugere nem calcula doses.</p>
    <p class="err" id="s-err" role="alert"></p><div class="row"><button class="btn pri grow" type="submit">Salvar</button><button class="btn" type="button" data-act="close">Cancelar</button></div>
    ${x.id ? `<button class="btn danger full" type="button" style="margin-top:10px" data-act="del-ask-sch" data-id="${x.id}">Excluir esquema</button>` : ''}</form>`;
}
function schemeStats(sc) {
  const recs = S.records.filter(r => schemeOf(r, S.schemes) === sc.id), st = stats(recs);
  const today = isoDate(new Date()), end = sc.end || today, days = sc.start > today ? 0 : Math.max(1, Math.round((mkTs(end, '00:00') - mkTs(sc.start, '00:00')) / DAY) + 1);
  return { ...st, days, perDay: days ? st.n / days : 0, recs };
}
function viewEsquemas() {
  let h = banners() + planCards() + `<button class="btn full" data-act="go" data-r="linhatempo" style="margin-top:12px">Ver linha do tempo terapêutica</button><h2 class="sec">Esquemas anteriores e comparação</h2>${trVigenteCard()}<p class="hint" style="margin:0 0 12px">Cadastre cada esquema com suas datas. As medições entram no esquema pelo período de uso (ou pela escolha no registro). O app só compara resultados: não recomenda mudanças.</p><button class="btn pri full" data-act="sch-new">Novo esquema</button>`;
  if (!S.schemes.length) return h + `<div class="card" style="margin-top:12px">${emptyBlock('Nenhum esquema', 'Cadastre o esquema atual e os anteriores para poder compará-los.')}</div>`;
  h += `<h2 class="sec">Esquemas cadastrados</h2><div class="gx-sch-list">` + [...S.schemes].reverse().map(x => {
    const today = isoDate(new Date()), future = !!x.start && x.start > today, act = !future && (!x.end || x.end >= today), ss = schemeStats(x);
    return TBCards.c({ el: 'button', cls: 'gx-sch', tone: act ? 'pos' : 'neu', attrs: `data-act="sch-edit" data-id="${x.id}"`, eyebrow: `${fmtDate(x.start)} → ${future ? 'início programado' : x.end ? fmtDate(x.end) : 'em uso'}`, title: x.name,
      metaHtml: ss.n ? `${ss.n} medições · média ${fm(ss.mean)} mg/dL` : 'Sem medições neste período',
      chipsHtml: `${x.basalInsulin ? `<span class="tag">Basal: ${esc(x.basalInsulin)}${x.basalDose ? ' ' + esc(x.basalDose) : ''}</span>` : ''}${x.rapidInsulin ? `<span class="tag">Rápida: ${esc(x.rapidInsulin)}</span>` : ''}${x.example ? '<span class="tag warn">Exemplo</span>' : ''}`,
      right: { html: future ? '<span class="badge">Programado</span>' : act ? '<span class="badge high">Em uso</span>' : '<span class="badge">Encerrado</span>' } });
  }).join('') + `</div>`;
  const rows = S.schemes.map(sc => ({ sc, ...schemeStats(sc) }));
  h += `<h2 class="sec">Comparação de resultados</h2>`;
  { const withN = rows.filter(r => r.n > 0); if (withN.length >= 2) { const cur = withN[withN.length - 1], prv = withN[withN.length - 2]; h += TBCards.d([{ label: cur.sc.name, period: `${cur.n} medições`, value: fm(cur.mean), unit: 'mg/dL' }, { label: prv.sc.name, period: `${prv.n} medições`, value: fm(prv.mean), unit: 'mg/dL' }], `Média: <b>${fsign(cur.mean - prv.mean)} mg/dL</b> · &lt;${LIM.low}: ${cur.hypo} × ${prv.hypo} · acima: ${cur.hyper} × ${prv.hyper}. Só descreve; não indica qual esquema é melhor.`) + `<div style="height:10px"></div>`; } }
  { const cm = trCompare(rows), mx = Math.max(1, ...cm.map(c => c.mean || 0));
    h += `<div class="card"><div class="stack" style="gap:12px">` + rows.map((r, i) => { const c = cm[i];
      return `<div class="tc-cmp"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(r.sc.name)}</b><span class="dim num">${fmtDM(mkTs(r.sc.start, '00:00'))}${r.sc.end ? '–' + fmtDM(mkTs(r.sc.end, '00:00')) : ' → hoje'}</span></div>
      ${c.n ? `<div class="tc-bar2" role="img" aria-label="Média ${fm(c.mean)} mg/dL"><span style="width:${(c.mean / mx * 100).toFixed(0)}%"></span></div>` : ''}
      <div class="tc-cg"><div><b class="num">${c.days}</b><small>dias</small></div><div><b class="num">${c.n}</b><small>medições</small></div><div><b class="num">${c.n ? fn(c.perDay, 1) : '—'}</b><small>por dia</small></div><div><b class="num">${c.n ? fm(c.mean) : '—'}</b><small>média mg/dL</small></div>
      <div><b class="num">${c.hypo}</b><small>&lt;${LIM.low}${c.n ? ' · ' + c.hypoPct.toFixed(0) + '%' : ''}</small></div><div><b class="num">${c.hyper}</b><small>acima${c.n ? ' · ' + c.hyperPct.toFixed(0) + '%' : ''}</small></div></div>
      ${c.n ? `<div class="hint" style="margin:6px 0 0">≈ ${fn(c.hypoPer30, 1)} hipoglicemias e ≈ ${fn(c.hyperPer30, 1)} leituras acima da faixa a cada 30 dias.</div>` : '<div class="hint" style="margin:6px 0 0">Sem medições neste período: não há dados para comparar.</div>'}
      ${c.n && (c.few || c.short) ? `<div class="hint tc-warn" style="margin:4px 0 0">${c.few ? 'Poucas medições (menos de 20)' : ''}${c.few && c.short ? ' e ' : ''}${c.short ? 'período curto (menos de 14 dias)' : ''}: leia com cautela.</div>` : ''}</div>`; }).join('') +
    `</div><p class="hint">Comparação descritiva. As diferenças podem vir de alimentação, rotina, quantidade de medições e duração do período, não só do esquema; o app não afirma que um esquema causou melhora ou piora. Leve estes dados à sua equipe de saúde.</p></div>`; }
  h += `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Esquema</th><th>Dias</th><th>n</th><th>Média</th><th>&lt;${LIM.low}</th><th>Acima</th></tr></thead><tbody>` +
    rows.map(r => `<tr><td>${esc(r.sc.name)}<small>${fmtDM(mkTs(r.sc.start, '00:00'))}${r.sc.end ? '–' + fmtDM(mkTs(r.sc.end, '00:00')) : ' → hoje'}</small></td><td>${r.days}</td><td>${r.n}${r.n < 20 ? '<small>poucas</small>' : `<small>${fn(r.perDay, 1)}/dia</small>`}</td><td>${fm(r.mean)}</td><td>${r.hypo}<small>${r.n ? (r.hypo / r.n * 100).toFixed(0) + '%' : '—'}</small></td><td>${r.hyper}<small>${r.n ? (r.hyper / r.n * 100).toFixed(0) + '%' : '—'}</small></td></tr>`).join('') +
    `</tbody></table></div><p class="hint">Comparação descritiva. As diferenças podem vir de alimentação, rotina e quantidade de medições, não só do esquema. Esquemas com menos de 20 medições aparecem como "poucas". Leve estes dados à sua equipe de saúde.</p></div>`;
  return h;
}

/* ---------- Importar de outros aplicativos (mySugr, Glooko, Libre, Dexcom, Diabetes:M, CSV, XLSX, JSON, ZIP) ---------- */
const COL_LABEL = { date: 'data', time: 'hora', tags: 'etiquetas', glucose: 'glicemia', insPen: 'insulina (caneta)', insBasal: 'insulina basal', insPump: 'insulina (bomba)', insMeal: 'insulina rápida', insCorr: 'insulina de correção', insUnk: 'insulina (tipo não informado)', tbPct: 'basal temporária (%)', tbMin: 'basal temporária (min)', carbs: 'carboidratos', ctxLabel: 'contexto', mealLabel: 'refeição', mealDesc: 'descrição da refeição', actMin: 'atividade (min)', actInt: 'intensidade', actDesc: 'atividade', steps: 'passos', notes: 'notas', bp: 'pressão', weight: 'peso', a1c: 'HbA1c', ketones: 'cetonas', foodType: 'tipo de alimento', medication: 'medicação' };
function viewImportar() {
  let h = banners();
  const imp = S.imp;
  if (imp && imp.loading) return h + `<div class="card"><div class="eyebrow">Lendo o arquivo</div><p style="margin:10px 0 0">${esc(imp.name)}. Nada é gravado nesta etapa.</p>${typeof gxvSk === 'function' ? gxvSk('lines', { n: 3, ttl: 90000 }) : ''}</div>`;
  if (imp && imp.done) {
    const r = imp.result;
    return h + `<div class="card red"><div class="eyebrow">Importação concluída</div><div class="grid3" style="margin:14px 0 4px"><div class="tile"><div class="lb">Importados</div><div class="v num">${r.added}</div></div><div class="tile"><div class="lb">Duplicados</div><div class="v num">${r.dup}</div></div><div class="tile"><div class="lb">Ignorados</div><div class="v num">${r.ignored}</div></div></div>
      ${r.hba ? `<p class="hint">${r.hba} resultado(s) de HbA1c também importado(s).</p>` : ''}${r.removedExamples ? '<p class="hint">Dados de exemplo foram removidos.</p>' : ''}<p class="hint">Os registros que já estavam no aplicativo não foram alterados.</p></div>
      <div class="row" style="margin-top:12px"><button class="btn pri grow" data-act="go" data-r="painel">Ir ao início</button><button class="btn" data-act="imp-reset">Importar outro</button></div>
      <p class="hint">Importar o mesmo arquivo de novo não duplica os registros.</p>`;
  }
  if (imp && imp.parsed) {
    const p = imp.parsed;
    const skipped = (p.skipped || []).filter(x => x.name || x.error);
    const skipBlock = skipped.length ? `<details class="more" style="margin-top:12px"><summary>Partes do arquivo que não puderam ser importadas (${skipped.length})</summary><ul class="plain" style="margin-bottom:12px">${skipped.slice(0, 30).map(x => `<li>${x.name ? '<b>' + esc(x.name) + '</b>: ' : ''}${esc(x.error)}</li>`).join('')}</ul></details>` : '';
    if (!p.ok) return h + `<div class="card"><div class="eyebrow">Não foi possível importar</div><p style="margin:10px 0 14px">${esc(p.error)}</p>${skipBlock}<button class="btn" data-act="imp-reset">Escolher outro arquivo</button></div>`;
    const reasons = Object.entries(p.reasons);
    const ign = reasons.reduce((a, [, n]) => a + n, 0);
    const colTxt = p.columns.map(c => COL_LABEL[c] || c).join(', ');
    return h + `<div class="card"><div class="eyebrow">Prévia · ${esc(imp.name)}</div>
      <p class="hint" style="margin:8px 0 0">${p.fileKind ? 'Formato do arquivo: <b>' + esc(p.fileKind) + '</b>. ' : ''}Origem reconhecida: <b>${esc(p.format || 'outro aplicativo')}</b>.</p>
      <div class="grid3" style="margin:14px 0 6px"><div class="tile"><div class="lb">Novos</div><div class="v num">${imp.newCount}</div></div><div class="tile"><div class="lb">Duplicados</div><div class="v num">${imp.dupCount}</div></div><div class="tile ${ign ? 'alert' : ''}"><div class="lb">Ignorados</div><div class="v num">${ign}</div></div></div>
      <p class="hint" style="margin-top:4px">${p.totalRows} linhas lidas${p.items.length ? `, de ${fmtDate(p.items[0].date)} a ${fmtDate(p.items[p.items.length - 1].date)}` : ''}. Serão gravadas em ordem cronológica, somente como registros novos. Nada que já está no aplicativo é alterado ou apagado.</p>
      ${p.unitNote ? `<div class="banner warn" style="margin-top:10px;display:block">${esc(p.unitNote)}</div>` : ''}
      ${p.warning ? `<p class="err">${esc(p.warning)}</p>` : ''}${imp.error ? `<p class="err">${esc(imp.error)}</p>` : ''}
      ${imp.dups && imp.dups.length ? `<details class="more" style="margin-top:12px"><summary>Ver duplicados (${imp.dupCount})</summary><p class="hint" style="margin:0 0 6px">Mesma data, hora e valor de um registro que já existe (ou repetido no arquivo). Eles não são importados de novo e os existentes não são alterados.</p><ul class="plain" style="margin-bottom:12px">${imp.dups.map(d => `<li>${fmtDate(d.date)} ${d.noTime ? '' : esc(d.time)} · ${d.glucose} mg/dL</li>`).join('')}${imp.dupCount > imp.dups.length ? `<li>…e mais ${imp.dupCount - imp.dups.length}</li>` : ''}</ul></details>` : ''}
      ${reasons.length ? `<h2 class="sec" style="margin-top:18px">Linhas ignoradas</h2><ul class="plain">${reasons.map(([k, n]) => `<li>${n} · ${esc(k)}</li>`).join('')}</ul>${p.withOtherData ? `<p class="hint">${p.withOtherData} linha(s) sem glicemia tinham dose de insulina ou carboidrato. Elas não são importadas, porque o GLUXO guarda cada registro a partir de uma medição.</p>` : ''}${p.ignored.length ? `<details class="more" style="margin-top:10px"><summary>Ver linhas (${Math.min(p.ignored.length, 200)})</summary><ul class="plain" style="margin-bottom:12px">${p.ignored.slice(0, 60).map(i => `<li>${i.where ? esc(i.where) + ', ' : ''}linha ${i.line}: ${esc(i.reason)}${i.extra ? ' (“' + esc(i.extra.slice(0, 30)) + '”)' : ''}</li>`).join('')}${p.ignored.length > 60 ? `<li>…e mais ${p.ignored.length - 60}</li>` : ''}</ul></details>` : ''}` : ''}
      ${skipBlock}
      ${p.hba.length ? `<label class="chk" style="margin-top:16px"><input type="checkbox" id="imp-hba" ${imp.includeHba ? 'checked' : ''}><span>Importar também ${p.hba.length} valor(es) de HbA1c encontrados no arquivo, como resultado sem laboratório informado.</span></label>` : ''}
      <label class="chk" style="margin-top:16px"><input type="checkbox" id="imp-rule" ${imp.timeRule ? 'checked' : ''}><span>Definir jejum, antes e depois da refeição pelo <b>horário</b> da medição (${p.items.filter(i => applyRule(i)).length} de ${p.items.length} serão definidas ou alteradas). As etiquetas originais do arquivo são mantidas.</span></label>
      <details class="more" style="margin-top:14px"><summary>Colunas reconhecidas (${p.columns.length})</summary><p class="hint" style="margin:0 0 12px">${esc(colTxt)}.${p.ignoredCols.length ? ' Localização, fuso horário, latitude e longitude são descartados por privacidade.' : ''}</p></details>
      ${p.unmappedCols && p.unmappedCols.length ? `<details class="more" style="margin-top:10px"><summary>Colunas sem campo correspondente, não importadas (${p.unmappedCols.length})</summary><p class="hint" style="margin:0 0 12px">${p.unmappedCols.map(esc).join(', ')}.</p></details>` : ''}
      <p class="hint">Etiquetas como “Almoço” ou “Antes da refeição” preenchem refeição e contexto. O texto original é mantido. Doses de caneta, bomba, refeição, correção e basal ficam separadas e nunca são somadas.</p>
      <div class="row" style="margin-top:16px"><button class="btn pri grow" data-act="imp-commit" ${imp.newCount || (imp.includeHba && p.hba.length) ? '' : 'disabled'}>Importar ${imp.newCount} registro${imp.newCount === 1 ? '' : 's'}</button><button class="btn" data-act="imp-reset">Cancelar</button></div></div>`;
  }
  return h + `<div class="card red"><div class="eyebrow">Importar de outros aplicativos</div><p style="margin:10px 0 16px;color:var(--fg)">Traga o histórico de outro aplicativo de glicemia. Escolha o arquivo exportado no aparelho. Ele é lido aqui mesmo, sem enviar nada pela internet.</p>
    <input type="file" id="imp-file" accept=".csv,.tsv,.txt,.json,.xlsx,.xls,.zip,text/csv,text/plain,application/json,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" hidden><button class="btn pri full" data-act="pick-csv">Escolher arquivo</button></div>
    <h2 class="sec">Aplicativos e formatos</h2><div class="card"><ul class="plain" style="margin:0">
    <li><b>Aplicativos:</b> mySugr, Glooko, FreeStyle Libre (LibreView), Dexcom Clarity, Diabetes:M e outros que exportem data e glicemia.</li><li><b>Formatos:</b> CSV, XLSX, JSON e ZIP com esses arquivos. O formato é reconhecido pelo conteúdo. Arquivo .xls antigo: salve como .xlsx ou .csv.</li><li>Valores em mmol/L são convertidos para mg/dL, e você é avisado.</li></ul></div>
    <h2 class="sec">Como funciona</h2><div class="card"><ul class="plain" style="margin:0">
    <li>Datas como 31/12/2026 ou 2026-12-31; números com vírgula ou ponto.</li><li>Você vê uma prévia antes de gravar qualquer coisa.</li><li>Registros com mesma data, hora e valor são duplicados e não são importados de novo.</li><li>Nada que já está no aplicativo é alterado ou apagado.</li><li>Linhas sem glicemia válida ou sem data são ignoradas, e a prévia mostra quais.</li><li>Localização e coordenadas não são guardadas.</li></ul></div>`;
}
async function handleImportFile(file) {
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) { toast('Arquivo grande demais (máx. 25 MB).'); return; }
  let buf; try { buf = await file.arrayBuffer(); } catch (e) { toast('Não consegui ler o arquivo.'); return; }
  S.imp = { name: file.name, loading: true }; render();
  let p; try { p = await parseImportFile(file.name, buf); } catch (e) { p = { ok: false, error: 'Não consegui ler este arquivo.', reasons: {}, items: [], hba: [], ignored: [], columns: [], ignoredCols: [] }; }
  const have = new Set(S.records.filter(r => !isEx(r)).map(dedupKey)); let newCount = 0, dupCount = 0; const dups = [];
  if (p.ok) p.items.forEach(it => { const k = dedupKey(it); if (have.has(k)) { dupCount++; if (dups.length < 30) dups.push({ date: it.date, time: it.time, noTime: it.noTime, glucose: it.glucose }); } else { have.add(k); newCount++; } });
  S.imp = { name: file.name, parsed: p, newCount, dupCount, dups, includeHba: true, timeRule: false }; render();
}
/* Gravação à prova de falha: só ACRESCENTA registros novos (nunca regrava, apaga nem altera os existentes). Cada gravação é uma transação única; se a segunda falhar, a primeira é desfeita. */
async function commitImport() {
  const imp = S.imp, p = imp.parsed; const real = S.records.filter(r => !isEx(r));
  const have = new Set(real.map(dedupKey)); const add = []; let dup = 0;
  for (const it of p.items) { const k = dedupKey(it); if (have.has(k)) { dup++; continue; } have.add(k); let rec = { ...it, id: uid() }; delete rec.key; if (imp.timeRule) rec = applyRule(rec) || rec; add.push(rec); }
  try {
    await Store.putMany('records', add);
    let hbaAdded = 0;
    if (imp.includeHba) {
      const seen = new Set(S.hba.filter(x => !isEx(x)).map(x => x.date + '|' + x.value)); const nh = [];
      p.hba.forEach(x => { const k = x.date + '|' + x.value; if (!seen.has(k)) { seen.add(k); nh.push({ id: uid(), date: x.date, value: x.value, lab: '', notes: 'Importado de ' + (p.format || 'outro aplicativo') + ' (laboratório não informado).', source: p.source || 'importado' }); } });
      try { await Store.putMany('hba1c', nh); } catch (e) { try { await Store.delMany('records', add.map(x => x.id)); } catch (e2) { } throw e; }
      hbaAdded = nh.length;
    }
    let hadEx = false; try { hadEx = hasExamples(); if (hadEx) await removeExamples(); } catch (e) { hadEx = false; }
    await loadAll();
    S.imp = { done: true, result: { added: add.length, dup, ignored: Object.values(p.reasons).reduce((a, b) => a + b, 0), hba: hbaAdded, removedExamples: hadEx } };
    render();
  } catch (e) {
    try { await loadAll(); } catch (e2) { }
    S.imp = { ...imp, error: 'A importação não foi concluída e nenhum registro foi alterado. Tente de novo.' }; render(); toast('Falha ao importar. Nada foi alterado.');
  }
}

/* ---------- Aviso: últimas medições sem antes/depois ---------- */
function labelBanner() {
  if (!alCfg().bLabel) return '';
  const recs = S.records.filter(r => !isEx(r)), scope = recs.slice(-Math.max(1, S.ruleN || 180));
  const pend = scope.filter(r => !r.context && targetFor(r, 'horario')).length;
  if (!pend) return '';
  return `<div class="banner" style="display:block"><b>${pend} das ${scope.length} últimas medições</b> estão sem jejum, antes ou depois da refeição.<div class="row" style="margin-top:10px"><button class="btn sm pri" data-act="label-now">Etiquetar pelo horário</button><button class="btn sm" data-act="go" data-r="classificar">Escolher critério</button></div></div>`;
}

/* ---------- Classificação (horário ou etiquetas) ---------- */
const RULE_MODES = { horario: 'Pelo horário', etiquetas: 'Pelas etiquetas do aplicativo de origem' };
const tgtKey = t => t.context + '/' + (t.meal || '');
const tgtLabel = t => CONTEXTS[t.context] + (t.meal ? ' · ' + MEALS[t.meal] : '');
const TGT_ORDER = ['jejum/', 'antes/cafe', 'depois/cafe', 'antes/almoco', 'depois/almoco', 'antes/jantar', 'depois/jantar', 'antes/lanche', 'depois/lanche', 'deitar/', 'antes/', 'depois/'];
function ruleSummary() {
  const mode = S.ruleMode || 'horario';
  const recs = S.records.filter(r => !isEx(r)), scope = recs.slice(-Math.max(1, S.ruleN || 180)), groups = new Map(), changed = new Map();
  let none = 0; const conflicts = [];
  scope.forEach(r => {
    const t = targetFor(r, mode);
    if (!t) { none++; return; }
    const k = tgtKey(t); if (!groups.has(k)) groups.set(k, { t, n: 0, ch: 0 });
    const g = groups.get(k); g.n++;
    const nr = applyRule(r, mode); if (nr) { g.ch++; changed.set(r.id, nr); }
    const th = targetFor(r, 'horario'), te = targetFor(r, 'etiquetas');
    if (th && te && tgtKey(th) !== tgtKey(te) && inferFromTags(r.tags || '').context) conflicts.push({ r, th, te });
  });
  const rows = [...groups.entries()].sort((x, y) => (TGT_ORDER.indexOf(x[0]) + 99) % 99 - (TGT_ORDER.indexOf(y[0]) + 99) % 99).map(x => x[1]);
  const after = recs.map(r => changed.get(r.id) || r);
  return { mode, recs, scope, rows, none, changed, conflicts, before: stats(recs), after: stats(after), undoable: S.records.filter(r => r.prev).length };
}
function viewClassificar() {
  const R = ruleSummary();
  if (!R.recs.length) return banners() + `<div class="card">${emptyBlock('Sem medições', 'Importe o arquivo de outro aplicativo ou registre medições para classificar.', '<br><br><button class="btn pri" data-act="go" data-r="importar">Importar de outros aplicativos</button>')}</div>`;
  let h = banners() + `<p class="hint" style="margin:0 0 12px">Define o contexto (jejum, antes ou depois da refeição) e a refeição de cada medição. As etiquetas originais do arquivo importado são mantidas e dá para desfazer.</p>`;
  h += `<div class="card"><div class="row sp"><div class="field" style="width:130px"><label class="fl" for="rule-n">Últimas medições</label><input class="in" id="rule-n" inputmode="numeric" value="${S.ruleN}"></div><p class="hint grow" style="margin:0">Só as <b class="num">${R.scope.length}</b> mais recentes, de <span class="num">${fmtDate(R.scope[0].date)}</span> a <span class="num">${fmtDate(R.scope[R.scope.length - 1].date)}</span>. As mais antigas não são alteradas.</p></div>
    <div style="margin-top:14px"><div class="fl">Critério</div><div class="seg" role="group" aria-label="Critério" style="display:flex">${Object.entries(RULE_MODES).map(([k, l]) => `<button style="flex:1" data-act="rule-mode" data-v="${k}" aria-pressed="${R.mode === k}">${l}</button>`).join('')}</div>
    <p class="hint">${R.mode === 'horario' ? '04h–08h jejum · 08h–10h depois do café · 10h–12h antes do almoço · 12h–16h depois do almoço · 16h–19h antes do jantar · 19h–00h depois do jantar. Entre 00h e 04h não há regra.' : 'Usa Antes da refeição, Depois da refeição, Jejum e a refeição marcados no arquivo importado (mySugr, Glooko e outros). Quando a etiqueta não traz a refeição ou o pré/pós, o horário completa.'}</p></div></div><div style="height:12px"></div>`;
  h += `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Classificação</th><th>Medições</th><th>Mudam</th></tr></thead><tbody>${R.rows.map(x => `<tr><td style="text-align:left;white-space:normal">${tgtLabel(x.t)}</td><td>${x.n}</td><td>${x.ch}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">${R.none ? R.none + ' medições não entram em nenhuma classificação e ficam como estão.' : 'Todas as medições deste grupo entram em alguma classificação.'}</p></div>`;
  if (R.conflicts.length) {
    const ex = R.conflicts.slice(0, 3).map(c => `${fmtDate(c.r.date).slice(0, 5)} ${c.r.time}: etiqueta "${esc(c.r.tags)}" → ${tgtLabel(c.te)}; horário → ${tgtLabel(c.th)}`).join('<br>');
    h += `<div class="banner warn" style="margin-top:12px;display:block"><b>${R.conflicts.length} medições</b> têm etiqueta do aplicativo de origem diferente da regra de horários. Exemplos:<br><span class="dim">${ex}</span></div>`;
  }
  h += `<h2 class="sec">Efeito nas contagens</h2><div class="card"><div class="grid2"><div class="tile"><div class="lb">Acima da faixa hoje</div><div class="v num" style="font-size:28px">${R.before.hyper}</div></div><div class="tile ${R.after.hyper > R.before.hyper ? 'alert' : ''}"><div class="lb">Depois de aplicar</div><div class="v num" style="font-size:28px">${R.after.hyper}</div></div></div>
    <p class="hint">Medições de jejum usam 70 a ${FAST.high} mg/dL como faixa normal. Valores entre ${FAST.high + 1} e ${LIM.high} classificados como jejum passam a contar como acima da faixa.</p></div>`;
  h += `<div class="stack" style="margin-top:14px"><button class="btn pri full" data-act="rule-ask" ${R.changed.size ? '' : 'disabled'}>${R.changed.size ? 'Aplicar ao histórico (' + R.changed.size + ' mudam)' : 'Nada a alterar'}</button>${R.undoable ? `<button class="btn full" data-act="rule-undo">Desfazer (${R.undoable} medições)</button>` : ''}<button class="btn full" data-act="go" data-r="backup">Fazer cópia antes</button></div>`;
  return h;
}

/* ---------- Relatórios ---------- */
function viewRelatorios() {
  const r = S.rep;
  if (!r.from) { r.to = isoDate(new Date()); r.from = isoDate(new Date(addDays(Date.now(), -29))); }
  const a = mkTs(r.from, '00:00'), b = endOfDay(mkTs(r.to, '00:00')), recs = inRange(S.records, a, b), st = stats(recs);
  return banners() + prNotice('relatorios') + `<div class="card rp-hero"><div><b>Relatórios personalizados</b><p class="hint" style="margin:4px 0 8px">Escolha o modelo, o período e o que entra no documento.</p><button class="btn pri" data-act="go" data-r="relpers">Criar relatório</button></div></div><h2 class="sec">Exportação rápida</h2><div class="card"><div class="form-grid"><div class="field"><label class="fl" for="r-from">De</label><input class="in" type="date" id="r-from" value="${r.from}"></div><div class="field"><label class="fl" for="r-to">Até</label><input class="in" type="date" id="r-to" value="${r.to}"></div></div>
    <div class="row" style="margin-top:12px">${[['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias']].map(([d, l]) => `<button class="btn sm" data-act="rep-quick" data-d="${d}">${l}</button>`).join('')}</div></div>
    <h2 class="sec">O que entra</h2><div class="card"><div class="grid3"><div class="tile"><div class="lb">Medições</div><div class="v num" style="font-size:26px">${st.n}</div></div><div class="tile"><div class="lb">Média</div><div class="v num" style="font-size:22px">${fm(st.mean)}</div></div><div class="tile"><div class="lb">&lt;${LIM.low} / acima</div><div class="v num" style="font-size:22px">${st.hypo}/${st.hyper}</div></div></div>
    <ul class="plain"><li>Resumo, estatísticas, gráfico de medições e distribuição por faixa</li><li>Comparação com o período anterior de mesma duração</li><li>Episódios de hipoglicemia e hiperglicemia</li><li>Resultados laboratoriais de HbA1c (sem estimativas)</li><li>Esquemas e comparação</li><li>Histórico completo de medições</li></ul></div>
    <div class="stack" style="margin-top:14px"><button class="btn pri full" data-act="rep-pdf" ${st.n ? '' : 'disabled'}>Gerar PDF</button><button class="btn full" data-act="rep-xlsx" ${st.n ? '' : 'disabled'}>Gerar Excel</button><button class="btn full" data-act="rep-summary">Resumo para a consulta (PDF, 90 dias)</button><button class="btn full" data-act="sh-open">Enviar ao meu médico…</button></div>
    ${st.n ? '' : '<p class="hint">Não há medições neste intervalo.</p>'}<p class="hint" id="rep-status" role="status"></p>`;
}


async function blMergeAsk() {
  const x = S.rest, b = x && x.state && x.state.bolus;
  if (!b || !Array.isArray(b.foods) || typeof blMergePreview !== 'function') { await restoreBackup(false); return; }
  const p = blMergePreview(b);
  const opts = (id, label, count, detail) => `<div style="padding:10px 0;border-top:1px solid var(--line)"><label class="fl" for="blm-${id}">${label} (${count})</label>${detail ? `<p class="hint" style="margin:4px 0 8px">${detail}</p>` : ''}<select class="in" id="blm-${id}"><option value="local">Manter meus dados</option><option value="backup">Usar dados do backup</option></select></div>`;
  const foodN = p.foods.conflict.length, ratioN = p.ratios.filter(r => r.name === 'Geral').length, mealRatioN = p.ratios.length - ratioN;
  const modelN = p.models.length;
  let html = `<h2>Antes de juntar os dados do Bolus</h2><p class="hint">Os dados que já estão neste aparelho serão preservados automaticamente. Escolha usar o backup apenas nas categorias em que deseja substituir informações existentes.</p>`;
  html += `<div class="card" style="padding:10px;margin:10px 0"><b>Alimentos</b><p class="hint" style="margin:5px 0">${p.foods.added} novo(s) serão adicionados; ${p.foods.equal} já são equivalentes; ${foodN} têm informações diferentes.</p>${foodN ? opts('foods','Alimentos com diferenças',foodN,'A escolha vale para todos os alimentos conflitantes. Os novos serão adicionados sem substituir os existentes.') + p.foods.conflict.map(c => `<p class="hint" style="margin:5px 0"><b>${esc(c.name)}</b><br>Atual: ${['kcal','carb','prot','fat','fiber'].map(k => `${k}: ${c.local[k] ?? '—'}`).join(' · ')}<br>Backup: ${['kcal','carb','prot','fat','fiber'].map(k => `${k}: ${c.incoming[k] ?? '—'}`).join(' · ')}</p>`).join('') : ''}</div>`;
  html += `<div class="card" style="padding:10px;margin:10px 0"><b>Razões I:C</b><p class="hint" style="margin:5px 0">${ratioN} conflito(s) na razão geral; ${mealRatioN} nas razões por refeição.</p>${ratioN ? opts('ratio','Razão geral',ratioN,'A confirmação original da razão será preservada. Um valor sem confirmação não será promovido a confirmado.') + p.ratios.filter(r => r.name === 'Geral').map(r => `<p class="hint">Atual: ${r.local.ratio == null ? 'Não configurada' : '1:' + r.local.ratio + (r.local.src === 'legacy' ? ' (sem confirmação)' : ' (confirmada)')} · Backup: ${r.incoming.ratio == null ? 'Não configurada' : '1:' + r.incoming.ratio + (r.incoming.src === 'legacy' ? ' (sem confirmação)' : ' (confirmada)')}</p>`).join('') : ''}${mealRatioN ? opts('mealRatios','Razões por refeição',mealRatioN) + p.ratios.filter(r => r.name !== 'Geral').map(r => `<p class="hint"><b>${esc(r.name)}</b>: atual ${r.local.ratio == null ? 'Não configurada' : '1:' + r.local.ratio} · backup ${r.incoming.ratio == null ? 'Não configurada' : '1:' + r.incoming.ratio}</p>`).join('') : ''}${!p.ratios.length ? '<p class="hint">Nenhuma diferença encontrada.</p>' : ''}</div>`;
  html += `<div class="card" style="padding:10px;margin:10px 0"><b>Preferências do Bolus</b><p class="hint" style="margin:5px 0">${p.settingsDiff ? 'O backup também tem preferências diferentes para períodos ativos ou arredondamento.' : 'Nenhuma diferença encontrada.'}</p>${p.settingsDiff ? opts('settings','Preferências diferentes',1,'Inclui os períodos em que o Bolus fica ativo e a regra de arredondamento.') : ''}</div>`;
  html += `<div class="card" style="padding:10px;margin:10px 0"><b>Modelos do Bolus</b><p class="hint" style="margin:5px 0">${modelN} modelo(s)/refeição(ões) com diferenças. Modelos novos serão adicionados.</p>${modelN ? opts('models','Modelos com diferenças',modelN) + p.models.map(m => { const describe = (items, foods) => (items || []).map(it => { const f = (foods || []).find(x => x.id === it.f); return (f ? f.name : 'Alimento não identificado') + (it.q != null ? ' × ' + it.q : ''); }).join(', ') || 'Vazio'; const incomingFoods = b.foods || []; return `<p class="hint"><b>${esc(m.name)}</b>: ${m.exists ? 'já existe neste aparelho' : 'novo modelo'}<br>Atual: ${esc(describe(m.local, S.bl.foods))}<br>Backup: ${esc(describe(m.incoming, incomingFoods))}</p>`; }).join('') : '<p class="hint">Nenhuma diferença encontrada.</p>'}</div>`;
  html += `<p class="hint">A operação só começa depois da confirmação. Cancelar ou fechar esta janela não altera seus dados.</p><div class="row"><button class="btn pri grow" data-act="rest-merge-confirm">Ver resumo final</button><button class="btn" data-act="close">Cancelar</button></div>`;
  openSheet(html);
}

/* ---------- Backup ---------- */
function viewBackup() {
  const nReal = S.records.filter(r => !isEx(r)).length;
  let h = banners() + `<div class="card"><div class="eyebrow">Seus dados</div><div class="grid3" style="margin-top:12px"><div class="tile"><div class="lb">Medições</div><div class="v num" style="font-size:26px">${S.records.length}</div></div><div class="tile"><div class="lb">HbA1c</div><div class="v num" style="font-size:22px">${S.hba.length}</div></div><div class="tile"><div class="lb">Esquemas</div><div class="v num" style="font-size:22px">${S.schemes.length}</div></div></div>
    <p class="hint" id="persist-note">Armazenamento: ${Store.persistent ? 'banco de dados neste navegador' : 'indisponível (somente sessão)'}.</p>
    <p class="hint"><b>Atenção:</b> limpar os dados do site ou do navegador apaga tudo daqui. Faça cópias regulares.</p></div>
    <h2 class="sec">Exportar</h2>${(() => { const d = blExport(), nf = (S.bl.foods || []).length, nm = (S.bl.meals || []).length, nd = Object.keys(S.bl.days || {}).length; return `<p class="hint" style="margin:0 0 10px">${d ? `<b>Cálculo de bolus entra na cópia:</b> ${nf} alimento${nf === 1 ? '' : 's'}, ${nd} dia(s), ${nm} refeição(ões) registrada(s).` : '<b>Cálculo de bolus:</b> ainda sem dados neste aparelho (nada a incluir).'}</p>`; })()}<div class="stack"><button class="btn pri full" data-act="bk-json">Cópia completa (.json)</button><button class="btn full" data-act="bk-csv">Medições (.csv)</button></div>
    ${driveCard()}
    <h2 class="sec">Proteção dos dados</h2><div class="card"><p class="hint" style="margin:0 0 10px">Cópia protegida por senha, Drive com criptografia e bloqueio por PIN ou biometria ficam agora em Segurança e privacidade.</p><button class="btn full" data-act="go" data-r="seguranca">Abrir Bloqueio e proteção</button></div>
    <h2 class="sec">Restaurar</h2><div class="card"><p class="hint" style="margin:0 0 12px">Escolha um arquivo .json gerado pelo GLUXO.</p><input type="file" id="rest-file" accept=".json,application/json" hidden><button class="btn full" data-act="pick-json">Escolher cópia</button>${secPrompt()}`;
  if (S.rest) {
    const x = S.rest;
    h += `<div style="margin-top:14px"><div class="eyebrow">Arquivo lido</div><p style="margin:6px 0 4px" class="num">${bkCats(x).map(bkLine).join(' · ')}</p><p class="hint" style="margin:0 0 12px">Exportado em ${esc(x.exportedAt ? new Date(x.exportedAt).toLocaleString('pt-BR') : 'data desconhecida')}.${''/* @publico:+pubOrigemTxt(x) */}</p>
      ${(() => { const b = x.state && x.state.bolus; return `<p class="hint" style="margin:0 0 12px">${b && Array.isArray(b.foods) ? `<b>Cálculo de bolus incluído:</b> ${b.foods.length} alimento${b.foods.length === 1 ? '' : 's'}${b.meals && b.meals.length ? ' · ' + b.meals.length + ' refeição(ões) registrada(s)' : ''}${b.days && Object.keys(b.days).length ? ' · ' + Object.keys(b.days).length + ' dia(s)' : ''}${b.ratio ? ' · razão 1:' + b.ratio : ''}.` : '<b>Este arquivo não traz dados do Cálculo de bolus.</b> Ele foi gerado por uma versão antiga do app ou antes de haver dados nessa página. Em Exportar (acima) veja se os dados do bolus estão no aparelho de origem e gere uma cópia nova.'}</p>`; })()}
      <div class="stack"><button class="btn pri full" data-act="rest-merge">Juntar aos meus dados</button>
      <button class="btn danger full" data-act="rest-replace-ask">Substituir tudo por esta cópia</button></div></div>`;
  }
  h += (typeof rsCard === 'function' ? rsCard() : '') + lastBackupLine();
  h += `</div><h2 class="sec">Apagar dados</h2><div class="card" style="border-color:var(--low-bd)"><p class="hint" style="margin:0 0 12px">Remove os dados <b>deste aparelho</b> de forma definitiva. Não dá para desfazer: faça uma cópia antes.</p><div class="stack"><button class="btn danger full" data-act="wipe-ask" data-w="records">Apagar todas as medições (${S.records.filter(r => !isEx(r)).length})</button><button class="btn danger full" data-act="wipe-ask" data-w="all">Apagar tudo</button></div></div>`;
  return h;
}
function wipeSheet(w) {
  const nR = S.records.length, all = w === 'all';
  const what = all ? `${nR} medições, ${S.hba.length} resultados de HbA1c, ${S.schemes.length} esquemas e ${S.exams.length} exames, além da chave e da configuração da IA` : `${nR} medições (HbA1c, esquemas e exames ficam)`;
  openSheet(`<h2>${all ? 'Apagar tudo?' : 'Apagar todas as medições?'}</h2><p style="margin:0 0 10px">Serão apagados: <b>${what}</b>. Isso não pode ser desfeito.</p><button class="btn full" data-act="bk-json" style="margin-bottom:12px">Fazer cópia antes</button><label class="fl" for="wipe-t">Digite APAGAR para confirmar</label><input class="in" id="wipe-t" autocomplete="off" autocapitalize="characters" placeholder="APAGAR"><div class="row" style="margin-top:12px"><button class="btn danger grow" id="wipe-go" data-act="wipe-do" data-w="${w}" disabled>Apagar definitivamente</button><button class="btn" data-act="close">Cancelar</button></div>`);
}
async function wipeData(w) {
  try { if (typeof heWipe === 'function') await heWipe(); } catch (e) { }
  try { if (typeof dcWipe === 'function') dcWipe(); } catch (e) { }
  await Store.delMany('records', S.records.map(r => r.id));
  if (w === 'all') { try { if (typeof rsDiscard === 'function') await rsDiscard(); } catch (e) { } } /* a cópia de proteção da restauração também guarda dados de saúde: sai junto */
  if (w === 'all') { await Store.delMany('hba1c', S.hba.map(r => r.id)); await Store.delMany('schemes', S.schemes.map(r => r.id)); await Store.delMany('exams', S.exams.map(r => r.id)); await Store.delMany('events', S.events.map(r => r.id)); await Store.delMany('inslog', S.inslog.map(r => r.id)); S.inslog = []; S.ins = { basalTs: null, day: isoDate(new Date()), fast: null, lunch: null, dinner: null, dinnerMin: S.ins.dinnerMin }; await Store.put('meta', { id: 'insulin', ...S.ins }); }
  if (w === 'all') { try { if (window.TB_AI && TB_AI.disconnect) await TB_AI.disconnect(); } catch (e) { } } /* chave e configuração da IA saem junto: "apagar tudo" não pode deixar credencial no aparelho */
  S.imp = null; S.rest = null; S.day = null; if (S.ex) { S.ex.sel = null; S.ex.narr = {}; S.ex.queue = []; if (w === 'all') S.ex.id = null; }
  await loadAll(); closeSheet(); go(w === 'all' ? 'painel' : 'backup'); toast(w === 'all' ? 'Todos os dados foram apagados.' : 'Todas as medições foram apagadas.');
}

/* ---------- Mais / Sobre ---------- */
const MI = {
  config: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M4.900 19.100L7 17M17 7l2.100-2.100"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.400 3.600-7 8-7s8 2.600 8 7"/>',
  bolus: '<path d="M3 21l6-6M14 4l6 6M12 6l6 6-7 7-6-6zM9 9l3 3"/>',
  hba1c: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z"/><path d="M9.500 14.500a2.500 2.500 0 0 0 2.500 2.500"/>',
  hypo: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
  insulinas: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  refeicoes: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-3 5-3 8h3v10"/>',
  conquistas: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a3 3 0 0 0 4 3M16 6h4v1a3 3 0 0 1-4 3M12 13v4M8 21h8M10 17h4"/>',
  padroes: '<path d="M3 17l5-6 4 4 8-9M15 6h5v5"/>',
  exames: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
  classificar: '<path d="M20 12l-8 8-9-9V3h8zM7.500 7.500h.01"/>',
  perguntas: '<path d="M4 5h16v11H9l-5 4zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 .900-1 1.700"/>',
  importar: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  eventos: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>',
  lembretes: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/>',
  alertasp: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4M12 3v2"/>',
  esquemas: '<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3"/>',
  relatorios: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"/>',
  backup: '<path d="M7 18a4 4 0 0 1-.500-8 6 6 0 0 1 11.500 1.500A3.500 3.500 0 0 1 17.500 18zM12 11v6M9.500 13.500L12 11l2.500 2.500"/>',
  ia: '<path d="M12 3l1.8 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 16l.8 2.200L22 19l-2.200.8L19 22l-.8-2.200L16 19l2.200-.8z"/>',
  aparencia: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600L19 19M5 19l1.400-1.400M17.600 6.400L19 5"/>',
  sobre: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500h.01"/>'
};
/* Mais: tópicos agrupados em submenus. Cada grupo é uma tela (g-...) que lista os itens correspondentes. */
const mi = k => `<i class="mi-ic"><svg viewBox="0 0 24 24">${MI[k] || MI.sobre}</svg></i>`;
const menuItem = (r, t, d, act) => `<button class="menu-item" data-act="${act || 'go'}" ${act ? '' : `data-r="${r}"`}>${mi(r)}<div>${t}<span>${d}</span></div><svg class="chv" viewBox="0 0 24 24">${IC.chev}</svg></button>`;
MI.seguranca = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2"/>';
MI.privacidade = '<path d="M12 3l8 3v6c0 4.500-3.400 8-8 9-4.600-1-8-4.500-8-9V6z"/><path d="M9 12l2 2 4-4"/>';
MI.alertashist = MI.lembretes;
Object.assign(MI, { 'g-trat': MI.esquemas, 'g-saude': MI.hba1c, 'g-bolus': MI.bolus, 'g-hist': MI.classificar, 'g-relat': MI.relatorios, 'g-analises': MI.padroes, 'g-exames': MI.exames, 'g-ia': MI.ia, 'g-notif': MI.lembretes, 'g-dados': MI.backup, 'g-seg': MI.seguranca, 'g-aj': MI.aparencia, 'g-perfil': MI.perfil, 'g-sobre': MI.sobre });
/* Categorias da aba Mais (cada uma é um submenu expansível). Item: [rota, título, legenda, ação opcional] */
function menuGroups() {
  /* Ordem = importância para o dia a dia. Perfil sempre primeiro; ajustes e informações do app por último.
     Categoria com um só item vira atalho direto (sem expandir). Cada item continua com a mesma rota e a mesma tela. */
  const G = {
    'g-perfil': { t: 'Perfil e licença', d: 'Foto, dados pessoais, diabetes e licença', items: [['perfil', 'Meu perfil', pfMenuDesc()], ['licenca', 'Licença GLUXO', typeof licMenuDesc === 'function' ? licMenuDesc() : 'Gratuito, teste e licença vitalícia']] },
    'g-saude': { t: 'Saúde e diabetes', d: 'Hemoglobina glicada, exames e hipoglicemia', items: [['hba1c', 'Hemoglobina glicada', 'Resultados de laboratório e gráfico'], HAS_CLAUDE ? ['exames', 'Exames laboratoriais', 'Enviar exames, ver notas e comparar'] : null, ['hypo', 'Protocolo de hipoglicemia', 'Reavaliar a cada 15 minutos até voltar a 70 mg/dL ou mais', 'hypo-open']] },
    'g-trat': { t: 'Tratamento e insulina', d: 'Medicamentos, horários e doses de insulina', items: [['esquemas', 'Meu tratamento', 'Diabetes, insulinas, medicamentos e histórico'], ['insulinas', 'Histórico de insulinas', 'Cada insulina: períodos, doses, alterações e comparação'], ['linhatempo', 'Linha do tempo terapêutica', 'Início, doses, horários e suspensões ao longo do tempo']] },
    'g-bolus': { t: /* @clinico:inicio */'Cálculo de bolus'/* @clinico:fim *//* @publico:'Alimentos' */, d: /* @clinico:inicio */'Razão insulina/carboidratos, alimentos e refeições'/* @clinico:fim *//* @publico:'Biblioteca de alimentos e refeições salvas' */, items: [['bolus', /* @clinico:inicio */'Cálculo de bolus'/* @clinico:fim *//* @publico:'Alimentos' */, /* @clinico:inicio */'Razão insulina/carboidratos, alimentos e refeições'/* @clinico:fim *//* @publico:'Biblioteca de alimentos e refeições salvas' */]] },
    'g-hist': { t: 'Histórico e registros', d: 'Classificar medições, eventos e importação de outros aplicativos', items: [['classificar', 'Classificar medições', 'Jejum, antes e depois da refeição'], ['eventos', 'Eventos', 'Marcar doença, viagem ou rotina nos gráficos'], ['importar', 'Importar de outros aplicativos', 'mySugr, Glooko, Libre, Dexcom, Diabetes:M e outros (CSV, XLSX, JSON), com prévia']] },
    'g-relat': { t: 'Relatórios e estatísticas', d: 'Relatórios para o médico, padrões e conquistas', items: [['relpers', 'Relatórios personalizados', 'Modelos, período, gráficos, PDF e compartilhar'], ['relatorios', 'Exportação rápida', 'PDF e Excel por período'], ['padroes', 'Padrões', 'Observações automáticas dos seus registros'], ['conquistas', 'Conquistas', 'Marcos de 7, 14, 30 dias e 3 meses']] },
    'g-ia': { t: 'Inteligência artificial', d: 'Pergunte sobre seus registros e configure a IA', items: [HAS_CLAUDE ? ['perguntas', 'Perguntar ao Claude', 'Pergunte sobre seus registros'] : null, VIEWS.ia ? ['ia', 'Provedor e chave', 'Escolha o provedor, o modelo e a chave'] : null] },
    'g-dados': { t: 'Cópia de segurança', d: 'Exportar, restaurar, Google Drive e CSV', items: [['backup', 'Cópia de segurança', 'Exportar, restaurar, Google Drive e CSV']] },
    'g-seg': { t: 'Segurança e privacidade', d: 'Bloqueio por PIN, biometria, cópia protegida e privacidade', items: [['seguranca', 'Bloqueio e proteção', 'PIN, biometria, cópia protegida por senha e Drive cifrado'], ['privacidade', 'Privacidade e armazenamento', 'Onde ficam seus dados, armazenamento persistente e apagar perfil']] },
    'g-notif': { t: 'Alertas e lembretes', d: 'Lembretes, notificações, bolha, silêncio e histórico', items: [['lembretes', 'Alertas e lembretes', 'Insulina, medicamentos, medições, alertas personalizados, bolha e silêncio noturno'], ['alertashist', 'Histórico de alertas', 'Consulte avisos anteriores e como terminaram']] },
    'g-aj': { t: 'Aparência e ajustes', d: 'Tema, tamanho da tela, metas e limites', items: [['aparencia', 'Aparência', 'Tema claro, escuro ou automático e tamanho da tela'], ['metas', 'Metas e referências', 'Faixa-alvo e limite de jejum', 'mt-cfg'], ['config', 'Configurações', 'Meta de HbA1c, limite da insulina do jantar e outros ajustes']] },
    'g-sobre': { t: 'Sobre o GLUXO', d: 'Versão, cálculos e avisos', items: [['sobre', 'Sobre o GLUXO', 'Versão, cálculos e avisos']] }
  };
  for (const g of Object.values(G)) g.items = g.items.filter(Boolean);
  { const ia = G['g-ia'], q = ia.items.some(x => x[0] === 'perguntas'), p = ia.items.some(x => x[0] === 'ia'); ia.d = q && p ? 'Pergunte sobre seus registros e configure a IA' : q ? 'Pergunte à IA sobre seus registros' : p ? 'Configure o provedor, o modelo e a chave' : ia.d; }
  return G;
}
const hubOf = r => { if (r === 'perguntas' || r === 'ia') return 'g-ia'; const G = menuGroups(); for (const [k, g] of Object.entries(G)) if (g.items.some(x => x[0] === r)) return k; return null; };
const hubView = k => () => { const g = menuGroups()[k]; return banners() + `<div class="stack">${g.items.map(x => menuItem(x[0], x[1], x[2])).join('')}</div>`; };
const MAIS_KW = { bolus: /* @clinico:inicio */'razao relacao insulina carboidrato carboidratos i:c ic tutorial refeicao refeicoes alimentos calculo rapida'/* @clinico:fim *//* @publico:'refeicao refeicoes alimentos carboidratos biblioteca' */, hba1c: 'a1c hemoglobina glicosilada laboratorio', esquemas: 'tratamento remedio medicamento bomba insulina metformina alarme horario', insulinas: 'basal rapida dose horario caneta troca substituicao suspensao comparar periodo concentracao principio ativo', exames: 'laboratorio pdf resultado', perguntas: 'ia claude pergunta assistente', ia: 'chave api openai gemini provedor', relatorios: 'pdf excel medico imprimir enviar compartilhar whatsapp email medico', importar: 'mysugr glooko libre freestyle librelink librelinkup libreview dexcom clarity diabetes:m diabetesm outros aplicativos app csv xlsx excel planilha json zip arquivo migrar trazer historico mmol', backup: 'exportar restaurar nuvem drive salvar dados apagar backup copia seguranca', config: 'tamanho texto fonte escala tema meta alvo', lembretes: 'notificacao alarme aviso silencio lembrete lembretes insulina basal rapida medicamento remedio medicao bomba cateter personalizado personalizados alerta alertas bolha marcacao glicemia confirmar aplicacao adiar', perfil: 'perfil foto nome idade nascimento tipo diabetes equipe medico privacidade seguranca conta dados avatar', aparencia: 'tema escuro claro tamanho texto escala', sobre: 'versao privacidade desenvolvedor compilacao', padroes: 'horario jejum etiqueta', conquistas: 'metas dias sem hipoglicemia', classificar: 'jejum pre pos prandial etiqueta', eventos: 'doenca viagem rotina' };
Object.assign(MAIS_KW, { seguranca: 'pin senha bloqueio bloquear biometria digital rosto cifrar criptografia backup copia protegido drive', privacidade: 'dados armazenamento persistente apagar perfil lgpd rastreamento', alertashist: 'historico avisos bolha lidos dispensados', hypo: 'hipoglicemia glicose baixa 15 minutos protocolo reavaliar', sobre: (MAIS_KW.sobre || '') + ' versao ajuda atualizacao tutorial' });
const pfMenuDesc = () => S.profile && (S.profile.name || S.profile.photo) ? 'Foto, dados pessoais, diabetes e privacidade' : 'Crie seu perfil';
function maisIndex() {
  const out = [];
  for (const g of Object.values(menuGroups())) for (const x of g.items) out.push({ r: x[0], t: x[1], d: x[2], g: g.t, act: x[3], solo: g.items.length === 1 });
  return out;
}
function maisResults(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const list = maisIndex().filter(x => { const hay = norm([x.t, x.d, x.g, MAIS_KW[x.r] || ''].join(' ')); return words.every(w => hay.includes(w)); });
  return list.length ? list.map(x => menuItem(x.r, x.t, (x.g && !x.solo ? x.g + ' › ' : '') + x.d, x.act)).join('') : `<div class="card"><p class="hint" style="margin:0">Nada encontrado para “${esc(q)}”. Tente outra palavra, como “cópia”, “tema”, “insulina” ou “perfil”.</p></div>`;
}
document.addEventListener('input', e => { if (e.target.id !== 'mais-q') return; S.maisQ = e.target.value; const l = document.getElementById('mais-list'); if (l) l.innerHTML = S.maisQ.trim() ? maisResults(S.maisQ) : maisMenu(); });
document.addEventListener('click', e => { const c = e.target.closest('[data-act="mais-clear"]'); if (!c) return; S.maisQ = ''; const i = document.getElementById('mais-q'); if (i) { i.value = ''; i.focus(); } const l = document.getElementById('mais-list'); if (l) l.innerHTML = maisMenu(); });
function maisMenu() {
  const G = menuGroups(), op = S.maisOpen || '';
  return Object.entries(G).filter(([, g]) => g.items.length).map(([k, g]) => g.items.length === 1 ? (x => `<div class="mx mx-solo" data-k="${k}"><button class="mx-h" type="button" data-act="${x[3] || 'go'}" ${x[3] ? '' : `data-r="${x[0]}"`}>${mi(x[0])}<div>${x[1]}<span>${x[2]}</span></div><svg class="chv" viewBox="0 0 24 24" aria-hidden="true">${IC.chev}</svg></button></div>`)(g.items[0]) : `<div class="mx${op === k ? ' open' : ''}" data-k="${k}"><button class="mx-h" type="button" data-act="mais-cat" data-k="${k}" aria-expanded="${op === k}" aria-controls="mx-${k}">${mi(k)}<div>${g.t}<span>${g.d}</span></div><svg class="chv" viewBox="0 0 24 24" aria-hidden="true">${IC.chev}</svg></button><div class="mx-b" id="mx-${k}" role="region" aria-label="${g.t}"><div class="mx-in">${g.items.map(x => menuItem(x[0], x[1], x[2], x[3])).join('')}</div></div></div>`).join('');
}
document.addEventListener('click', e => {
  const h = e.target.closest('[data-act="mais-cat"]'); if (!h) return;
  const box = h.closest('.mx'), was = box.classList.contains('open');
  document.querySelectorAll('#mais-list .mx.open').forEach(x => { x.classList.remove('open'); x.querySelector('.mx-h').setAttribute('aria-expanded', 'false'); });
  if (!was) { box.classList.add('open'); h.setAttribute('aria-expanded', 'true'); setTimeout(() => { try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { } }, 230); }
  S.maisOpen = was ? '' : box.dataset.k;
});
function viewMais() {
  const q = S.maisQ || '';
  return banners() + `<div class="mais-s"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="in" id="mais-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Buscar em Mais…" aria-label="Buscar em Mais" value="${esc(q)}">${q ? '<button class="mais-x" data-act="mais-clear" aria-label="Limpar busca">×</button>' : ''}</div><div class="stack" id="mais-list">${q.trim() ? maisResults(q) : maisMenu()}</div>`;
}
function viewAparencia() { return banners() + themeCard() + (typeof mdExpCard === 'function' ? mdExpCard() : '') + (typeof mdCard === 'function' ? mdCard() : '') + pnlCard() + scaleCard() + swipeCard(); }

function viewSobre() {
  const kv = (k, v) => `<div class="row sp" style="gap:12px;padding:7px 0;border-bottom:1px solid var(--line);align-items:flex-start"><span class="dim" style="flex:none">${k}</span><b style="text-align:right;overflow-wrap:anywhere">${v}</b></div>`;
  const n = { med: S.records.filter(r => !isEx(r)).length, hba: S.hba.filter(x => !isEx(x)).length, ex: S.exams.length, ins: S.inslog.length };
  return `<div class="card"><div class="about-logo about-gx" role="img" aria-label="GLUXO · Controle da glicose"><span class="gx-plate"><img class="gx-logo gxh-d" src="${GX_LOGO}" alt="" width="176" height="64"><img class="gx-logo gxh-l" src="${GX_LOGO_LIGHT}" alt="" aria-hidden="true" width="176" height="64"></span></div><p style="margin:10px 0 0">Registro, importação e análise da glicemia capilar.</p></div>
  <h2 class="sec">Sobre o aplicativo</h2><div class="card">
    ${kv('Versão', APP_VERSION)}${kv('Compilação', BUILD_DATE || '—')}${kv('Plataforma', IS_NATIVE ? 'Aplicativo Android' : 'Versão web (navegador)')}${kv('Banco de dados', 'Local no aparelho · esquema ' + SCHEMA_VERSION)}${kv('Desenvolvimento', esc(APP_INFO.dev))}${kv('Com assistência de', esc(APP_INFO.assist))}${kv('Código-fonte', esc(APP_INFO.repo))}${typeof flCreditsHtml === 'function' ? flCreditsHtml(kv) : ''}
    <p class="hint" style="margin:10px 0 0">Para dúvidas e sugestões, abra uma solicitação no repositório do código-fonte. Gráficos, importação de CSV e geração de Excel são do próprio app; PDF e leitura de exames usam as bibliotecas jsPDF e pdf.js, carregadas só quando você pede.</p></div>
  <h2 class="sec">Seus dados neste aparelho</h2><div class="card">${kv('Medições de glicemia', n.med)}${kv('Resultados de HbA1c', n.hba)}${kv('Exames laboratoriais', n.ex)}${kv('Registros de insulina', n.ins)}<p class="hint" style="margin:10px 0 0">Estes registros ficam neste aparelho. Faça cópias em Mais → Cópia de segurança.</p></div>
  <h2 class="sec">Privacidade</h2><div class="card"><p class="hint" style="margin:0">Glicemias, insulina, exames e tratamento ficam neste aparelho. Com conta Google, o servidor do GLUXO recebe e-mail, nome, licença e sincroniza perfil, preferências e alimentos. Sem conta, recebe só os identificadores do teste gratuito. Drive e IA são opcionais. Não há anúncios nem rastreamento. Detalhes em Privacidade e armazenamento. Contato de privacidade: gluxoapp@gmail.com.</p></div>
  <h2 class="sec">Como os números são calculados</h2><div class="card"><ul class="plain" style="margin:0"><li>Faixas: &lt; 54 muito baixa · 54–69 baixa · 70–${LIM.high} dentro da faixa · ${LIM.high + 1}–250 elevada · &gt; 250 muito elevada (mg/dL). Em medições de <b>jejum</b> a faixa normal é 70–${FAST.high}, e acima de ${FAST.high} é elevada.</li><li>“Episódio” de hipo ou hiperglicemia é uma medição fora do limite (&lt; 70 ou acima da faixa: &gt; ${LIM.high}, ou &gt; ${FAST.high} em jejum). O app não agrupa medições em eventos.</li><li>As medições são pontuais. A distribuição por faixa é contagem de medições e não equivale ao tempo no alvo.</li><li>Período anterior: mesma duração, imediatamente antes (30 dias contra os 30 anteriores).</li><li>Médias com menos de ${MIN_BUCKET} medições não são exibidas.</li><li>Classificação por horário (opcional): 04h–08h jejum; 08h–10h depois do café; 10h–12h antes do almoço; 12h–16h depois do almoço; 16h–19h antes do jantar; 19h–00h depois do jantar. Medições entre 00h e 04h e sem horário não são alteradas.</li><li>Estimativa de HbA1c: (média + 46,7) ÷ 28,7, opcional e separada dos exames. Não é o GMI (estimativa de sensor contínuo).</li></ul></div>
  <h2 class="sec">Avisos</h2><div class="card"><p class="hint" style="margin:0">O GLUXO não substitui avaliação médica nem muda o tratamento por conta própria. O cálculo de bolus apenas faz a conta com a razão que você definiu com a sua equipe de saúde, sem considerar a glicemia atual. Use os relatórios para conversar com sua equipe de saúde.</p></div>`;
}

/* ================= Roteamento e renderização ================= */

const VIEWS = { config: () => viewConfig(), perfil: () => viewPerfil(), aparencia: viewAparencia, painel: viewPainel, historico: viewHistorico, analise: viewAnalise, mais: viewMais, hba1c: viewHba, esquemas: viewEsquemas, importar: viewImportar, classificar: viewClassificar, relatorios: viewRelatorios, backup: viewBackup, sobre: viewSobre, exames: viewExames, eventos: viewEventos, insulinas: viewInsulinas, conquistas: viewConquistas,  lembretes: viewLembretes, alertashist: () => viewAlertasHist(), padroes: viewPadroes, perguntas: viewPerguntas, exame: viewExame, comparar: viewComparar, seguranca: viewSeguranca, privacidade: viewPrivacidade };
/* ---- Aviso de segurança e responsabilidade médica (páginas com exames, bolus, estimativas, IA e tratamento) ---- */
const SF_SHORT = { exames: 'A IA pode errar. Os resultados não substituem o seu médico.', exame: 'A IA pode errar. Os resultados não substituem o seu médico.', comparar: 'A IA pode errar. Os resultados não substituem o seu médico.', perguntas: 'As respostas da IA podem ter imprecisões e não substituem o seu médico.', hba1c: 'Estimativas não são exame e não decidem tratamento.', bolus: 'Cálculos não substituem o seu médico. Não mude doses por conta própria.', esquemas: 'Doses e remédios só mudam com orientação médica.', painel: 'Ferramenta de apoio ao acompanhamento. Não substitui o seu médico.' };
function safetyNote(view, route) {
  const sh = SF_SHORT[route]; if (!sh) return;
  const el = document.createElement('details'); el.className = 'sf-note' + (route === 'painel' ? ' bottom' : '');
  el.innerHTML = `<summary><span class="sf-i" aria-hidden="true">!</span><span class="sf-t">${sh}</span><span class="sf-m">Aviso completo</span></summary><ul>
    <li>O GLUXO é uma ferramenta de <b>acompanhamento e apoio</b> ao gerenciamento do diabetes.</li>
    <li>Ele <b>não substitui</b> consultas, exames nem o acompanhamento com endocrinologista e outros profissionais de saúde.</li>
    <li>Resultados da <b>IA</b> podem conter imprecisões. Confira sempre com o laudo e com a sua equipe.</li>
    <li>Cálculos e estimativas (bolus, HbA1c estimada, médias) <b>não devem ser usados isoladamente</b> para decidir o tratamento.</li>
    <li>Mudanças nas doses de insulina e de medicamentos <b>só com orientação médica</b>.</li>
    <li>Em hipoglicemia ou hiperglicemia, siga o <b>seu plano de cuidados individualizado</b>. Emergência: SAMU 192.</li></ul>`;
  if (route === 'painel') view.appendChild(el); else { const h = view.querySelector('h1.pg'); if (h) h.after(el); else view.prepend(el); }
}
function render() {
  if (ROUTE_ALIAS[S.route]) S.route = ROUTE_ALIAS[S.route];
  const route = VIEWS[S.route] ? S.route : 'painel';
  const back = !['painel', 'historico', 'analise', 'mais'].includes(route);
  const view = $('#view');
  view.innerHTML = `<h1 class="pg">${back ? `<button class="btn sm" data-act="voltar" style="margin-right:10px;vertical-align:middle" aria-label="Voltar">←</button>` : ''}${TITLES[route]}</h1>` + VIEWS[route]();
  $('#nav').innerHTML = navHTML();
  makeAccordions(view);
  safetyNote(view, route);
  pfSync();
  try { acSync(); } catch (e) { }
  try { ambSync(); } catch (e) { }
  attachCharts(view);
  try { if (typeof inFit === 'function') inFit(); } catch (e) { }   /* encaixe dos cards do Início (0.49.0) */
  try { if (S.pm) pmDraw(); } catch (e) { }
  try { iaMount(view, route); } catch (e) { }
  try { aicMount(view, route); } catch (e) { }
  rewardSoon();
  setTimeout(drvAuto, 2500);
  setTimeout(insLink, 50); try { hcMount(route); } catch (e) { }
  try { if (typeof rmScan === 'function') requestAnimationFrame(() => rmScan()); } catch (e) { }
}
/* Redesenha a tela sem tirar a pessoa do lugar: o controle tocado volta para a mesma altura, mesmo que os cards mudem de tamanho.
   A altura mínima impede que o navegador puxe a rolagem enquanto a tela está sendo remontada. */
function renderKeep(el, sel) {
  const view = $('#view'); if (!view.contains(el)) { render(); return; }
  const top = el.getBoundingClientRect().top, had = document.activeElement === el;
  view.style.minHeight = view.offsetHeight + 'px';
  try {
    render(); const n = view.querySelector(sel); if (!n) return;
    if (had) n.focus({ preventScroll: true });
    const d = n.getBoundingClientRect().top - top; if (Math.abs(d) >= 1) window.scrollBy(0, d);
  } finally { view.style.minHeight = ''; }
}
function navHTML() {
  const cur = navGroup(S.route), b = (r, i, l) => `<button data-act="go" data-r="${r}" ${cur === r ? 'aria-current="page"' : ''}>${ic(i)}${l}</button>`;
  return `<div class="nav-in">${b('painel', 'home', 'Início')}${b('historico', 'list', 'Histórico')}<button class="fab" data-act="new" aria-label="Nova medição">${ic('plus')}</button>${b('analise', 'chart', 'Análise')}${b('mais', 'menu', 'Mais')}</div>`;
}
function backOf(r) { return r === 'gxvis' || r === 'gxorg' ? 'gxexp' : r === 'metrica' ? 'metricas' : r === 'metricas' ? 'painel' : r === 'alertashist' ? 'lembretes' : r === 'esquemas' ? 'perfil' : r === 'exame' || r === 'comparar' ? 'exames' : r === 'exameh' ? 'exames' : r === 'insulinas' && S.prevRoute === 'painel' ? 'painel' : 'mais'; }
/* Rotas antigas de configuração de alertas: viram atalhos para a página única Alertas e lembretes (nenhuma tela separada) */
const ROUTE_ALIAS = { insrem: 'lembretes', alertasp: 'lembretes' };
/* Análise e Central de métricas: ao sair da tela, os cards voltam a recolhidos (a Central e o detalhe de indicador contam como a mesma área). */
function navLeave(from, to) { const mt = x => x === 'metricas' || x === 'metrica'; if (from === 'analise' && to !== 'analise' && typeof anReset === 'function') anReset(); if (mt(from) && !mt(to) && typeof mtReset === 'function') mtReset(); }
function go(r) { r = ROUTE_ALIAS[r] || r; navLeave(S.route, r); if (r === 'mais' && S.route !== 'mais' && hubOf(S.route)) S.maisOpen = hubOf(S.route); if (r !== S.route) S.prevRoute = S.route; if (S.route === 'bolus' && r !== 'bolus' && S.blUi) { S.blUi.area = null; S.blUi.cfgPage = null; S.blUi.an = null; } S.route = r; navHash(r); render(); window.scrollTo(0, 0); }
/* troca o endereço sem criar entrada no histórico (o "voltar" é do src/voltar.js) e avisa quem escuta hashchange */
function navHash(r) { if (location.hash === '#' + r) return; try { history.replaceState(history.state, '', '#' + r); setTimeout(() => window.dispatchEvent(new Event('hashchange')), 0); } catch (e) { try { location.hash = r; } catch (x) { } } }
function routeFromHash() { const h = ROUTE_ALIAS[location.hash.replace('#', '')] || location.hash.replace('#', ''); return h === 'exame' ? (S.exams.some(x => x.id === S.ex.id) ? 'exame' : 'exames') : h === 'exameh' ? (typeof ehHasKey === 'function' && ehHasKey() ? 'exameh' : 'exames') : VIEWS[h] ? h : 'painel'; }

/* ================= Eventos ================= */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  try {
    switch (act) {
      case 'go': S.imp = (el.dataset.r === 'importar' && S.imp && S.imp.done) ? null : S.imp; go(el.dataset.r); break;
      case 'new': openSheet(recordForm(null, el.dataset.ctx ? { context: el.dataset.ctx, meal: el.dataset.meal || undefined } : undefined)); break;
      case 'close': if (recMayClose()) closeSheet(); break;
      case 'wipe-ask': wipeSheet(el.dataset.w); break;
      case 'wipe-do': if ($('#wipe-t').value.trim().toUpperCase() === 'APAGAR') { el.disabled = true; await wipeData(el.dataset.w); } break;
      case 'period': S.period = +el.dataset.p; renderKeep(el, `[data-act="period"][data-p="${S.period}"]`); break;
      case 'day-prev': S.day = isoDate(new Date(addDays(mkTs(S.day || isoDate(new Date()), '12:00'), -1))); render(); break;
      case 'day-next': { const nx = isoDate(new Date(addDays(mkTs(S.day || isoDate(new Date()), '12:00'), 1))); S.day = nx >= isoDate(new Date()) ? null : nx; render(); break; }
      case 'day-today': S.day = null; render(); break;
      case 'open': openRecord(id); break;
      case 'edit': openSheet(recordForm(S.records.find(r => r.id === id))); break;
      case 'more': hcMore(); break;
      case 'clear-filters': { const had = histActive() > 0 || !!S.hist.q || S.hist.cats.length > 0; Object.assign(S.hist, { q: '', from: '', to: '', band: '', ctx: '', meal: '', mark: '', limit: 60, cats: [], tail: [], anchor: S.hist.ym }); render(); toast(had ? 'Filtros limpos.' : 'Nenhum filtro ativo.'); break; }
      case 'rm-examples': await removeExamples(); render(); toast('Dados de exemplo removidos.'); break;
      case 'del-ask': { const lb = el.textContent; el.dataset.act = 'del-do'; el.textContent = 'Toque de novo para excluir'; el.classList.add('pri'); setTimeout(() => { if (el.isConnected && el.dataset.act === 'del-do') { el.dataset.act = 'del-ask'; el.textContent = lb; el.classList.remove('pri'); } }, 4000); break; }
      case 'del-do': await Store.del('records', id); await loadAll(); closeSheet(); render(); toast('Registro excluído.'); break;
      case 'ana-range': S.ana.range = el.dataset.v; render(); break;
      case 'ana-agg': S.ana.agg = el.dataset.v; render(); break;
      case 'hba-new': openSheet(hbaForm()); break;
      case 'hba-edit': { const x = S.hba.find(y => y.id === id); if (x && x.source === 'exame') openSheet(`<h2>Resultado vindo de um exame</h2><p style="margin:0 0 12px">HbA1c de <b>${fn(x.value, 1)}%</b> em ${fmtDate(x.date)}${x.lab ? ' · ' + esc(x.lab) : ''}. Este valor é lido do exame enviado. Para corrigir a data ou excluir, use a tela do exame.</p><div class="row"><button class="btn pri grow" data-act="ex-open" data-id="${x.examId}">Abrir o exame</button><button class="btn" data-act="close">Fechar</button></div>`); else openSheet(hbaForm(x)); break; }
      case 'del-ask-hba': case 'del-ask-sch': el.dataset.act = act.replace('ask', 'do'); el.textContent = 'Toque de novo para excluir'; el.classList.add('pri'); setTimeout(() => { if (el.isConnected && el.dataset.act === act.replace('ask', 'do')) { el.dataset.act = act; el.textContent = 'Excluir'; el.classList.remove('pri'); } }, 4000); break;
      case 'del-do-hba': await Store.del('hba1c', id); await loadAll(); closeSheet(); render(); toast('Resultado excluído.'); break;
      case 'del-do-sch': await Store.del('schemes', id); await loadAll(); closeSheet(); render(); toast('Esquema excluído.'); break;
      case 'a1c-save': { const v = parseNum($('#a1c-t').value); if (v === null || v < 4 || v > 12) { toast('Informe uma meta entre 4 e 12%.'); break; } S.a1cT = v; await Store.put('meta', { id: 'a1c-target', value: v }); render(); toast('Meta de HbA1c salva: ' + fn(v, 1) + '%.'); break; }
      case 'est-on': S.est = true; render(); break;
      case 'est-off': S.est = false; render(); break;
      case 'sch-new': openSheet(schemeForm()); break;
      case 'sch-edit': openSheet(schemeForm(S.schemes.find(x => x.id === id))); break;
      case 'pick-csv': $('#imp-file').click(); break;
      case 'rule-ask': el.dataset.act = 'rule-apply'; el.textContent = 'Toque de novo para confirmar'; setTimeout(() => { if (el.isConnected && el.dataset.act === 'rule-apply') { el.dataset.act = 'rule-ask'; el.textContent = 'Aplicar ao histórico'; render(); } }, 5000); break;
      case 'label-now': { const sv = S.ruleMode; S.ruleMode = 'horario'; const ch = [...ruleSummary().changed.values()]; S.ruleMode = sv; await Store.putMany('records', ch); await loadAll(); render(); toast(ch.length + ' medições etiquetadas. Para desfazer: Mais, Classificar medições.'); break; }
      case 'rule-mode': S.ruleMode = el.dataset.v; render(); break;
      case 'rule-apply': { const ch = [...ruleSummary().changed.values()]; await Store.putMany('records', ch); await loadAll(); render(); toast(ch.length + ' medições atualizadas.'); break; }
      case 'rule-undo': { const ch = S.records.map(undoRule).filter(Boolean); await Store.putMany('records', ch); await loadAll(); render(); toast(ch.length + ' medições voltaram ao valor anterior.'); break; }
      case 'imp-reset': S.imp = null; render(); break;
      case 'imp-commit': el.disabled = true; await commitImport(); break;
      case 'rep-quick': { const to = isoDate(new Date()); S.rep = { to, from: isoDate(new Date(addDays(Date.now(), -(+el.dataset.d - 1)))) }; render(); break; }
      case 'rep-pdf': if (typeof licAllowed === 'function' && !licAllowed('rel-pdf')) { toast('O relatório em PDF é um recurso premium. O Excel e o CSV continuam gratuitos.'); go('licenca'); break; } el.disabled = true; await makePDF(); el.disabled = false; break;
      case 'rep-xlsx': el.disabled = true; await makeXLSX(); el.disabled = false; break;
      case 'bk-json': await exportBackup(); break;
      case 'bk-csv': await exportCSV(); break;
      case 'pick-json': $('#rest-file').click(); break;
      case 'rest-merge': await blMergeAsk(); break;
      case 'rest-merge-confirm': { const choices = {}; ['foods','ratio','mealRatios','models','settings'].forEach(k => { const v = $('#blm-' + k); if (v) choices[k] = v.value; }); S._blMergeChoices = choices; const p = blMergePreview(S.rest && S.rest.state && S.rest.state.bolus || {}); const fKeep = p.foods.conflict.length - (choices.foods === 'backup' ? 0 : p.foods.conflict.length), fReplace = choices.foods === 'backup' ? p.foods.conflict.length : 0; const rKeep = p.ratios.filter(r => r.name === 'Geral').length - (choices.ratio === 'backup' ? p.ratios.filter(r => r.name === 'Geral').length : 0); const rReplace = choices.ratio === 'backup' ? p.ratios.filter(r => r.name === 'Geral').length : 0; const mrN = p.ratios.length - p.ratios.filter(r => r.name === 'Geral').length; const mrKeep = mrN - (choices.mealRatios === 'backup' ? mrN : 0); const mrReplace = choices.mealRatios === 'backup' ? mrN : 0; const mReplace = choices.models === 'backup' ? p.models.filter(m => m.exists).length : 0; const settingReplace = choices.settings === 'backup' && p.settingsDiff ? 1 : 0; const newGeneralRatio = S.rest.state.bolus.ratio != null && S.bl.ratio == null ? 1 : 0; const newMealRatios = Object.keys(S.rest.state.bolus.ratios || {}).filter(k => S.bl.ratios[k] == null).length; openSheet(`<h2>Resumo da junção</h2><ul style="padding-left:20px"><li>${p.foods.added} alimento(s) novo(s) serão adicionados</li><li>${p.foods.equal} equivalente(s) serão reaproveitado(s); ${fKeep} alimento(s) conflitante(s) serão preservados; ${fReplace} serão substituídos</li><li>Razão geral: ${newGeneralRatio} nova(s) adicionada(s), ${rKeep} mantida(s), ${rReplace} substituída(s)</li><li>Razões por refeição: ${newMealRatios} nova(s) adicionada(s), ${mrKeep} mantida(s), ${mrReplace} substituída(s)</li><li>${p.models.filter(m => !m.exists).length} modelo(s) novo(s) serão incorporados; ${mReplace} modelo(s) existente(s) serão substituídos</li><li>${settingReplace ? 'Preferências do Bolus serão substituídas' : 'Preferências locais do Bolus serão preservadas'}</li></ul><p class="hint">Os registros e dias que só existem em cada aparelho serão combinados. Confirme para gravar. Se cancelar, nada será alterado.</p><div class="row"><button class="btn pri grow" data-act="rest-merge-apply">Aplicar junção</button><button class="btn" data-act="close">Cancelar</button></div>`); break; }
      case 'rest-merge-apply': el.disabled = true; closeSheet(); try { await restoreBackup(false); } finally { S._blMergeChoices = null; } break;
      case 'rest-replace-ask': restReplaceSheet(); break;
      case 'rs-undo-ask': rsUndoSheet(); break;
      case 'rs-undo': { const t = $('#rs-t'); if (!t || t.value.trim().toUpperCase() !== 'DESFAZER') break; el.disabled = true; try { await rsUndo(); } finally { closeSheet(); } break; }
      case 'rs-drop-ask': el.dataset.act = 'rs-drop'; el.textContent = 'Toque de novo para descartar'; el.classList.add('pri'); setTimeout(() => { if (el.isConnected && el.dataset.act === 'rs-drop') { el.dataset.act = 'rs-drop-ask'; el.textContent = 'Descartar proteção'; el.classList.remove('pri'); } }, 4000); break;
      case 'rs-drop': await rsDrop(); break;
      case 'rest-replace': { const t = $('#rest-t'); if (!t || t.value.trim() !== 'SUBSTITUIR') break; el.disabled = true; try { await restoreBackup(true); } finally { closeSheet(); } break; }
    }
  } catch (err) { console.error(err); toast('Algo deu errado: ' + (err && err.message || err)); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  try {
    if (f.id === 'rec-form') { if (f.dataset.busy) return; f.dataset.busy = '1'; try { await saveRecord(f); } finally { delete f.dataset.busy; } } /* toque duplo em Salvar grava uma vez só */
    else if (f.id === 'hba-form') {
      const v = parseNum($('#hb-v').value), d = parseDate($('#hb-d').value), err = m => { $('#hb-err').textContent = m; };
      if (v === null || v < 3 || v > 20) return err('Informe a HbA1c entre 3 e 20%.'); if (!d) return err('Informe a data da coleta.');
      const old = f.dataset.id ? S.hba.find(x => x.id === f.dataset.id) : null;
      const x = { ...(old || {}), id: old ? old.id : uid(), date: d, value: v, lab: $('#hb-l').value.trim(), notes: $('#hb-n').value.trim() };
      let note = ''; if (hasExamples() && !old) { await removeExamples(); note = ' Dados de exemplo removidos.'; }
      await Store.put('hba1c', x); await loadAll(); closeSheet(); render(); toast('Resultado salvo.' + note);
    } else if (f.id === 'sch-form') {
      const name = $('#s-name').value.trim(), st = parseDate($('#s-st').value), en = $('#s-en').value ? parseDate($('#s-en').value) : '', err = m => { $('#s-err').textContent = m; };
      if (!name) return err('Dê um nome ao esquema.'); if (!st) return err('Informe a data de início.'); if ($('#s-en').value && !en) return err('Data de encerramento inválida.'); if (en && en < st) return err('O encerramento não pode ser antes do início.');
      const old = f.dataset.id ? S.schemes.find(x => x.id === f.dataset.id) : null;
      const x = { ...(old || {}), id: old ? old.id : uid(), name, basalInsulin: $('#s-bi').value.trim(), basalDose: $('#s-bd').value.trim(), rapidInsulin: $('#s-ri').value.trim(), mealDoses: $('#s-md').value.trim(), times: $('#s-t').value.trim(), extraMeds: $('#s-em').value.trim(), start: st, end: en, notes: $('#s-no').value.trim() };
      let note = ''; if (hasExamples() && !old) { await removeExamples(); note = ' Dados de exemplo removidos.'; }
      await Store.put('schemes', x); await loadAll(); closeSheet(); render(); toast('Esquema salvo.' + note);
    }
  } catch (err) { console.error(err); toast('Não foi possível salvar: ' + (err && err.message || err)); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'rest-t') { const b = $('#rest-go'); if (b) b.disabled = e.target.value.trim() !== 'SUBSTITUIR'; return; }
  if (e.target.id === 'rs-t') { const b = $('#rs-go'); if (b) b.disabled = e.target.value.trim().toUpperCase() !== 'DESFAZER'; return; }
  if (e.target.id === 'wipe-t') { const b = $('#wipe-go'); if (b) b.disabled = e.target.value.trim().toUpperCase() !== 'APAGAR'; return; }
  if (e.target.id === 'ex-q') { S.ex.q = e.target.value; const l = $('#ex-list'); if (l) l.innerHTML = exListHTML(); return; }
  if (e.target.id === 'h-q') { S.hist.q = e.target.value; S.hist.limit = 60; S.hist.tail = []; S.hist.anchor = S.hist.ym; clearTimeout(HC.tm); HC.tm = setTimeout(() => hcRefresh({ top: true }), 180); }
});
document.addEventListener('change', async e => {
  const t = e.target, id = t.id;
  const map = { 'h-from': 'from', 'h-to': 'to', 'h-band': 'band', 'h-ctx': 'ctx', 'h-meal': 'meal', 'h-mark': 'mark' };
  if (map[id]) { S.hist[map[id]] = t.value; S.hist.limit = 60; S.hist.tail = []; S.hist.anchor = S.hist.ym; hcRefresh({ top: true }); }
  else if (['a-from', 'a-to', 'b-from', 'b-to'].includes(id)) { S.ana[id[0].toUpperCase()][id.slice(2)] = t.value; $('#cmp').innerHTML = compareCardHTML(); }
  else if (id === 'r-from' || id === 'r-to') { S.rep[id.slice(2)] = t.value; if (S.rep.from && S.rep.to && S.rep.from > S.rep.to) { S.rep.to = S.rep.from; } render(); }
  else if (id === 'imp-file') { await handleImportFile(t.files[0]); t.value = ''; }
  else if (id === 'imp-hba') { S.imp.includeHba = t.checked; render(); }
  else if (id === 'imp-rule') { S.imp.timeRule = t.checked; render(); }
  else if (id === 'rule-n') { const n = parseInt(t.value, 10); S.ruleN = n > 0 ? Math.min(n, 100000) : 180; render(); }
  else if (id === 'rest-file') { await readBackupFile(t.files[0]); t.value = ''; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') hypoClose(); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('.chart')) $$('.tip').forEach(t => t.hidden = true); });
window.addEventListener('hashchange', () => { const r = routeFromHash(); if (r !== S.route) { if (typeof navPush === 'function') navPush(S.route, r); navLeave(S.route, r); S.route = r; render(); window.scrollTo(0, 0); } });

/* ================= Arquivos: salvar, backup e CSV ================= */
async function saveFile(name, data, textFallback) {
  let dl = null; try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { }
  if (!dl) {
    if (textFallback) { openSheet(`<h2>Copie o conteúdo</h2><p class="hint" style="margin:0 0 10px">Este visualizador não permite baixar arquivos. Copie o texto abaixo e salve como <b>${esc(name)}</b>.</p><textarea class="in" id="fb-text" style="min-height:200px;font-family:var(--f-mono);font-size:13.5px" readonly>${esc(textFallback)}</textarea><div class="row" style="margin-top:12px"><button class="btn pri grow" data-act="close">Fechar</button></div>`); setTimeout(() => { const t = $('#fb-text'); if (t) t.select(); }, 80); return false; }
    toast('Não é possível baixar neste visualizador.'); return false;
  }
  try { await dl.save({ filename: name, data }); if (/^gluxo-backup-.*\.json$/i.test(name) && typeof markDeviceExport === 'function') await markDeviceExport(name, 'download-confirmed'); toast('Arquivo salvo: ' + name); return true; }
  catch (e) { toast(e && e.code === 'declined' ? 'Cancelado.' : 'Não foi possível salvar o arquivo.'); return false; }
}
const stamp = () => isoDate(new Date());
function backupText() {
  const payload = { app: 'GLUXO', format: 'gluxo-backup', formatVersion: 1,/* @publico: origem: 'registro', */ appVersion: APP_VERSION, version: APP_VERSION, schema: SCHEMA_VERSION, exportedAt: new Date().toISOString(), records: S.records.filter(r => !isEx(r)), hba1c: S.hba.filter(x => !isEx(x) && x.source !== 'exame'), schemes: S.schemes.filter(x => !isEx(x)), exams: S.exams, events: S.events, inslog: S.inslog, settings: { a1cTarget: S.a1cT }, categories: [], state: { gx: gxAll(), metricsCfg: typeof mtCfgExport === 'function' ? (mtCfgExport() || {}) : undefined, swipeNav: S.swipeNav === false ? false : undefined, insulin: S.ins, rewards: { ...(S.rw || {}), got: S.rw && S.rw.got && typeof S.rw.got === 'object' && !Array.isArray(S.rw.got) ? S.rw.got : {}, cust: Array.isArray(S.rw && S.rw.cust) ? S.rw.cust : [] }, saved: S.saved || [], reportTemplates: S.rpSaved || [], profile: S.profile || {}, alerts: alCfg(), bolus: blExport() ? S.bl : (typeof blDefault === 'function' ? blDefault() : undefined), uiCfg: S.uip ? { ...S.uip } : undefined, plan: S.plan || undefined, thHist: typeof thExport === 'function' ? thExport() : undefined, insRem: S.ir ? { ...S.ir, state: {}, tz: '' } : undefined, customAlerts: S.ca || { rules: [], state: {} }, alertCenter: S.ac ? { mode: S.ac.mode, items: (S.ac.items || []).slice(0, AC_MAX).map(({ html, ...r }) => r) } : { mode: 'classic', items: [] } } };
  payload.categories = ['records','hba1c','schemes','exams','events','inslog','settings'].filter(k => payload[k] != null);
  payload.categories.push(...Object.keys(payload.state || {}).filter(k => payload.state[k] != null));
  if (!payload.records.length && !payload.hba1c.length && !payload.schemes.length && !payload.exams.length && !(S.events || []).length && !(S.inslog || []).length && !blDirty() && !plHas() && !(S.rw && ((S.rw.got && Object.keys(S.rw.got).length) || (S.rw.cust && S.rw.cust.length))) && !(S.saved || []).length && !(S.rpSaved || []).length && !(S.profile && (S.profile.name || S.profile.photo)) && !(S.uip && (S.uip.max !== 60 || S.uip.step !== 1)) && !(S.ir && S.ir.items && S.ir.items.length) && !(S.ca && S.ca.rules && S.ca.rules.length) && !(S.ac && ((S.ac.items || []).length || S.ac.mode !== 'classic')) && JSON.stringify(alCfg()) === JSON.stringify(AL_DEF) && !(S.ins && ((S.ins.lastU && Object.keys(S.ins.lastU).length) || S.ins.basalTs || S.ins.fast || S.ins.lunch || S.ins.dinner || S.ins.dinnerMin !== 140 || (S.ins.skip && Object.keys(S.ins.skip).length) || (S.ins.skipLog && S.ins.skipLog.length))) && S.a1cT === A1C_TARGET_DEFAULT && !(typeof mtCfgExport === 'function' && mtCfgExport()) && !(typeof thExport === 'function' && thExport()) && !Object.keys(gxAll()).length) return null;
  return JSON.stringify(payload, null, 1);
}
/* SHA-256 detecta corrupção acidental; não autentica a origem do arquivo. */
async function backupTextReady() {
  const txt = backupText(); if (!txt) return null;
  const payload = JSON.parse(txt);
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') throw bkFail('Este aparelho não oferece verificação de integridade para criar a cópia com segurança.');
  const canonical = JSON.stringify(payload);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  payload.integrity = { algorithm: 'SHA-256', checksum: [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('') };
  return JSON.stringify(payload, null, 1);
}
async function exportBackup() {
  /* toque duplo não pode abrir dois seletores de arquivo ao mesmo tempo */
  if (S._bkExporting) return; S._bkExporting = true;
  try { await exportBackupRun(); } finally { S._bkExporting = false; }
}
async function exportBackupRun() {
  const txt = await backupTextReady(); if (!txt) { toast('Ainda não há dados reais para exportar.'); return; }
  /* a cópia só segue se o texto for um JSON completo e não vazio; assim nunca se grava arquivo de 0 B */
  let okTxt = typeof txt === 'string' && txt.length > 100; if (okTxt) { try { const p = JSON.parse(txt); okTxt = !!p && p.app === 'GLUXO' && Array.isArray(p.records); } catch (e) { okTxt = false; } }
  if (!okTxt) { toast('Não consegui montar a cópia completa. Nada foi salvo. Feche e abra o app e tente de novo.'); return; }
  await markBackupGenerated();
  if (await saveFile(`gluxo-backup-${stamp()}.json`, txt, txt) === true) render();
  else { toast('Backup preparado, mas não exportado.'); render(); }
}
function csvCell(v) { const s = String(v == null ? '' : v); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
const csvNum = v => v == null ? '' : String(v).replace('.', ',');
async function exportCSV() {
  const head = ['Data', 'Horário', 'Glicemia (mg/dL)', 'Contexto', 'Refeição', 'Carboidratos (g)', 'Insulina rápida (U)', 'Correção (U)', 'Basal (U)', 'Caneta (U)', 'Bomba (U)', 'Atividade (min)', 'Atividade', 'Etiquetas', 'Observações', 'Esquema', 'Origem'];
  const rows = S.records.filter(r => !isEx(r)).map(r => { const sc = S.schemes.find(s => s.id === schemeOf(r, S.schemes)); return [fmtDate(r.date), r.noTime ? '' : r.time, csvNum(r.glucose), CONTEXTS[r.context] || '', MEALS[r.meal] || '', csvNum(r.carbs), csvNum(r.insMeal), csvNum(r.insCorr), csvNum(r.insBasal), csvNum(r.insPen), csvNum(r.insPump), csvNum(r.actMin), r.actDesc || '', r.tags || '', r.notes || '', sc ? sc.name : '', r.source || '']; });
  if (!rows.length) { toast('Ainda não há medições reais para exportar.'); return; }
  const txt = '﻿' + [head, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
  await saveFile(`gluxo-medicoes-${stamp()}.csv`, txt, txt);
}
/* ---------- Restauração: validação prévia (tudo aqui é puro: não lê nem altera o banco nem os dados atuais) ---------- */
const bkFail = m => { const e = new Error(m); e.bk = true; return e; };
const bkMsg = e => e && e.bk && e.message ? e.message : 'Não consegui ler este arquivo. Ele pode estar danificado ou não ser uma cópia do GLUXO.';
const bkObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const bkN = a => Array.isArray(a) ? a.length : 0;
const bkLine = c => c.n == null ? c.label + (c.extra ? ': ' + c.extra : '') : c.label + ': ' + c.n;
/* IDs são a chave primária dos object stores. Duplicatas no mesmo arquivo poderiam fazer
   put() sobrescrever silenciosamente um registro anterior durante a restauração. */
function bkDuplicateIds(groups) {
  return groups.filter(([label, rows]) => {
    const seen = new Set();
    for (const row of rows || []) {
      if (!row || row.id == null || row.id === '') continue;
      const key = typeof row.id + ':' + String(row.id);
      if (seen.has(key)) return true;
      seen.add(key);
    }
    return false;
  }).map(([label]) => label);
}
/* Categorias com conteúdo realmente restaurável, contadas só sobre o que já passou pela limpeza.
   Preferências soltas (meta de HbA1c, métricas, gamificação, navegação) não contam como conteúdo: sozinhas não justificam apagar nada. */
function bkCats(x) {
  const c = [], st = bkObj(x.state) ? x.state : {}, add = (label, n, extra) => c.push({ label, n: n == null ? null : n, extra: extra || '' });
  if (x.records.length) add('Medições de glicemia', x.records.length);
  if (x.hba.length) add('Resultados de HbA1c', x.hba.length);
  if (x.schemes.length) add('Esquemas de tratamento', x.schemes.length);
  if (x.exams.length) add('Exames', x.exams.length);
  if (x.events.length) add('Eventos', x.events.length);
  if (x.inslog.length) add('Registros de insulina', x.inslog.length);
  const b = st.bolus;
  if (bkObj(b) && Array.isArray(b.foods) && bkObj(b.tpl)) {
    const nf = b.foods.length, nm = bkN(b.meals), nd = bkObj(b.days) ? Object.keys(b.days).length : 0;
    if (nf || nm || nd || b.ratio || (bkObj(b.ratios) && Object.keys(b.ratios).length) || bkN(b.rhist)) add('Cálculo de bolus', null, [nf && nf + ' alimento(s)', nm && nm + ' refeição(ões)', nd && nd + ' dia(s)'].filter(Boolean).join(' · ') || 'configuração');
  }
  if (bkObj(st.insRem) && bkN(st.insRem.items)) add('Lembretes de insulina', st.insRem.items.length);
  if (bkObj(st.customAlerts) && bkN(st.customAlerts.rules)) add('Alertas personalizados', st.customAlerts.rules.length);
  if (bkObj(st.alertCenter) && bkN(st.alertCenter.items)) add('Central de alertas', st.alertCenter.items.length);
  if (bkObj(st.alerts) && JSON.stringify(st.alerts) !== JSON.stringify(AL_DEF)) add('Regras de alertas', null, 'incluídas');
  const p = st.plan;
  if (bkObj(p) && ([p.types, p.insulin, p.meds, p.checks, p.others, p.archive].some(a => bkN(a)) || (bkObj(p.pump) && (p.pump.model || p.pump.notes || p.pump.lastChange)))) add('Plano de tratamento', null, 'incluído');
  const sv = Array.isArray(st.saved) ? st.saved.filter(m => m && m.id && m.name) : []; if (sv.length) add('Refeições salvas', sv.length);
  const rt = Array.isArray(st.reportTemplates) ? st.reportTemplates.filter(m => m && typeof m === 'object') : []; if (rt.length) add('Modelos de relatório', rt.length);
  if (bkObj(st.profile) && (st.profile.name || st.profile.photo)) add('Perfil', null, 'incluído');
  if (bkObj(st.thHist) && bkN(st.thHist.events)) add('Histórico de tratamento', st.thHist.events.length);
  const rw = st.rewards; if (bkObj(rw) && ((bkObj(rw.got) && Object.keys(rw.got).length) || bkN(rw.cust))) add('Conquistas', null, 'incluídas');
  const i = st.insulin; if (bkObj(i) && ((bkObj(i.lastU) && Object.keys(i.lastU).length) || typeof i.basalTs === 'number' || i.fast != null || i.lunch != null || i.dinner != null || i.dinnerMin !== 140 || (Array.isArray(i.skipLog) && i.skipLog.length) || (bkObj(i.skip) && Object.keys(i.skip).length))) add('Últimas doses de insulina', null, 'incluídas');
  if (bkObj(st.uiCfg) && Number.isInteger(st.uiCfg.max) && [1, 0.5].includes(st.uiCfg.step)) add('Configuração da roleta de insulina', null, 'incluída');
  return c;
}
/* Valida o arquivo inteiro e devolve o que seria restaurado; lança bkFail (mensagem em linguagem simples) se algo não passar. */
function bkValidate(j) {
  if (!bkObj(j) || !['GlicoTrack', 'TiaBete', 'GLUXO'].includes(j.app)) throw bkFail('Este arquivo não é uma cópia do GLUXO.');
  if ((j.version != null && typeof j.version !== 'string') || (j.appVersion != null && typeof j.appVersion !== 'string')) throw bkFail('A identificação da versão do aplicativo está inválida.');
  if (j.exportedAt != null && (typeof j.exportedAt !== 'string' || isNaN(Date.parse(j.exportedAt)))) throw bkFail('A data de criação desta cópia está inválida.');
  if (j.categories != null && (!Array.isArray(j.categories) || !j.categories.every(x => typeof x === 'string'))) throw bkFail('A lista de conteúdos desta cópia está danificada.');
  if (j.schema != null) {
    const sc = typeof j.schema === 'number' || typeof j.schema === 'string' ? Number(j.schema) : NaN;
    if (!isFinite(sc) || sc < 0) throw bkFail('Não consegui identificar a versão desta cópia. O arquivo pode estar danificado.');
    if (sc > SCHEMA_VERSION) throw bkFail('Esta cópia foi criada por uma versão mais nova do GLUXO.');
  }
  if (!Array.isArray(j.records)) throw bkFail('Este arquivo não tem a estrutura de uma cópia do GLUXO. Ele pode estar incompleto ou danificado.');
  if (['hba1c', 'schemes', 'exams', 'events', 'inslog'].some(k => j[k] != null && !Array.isArray(j[k])) || (j.state != null && !bkObj(j.state)) || (j.settings != null && !bkObj(j.settings))) throw bkFail('Este arquivo está com a estrutura danificada e não pode ser restaurado.');
  const okRec = r => r && typeof r.date === 'string' && parseDate(r.date) && typeof r.glucose === 'number' && r.glucose >= GLU_MIN && r.glucose <= GLU_MAX;
  const recs = j.records.filter(okRec).map(r => ({ ...r, id: r.id || uid(), time: r.time || '00:00', ts: mkTs(r.date, r.time || '00:00') }));
  const rest = { present: { records: Array.isArray(j.records) && (!j.records.length || recs.length > 0), hba: Array.isArray(j.hba1c) && (!j.hba1c.length || (j.hba1c || []).filter(x => x && parseDate(x.date) && typeof x.value === 'number').length > 0), schemes: Array.isArray(j.schemes) && (!j.schemes.length || (j.schemes || []).some(x => x && x.name && parseDate(x.start))), exams: Array.isArray(j.exams) && (!j.exams.length || (j.exams || []).some(x => x && Array.isArray(x.items))), events: Array.isArray(j.events) && (!j.events.length || (j.events || []).some(x => x && parseDate(x.date) && typeof x.text === 'string')), inslog: Array.isArray(j.inslog) && (!j.inslog.length || (j.inslog || []).some(x => x && ['basal', 'fast', 'lunch', 'dinner', 'extra'].includes(x.kind) && typeof x.ts === 'number' && x.ts > 0)) }, invalidCategories: [], state: bkObj(j.state) ? j.state : null, records: recs, hba: (j.hba1c || []).filter(x => x && parseDate(x.date) && typeof x.value === 'number').map(x => ({ ...x, id: x.id || uid() })), schemes: (j.schemes || []).filter(x => x && x.name && parseDate(x.start)).map(x => ({ ...x, id: x.id || uid() })), settings: j.settings && typeof j.settings.a1cTarget === 'number' ? j.settings : null, events: (Array.isArray(j.events) ? j.events : []).filter(x => x && parseDate(x.date) && typeof x.text === 'string').map(x => ({ id: x.id || uid(), date: x.date, text: x.text.slice(0, 60) })), exams: (Array.isArray(j.exams) ? j.exams : []).filter(x => x && Array.isArray(x.items)).map(x => ({ ...x, id: x.id || uid() })), inslog: (Array.isArray(j.inslog) ? j.inslog : []).filter(x => x && ['basal', 'fast', 'lunch', 'dinner', 'extra'].includes(x.kind) && typeof x.ts === 'number' && x.ts > 0).map(x => { const r = { id: x.id || uid(), kind: x.kind, ts: x.ts, date: isoDate(new Date(x.ts)), at: x.at || x.ts }; const u = typeof x.units === 'string' ? parseFloat(x.units.replace(',', '.')) : x.units; if (typeof u === 'number' && isFinite(u) && u > 0) r.units = u; if (typeof x.name === 'string' && x.name.trim()) r.name = x.name.trim().slice(0, 80); ['insId', 'insulin', 'slot', 'sched', 'src', 'status'].forEach(k => { if (typeof x[k] === 'string' && x[k]) r[k] = x[k].slice(0, 80); }); return r; }), exportedAt: j.exportedAt,/* @publico: origem: typeof j.origem === 'string' ? j.origem.slice(0, 20) : null, */ bad: 0 };
  const duplicateIds = bkDuplicateIds([['Medições', rest.records], ['HbA1c', rest.hba], ['Esquemas', rest.schemes], ['Exames', rest.exams], ['Registros de insulina', rest.inslog]]);
  if (duplicateIds.length) throw bkFail('A cópia contém identificadores repetidos em ' + duplicateIds.join(', ') + '. Para evitar sobrescrever registros, nenhum dado foi alterado. Gere uma nova cópia no aparelho de origem.');
  const rawN = j.records.length + bkN(j.hba1c) + bkN(j.schemes) + bkN(j.exams) + bkN(j.events) + bkN(j.inslog);
  rest.bad = rawN - (rest.records.length + rest.hba.length + rest.schemes.length + rest.exams.length + rest.events.length + rest.inslog.length);
  const invalidMap = [['records', j.records, rest.records], ['hba', j.hba1c, rest.hba], ['schemes', j.schemes, rest.schemes], ['exams', j.exams, rest.exams], ['events', j.events, rest.events], ['inslog', j.inslog, rest.inslog]];
  rest.invalidCategories = invalidMap.filter(([k, raw, clean]) => Array.isArray(raw) && raw.length > clean.length).map(([k]) => ({ records: 'Medições', hba: 'Resultados de HbA1c', schemes: 'Esquemas de tratamento', exams: 'Exames', events: 'Eventos', inslog: 'Registros de insulina' }[k]));
  if (rest.invalidCategories.length) throw bkFail('A cópia contém categorias com registros inválidos (' + rest.invalidCategories.join(', ') + '). Para evitar uma restauração incompleta, nenhum dado será alterado.');
  if (!bkCats(rest).length) throw bkFail(rawN ? 'Esta cópia não tem nenhum dado utilizável para restaurar: os registros do arquivo estão inválidos ou incompletos.' : 'Esta cópia está vazia: não há nenhum dado para restaurar.');
  return rest;
}
async function readBackupFile(file) {
  if (!file) return;
  try {
    const raw = (await file.text()).replace(/^﻿/, '');
    if (!raw.trim()) throw bkFail('O arquivo está vazio.');
    let j; try { j = JSON.parse(raw); } catch (e) { throw bkFail('Este arquivo não é uma cópia do GLUXO ou está danificado.'); }
    await ingestBackup(j);
  }
  catch (e) { S.rest = null; render(); toast(bkMsg(e)); }
}
async function ingestBackup(j) {
  try {
    if (!bkObj(j)) throw bkFail('Este arquivo não é uma cópia do GLUXO.');
    if (j.format != null && j.format !== 'gluxo-backup') throw bkFail('Este arquivo usa um formato de cópia desconhecido.');
    const fv = j.formatVersion == null ? 1 : Number(j.formatVersion);
    if (!Number.isInteger(fv) || fv < 1) throw bkFail('Não foi possível identificar o formato desta cópia.');
    if (fv > 1) throw bkFail('Esta cópia usa um formato mais novo do GLUXO e ainda não é compatível.');
    if (j.integrity != null) {
      if (!bkObj(j.integrity) || j.integrity.algorithm !== 'SHA-256' || !/^[a-f0-9]{64}$/i.test(j.integrity.checksum || '') || typeof crypto === 'undefined' || !crypto.subtle) throw bkFail('Não foi possível verificar a integridade desta cópia.');
      const copy = { ...j }; delete copy.integrity;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(copy)));
      const actual = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
      if (actual !== j.integrity.checksum.toLowerCase()) throw bkFail('A cópia está corrompida ou foi modificada. Nenhum dado foi alterado.');
    }
    if (j && j.enc === 1) { SEC.pend = j; SEC.msg = ''; S.rest = null; render(); return; }
    const rest = bkValidate(j); /* só aqui S.rest passa a existir: sem ele a tela não oferece Juntar nem Substituir */
    S.rest = rest;
    if (rest.bad) toast(`${rest.bad} registro(s) inválido(s) do arquivo serão ignorados.`);
    render();
  } catch (e) { S.rest = null; render(); toast(bkMsg(e)); }
}
function restReplaceSheet() {
  const x = S.rest; if (!x) return;
  const cats = bkCats(x); if (!cats.length) { toast('Esta cópia não tem dados que possam ser restaurados.'); return; }
  const d = x.exportedAt ? new Date(x.exportedAt) : null, when = d && !isNaN(d) ? ' (gerada em ' + esc(d.toLocaleString('pt-BR')) + ')' : '';
  openSheet(`<h2>Substituir todos os dados?</h2><p style="margin:0 0 10px">Os dados atuais deste aparelho serão <b>substituídos</b> pelo conteúdo da cópia escolhida${when}.${''/* @publico:+pubOrigemTxt(x) */}</p><div class="eyebrow">O que existe nesta cópia</div><ul style="margin:6px 0 12px;padding-left:20px">${cats.map(c => `<li>${esc(bkLine(c))}</li>`).join('')}</ul><p style="margin:0 0 10px"><b>Atenção:</b> o que você tem hoje (${S.records.filter(r => !isEx(r)).length} medições, ${S.hba.length} HbA1c, ${S.schemes.length} esquemas, ${S.exams.length} exames) e que não estiver nesta cópia será substituído. Depois de concluir, você poderá desfazer por alguns dias.</p><p class="hint" style="margin:0 0 10px">O GLUXO guarda automaticamente, neste aparelho, uma cópia de proteção do que existe hoje e a usa para recuperar tudo se a substituição for interrompida. Ela não vale como cópia externa: a recomendação de fazer uma cópia continua.${typeof rsUndoNote === 'function' ? rsUndoNote() : ''}</p><button class="btn full" data-act="bk-json" style="margin-bottom:12px">Fazer cópia antes</button><label class="fl" for="rest-t">Digite SUBSTITUIR para confirmar</label><input class="in" id="rest-t" autocomplete="off" autocapitalize="characters" placeholder="SUBSTITUIR"><div class="row" style="margin-top:12px"><button class="btn danger grow" id="rest-go" data-act="rest-replace" disabled>Substituir definitivamente</button><button class="btn" data-act="close">Cancelar</button></div>`);
}
/* O que entra no banco, calculado só a partir do arquivo e do que já existe (`cur`). Função pura: não lê nem grava nada.
   Na junção `cur` é o estado atual; na substituição é vazio (tudo que existe será trocado). */
function bkLists(x, cur) {
  const haveK = new Set(cur.records.map(dedupKey)), haveId = new Set(cur.records.map(r => r.id)); let added = 0, dup = 0; const addR = [];
  x.records.forEach(r => { const k = dedupKey(r); if (haveId.has(r.id) || haveK.has(k)) { dup++; return; } haveK.add(k); haveId.add(r.id); addR.push(r); added++; });
  const hs = new Set(cur.hba.map(h => h.date + '|' + h.value)); const addH = x.hba.filter(h => !hs.has(h.date + '|' + h.value));
  const sid = new Set(cur.schemes.map(s => s.id)); const addS = x.schemes.filter(s => !sid.has(s.id));
  const eid = new Set(cur.exams.map(x => x.id)), eh = new Set(cur.exams.map(x => x.hash).filter(Boolean)); const addE = (x.exams || []).filter(e => !eid.has(e.id) && !(e.hash && eh.has(e.hash)));
  const evk = new Set(cur.events.map(v => v.date + '|' + v.text)), evid = new Set(cur.events.map(v => v.id)); const addEv = (x.events || []).filter(v => !evid.has(v.id) && !evk.has(v.date + '|' + v.text));
  const ik = new Set(cur.inslog.map(v => v.kind + '|' + v.ts)), iid = new Set(cur.inslog.map(v => v.id)); const addI = (x.inslog || []).filter(v => !iid.has(v.id) && !ik.has(v.kind + '|' + v.ts));
  /* registro já existente sem UI/nome: completa com o que veio no backup (nunca troca um valor existente) */
  const fix = []; for (const v of (x.inslog || [])) { const c = cur.inslog.find(c => c.id === v.id || (c.kind === v.kind && c.ts === v.ts)); if (!c) continue; const n = { ...c }; let ch = false; if (c.units == null && v.units != null) { n.units = v.units; ch = true; } if (!c.name && v.name) { n.name = v.name; ch = true; } if (!c.insId && v.insId) { n.insId = v.insId; ch = true; } if (ch) fix.push(n); }
  return { addR, added, dup, addH, addS, addE, addEv, addI, fix };
}
const bkRestoreToast = (x, L, replace) => {
  const present = x.present || { records: true };
  const med = present.records ? `Restauradas ${L.added} medições${L.dup ? `; ${L.dup} já existiam` : ''}` : 'Medições não estavam nesta cópia e foram preservadas';
  return med + (L.addE.length ? `; ${L.addE.length} exame(s)` : '') + (S._blRes ? `. Bolus: ${S._blRes.foods + S._blRes.upd} alimento(s), ${S._blRes.tpl} modelo(s), ${S._blRes.meals} refeição(ões)` : (x.state && x.state.bolus && replace ? '. Bolus restaurado' : '')) + '.';
};
const bkTopSummary = (x, replace) => {
  const names = { hba: 'Resultados de HbA1c', schemes: 'Esquemas de tratamento', exams: 'Exames', events: 'Eventos', inslog: 'Registros de insulina' };
  const p = x.present || {}, restored = [], empty = [], absent = [], invalid = x.invalidCategories || [];
  for (const k of Object.keys(names)) {
    if (p[k]) {
      const n = (x[k] || []).length;
      if (!n && replace) empty.push(names[k]); else if (n) restored.push(names[k]);
    } else if (invalid.includes(names[k])) { /* conteúdo existia, mas foi rejeitado na validação */ }
    else absent.push(names[k]);
  }
  const invalidUnique = [...new Set(invalid)];
  const parts = [];
  if (restored.length) parts.push('Também restaurados: ' + restored.join(', ') + '.');
  if (empty.length) parts.push('Categorias vazias aplicadas: ' + empty.join(', ') + '.');
  if (absent.length) parts.push((replace ? 'Não estavam na cópia e foram preservados: ' : 'Não estavam na cópia: ') + absent.join(', ') + '.');
  if (invalidUnique.length) parts.push('Dados inválidos ignorados em: ' + invalidUnique.join(', ') + '.');
  return parts.length ? ' ' + parts.join(' ') : '';
};
const bkStateSummary = (r, x) => {
  if (!r) return '';
  const parts = [];
  if (r.restored.length) parts.push('Também recuperados: ' + r.restored.join(', ') + '.');
  if (r.absent.length) parts.push('Não estavam nesta cópia: ' + r.absent.join(', ') + '.');
  if (r.invalid.length) parts.push('Dados inválidos ignorados: ' + r.invalid.join(', ') + '.');
  if (r.failed.length) parts.push('Falha ao restaurar: ' + r.failed.join(', ') + '.');
  return parts.length ? ' ' + parts.join(' ') : '';
};

async function restoreBackup(replace) {
  const x = S.rest; if (!x) return;
  if (!bkCats(x).length) { toast('Esta cópia não tem dados que possam ser restaurados.'); return; } /* nada é apagado sem conteúdo restaurável */
  /* Substituição: nada é apagado antes de existir um snapshot persistente e verificado; ver "Restauração segura" em extras.js */
  if (replace) { await rsReplace(x); return; }
  try {
    const hadExamples = hasExamples();
    const L = bkLists(x, S);
    if (Store.persistent) {
      /* A junção de backup é uma única operação: uma falha não deixa só parte das categorias gravadas.
         A remoção dos exemplos também participa da transação e só acontece se todos os dados forem aceitos. */
      const stores = ['records', 'hba1c', 'schemes', 'exams', 'events', 'inslog'];
      const exampleIds = {
        records: hadExamples ? S.records.filter(isEx).map(r => r.id) : [],
        hba1c: hadExamples ? S.hba.filter(isEx).map(r => r.id) : [],
        schemes: hadExamples ? S.schemes.filter(isEx).map(r => r.id) : []
      };
      await Store.atomic(stores, o => {
        for (const n of ['records', 'hba1c', 'schemes']) exampleIds[n].forEach(id => o[n].delete(id));
        L.addR.forEach(r => o.records.put(r));
        L.addH.forEach(r => o.hba1c.put(r));
        L.addS.forEach(r => o.schemes.put(r));
        L.addE.forEach(r => o.exams.put(r));
        L.addEv.forEach(r => o.events.put(r));
        L.addI.forEach(r => o.inslog.put(r));
        L.fix.forEach(r => o.inslog.put(r));
      });
    } else {
      /* Ambiente sem IndexedDB: mantém o modo temporário já existente, sem alegar atomicidade. */
      if (hadExamples) await removeExamples();
      await Store.putMany('records', L.addR); await Store.putMany('hba1c', L.addH); await Store.putMany('schemes', L.addS);
      await Store.putMany('exams', L.addE); await Store.putMany('events', L.addEv); await Store.putMany('inslog', L.addI);
      if (L.fix.length) await Store.putMany('inslog', L.fix);
    }
    const stateResult = await applyBackupState(x.state, false);
    const bolusFailed = stateResult.failed.includes('Bolus');
    if (bolusFailed) S._blRes = null;
    S.rest = null; await loadAll(); render();
    if (typeof markBackupImported === 'function') await markBackupImported();
    toast((bolusFailed ? 'A junção dos dados do Bolus não foi concluída. Os dados locais foram recarregados sem aplicar as alterações do Bolus.' : bkRestoreToast(x, L, false)) + bkTopSummary(x, false) + bkStateSummary(stateResult, x));
  } catch (e) {
    console.error('backup-restore-merge', e && (e.name || 'Error'));
    S.rest = null; await loadAll(); render();
    toast('A junção não pôde ser concluída integralmente. Algumas informações podem ter sido adicionadas antes da falha. Confira seus dados antes de tentar novamente.');
  }
}
