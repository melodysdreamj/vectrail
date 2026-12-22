// Tries sign.mjs with keys made up on the spot: node .github/trial.mjs
//
// It builds a copy of the app that names a made-up key, then signs it with that
// key as `leafen app key` writes one and as a locked PKCS #8 key. A wrong
// passphrase and another key must be refused.
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.dirname(import.meta.dirname), leafen = process.env.LEAFEN || 'leafen';
const folder = mkdtempSync(path.join(os.tmpdir(), 'leafen-trial-')), app = path.join(folder, 'app'), unsigned = path.join(folder, 'unsigned.zip');
const manifest = path.join(app, 'leafen-service-app.json');

function keys() {
  const { privateKey } = crypto.generateKeyPairSync('ed25519'), jwk = privateKey.export({ format: 'jwk' });
  const base64 = (text) => Buffer.from(text, 'base64url').toString('base64');
  return {
    fingerprint: crypto.createHash('sha256').update(Buffer.from(jwk.x, 'base64url')).digest('hex'),
    plain: JSON.stringify({ algorithm: 'ed25519', publicKey: base64(jwk.x), privateKey: base64(jwk.d) }),
    locked: privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: 'made up' }),
  };
}

let failed = 0;
function sign(what, key, passphrase, works) {
  const signed = path.join(folder, `${what.replaceAll(' ', '-')}.zip`);
  const run = spawnSync(process.execPath, [path.join(root, '.github', 'sign.mjs'), unsigned, signed], {
    env: { ...process.env, LEAFEN_KEY: key, LEAFEN_KEY_PASSPHRASE: passphrase }, encoding: 'utf8', timeout: 60000,
  });
  const right = (run.status === 0 && existsSync(signed)) === works && !`${run.stdout}${run.stderr}`.includes(key);
  if (!right) failed = 1;
  console.log(`${right ? 'ok  ' : 'FAIL'}  ${what}: ${works ? 'signed' : 'refused'}`, right ? '' : `(exit ${run.status}) ${run.stderr}`);
}

try {
  const mine = keys(), other = keys();
  cpSync(root, app, { recursive: true, filter: (from) => !['.git', 'dist', 'workers'].includes(path.relative(root, from)) });
  const told = JSON.parse(readFileSync(manifest, 'utf8'));
  told.developer.keyFingerprint = mine.fingerprint;
  writeFileSync(manifest, JSON.stringify(told, null, 2));
  execFileSync(leafen, ['app', 'build', app, '-o', unsigned], { stdio: ['ignore', 'ignore', 'inherit'] });
  sign('a plain key', mine.plain, '', true);
  sign('a locked key', mine.locked, 'made up', true);
  sign('a wrong passphrase', mine.locked, 'another', false);
  sign('another key', other.plain, '', false);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
process.exit(failed);
