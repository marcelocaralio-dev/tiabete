/* GLUXO · API de licenciamento (Cloudflare Worker + D1). Autoridade final do direito premium.
   Não recebe nem guarda dados de saúde (registros, glicemias, tratamento). O perfil pessoal e as preferências visuais da conta (0008) ficam em user_sync, só ids da lista fechada de src/contasync-core.js. A biblioteca de alimentos (etapa 2) guarda só nome e valores nutricionais dos alimentos da conta. Tudo que depende de tempo usa o relógio DESTE servidor. */
import core from '../../src/licensecore.js';
import fcore from '../../src/foodsync-core.js';
import pv from '../../src/prov-core.js';
import ucore from '../../src/contasync-core.js';
import { privacyPage, deletionPage } from './paginas.js';
const { LIC_GRACE_MS, LIC_GRACE_LIFETIME_MS, licComputeState, licTrialEnd, licSign, licEarliest, LIC_TRIAL_MS } = core;
const MAX_DEVICES = 2, ABUSE_WINDOW = 24 * 3600e3, ABUSE_MAX_NEW = 6;
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (status, code, extra) => json(Object.assign({ error: code }, extra || {}), status);
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const same = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
async function readJson(req, max = 8192) { const t = await req.text(); if (t.length > max) return null; try { const j = JSON.parse(t || '{}'); return j && typeof j === 'object' ? j : null; } catch (e) { return null; } }
/* Controle de frequência no D1 (por IP, conta ou aparelho). Devolve true se passou do limite. */
async function limited(deps, key, max, windowMs) {
  const db = deps.env.DB, now = deps.now();
  await run(db, 'DELETE FROM rate_limits WHERE k=? AND at<?', key, now - windowMs);
  await run(db, 'DELETE FROM rate_limits WHERE at<?', now - 24 * 3600e3);   /* os registros com IP/conta/aparelho não ficam além da maior janela usada */
  const c = await one(db, 'SELECT COUNT(*) AS n FROM rate_limits WHERE k=? AND at>=?', key, now - windowMs);
  if (c.n >= max) return true;
  await run(db, 'INSERT INTO rate_limits(k,at) VALUES(?,?)', key, now); return false;
}
const ipOf = req => req.headers.get('cf-connecting-ip') || 'noip';
const rid = n => core.licB64u(crypto.getRandomValues(new Uint8Array(n)));

/* ---------- Google: valida o ID token (assinatura, emissor, público, validade) ---------- */
let JW = { at: 0, keys: null };
async function googleKeys(deps, force) {
  if (!force && JW.keys && deps.now() - JW.at < 3600e3) return JW.keys;
  const r = await deps.fetch(JWKS_URL); const j = await r.json(); JW = { at: deps.now(), keys: j.keys || [] }; return JW.keys;
}
export async function verifyGoogleIdToken(idToken, deps, audiences) {
  if (typeof idToken !== 'string' || idToken.length > 4096) throw new Error('token');
  const [h, p, s] = idToken.split('.'); if (!h || !p || !s) throw new Error('token');
  const head = JSON.parse(new TextDecoder().decode(core.licB64d(h))), pay = JSON.parse(new TextDecoder().decode(core.licB64d(p)));
  if (head.alg !== 'RS256') throw new Error('alg');
  let jwk = (await googleKeys(deps)).find(k => k.kid === head.kid); if (!jwk) jwk = (await googleKeys(deps, true)).find(k => k.kid === head.kid); if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, core.licB64d(s), new TextEncoder().encode(h + '.' + p)); if (!ok) throw new Error('sig');
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(pay.iss)) throw new Error('iss');
  const auds = (audiences || [deps.env.GOOGLE_CLIENT_ID]).filter(Boolean);
  if (!auds.includes(pay.aud)) throw new Error('aud');
  if (!(pay.exp * 1000 > deps.now())) throw new Error('exp');
  if (!pay.sub) throw new Error('sub');
  return pay;
}

/* ---------- D1 ---------- */
const one = (db, sql, ...a) => db.prepare(sql).bind(...a).first();
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results || [];
const run = (db, sql, ...a) => db.prepare(sql).bind(...a).run();
const logEv = (db, sub, type, at, data) => run(db, 'INSERT INTO events(sub,type,at,data) VALUES(?,?,?,?)', sub, type, at, data ? JSON.stringify(data) : null);

async function snapshot(deps, sub, devId) {
  const db = deps.env.DB, now = deps.now();
  const acct = await one(db, 'SELECT * FROM accounts WHERE sub=?', sub), lic = await one(db, 'SELECT * FROM licenses WHERE sub=?', sub);
  const open = await one(db, "SELECT id FROM orders WHERE sub=? AND status='pending' AND created_at>?", sub, now - 7 * 864e5);
  const st = licComputeState(acct, lic, !!open, now), te = licTrialEnd(acct);
  const payload = { v: 1, sub, st, te, lic: st === 'lifetime_active', iat: now, vexp: now + (st === 'lifetime_active' ? LIC_GRACE_LIFETIME_MS : LIC_GRACE_MS), dev: devId || null };
  const token = await licSign(payload, JSON.parse(deps.env.LICENSE_PRIVATE_JWK));
  const price = await one(db, "SELECT value FROM config WHERE key='price_cents'");
  return { token, status: st, trial_ends_at: te, server_time: now, price_cents: lic && lic.status === 'active' ? lic.price_cents : +(price && price.value || 2990), licensed_price_cents: lic && lic.status === 'active' ? lic.price_cents : null };
}
const listDevices = (db, sub) => all(db, 'SELECT id,name,created_at,last_seen FROM devices WHERE sub=? AND revoked_at IS NULL ORDER BY created_at', sub);

async function deviceAuth(req, deps) {
  const m = /^Device ([\w-]+)\.([\w-]+)$/.exec(req.headers.get('authorization') || ''); if (!m) return null;
  const d = await one(deps.env.DB, 'SELECT * FROM devices WHERE id=? AND revoked_at IS NULL', m[1]);
  if (!d || d.secret_hash !== await sha256(m[2])) return null;
  await run(deps.env.DB, 'UPDATE devices SET last_seen=? WHERE id=?', deps.now(), d.id); return d;
}

/* ---------- Exclusão de conta ---------- */
const delHash = (kind, v) => sha256(`tb-del-v1|${kind}|${v}`);
/* Tolera só a ausência da tabela (Worker publicado antes da migração 0010), para não derrubar o login. A migração 0011 é obrigatória antes deste Worker. */
async function delMark(db, kind, v) {
  try { return await one(db, 'SELECT deleted_at,reborn_at,trial_started_at FROM deleted_accounts WHERE h=?', await delHash(kind, v)); }
  catch (e) { if (/no such table/i.test(String(e && e.message))) return null; throw e; }
}
/* null = não excluída (nunca foi, ou a pessoa já criou uma conta nova) */
async function deletedAt(db, kind, v) { const r = await delMark(db, kind, v); return r && r.reborn_at == null ? r.deleted_at : null; }
/* "Geração" da identidade: 0 = nunca excluída; senão, o instante da última exclusão. Sincronizar exige que o aparelho já a tenha tratado. */
const genOf = async (db, sub) => { const r = await delMark(db, 's', sub); return r ? r.deleted_at : 0; };
/* A conta foi excluída enquanto a sincronização corria: apaga o que este pedido acabou de gravar (tudo, ou só o deste aparelho se já há conta nova). */
async function revokedMeanwhile(db, d, gen) {
  const r = await delMark(db, 's', d.sub), gone = !!r && r.reborn_at == null;
  if (!gone && (r ? r.deleted_at : 0) === gen) return false;
  for (const t of ['food_sync', 'user_sync_hist', 'user_sync']) await run(db, `DELETE FROM ${t} WHERE sub=?${gone ? '' : ' AND by_dev=?'}`, ...(gone ? [d.sub] : [d.sub, d.id]));
  return true;
}
/* Tudo num único lote (transação no D1): ou a exclusão inteira acontece, ou nada muda.
   Retidos: pedidos pagos, reembolsados, contestados ou recentes em aberto (registro financeiro), sem o identificador da conta. */
export async function purgeAccount(deps, sub) {
  const db = deps.env.DB, now = deps.now(), anon = 'del_' + rid(12);
  const q = (sql, ...a) => db.prepare(sql).bind(...a);
  const mine = '(SELECT id FROM installs WHERE linked_sub=? UNION SELECT id FROM devices WHERE sub=?)';
  const keep = "(status IN ('paid','refunded') OR mp_payment_id IS NOT NULL OR chargeback_state IS NOT NULL OR (status='pending' AND created_at>?))";
  const devs = await all(db, 'SELECT id FROM devices WHERE sub=?', sub), marks = [['s', sub], ...devs.map(x => ['d', x.id])], st = [];
  /* o marcador da conta guarda o início do teste já usado (o mais antigo); precisa ser lido ANTES de apagar a conta */
  for (const [k, v] of marks) st.push(q(`INSERT INTO deleted_accounts(h,deleted_at,reborn_at,trial_started_at) VALUES(?,?,NULL,(SELECT trial_started_at FROM accounts WHERE sub=?))
    ON CONFLICT(h) DO UPDATE SET deleted_at=excluded.deleted_at, reborn_at=NULL,
    trial_started_at=MIN(COALESCE(deleted_accounts.trial_started_at,excluded.trial_started_at), COALESCE(excluded.trial_started_at,deleted_accounts.trial_started_at))`, await delHash(k, v), now, k === 's' ? sub : null));
  st.push(
    /* o teste já usado continua valendo para a instalação, agora sem vínculo com a pessoa */
    q(`UPDATE installs SET trial_started_at=MIN(trial_started_at, COALESCE((SELECT trial_started_at FROM accounts WHERE sub=?), trial_started_at)) WHERE id IN ${mine}`, sub, sub, sub),
    q(`UPDATE trial_devices SET first_install_id=NULL WHERE first_install_id IN ${mine}`, sub, sub),
    q(`DELETE FROM events WHERE sub=? OR (type='guest_start' AND json_extract(data,'$.inst') IN ${mine})`, sub, sub, sub),
    q(`DELETE FROM rate_limits WHERE k IN (?,?) OR substr(k, instr(k,':')+1) IN ${mine}`, 'sub:' + sub, 'order:' + sub, sub, sub),
    q('UPDATE installs SET linked_sub=NULL, linked_at=NULL WHERE linked_sub=?', sub),
    q('DELETE FROM prov_keys WHERE sub=?', sub),
    q('DELETE FROM food_sync WHERE sub=?', sub),
    q('DELETE FROM user_sync_hist WHERE sub=?', sub),
    q('DELETE FROM user_sync WHERE sub=?', sub),
    q('DELETE FROM devices WHERE sub=?', sub),
    q('DELETE FROM licenses WHERE sub=?', sub),
    q(`DELETE FROM orders WHERE sub=? AND NOT ${keep}`, sub, now - 7 * 864e5),
    q('UPDATE orders SET sub=? WHERE sub=?', anon, sub),
    q('DELETE FROM accounts WHERE sub=?', sub));
  await db.batch(st);
}
/* A identidade vem SÓ do ID token do Google validado aqui; nada que o cliente informe escolhe a conta. Idempotente. */
const DEL_MAX_AGE = 10 * 60e3;
async function deleteAccount(req, deps) {
  if (await limited(deps, 'adel:' + ipOf(req), 10, 10 * 60e3)) return err(429, 'rate_limited');
  const b = await readJson(req); if (!b) return err(400, 'bad_request');
  let pay; try { pay = await verifyGoogleIdToken(b.id_token, deps, [deps.env.GOOGLE_CLIENT_ID, deps.env.GOOGLE_WEB_CLIENT_ID]); } catch (e) { return err(401, 'invalid_id_token'); }
  if (!(deps.now() - (+pay.iat) * 1000 <= DEL_MAX_AGE)) return err(401, 'stale_id_token');
  if (b.confirm !== 'EXCLUIR') return err(400, 'confirmation_required');
  const db = deps.env.DB, sub = pay.sub;
  const found = await one(db, 'SELECT 1 AS x FROM accounts WHERE sub=?', sub);
  if (!found) { const at = await deletedAt(db, 's', sub); return json(at != null ? { ok: true, deleted: true, already: true, gen: at } : { ok: true, deleted: false, found: false }); }
  await purgeAccount(deps, sub);
  return json({ ok: true, deleted: true, gen: await genOf(db, sub) });
}

/* ---------- rotas ---------- */
/* Vagas de aparelho: a vaga é tomada por UM comando SQL condicional (atômico no D1), nunca "conta e depois insere". */
async function takeSlot(db, sub, devId, name, secretHash, now) {
  const nm = String(name || '').slice(0, 60) || null;
  await run(db, `INSERT OR IGNORE INTO devices(id,sub,name,secret_hash,created_at,last_seen)
    SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM devices WHERE sub=? AND revoked_at IS NULL) < ${MAX_DEVICES}`, devId, sub, nm, secretHash, now, now, sub);
  await run(db, `UPDATE devices SET revoked_at=NULL, secret_hash=?, last_seen=?, name=COALESCE(?,name)
    WHERE id=? AND sub=? AND revoked_at IS NOT NULL AND (SELECT COUNT(*) FROM devices WHERE sub=? AND revoked_at IS NULL) < ${MAX_DEVICES}`, secretHash, now, nm, devId, sub, sub);
  const d = await one(db, 'SELECT revoked_at FROM devices WHERE id=? AND sub=?', devId, sub);
  return !!d && d.revoked_at == null;
}
/* ---------- Visitante (uso sem conta Google): teste de 14 dias por INSTALAÇÃO anônima ----------
   O app gera um identificador aleatório (sem IMEI, serial ou MAC) e um segredo aleatório; o servidor guarda só o id e o hash do segredo.
   Tudo que depende de tempo usa o relógio DESTE servidor. Sem Google, sem e-mail, sem dados de saúde.
   Limite que nenhum servidor consegue remover: quem apaga os dados do app ou reinstala perde o id e, sem conta, parece uma instalação nova. */
const ID_RE = /^[\w-]{16,64}$/, SECRET_RE = /^[\w-]{16,128}$/;
/* ---------- Registro permanente do teste por aparelho (ANDROID_ID pseudonimizado, 0.34.0) ----------
   O app manda o ANDROID_ID por HTTPS; aqui ele vira HMAC-SHA256 com DEVICE_HMAC_KEY (segredo só do Worker) e o valor bruto é descartado: não vai para o
   banco, para o log, para mensagem de erro nem para a resposta. O ANDROID_ID NÃO é senha, token nem prova de identidade: só reconhece "este aparelho já
   recebeu um teste". Pode mudar (restauração de fábrica, outro perfil de usuário, outra chave de assinatura do APK). Sem DEVICE_HMAC_KEY o recurso fica
   desligado (nunca grava hash sem segredo). Valores sabidamente repetidos entre aparelhos são ignorados para não negar o teste a quem nunca o usou. */
const BAD_DEV = new Set(['9774d56d682e549c', 'null', 'unknown', 'android_id']);
async function devHash(env, raw) {
  const key = env.DEVICE_HMAC_KEY; if (!key || String(key).length < 16) return null;
  const v = String(raw || '').trim().toLowerCase();
  if (!/^[0-9a-f]{8,64}$/.test(v) || BAD_DEV.has(v) || /^(.)\1+$/.test(v)) return null;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(key)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('tb-android-id-v1|' + v)))].map(x => x.toString(16).padStart(2, '0')).join('');
}
/* Devolve o início do teste deste aparelho (cria o registro com `candidate` se for a primeira vez; se `candidate` for mais antigo, rebaixa o início).
   null = sem sinal de aparelho (campo ausente/inválido, sem segredo no Worker ou falha): nesse caso nada muda e nenhum teste é negado. */
async function bindDevice(deps, hint, candidate, instId) {
  try {
    const db = deps.env.DB, now = deps.now(), h = await devHash(deps.env, hint); if (!h) return null;
    let r = await one(db, 'SELECT * FROM trial_devices WHERE dev_hash=?', h);
    if (!r) { await run(db, 'INSERT OR IGNORE INTO trial_devices(dev_hash,trial_started_at,trial_expires_at,trial_granted,first_install_id,created_at,last_seen) VALUES(?,?,?,1,?,?,?)', h, candidate, candidate + LIC_TRIAL_MS, instId || null, now, now); r = await one(db, 'SELECT * FROM trial_devices WHERE dev_hash=?', h); }
    const first = licEarliest(r.trial_started_at, candidate);
    await run(db, 'UPDATE trial_devices SET trial_started_at=?, trial_expires_at=?, last_seen=? WHERE dev_hash=?', first, first + LIC_TRIAL_MS, now, h);
    return first;
  } catch (e) { console.error('bindDevice falhou'); return null; }
}
async function guestSnapshot(deps, inst) {
  const now = deps.now(), st = licComputeState({ trial_started_at: inst.trial_started_at }, null, false, now), te = licTrialEnd({ trial_started_at: inst.trial_started_at });
  const payload = { v: 1, sub: null, guest: true, inst: inst.id, st, te, lic: false, iat: now, vexp: now + LIC_GRACE_MS, dev: null };
  const token = await licSign(payload, JSON.parse(deps.env.LICENSE_PRIVATE_JWK));
  const price = await one(deps.env.DB, "SELECT value FROM config WHERE key='price_cents'");
  return { token, status: st, guest: true, trial_ends_at: te, server_time: now, price_cents: +(price && price.value || 2990), licensed_price_cents: null };
}
async function installAuth(req, deps) {
  const m = /^Install ([\w-]{16,64})\.([\w-]{16,128})$/.exec(req.headers.get('authorization') || ''); if (!m) return null;
  const i = await one(deps.env.DB, 'SELECT * FROM installs WHERE id=?', m[1]);
  if (!i || !same(i.secret_hash, await sha256(m[2]))) return null;
  await run(deps.env.DB, 'UPDATE installs SET last_seen=? WHERE id=?', deps.now(), i.id); return i;
}
/* Instalação já conhecida + aparelho: iguala os dois ao início mais antigo (nunca mais novo) */
async function syncInstDevice(deps, inst, hint) {
  const ds = await bindDevice(deps, hint, inst.trial_started_at, inst.id); if (ds == null || ds >= inst.trial_started_at) return inst;
  await run(deps.env.DB, 'UPDATE installs SET trial_started_at=? WHERE id=?', ds, inst.id); return Object.assign({}, inst, { trial_started_at: ds });
}
async function guestStart(req, deps) {
  if (await limited(deps, 'gip:' + ipOf(req), 60, 10 * 60e3)) return err(429, 'rate_limited');
  const b = await readJson(req); if (!b) return err(400, 'bad_request');
  const db = deps.env.DB, now = deps.now(), id = String(b.install_id || ''), secret = String(b.install_secret || '');
  if (!ID_RE.test(id) || !SECRET_RE.test(secret)) return err(400, 'bad_install');
  const hash = await sha256(secret); let inst = await one(db, 'SELECT * FROM installs WHERE id=?', id);
  if (inst) { if (!same(inst.secret_hash, hash)) return err(401, 'install_unauthorized'); await run(db, 'UPDATE installs SET last_seen=? WHERE id=?', now, id); inst = await syncInstDevice(deps, inst, b.device_hint); }
  else {
    if (await limited(deps, 'gnew:' + ipOf(req), 30, 24 * 3600e3)) return err(429, 'rate_limited');   /* freio contra criação em massa a partir de um mesmo IP */
    /* O início é SEMPRE a hora do servidor (o app não escolhe). Se este aparelho já recebeu um teste (reinstalação, dados apagados, backup restaurado), vale o início original dele. */
    const ds = await bindDevice(deps, b.device_hint, now, id), start = licEarliest(now, ds);
    await run(db, 'INSERT OR IGNORE INTO installs(id,secret_hash,trial_started_at,created_at,last_seen) VALUES(?,?,?,?,?)', id, hash, start, now, now);
    inst = await one(db, 'SELECT * FROM installs WHERE id=?', id);
    if (!inst || !same(inst.secret_hash, hash)) return err(401, 'install_unauthorized');   /* corrida: outro segredo já registrou este id */
    await logEv(db, null, 'guest_start', now, { inst: id, known_device: ds != null && ds < now });
  }
  return json(await guestSnapshot(deps, inst));
}
async function guestRefresh(req, deps) {
  const i = await installAuth(req, deps); if (!i) return err(401, 'install_unauthorized');
  if (await limited(deps, 'ginst:' + i.id, 60, 3600e3)) return err(429, 'rate_limited');
  const b = await readJson(req).catch(() => null) || {};
  return json(await guestSnapshot(deps, await syncInstDevice(deps, i, b.device_hint)));
}
/* Login com Google numa instalação que o app identificou: vale o início MAIS ANTIGO entre instalação e conta (nunca dá dias novos).
   Falha aqui nunca derruba o login: segredo errado ou formato inválido apenas ignora o vínculo. */
/* Conta + aparelho: vale o início mais antigo entre os dois, e a conta, o aparelho e as instalações dela ficam iguais a ele (nunca um teste novo). */
async function bindAccountDevice(deps, sub, hint, instId) {
  if (!hint) return; const db = deps.env.DB, acct = await one(db, 'SELECT trial_started_at FROM accounts WHERE sub=?', sub); if (!acct || acct.trial_started_at == null) return;
  const ds = await bindDevice(deps, hint, acct.trial_started_at, ID_RE.test(String(instId || '')) ? String(instId) : null);
  if (ds == null || ds >= acct.trial_started_at) return;
  await run(db, 'UPDATE accounts SET trial_started_at=? WHERE sub=?', ds, sub);
  await run(db, 'UPDATE installs SET trial_started_at=? WHERE linked_sub=? AND trial_started_at>?', ds, sub, ds);
}
async function bindInstall(db, sub, b, now) {
  const id = String(b.install_id || ''), secret = String(b.install_secret || ''); if (!ID_RE.test(id) || !SECRET_RE.test(secret)) return;
  const hash = await sha256(secret), acct = await one(db, 'SELECT trial_started_at FROM accounts WHERE sub=?', sub); if (!acct) return;
  let inst = await one(db, 'SELECT * FROM installs WHERE id=?', id);
  if (!inst) { await run(db, 'INSERT OR IGNORE INTO installs(id,secret_hash,trial_started_at,created_at,last_seen) VALUES(?,?,?,?,?)', id, hash, acct.trial_started_at == null ? now : acct.trial_started_at, now, now); inst = await one(db, 'SELECT * FROM installs WHERE id=?', id); }
  if (!inst || !same(inst.secret_hash, hash)) return;
  const first = licEarliest(acct.trial_started_at, inst.trial_started_at);
  await run(db, 'UPDATE accounts SET trial_started_at=? WHERE sub=?', first, sub);
  await run(db, 'UPDATE installs SET trial_started_at=?, last_seen=?, linked_sub=COALESCE(linked_sub,?), linked_at=COALESCE(linked_at,?) WHERE id=?', first, now, sub, now, id);
  if (!inst.linked_sub) await logEv(db, sub, 'install_link', now, { inst: id });
}
async function session(req, deps) {
  if (await limited(deps, 'ip:' + ipOf(req), 40, 10 * 60e3)) return err(429, 'rate_limited');
  const b = await readJson(req); if (!b) return err(400, 'bad_request');
  const db = deps.env.DB, now = deps.now();
  /* GOOGLE_WEB_CLIENT_ID: o login nativo do Android (Credential Manager) emite o ID token para o cliente Web do mesmo projeto. */
  let pay; try { pay = await verifyGoogleIdToken(b.id_token, deps, [deps.env.GOOGLE_CLIENT_ID, deps.env.GOOGLE_WEB_CLIENT_ID]); } catch (e) { return err(401, 'invalid_id_token'); }
  const devId = String(b.device_id || ''); if (!/^[\w-]{16,64}$/.test(devId)) return err(400, 'bad_device');
  const sub = pay.sub;
  if (await limited(deps, 'sub:' + sub, 30, 10 * 60e3)) return err(429, 'rate_limited');
  /* Conta excluída: só volta a existir por um login NOVO feito pela pessoa depois da exclusão (recreate + token emitido depois). Renovação automática nunca recria. */
  const mark = await delMark(db, 's', sub), gone = mark && mark.reborn_at == null ? mark.deleted_at : null, reborn = gone != null && b.recreate === true && (+pay.iat + 1) * 1000 > gone;
  if (gone != null && !reborn) return err(410, 'account_deleted', { gen: gone });
  if (reborn) await run(db, 'UPDATE deleted_accounts SET reborn_at=? WHERE h=?', now, await delHash('s', sub));
  if (await deletedAt(db, 'd', devId) != null) await run(db, 'DELETE FROM deleted_accounts WHERE h=?', await delHash('d', devId));
  /* conta: o teste só começa aqui (primeiro acesso autenticado) e nunca é reescrito */
  /* conta recriada depois de uma exclusão: vale o teste que esta identidade já usou, em qualquer aparelho */
  await run(db, 'INSERT OR IGNORE INTO accounts(sub,email,name,created_at,trial_started_at) VALUES(?,?,?,?,?)', sub, pay.email || null, pay.name || null, now, licEarliest(now, mark && mark.trial_started_at));
  await run(db, 'UPDATE accounts SET email=COALESCE(?,email), name=COALESCE(?,name) WHERE sub=?', pay.email || null, pay.name || null, sub);
  try { await bindInstall(db, sub, b, now); } catch (e) { console.error('bindInstall', String(e && e.message || e).slice(0, 120)); }
  await bindAccountDevice(deps, sub, b.device_hint, b.install_id);
  let existing = await one(db, 'SELECT * FROM devices WHERE id=?', devId);
  if (existing && existing.sub !== sub) {
    /* Aparelho que a conta anterior encerrou (logout) fica livre para outra conta; aparelho ainda ativo de outra conta continua protegido. */
    if (existing.revoked_at) { await run(db, 'DELETE FROM devices WHERE id=? AND revoked_at IS NOT NULL', devId); existing = null; }
    else return err(409, 'device_belongs_to_other_account');
  }
  if (b.replace_device_id) await run(db, 'UPDATE devices SET revoked_at=? WHERE id=? AND sub=? AND revoked_at IS NULL', now, String(b.replace_device_id).slice(0, 64), sub);
  const secret = rid(24), hash = await sha256(secret);
  if (existing && !existing.revoked_at) await run(db, 'UPDATE devices SET secret_hash=?, last_seen=?, name=COALESCE(?,name) WHERE id=?', hash, now, b.device_name ? String(b.device_name).slice(0, 60) : null, devId);
  else {
    const recent = await one(db, 'SELECT COUNT(*) AS n FROM devices WHERE sub=? AND created_at>?', sub, now - ABUSE_WINDOW);
    if (!existing && recent.n >= ABUSE_MAX_NEW) return err(429, 'abuse_guard');
    if (!(await takeSlot(db, sub, devId, b.device_name, hash, now))) return err(409, 'device_limit', { devices: await listDevices(db, sub), max: MAX_DEVICES });
    await logEv(db, sub, 'device_add', now, { id: devId });
  }
  await reconcile(deps, sub);
  if (await deletedAt(db, 's', sub) != null) { await purgeAccount(deps, sub); return err(410, 'account_deleted'); }   /* exclusão concluída enquanto este pedido corria */
  return json(Object.assign(await snapshot(deps, sub, devId), { gen: await genOf(db, sub), device_secret: secret, devices: await listDevices(db, sub), email: pay.email || null, name: pay.name || null }));
}
async function refresh(req, deps) {
  const d = await deviceAuth(req, deps);
  if (!d) {
    const m = /^Device ([\w-]+)\./.exec(req.headers.get('authorization') || '');
    const at = m ? await deletedAt(deps.env.DB, 'd', m[1]) : null;
    return at != null ? err(410, 'account_deleted', { gen: at }) : err(401, 'device_unauthorized');
  }
  if (await limited(deps, 'dev:' + d.id, 60, 3600e3)) return err(429, 'rate_limited');
  const rb = await readJson(req).catch(() => null) || {}; await bindAccountDevice(deps, d.sub, rb.device_hint, null);
  await reconcile(deps, d.sub);
  return json(Object.assign(await snapshot(deps, d.sub, d.id), { devices: await listDevices(deps.env.DB, d.sub) }));
}
/* Logout: encerra a autorização DESTE aparelho. A licença (tabela licenses) e a conta não mudam; o segredo do aparelho deixa de valer e a vaga é liberada.
   Voltar a usar o Premium exige novo /v1/session com um ID token do Google válido. */
async function logout(req, deps) {
  const d = await deviceAuth(req, deps); if (!d) return err(401, 'device_unauthorized');
  const now = deps.now();
  await run(deps.env.DB, "UPDATE devices SET revoked_at=?, secret_hash='revoked' WHERE id=? AND revoked_at IS NULL", now, d.id);
  await logEv(deps.env.DB, d.sub, 'device_logout', now, { id: d.id });
  return json({ ok: true });
}
async function removeDevice(req, deps) {
  const d = await deviceAuth(req, deps); if (!d) return err(401, 'device_unauthorized');
  const b = await readJson(req); if (!b) return err(400, 'bad_request');
  await run(deps.env.DB, 'UPDATE devices SET revoked_at=? WHERE id=? AND sub=? AND revoked_at IS NULL', deps.now(), String(b.id || '').slice(0, 64), d.sub);
  await run(deps.env.DB, 'DELETE FROM prov_keys WHERE sub=? AND device_id=?', d.sub, String(b.id || '').slice(0, 64));   /* aparelho removido pela pessoa: os comprovantes dele deixam de valer */
  await logEv(deps.env.DB, d.sub, 'device_remove', deps.now(), { id: String(b.id || '').slice(0, 64) });
  return json({ devices: await listDevices(deps.env.DB, d.sub) });
}
async function createOrder(req, deps) {
  const d = await deviceAuth(req, deps); if (!d) return err(401, 'device_unauthorized');
  if (await limited(deps, 'order:' + d.sub, 6, 3600e3)) return err(429, 'rate_limited');
  const db = deps.env.DB, now = deps.now(), lic = await one(db, 'SELECT * FROM licenses WHERE sub=?', d.sub);
  if (lic && lic.status === 'active') return err(409, 'already_licensed');
  const cfg = await one(db, "SELECT value FROM config WHERE key='price_cents'"), cents = +(cfg && cfg.value || 2990);
  if (!(cents >= 100) || !Number.isInteger(cents)) return err(500, 'bad_price');
  if (!/^https:\/\//.test(deps.env.PUBLIC_URL || '')) return err(500, 'not_configured');
  const id = 'ord_' + rid(12);                                   /* único por pedido */
  await run(db, "INSERT INTO orders(id,sub,price_cents,currency,status,created_at,updated_at) VALUES(?,?,?,?, 'pending',?,?)", id, d.sub, cents, 'BRL', now, now);
  const ret = `${deps.env.PUBLIC_URL}/v1/return?order=${id}`, total = (cents / 100).toFixed(2);
  /* Checkout Pro via Orders API (POST /v1/orders, modo manual). total_amount é string = soma de unit_price × quantity. */
  const body = {
    type: 'online', processing_mode: 'manual', total_amount: total, external_reference: id,
    description: 'GLUXO · Licença Premium Vitalícia',
    items: [{ title: 'GLUXO · Licença Premium Vitalícia', unit_price: total, quantity: 1 }],
    config: { online: { success_url: ret, pending_url: ret, failure_url: ret, auto_return: 'approved' } }
  };
  let r, j = {};
  try {
    r = await deps.fetch('https://api.mercadopago.com/v1/orders', { method: 'POST', headers: { authorization: 'Bearer ' + deps.env.MP_ACCESS_TOKEN, 'content-type': 'application/json', 'x-idempotency-key': id }, body: JSON.stringify(body) });
    j = await r.json().catch(() => ({}));
  } catch (e) { r = null; }
  if (!r || !r.ok || !j.id || !/^https:\/\//.test(j.checkout_url || '')) { await run(db, "UPDATE orders SET status='failed',updated_at=? WHERE id=?", now, id); return err(502, 'mp_unavailable'); }
  await run(db, 'UPDATE orders SET mp_order_id=? WHERE id=?', String(j.id).slice(0, 64), id);
  return json({ order_id: id, price_cents: cents, checkout_url: j.checkout_url });
}

/* ---------- Mercado Pago (Orders API): pedido → licença ----------
   Nada vem do conteúdo do webhook: a Order é SEMPRE buscada na API oficial (GET /v1/orders/{id}) com o token do servidor.
   Só ativa se: pedido local existe e é desta Order · valor e valor pago == preço gravado no pedido · moeda BRL ·
   status processed/accredited · pagamento não usado por outro pedido · pedido ainda não processado.
   Pix pendente (created/processing/action_required) não ativa nada. */
/* Pagamento relevante de uma Order (pode ter várias tentativas, reembolsos e contestações):
   1) se o pedido já guardou o pagamento que ativou a licença, é ESSE (qualquer status);
   2) senão, só um pagamento "processed" cujo valor pago == preço do pedido; se houver mais de um, é ambíguo ('ambiguous').
   Nunca se escolhe "a primeira da lista". */
function orderPayment(mo, o) {
  const ps = (mo && mo.transactions && Array.isArray(mo.transactions.payments)) ? mo.transactions.payments.filter(x => x && x.id != null) : [];
  if (o && o.mp_payment_id) return ps.find(x => String(x.id) === o.mp_payment_id) || null;
  const price = o ? o.price_cents : NaN, amt = x => Math.round(+(x.paid_amount != null ? x.paid_amount : x.amount) * 100);
  const good = ps.filter(x => x.status === 'processed' && amt(x) === price);
  return good.length === 1 ? good[0] : (good.length > 1 ? 'ambiguous' : null);
}
const msOf = v => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : null; };
/* JSON da API sem perder identificadores numéricos grandes: números de 15+ dígitos em "id"/"case_id" viram texto ANTES do parse
   (JSON.parse arredondaria acima de 2^53). Qualquer outra forma numérica fora do inteiro seguro é tratada como inválida adiante. */
const parseIds = t => { try { return JSON.parse(String(t).replace(/("(?:case_id|id)"\s*:\s*)(-?\d{15,})(?=\s*[,}\]])/g, '$1"$2"')); } catch (e) { return null; } };
const readIds = async r => { try { return parseIds(await r.text()); } catch (e) { return null; } };
const validCase = v => (typeof v === 'string' && /^\d{1,30}$/.test(v)) || (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0);
/* ID do vendedor para o X-Caller-Id. A documentação diz "ID do usuário autenticado (seller ID)" e não diz onde obtê-lo, nem que o user_id da Order seja esse valor.
   Por isso só vem de MP_SELLER_ID (variável pública do Worker, configurada por você); o user_id da Order, se existir, só serve de conferência. Sem isso, não há chamada. */
const sellerId = (env, mo) => { const v = String((env && env.MP_SELLER_ID) || '').trim(); if (!/^\d{1,20}$/.test(v)) return null; if (mo && mo.user_id != null && String(mo.user_id) !== v) return 'conflict'; return v; };
/* Contestações: GET /v1/chargebacks/{case_id} (Authorization + X-Caller-Id = vendedor). coverage_applied: true = favorável ao vendedor, false = perdida, null = sem decisão. */
async function fetchChargeback(deps, caseId, callerId) {
  try {
    const r = await deps.fetch('https://api.mercadopago.com/v1/chargebacks/' + encodeURIComponent(caseId), { headers: { authorization: 'Bearer ' + deps.env.MP_ACCESS_TOKEN, 'x-caller-id': callerId } });
    return r.ok ? await readIds(r) : null;
  } catch (e) { return null; }
}
const MAX_CASES = 5;                                          /* acima disso: unverified (nunca decide com parte dos casos) */
/* Situação da contestação desta Order: 'none' | 'open' | 'won' | 'lost' | 'unverified'. Só a API decide; o corpo do webhook nunca.
   Associação: cada contestação da Order traz transaction_id (id do pagamento na própria Order). Só vale para o pagamento `pay` se for igual a ele;
   sem identificação inequívoca ou sem pagamento confirmado, nada é decidido. */
async function chargebackState(deps, mo, pay, o) {
  const txs = mo.transactions || {}, pays = Array.isArray(txs.payments) ? txs.payments : [];
  const badList = txs.chargebacks != null && !Array.isArray(txs.chargebacks), cbs = Array.isArray(txs.chargebacks) ? txs.chargebacks : [];
  const flagged = mo.status === 'charged_back' || (pay && pay.status === 'charged_back') || pays.some(x => x && x.status === 'charged_back');
  if (!badList && !cbs.length && !flagged) return 'none';
  if (!pay) return (o && o.mp_payment_id) ? 'unverified' : 'none';       /* sem pagamento confirmado: não associa; pedido nunca ativado não tem licença a proteger */
  /* Status oficial charged_back, confirmado na consulta direta da Order e com pagamento inequívoco: o próprio pagamento marcado, ou a Order com um único pagamento. */
  const officialLost = (pay.status === 'charged_back') || (mo.status === 'charged_back' && pays.length === 1);
  if (mo.status === 'charged_back' && !officialLost) return 'unverified'; /* Order contestada com vários pagamentos, nenhum confirmado como o contestado */
  /* Sem como verificar caso a caso (lista inesperada, caso sem transaction_id, excesso de casos, vendedor divergente): o status oficial decide; senão, nada muda. */
  const cannot = () => officialLost ? 'lost' : 'unverified';
  if (badList) return cannot();
  const known = new Set(pays.filter(x => x && x.id != null).map(x => String(x.id))), mine = [];
  for (const c of cbs) {
    if (!c || typeof c !== 'object' || !validCase(c.case_id)) return cannot();
    const tid = typeof c.transaction_id === 'string' ? c.transaction_id : '';
    if (!tid || !known.has(tid)) return cannot();                           /* contestação sem pagamento identificado na Order */
    if (tid === String(pay.id)) mine.push(c);                               /* de outro pagamento da Order: não é deste pedido */
  }
  if (mine.length > MAX_CASES) return cannot();
  const sid = sellerId(deps.env, mo);
  if (sid === 'conflict') return cannot();                                  /* user_id da Order diverge de MP_SELLER_ID: sem consulta; status oficial ainda vale */
  let won = false, lost = false, open = false;
  if (!sid) {                                                               /* sem ID do vendedor confirmado: sem chamada; só status oficial da Order */
    if (officialLost) return 'lost';
    if (!mine.length) return 'none';
    return mine.every(c => c.status === 'in_process') ? 'open' : 'unverified';
  }
  for (const c of mine) {
    const caseId = String(c.case_id), cb = await fetchChargeback(deps, caseId, sid);
    if (!cb || typeof cb !== 'object' || String(cb.id) !== caseId || !('coverage_applied' in cb)) return 'unverified';
    if (cb.coverage_applied === true) won = true; else if (cb.coverage_applied === false) lost = true; else if (cb.coverage_applied === null) open = true; else return 'unverified';
  }
  if (lost) return 'lost';
  if (won) return 'won';
  if (officialLost) return 'lost';                                          /* status oficial charged_back, sem decisão contrária da API */
  return open ? 'open' : 'none';
}
async function applyOrder(deps, mo) {
  const db = deps.env.DB, now = deps.now(), mpId = String(mo.id || '').slice(0, 64);
  const o = await one(db, 'SELECT * FROM orders WHERE id=?', String(mo.external_reference || '')); if (!o) return 'no_order';
  if (!o.mp_order_id || o.mp_order_id !== mpId) { await logEv(db, o.sub, 'order_mismatch', now, { order: o.id }); return 'order_mismatch'; }
  const upd = msOf(mo.last_updated_date);
  if (upd != null && o.mp_updated_at != null && upd < o.mp_updated_at) return 'stale';       /* notificação/consulta mais antiga que a já aplicada */
  const lic = await one(db, 'SELECT * FROM licenses WHERE sub=?', o.sub), pay0 = orderPayment(mo, o);
  if (pay0 === 'ambiguous') { await logEv(db, o.sub, 'ambiguous_payments', now, { order: o.id }); return 'mismatch'; }
  const pay = pay0, payId = String((pay && pay.id) || '').slice(0, 64), mine = !!(lic && lic.order_id === o.id);   /* a licença é deste pedido? */
  const other = payId && await one(db, 'SELECT id FROM orders WHERE mp_payment_id=? AND id<>?', payId, o.id); if (other) return 'payment_reused';
  const stamp = () => upd != null ? run(db, 'UPDATE orders SET mp_updated_at=? WHERE id=?', upd, o.id) : null;
  /* contestação */
  const cb = await chargebackState(deps, mo, pay, o); if (cb === 'unverified') return 'chargeback_unverified';
  if (cb === 'open') { if (o.chargeback_state !== 'open') { await run(db, "UPDATE orders SET chargeback_state='open', updated_at=? WHERE id=?", now, o.id); await logEv(db, o.sub, 'chargeback_open', now, { order: o.id }); } await stamp(); return 'chargeback_open'; }   /* aberta: não revoga */
  if (cb === 'lost') {
    await run(db, "UPDATE orders SET chargeback_state='lost', updated_at=? WHERE id=?", now, o.id); await stamp();
    if (mine && lic.status === 'active') { await run(db, "UPDATE licenses SET status='revoked', updated_at=? WHERE sub=?", now, o.sub); await logEv(db, o.sub, 'charged_back', now, { order: o.id }); }
    return 'chargeback_lost';
  }
  if (cb === 'won') {
    await run(db, "UPDATE orders SET chargeback_state='won', updated_at=? WHERE id=?", now, o.id); await stamp();
    if (o.chargeback_state === 'lost') {                                                       /* só restaura se o pagamento original continua válido */
      if (mine && lic.status === 'revoked' && mo.status === 'processed' && mo.status_detail === 'accredited' && pay && pay.status === 'processed') { await run(db, "UPDATE licenses SET status='active', updated_at=? WHERE sub=?", now, o.sub); await logEv(db, o.sub, 'chargeback_won_restored', now, { order: o.id }); return 'chargeback_won_restored'; }
      await logEv(db, o.sub, 'chargeback_won_unconfirmed', now, { order: o.id }); return 'chargeback_won_unconfirmed';
    }
    await logEv(db, o.sub, 'chargeback_won', now, { order: o.id });
  }
  if (o.chargeback_state === 'lost' && cb === 'none') return 'chargeback_lost';                 /* decisão anterior não é revertida por "sem contestação" */
  /* reembolso */
  if (mo.status === 'refunded' || (pay && pay.status === 'refunded')) {
    await run(db, "UPDATE orders SET status='refunded', updated_at=? WHERE id=?", now, o.id); await stamp();
    if (mine && lic.status === 'active') { await run(db, "UPDATE licenses SET status='refunded', updated_at=? WHERE sub=?", now, o.sub); await logEv(db, o.sub, 'refunded', now, { order: o.id }); }
    return 'refunded';
  }
  if (mo.status === 'processed' && mo.status_detail === 'accredited') {
    if (o.status === 'paid' && lic && lic.status === 'active') { await stamp(); return 'already_processed'; }
    if (o.status === 'refunded') return 'order_refunded';
    if (o.chargeback_state === 'lost') return 'chargeback_lost';
    const paid = pay ? Math.round(+(pay.paid_amount != null ? pay.paid_amount : pay.amount) * 100) : NaN;
    if (!payId || Math.round(+mo.total_amount * 100) !== o.price_cents || paid !== o.price_cents || mo.currency !== 'BRL' || o.currency !== 'BRL') { await logEv(db, o.sub, 'amount_mismatch', now, { order: o.id, payId }); return 'mismatch'; }
    await run(db, "UPDATE orders SET status='paid', mp_payment_id=?, updated_at=? WHERE id=?", payId, now, o.id); await stamp();
    if (String(o.sub).startsWith('del_')) return 'account_deleted';
    if (!lic) await run(db, "INSERT OR IGNORE INTO licenses(sub,status,price_cents,currency,order_id,payment_id,activated_at,updated_at) VALUES(?, 'active',?,?,?,?,?,?)", o.sub, o.price_cents, 'BRL', o.id, payId, now, now);
    else if (lic.status !== 'active' && lic.status !== 'revoked') await run(db, "UPDATE licenses SET status='active',price_cents=?,currency='BRL',order_id=?,payment_id=?,activated_at=?,updated_at=? WHERE sub=?", o.price_cents, o.id, payId, now, now, o.sub);
    await logEv(db, o.sub, 'license_active', now, { order: o.id });
    return 'activated';
  }
  if (mo.status === 'canceled') { await run(db, "UPDATE orders SET status='failed', updated_at=? WHERE id=? AND status='pending'", now, o.id); await stamp(); return 'failed'; }
  return 'pending';                       /* created, processing, action_required, failed (nova tentativa possível), partially_refunded: não ativa */
}
async function fetchOrder(deps, mpId) {
  const r = await deps.fetch('https://api.mercadopago.com/v1/orders/' + encodeURIComponent(mpId), { headers: { authorization: 'Bearer ' + deps.env.MP_ACCESS_TOKEN } });
  return r.ok ? await readIds(r) : null;
}
/* Rede de segurança: ao atualizar a situação, o servidor consulta na API as Orders dos pedidos em aberto. */
async function reconcile(deps, sub) {
  try {
    const db = deps.env.DB, open = await all(db, "SELECT id, mp_order_id FROM orders WHERE sub=? AND status='pending' AND mp_order_id IS NOT NULL AND created_at>?", sub, deps.now() - 7 * 864e5);
    for (const o of open.slice(0, 3)) {
      const mo = await fetchOrder(deps, o.mp_order_id);
      if (mo && String(mo.id) === o.mp_order_id && mo.external_reference === o.id) await applyOrder(deps, mo);
    }
  } catch (e) { /* só uma verificação extra: falha aqui nunca bloqueia nada */ }
}
/* Assinatura do webhook: manifesto "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" assinado com HMAC-SHA256 (data.id como recebido ou em minúsculas).
   Partes ausentes saem do manifesto. A comparação é em tempo constante. */
export async function mpSignatureOk(req, url, secret) {
  const sig = req.headers.get('x-signature') || '', reqId = req.headers.get('x-request-id') || '';
  const ts = (/(?:^|,)\s*ts=(\d{6,16})/.exec(sig) || [])[1], v1 = (/(?:^|,)\s*v1=([a-fA-F0-9]{64})/.exec(sig) || [])[1];
  const raw = url.searchParams.get('data.id') || '';
  if (!ts || !v1 || !secret) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  /* A documentação de Orders dá o manifesto id:<data.id>;request-id:<x-request-id>;ts:<ts>; mas só as páginas de pagamentos falam em minúsculas.
     Ids de Orders são alfanuméricos em maiúsculas (ORD01…): aceita o data.id como recebido OU em minúsculas. As duas variantes exigem o segredo; nenhuma é "mais fraca". */
  let okAny = false;
  for (const dataId of new Set([raw, raw.toLowerCase()])) {
    const manifest = (dataId ? `id:${dataId};` : '') + (reqId ? `request-id:${reqId};` : '') + `ts:${ts};`;
    if (same(hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(manifest))), v1.toLowerCase())) okAny = true;
  }
  return okAny;
}
async function webhook(req, deps) {
  const url = new URL(req.url);
  if (await limited(deps, 'wh:' + ipOf(req), 300, 10 * 60e3)) return err(429, 'rate_limited');
  if (!await mpSignatureOk(req, url, deps.env.MP_WEBHOOK_SECRET)) return err(401, 'bad_signature');
  const b = await readJson(req); if (!b) return err(400, 'bad_request');
  const qid = url.searchParams.get('data.id'), bid = b.data && b.data.id != null ? String(b.data.id) : null, ordId = qid || bid;
  if (!ordId || !/^[\w-]{1,64}$/.test(ordId) || (qid && bid && qid !== bid)) return err(400, 'bad_order_id');
  const typ = b.type || url.searchParams.get('type');
  if (typ !== 'order') return json({ ok: true, ignored: 'not_order' });            /* só o tópico "orders" */
  const sig = req.headers.get('x-signature') || '', key = `${ordId}:${(/ts=(\d+)/.exec(sig) || [])[1]}:${req.headers.get('x-request-id') || ''}`, db = deps.env.DB;
  if (await one(db, 'SELECT 1 AS x FROM webhook_log WHERE key=?', key)) return json({ ok: true, duplicate: true });   /* repetição exata */
  const mo = await fetchOrder(deps, ordId);
  if (!mo) return err(502, 'mp_unavailable');                     /* o Mercado Pago tenta de novo */
  if (String(mo.id) !== ordId) return err(400, 'order_id_mismatch');
  const res = await applyOrder(deps, mo);
  if (res === 'chargeback_unverified') return err(502, 'mp_unavailable');   /* não registra: o Mercado Pago reenvia */
  await run(db, 'INSERT OR IGNORE INTO webhook_log(key,at) VALUES(?,?)', key, deps.now());
  return json({ ok: true, result: res });
}
function returnPage(url, env) {
  const id = (url.searchParams.get('order') || '').replace(/[^\w-]/g, '').slice(0, 40), to = `${env.APP_RETURN || 'app.tiabete.glicose:/pagamento'}?order=${id}`;
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GLUXO</title><body style="font:16px system-ui;background:#08070A;color:#F5F3F4;padding:32px;text-align:center"><h1>Voltando ao GLUXO…</h1><p>Voltar não significa pagamento aprovado: a licença só é liberada quando o servidor confirma o pagamento. Ela aparece em Mais → Perfil e configurações → Licença.</p><p><a style="color:#FF8E98" href="${to}">Abrir o GLUXO</a></p><script>location.replace(${JSON.stringify(to)})</script>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/* ---------- Biblioteca de alimentos (etapa 2) ----------
   Autorização: SEMPRE pela conta do aparelho autenticado (Device). O corpo nunca informa a conta; toda consulta filtra por d.sub.
   Gravação com controle otimista: o item traz a versão (rev) em que o aparelho se baseou; se a nuvem já avançou, NADA é gravado e o registro
   atual volta como conflito para o aparelho resolver (fusão de três vias no app). Repetir o mesmo envio nunca duplica: o id é a chave. */
const FOOD_PAGE = 200;
async function foodSync(req, deps) {
  const d = await deviceAuth(req, deps); if (!d) return err(401, 'device_unauthorized');
  if (await limited(deps, 'fsync:' + d.id, 240, 3600e3)) return err(429, 'rate_limited');
  const b = await readJson(req, 300000); if (!b) return err(400, 'bad_request');
  const gen = await genOf(deps.env.DB, d.sub); if ((b.gen || 0) !== gen) return err(409, 'stale_generation', { gen, sub: d.sub });   /* nada é lido nem gravado */
  const db = deps.env.DB, now = deps.now(), since = Number.isSafeInteger(b.since) && b.since >= 0 ? b.since : 0;
  const items = Array.isArray(b.items) ? b.items : []; if (items.length > fcore.FS_MAX_ITEMS) return err(400, 'too_many_items');
  const applied = [], conflicts = [], rejected = [], seen = new Set();
  const view = r => ({ id: r.id, rev: r.rev, del: r.deleted ? 1 : 0, d: r.deleted || !r.data ? null : JSON.parse(r.data) });
  const semOrigem = await pvEnvelope(db, d, gen, '/v1/foods/sync', b, items, 'last_food'); if (semOrigem) return semOrigem;
  for (const it of items) {
    if (!it || typeof it !== 'object' || !fcore.FS_ID_RE.test(String(it.id || '')) || !Number.isSafeInteger(it.base) || it.base < 0 || seen.has(it.id)) { rejected.push({ id: String((it && it.id) || '').slice(0, 64), why: 'item' }); continue; }
    seen.add(it.id); const del = it.del ? 1 : 0; let data = null;
    if (!del) { const c = fcore.fsClean(it.d); if (!c) { rejected.push({ id: it.id, why: 'dados' }); continue; } data = JSON.stringify(c); }
    const row = await one(db, 'SELECT id,rev,deleted,data,updated_at FROM food_sync WHERE sub=? AND id=?', d.sub, it.id), cur = row ? row.rev : 0;
    if (it.imp && row && row.updated_at > it.imp) { conflicts.push(view(row)); continue; }   /* versão de uma cópia mais antiga que a da nuvem */
    if (it.base !== cur) { if (row) conflicts.push(view(row)); else rejected.push({ id: it.id, why: 'base' }); continue; }
    if (!row) {
      const n = await one(db, 'SELECT COUNT(*) AS n FROM food_sync WHERE sub=? AND deleted=0', d.sub); if (!del && n.n >= fcore.FS_MAX_FOODS) { rejected.push({ id: it.id, why: 'limite' }); continue; }
      await run(db, 'INSERT OR IGNORE INTO food_sync(sub,id,rev,seq,deleted,data,updated_at,by_dev) VALUES(?,?,1,(SELECT COALESCE(MAX(seq),0)+1 FROM food_sync WHERE sub=?),?,?,?,?)', d.sub, it.id, d.sub, del, data, now, d.id);
    } else {
      await run(db, 'UPDATE food_sync SET rev=rev+1, seq=(SELECT COALESCE(MAX(seq),0)+1 FROM food_sync WHERE sub=?), deleted=?, data=?, updated_at=?, by_dev=? WHERE sub=? AND id=? AND rev=?', d.sub, del, data, now, d.id, d.sub, it.id, cur);
    }
    const after = await one(db, 'SELECT id,rev,deleted,data,by_dev FROM food_sync WHERE sub=? AND id=?', d.sub, it.id);
    if (after && after.rev === cur + 1 && after.by_dev === d.id) applied.push({ id: it.id, rev: after.rev }); else if (after) conflicts.push(view(after)); else rejected.push({ id: it.id, why: 'erro' });
  }
  /* mudanças desde o cursor (sem devolver ao aparelho o que ele mesmo enviou, exceto na carga completa) */
  const full = since === 0, rows = await all(db, `SELECT id,rev,seq,deleted,data FROM food_sync WHERE sub=? AND seq>? ${full ? '' : 'AND by_dev<>?'} ORDER BY seq LIMIT ${FOOD_PAGE + 1}`, ...(full ? [d.sub, since] : [d.sub, since, d.id]));
  const more = rows.length > FOOD_PAGE, page = rows.slice(0, FOOD_PAGE);
  const top = await one(db, 'SELECT COALESCE(MAX(seq),0) AS s FROM food_sync WHERE sub=?', d.sub);
  if (await revokedMeanwhile(db, d, gen)) return err(401, 'device_unauthorized');
  return json({ seq: more ? page[page.length - 1].seq : top.s, more, applied, conflicts, rejected, changes: page.map(r => ({ ...view(r), seq: r.seq })) });
}
/* Perfil e preferências da conta (migração 0008). Só ids da lista fechada de src/contasync-core.js; o servidor valida tudo de novo e nunca aceita dado clínico.
   Controle otimista por rev: gravação com base diferente da versão atual NÃO sobrescreve, devolve a versão atual para o aparelho decidir. Autorização: aparelho vinculado à conta (segredo do aparelho); o e-mail nunca é prova de acesso. */
/* ---------- Comprovação de origem ----------
   Cada aparelho autorizado registra a chave PÚBLICA com que assina. Todo envio com itens precisa da assinatura da chave daquele aparelho, daquela conta e da geração
   atual, com contador crescente. O manifesto de uma cópia só vale para a conta que o assinou; a exclusão apaga as chaves e com elas todo comprovante anterior.
   O servidor nunca acredita na conta declarada no corpo ou no arquivo: confere com a conta do aparelho autenticado. */
const PV_B64 = /^[\w-]+$/, PV_KEYS = 40;
const pvBytes = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function pvOk(pub, msg, sig) {
  if (typeof sig !== 'string' || sig.length > 100 || !PV_B64.test(sig)) return false;
  try { const k = await crypto.subtle.importKey('jwk', JSON.parse(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, pvBytes(sig), new TextEncoder().encode(msg)); }
  catch (e) { return false; }
}
/* null = pode gravar; senão, a resposta de recusa (nada é gravado) */
async function pvEnvelope(db, d, gen, path, b, items, col) {
  if (!items.length) return null;
  const p = b.prov; if (!p || typeof p !== 'object') return err(403, 'prov_required');
  if (typeof p.k !== 'string' || p.k.length > 40 || !Number.isSafeInteger(p.n) || p.n <= 0) return err(403, 'prov_invalid');
  const row = await one(db, 'SELECT pub FROM prov_keys WHERE kid=? AND sub=? AND device_id=?', p.k, d.sub, d.id);
  if (!row || !await pvOk(row.pub, pv.pvSync(path, await delHash('s', d.sub), gen, p.k, p.n, items), p.s)) return err(403, 'prov_invalid');
  if (!await one(db, `UPDATE prov_keys SET ${col}=? WHERE kid=? AND ${col}<? RETURNING kid`, p.n, p.k, p.n)) return err(409, 'prov_replay');
  return null;
}
async function provKey(req, deps) {
  const d = await deviceAuth(req, deps); if (!d || !d.sub) return err(401, 'device_unauthorized');
  if (await limited(deps, 'pkey:' + d.id, 30, 3600e3)) return err(429, 'rate_limited');
  const b = await readJson(req, 2000); if (!b || typeof b.x !== 'string' || typeof b.y !== 'string' || !PV_B64.test(b.x) || !PV_B64.test(b.y) || b.x.length !== 43 || b.y.length !== 43) return err(400, 'bad_request');
  const db = deps.env.DB, gen = await genOf(db, d.sub); if ((b.gen || 0) !== gen) return err(409, 'stale_generation', { gen, sub: d.sub });
  const pub = JSON.stringify({ kty: 'EC', crv: 'P-256', x: b.x, y: b.y });
  try { await crypto.subtle.importKey('jwk', JSON.parse(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); } catch (e) { return err(400, 'bad_request'); }
  const had = await one(db, 'SELECT kid FROM prov_keys WHERE sub=? AND device_id=? AND pub=?', d.sub, d.id, pub); if (had) return json({ ok: true, kid: had.kid });
  const kid = 'pk_' + rid(12);
  await run(db, 'INSERT INTO prov_keys(kid,sub,device_id,pub,created_at) VALUES(?,?,?,?,?)', kid, d.sub, d.id, pub, deps.now());
  await run(db, `DELETE FROM prov_keys WHERE sub=? AND kid NOT IN (SELECT kid FROM prov_keys WHERE sub=? ORDER BY created_at DESC LIMIT ${PV_KEYS})`, d.sub, d.sub);
  return json({ ok: true, kid });
}
/* O manifesto de uma cópia é desta conta, desta geração, e foi assinado por um aparelho que ela autorizou? */
async function provVerify(req, deps) {
  const d = await deviceAuth(req, deps); if (!d || !d.sub) return err(401, 'device_unauthorized');
  if (await limited(deps, 'pver:' + d.id, 60, 3600e3)) return err(429, 'rate_limited');
  const b = await readJson(req, 400000), m = b && b.m; if (!m || typeof m !== 'object' || !m.items || typeof m.items !== 'object') return err(400, 'bad_request');
  const db = deps.env.DB, gen = await genOf(db, d.sub);
  if (m.v !== 1 || m.g !== gen || m.c !== await delHash('s', d.sub) || typeof m.k !== 'string' || m.k.length > 40) return json({ ok: false });
  const row = await one(db, 'SELECT pub FROM prov_keys WHERE kid=? AND sub=?', m.k, d.sub);
  return json({ ok: !!row && await pvOk(row.pub, pv.pvMan(m), m.s) });
}

async function userSync(req, deps) {
  const d = await deviceAuth(req, deps); if (!d || !d.sub) return err(401, 'device_unauthorized');
  if (await limited(deps, 'usync:' + d.id, 240, 3600e3)) return err(429, 'rate_limited');
  const b = await readJson(req, 400000); if (!b) return err(400, 'bad_request');
  const gen = await genOf(deps.env.DB, d.sub); if ((b.gen || 0) !== gen) return err(409, 'stale_generation', { gen, sub: d.sub });   /* nada é lido nem gravado */
  const db = deps.env.DB, now = deps.now(), since = Number.isSafeInteger(b.since) && b.since >= 0 ? b.since : 0;
  const items = Array.isArray(b.items) ? b.items : []; if (items.length > ucore.CPS_MAX_ITEMS) return err(400, 'too_many_items');
  const applied = [], conflicts = [], rejected = [], seen = new Set();
  const view = r => ({ id: r.id, rev: r.rev, del: r.deleted ? 1 : 0, d: r.deleted ? null : JSON.parse(r.data), ut: r.ut || 0 });
  /* versão que sai de cena (substituída ou recusada) vai para o histórico; só as 8 mais recentes por item são mantidas */
  const hist = async (id, rev, deleted, data, ut, dev, cid, why) => {
    await run(db, 'INSERT INTO user_sync_hist(sub,id,rev,deleted,data,ut,by_dev,cid,why,at) VALUES(?,?,?,?,?,?,?,?,?,?)', d.sub, id, rev, deleted ? 1 : 0, data, ut || 0, dev || null, cid || null, why, now);
    await run(db, 'DELETE FROM user_sync_hist WHERE sub=? AND id=? AND n NOT IN (SELECT n FROM user_sync_hist WHERE sub=? AND id=? ORDER BY n DESC LIMIT 8)', d.sub, id, d.sub, id);
  };
  const semOrigem = await pvEnvelope(db, d, gen, '/v1/user/sync', b, items, 'last_user'); if (semOrigem) return semOrigem;
  for (const it of items) {
    if (!it || typeof it !== 'object' || !ucore.CPS_ID_OK(it.id) || !Number.isSafeInteger(it.base) || it.base < 0 || seen.has(it.id)) { rejected.push({ id: String((it && it.id) || '').slice(0, 40), why: 'formato' }); continue; }
    seen.add(it.id);
    const del = it.del ? 1 : 0; let data = 'null';
    if (!del) { const c = ucore.cpsClean(it.id, it.d); if (c === undefined || c === null) { rejected.push({ id: it.id, why: 'dados' }); continue; } data = JSON.stringify(c); if (data.length > (it.id === 'perfil' ? ucore.CPS_MAX_PERFIL : ucore.CPS_MAX_PREF)) { rejected.push({ id: it.id, why: 'tamanho' }); continue; } }
    const cid = typeof it.cid === 'string' && /^[\w-]{1,40}$/.test(it.cid) ? it.cid : null;
    const ut = Number.isFinite(it.ut) && it.ut > 0 ? Math.min(Math.floor(it.ut), now) : now;   /* relógio do aparelho nunca passa do relógio do servidor */
    const row = await one(db, 'SELECT id,rev,deleted,data,ut,cid,by_dev FROM user_sync WHERE sub=? AND id=?', d.sub, it.id), cur = row ? row.rev : 0;
    if (row && cid && row.cid === cid && row.by_dev === d.id) { applied.push({ id: it.id, rev: row.rev, dup: 1 }); continue; }   /* reenvio da mesma alteração (resposta se perdeu): já aplicada */
    if (it.imp && row && (row.ut || 0) > it.imp) { conflicts.push(view(row)); continue; }   /* versão de uma cópia mais antiga que a da nuvem */
    let write = it.base === cur, resolved = 0;
    if (!write && row && it.base < cur) {   /* edições concorrentes: o servidor decide de forma determinística e guarda a perdedora */
      if (ucore.cpsWins({ ut, dev: d.id }, { ut: row.ut || 0, dev: row.by_dev })) { write = true; resolved = 1; }
      else { await hist(it.id, it.base, del, data, ut, d.id, cid, 'stale'); conflicts.push(view(row)); continue; }
    }
    if (!write) { if (row) conflicts.push(view(row)); else rejected.push({ id: it.id, why: 'base' }); continue; }
    if (!row) {
      const n = await one(db, 'SELECT COUNT(*) AS n FROM user_sync WHERE sub=?', d.sub); if (n.n >= ucore.CPS_MAX_ROWS) { rejected.push({ id: it.id, why: 'limite' }); continue; }
      await run(db, 'INSERT OR IGNORE INTO user_sync(sub,id,rev,seq,data,updated_at,by_dev,deleted,ut,cid) VALUES(?,?,1,(SELECT COALESCE(MAX(seq),0)+1 FROM user_sync WHERE sub=?),?,?,?,?,?,?)', d.sub, it.id, d.sub, data, now, d.id, del, ut, cid);
    } else {
      await hist(it.id, row.rev, row.deleted, row.data, row.ut, row.by_dev, row.cid, 'superseded');
      await run(db, 'UPDATE user_sync SET rev=rev+1, seq=(SELECT COALESCE(MAX(seq),0)+1 FROM user_sync WHERE sub=?), data=?, updated_at=?, by_dev=?, deleted=?, ut=?, cid=? WHERE sub=? AND id=? AND rev=?', d.sub, data, now, d.id, del, ut, cid, d.sub, it.id, cur);
    }
    const after = await one(db, 'SELECT id,rev,deleted,data,ut,by_dev FROM user_sync WHERE sub=? AND id=?', d.sub, it.id);
    if (after && after.rev === cur + 1 && after.by_dev === d.id) applied.push({ id: it.id, rev: after.rev, ...(resolved ? { resolved: 1 } : {}) }); else if (after) conflicts.push(view(after)); else rejected.push({ id: it.id, why: 'erro' });
  }
  const full = since === 0, rows = await all(db, `SELECT id,rev,seq,deleted,data,ut FROM user_sync WHERE sub=? AND seq>? ${full ? '' : 'AND by_dev<>?'} ORDER BY seq`, ...(full ? [d.sub, since] : [d.sub, since, d.id]));
  const top = await one(db, 'SELECT COALESCE(MAX(seq),0) AS s FROM user_sync WHERE sub=?', d.sub);
  if (await revokedMeanwhile(db, d, gen)) return err(401, 'device_unauthorized');
  return json({ sub: d.sub, seq: top.s, applied, conflicts, rejected, changes: rows.map(r => ({ ...view(r), seq: r.seq })) });
}
/* Catálogo oficial: dados públicos de composição de alimentos (TACO, com o crédito ao NEPA/UNICAMP mantido em cada registro; USDA FoodData Central, CC0). Leitura incremental por versão, com limite de frequência por IP. */
async function foodCatalog(req, deps) {
  if (await limited(deps, 'fcat:' + ipOf(req), 120, 3600e3)) return err(429, 'rate_limited');
  const b = await readJson(req); if (!b) return err(400, 'bad_request');
  const since = Number.isSafeInteger(b.since) && b.since >= 0 ? b.since : 0, after = typeof b.after === 'string' && /^[\w:.-]{0,80}$/.test(b.after) ? b.after : '';
  const rows = await all(deps.env.DB, 'SELECT id,cver,data FROM food_catalog WHERE cver>? OR (cver=? AND ?<>\'\' AND id>?) ORDER BY cver,id LIMIT 301', since, since, after, after);
  const more = rows.length > 300, page = rows.slice(0, 300), top = await one(deps.env.DB, 'SELECT COALESCE(MAX(cver),0) AS v FROM food_catalog');
  const last = page[page.length - 1];
  return json({ ver: top.v, items: page.map(r => ({ id: r.id, cv: r.cver, d: JSON.parse(r.data) })), next: more && last ? { since: last.cver, after: last.id } : null });
}
/* Não existem rotas administrativas: preço e configuração só mudam por "wrangler d1 execute" (exige login na sua conta Cloudflare). */
const CORS_ORIGINS = new Set(['https://gluxo.marcelocaralio.workers.dev']);
const CORS_METHODS = new Set(['GET', 'POST']);
const CORS_HEADERS = new Set(['authorization', 'content-type']);
function corsResponse(req, response, preflight = false) {
  const origin = req.headers.get('origin');
  if (!origin || !CORS_ORIGINS.has(origin)) return response;
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  const vary = new Set((headers.get('Vary') || '').split(',').map(x => x.trim()).filter(Boolean));
  vary.add('Origin');
  if (preflight) {
    headers.set('Access-Control-Allow-Methods', 'GET, POST');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    headers.set('Access-Control-Max-Age', '86400');
    vary.add('Access-Control-Request-Method');
    vary.add('Access-Control-Request-Headers');
  }
  headers.set('Vary', [...vary].join(', '));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
function corsPreflight(req) {
  const origin = req.headers.get('origin');
  if (!origin || !CORS_ORIGINS.has(origin)) return err(403, 'cors_origin_denied');
  const method = String(req.headers.get('access-control-request-method') || '').toUpperCase();
  if (!CORS_METHODS.has(method)) return corsResponse(req, err(405, 'cors_method_denied'), true);
  const requested = (req.headers.get('access-control-request-headers') || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (requested.some(h => !CORS_HEADERS.has(h))) return corsResponse(req, err(403, 'cors_headers_denied'), true);
  return corsResponse(req, new Response(null, { status: 204 }), true);
}
export function createApp(base) {
  return async function handle(req, env, fetchImpl, nowImpl) {
    const deps = { env, fetch: fetchImpl || base.fetch, now: nowImpl || base.now }, url = new URL(req.url), p = url.pathname;
    if (req.method === 'OPTIONS') return corsPreflight(req);
    let response;
    try {
      if (req.method === 'POST') {
        if (p === '/v1/session') response = await session(req, deps);
        else if (p === '/v1/refresh') response = await refresh(req, deps);
        else if (p === '/v1/guest/start') response = await guestStart(req, deps);
        else if (p === '/v1/guest/refresh') response = await guestRefresh(req, deps);
        else if (p === '/v1/logout') response = await logout(req, deps);
        else if (p === '/v1/account/delete') response = await deleteAccount(req, deps);
        else if (p === '/v1/devices/remove') response = await removeDevice(req, deps);
        else if (p === '/v1/order') response = await createOrder(req, deps);
        else if (p === '/v1/foods/sync') response = await foodSync(req, deps);
        else if (p === '/v1/foods/catalog') response = await foodCatalog(req, deps);
        else if (p === '/v1/user/sync') response = await userSync(req, deps);
        else if (p === '/v1/user/key') response = await provKey(req, deps);
        else if (p === '/v1/user/verify') response = await provVerify(req, deps);
        else if (p === '/v1/mp/webhook') response = await webhook(req, deps);
      } else if (req.method === 'GET' && p === '/v1/return') response = returnPage(url, env);
      else if (req.method === 'GET' && p === '/privacidade') response = privacyPage(env);
      else if (req.method === 'GET' && p === '/excluir-conta') response = deletionPage(env);
      else if (req.method === 'GET' && p === '/v1/health') response = json({ ok: true });
      if (!response) response = err(404, 'not_found');
    } catch (e) {
      console.error('Worker error:', {
        path: p,
        name: e?.name || 'Error',
        message: String(e?.message || 'unknown').slice(0, 300)
      });
      response = err(500, 'server_error');
    }
    return corsResponse(req, response);
  };
}
const app = createApp({ fetch: (...a) => fetch(...a), now: () => Date.now() });
export default { fetch: (req, env) => app(req, env) };
