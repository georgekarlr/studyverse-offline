// Launch from the Offline root. The two existing Git checkouts can be anywhere.
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { stdin, stdout } from 'node:process';

const guide = fileURLToPath(new URL('.', import.meta.url));
const action = process.argv[2];
const actions = new Set(['07', '09', 'worker-recovery', 'worker-open', 'worker-binary',
  'worker-pause', 'client-binary', 'client-open', 'client-pause']);
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const offline = realpathSync(git(guide, 'rev-parse', '--show-toplevel'));
function requireRoot(root, file) {
  if (!existsSync(join(root, file)) || realpathSync(git(root, 'rev-parse', '--show-toplevel')) !== root)
    throw Error('Choose the Git project root containing ' + file);
}
async function main() {
  if (!actions.has(action)) throw Error('Copy one command from 07, 09 or 23.');
  requireRoot(offline, 'src/marketplace/releasePolicy.ts');
  const io = createInterface({ input: stdin, output: stdout });
  async function ask(label) {
    const value = (await io.question(label + ' > ')).trim();
    if (!value) throw Error('No value entered. Stopped.');
    return value;
  }
  try {
    const client = action.startsWith('client-');
    let cwd = offline;
    if (!client) {
      const path = (await ask('Backend folder from git rev-parse --show-toplevel')).replace(/^["']|["']$/g, '');
      if (!isAbsolute(path)) throw Error('Paste the full local backend folder path.');
      cwd = realpathSync(path);
      requireRoot(cwd, 'src/offline-game-marketplace/release-policy.ts');
    }
    const script = action === '07' ? 'apply-worker.mjs' : 'release-source.mjs';
    const args = [fileURLToPath(new URL(script, import.meta.url))];
    const env = { ...process.env };
    console.log('Local destination', cwd);
    if (action === '07') {
      if (git(cwd, 'status', '--porcelain')) throw Error('Backend has local changes. Preserve them before task 07.');
      env.GAME_STAGING_BYTES = await ask('Temporary bytes per account');
      env.GAME_UPLOAD_LIMIT = await ask('Maximum outstanding uploads');
      env.GAME_DOWNLOAD_LIMIT = await ask('Maximum active downloads');
      env.GAME_METER_SHA256 = await ask('game_locked_meter definition SHA-256 from 04');
    } else {
      const file = action === '09' ? 'wrangler.jsonc' : client
        ? 'src/marketplace/releasePolicy.ts' : 'src/offline-game-marketplace/release-policy.ts';
      if (git(cwd, 'status', '--porcelain', '--', file))
        throw Error('Preserve the existing changes to ' + file + ' before continuing.');
      if (action === '09') {
        env.GAME_HYPERDRIVE_ID = await ask('Dedicated maintenance Hyperdrive configuration ID');
        args.push('binding');
      } else {
        if (await ask('Enter ' + action + ' to prepare this local release change') !== action)
          throw Error('Stage did not match. Stopped.');
        env.GAME_AUTHORIZED_STAGE = action;
        args.push(action);
      }
    }
    io.close();
    execFileSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
    console.log('Review the changed files in your IDE. Nothing was committed, pushed or deployed.');
  } finally {
    io.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
