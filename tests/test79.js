// GLUXO | Etapa 5.5 — testes criptográficos do backup protegido
const fs = require('fs');
const vm = require('vm');
const { webcrypto } = require('crypto');
const source = fs.readFileSync(require('path').join(__dirname, '..', 'src', 'secure.js'), 'utf8');
const end = source.indexOf('/* ---- Bloqueio por PIN ---- */');
if (end < 0) throw new Error('Não foi possível localizar o núcleo criptográfico do backup.');
const core = source.slice(0, end);
const ctx = {
  crypto: webcrypto,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  Uint32Array,
  ArrayBuffer,
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  console,
  process
};
vm.createContext(ctx);
vm.runInContext(core + `
(async () => {
  const pass = 'Senha-de-teste-GLUXO-2026';
  const plain = JSON.stringify({ app: 'GLUXO', records: [{ id: 'test-1', value: 'conteudo de teste' }] });
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await secKey(pass, salt, 250000);
  const envelopeText = await secSeal(plain, key, salt, 250000);
  const env = JSON.parse(envelopeText);
  const opened = await secOpen(env, pass);
  if (opened !== plain) throw new Error('round-trip: conteúdo diferente');

  let wrongPasswordRejected = false;
  try { await secOpen(env, 'Senha-incorreta-GLUXO'); } catch (e) { wrongPasswordRejected = true; }
  if (!wrongPasswordRejected) throw new Error('wrong-password: senha incorreta foi aceita');

  const tamperedData = { ...env, data: (env.data[0] === 'A' ? 'B' : 'A') + env.data.slice(1) };
  let tamperRejected = false;
  try { await secOpen(tamperedData, pass); } catch (e) { tamperRejected = true; }
  if (!tamperRejected) throw new Error('tamper-data: conteúdo adulterado foi aceito');

  const tamperedIv = { ...env, iv: b64e(crypto.getRandomValues(new Uint8Array(12))) };
  let ivRejected = false;
  try { await secOpen(tamperedIv, pass); } catch (e) { ivRejected = true; }
  if (!ivRejected) throw new Error('tamper-iv: IV adulterado foi aceito');

  let invalidKdfRejected = false;
  try { await secOpen({ ...env, iter: 1 }, pass); } catch (e) { invalidKdfRejected = true; }
  if (!invalidKdfRejected) throw new Error('kdf-bounds: iteração inválida foi aceita');

  const salt2 = crypto.getRandomValues(new Uint8Array(16));
  const key2 = await secKey(pass, salt2, 250000);
  const envelope2 = JSON.parse(await secSeal(plain, key2, salt2, 250000));
  if (env.iv === envelope2.iv) throw new Error('iv-randomness: IV repetido');
  if (env.salt === envelope2.salt) throw new Error('salt-randomness: salt repetido');

  console.log('test79 OK (7 verificações)');
})().catch(e => { console.error('test79 FALHOU:', e.message); process.exitCode = 1; });
`, ctx);
