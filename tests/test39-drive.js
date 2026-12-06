'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const drive = fs.readFileSync('native/drive.js', 'utf8');
const extras = fs.readFileSync('src/extras.js', 'utf8');
const app = fs.readFileSync('src/app.js', 'utf8');
const init = fs.readFileSync('src/init.js', 'utf8');
const bundle = fs.readFileSync('www/index.html', 'utf8');

// OAuth and credential boundaries.
assert.match(drive, /code_challenge_method: 'S256'/);
assert.match(drive, /https:\/\/www\.googleapis\.com\/auth\/drive\.file/);
assert.match(drive, /SEC\.set\('g-refresh', r\.data\.refresh_token\)/);
assert.match(drive, /savedProfile\.sub/);
assert.match(drive, /G\.profile = savedProfile && typeof savedProfile === 'object' \? \{ email: String\(savedProfile\.email \|\| ''\), name: String\(savedProfile\.name \|\| ''\) \} : null/);
assert.match(drive, /await SEC\.del\('g-refresh'\)/);
assert.doesNotMatch(app.slice(app.indexOf('function backupText()'), app.indexOf('async function backupTextReady()')), /g-refresh|refresh_token|access_token|client_secret|private_key|authorization/i);

// A possibly accepted upload is never replayed automatically over a second transport.
assert.match(drive, /url\.startsWith\(UP\).*drv_uncertain/s);
assert.match(drive, /appProperties has \{ key='gluxoFingerprint' and value=/);
assert.match(drive, /meta\.appProperties = \{ gluxoFingerprint: fp, gluxoBackup: '1' \}/);
assert.match(extras, /appProperties: fp \? \{ gluxoFingerprint: fp \} : undefined/);
assert.match(extras, /gluxo-backup-.*getSeconds\(\).*suffix/);

// Only confirmed Drive responses update the successful timestamp; errors retain explicit states.
assert.match(extras, /if \(!up \|\| !up\.id\) throw/);
assert.match(extras, /markDriveBackup\(d\.lastFileId\)/);
for (const state of ['cancelled', 'interrupted', 'auth', 'permission', 'network', 'storage']) assert.ok(extras.includes(`'${state}'`), `missing status ${state}`);
assert.match(init, /driveAttemptStatus === 'sending'[\s\S]*?driveAttemptStatus = 'interrupted'/);
assert.match(extras, /async function markBackupImported\(\)/);
assert.match(extras, /Backup importado\/restaurado/);
assert.match(app, /markBackupImported\(\)/);
assert.match(extras, /Não foi possível concluir a operação no Google Drive/);

// Generated bundle must contain the exact updated native Drive module and backup idempotency flow.
assert.ok(bundle.includes(drive.trim()));
assert.match(bundle, /drv_uncertain/);
assert.match(bundle, /appProperties: fp \? \{ gluxoFingerprint: fp \} : undefined/);
console.log('ETAPA 3.9: 23 verificações direcionadas aprovadas.');
