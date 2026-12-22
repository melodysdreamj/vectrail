// Signs a package with the app's key: node .github/sign.mjs <unsigned.zip> <signed.zip>
//
// LEAFEN_KEY is the key: what `leafen app key` writes, or a PKCS #8 key that
// LEAFEN_KEY_PASSPHRASE opens. `leafen app sign` reads the opened key through a
// pipe, so it is never in a file, and nothing here shows it. Leafen refuses a
// key that isn't the one the manifest names. LEAFEN is the path to leafen.
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const [unsigned, signed] = process.argv.slice(2);
const { LEAFEN_KEY: key, LEAFEN_KEY_PASSPHRASE: passphrase, LEAFEN: leafen = 'leafen', ...env } = process.env;

function opened() {
  if (key.trimStart().startsWith('{')) return key;
  let locked;
  try {
    locked = crypto.createPrivateKey({ key, format: 'pem', passphrase });
  } catch {
    throw new Error("LEAFEN_KEY_PASSPHRASE doesn't open LEAFEN_KEY");
  }
  const { x, d } = locked.export({ format: 'jwk' }), base64 = (text) => Buffer.from(text, 'base64url').toString('base64');
  return JSON.stringify({ algorithm: 'ed25519', publicKey: base64(x), privateKey: base64(d) });
}

// A pipe only this user can read, by its name in the file system.
async function pipe(text) {
  if (process.platform === 'win32') {
    const name = `\\\\.\\pipe\\leafen-sign-${crypto.randomUUID()}`;
    const server = net.createServer((socket) => socket.on('error', () => {}).end(text));
    await new Promise((resolve, reject) => server.on('error', reject).listen(name, resolve));
    return { name, close: () => server.close() };
  }
  const folder = mkdtempSync(path.join(os.tmpdir(), 'leafen-sign-')), name = path.join(folder, 'key');
  execFileSync('mkfifo', ['-m', '600', name]);
  writeFile(name, text).catch(() => {});
  return { name, close: () => rmSync(folder, { recursive: true }) };
}

if (!unsigned || !signed || !key) {
  console.error('usage: LEAFEN_KEY=<key> node .github/sign.mjs <unsigned.zip> <signed.zip>');
  process.exit(1);
}
try {
  const { name, close } = await pipe(opened());
  const code = await new Promise((resolve) => {
    const run = spawn(leafen, ['app', 'sign', unsigned, '--key', name, '-o', signed], { env, stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
    run.on('error', () => resolve(1)).on('close', resolve);
  });
  close();
  console.log(code === 0 ? `signed ${path.basename(signed)}` : 'not signed');
  process.exit(code === 0 ? 0 : 1);
} catch (problem) {
  console.error(problem.message);
  process.exit(1);
}
