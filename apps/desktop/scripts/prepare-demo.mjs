// Builds the local server (offline demo + shop server on this PC) that ships inside the Windows app (run from the repo after `pnpm install`):
//   demo/runtime/  the real API code + a small PostgreSQL (PGlite), bundled into runtime.mjs, plus the SQL migrations
//   demo/web/      the website as a small standalone server. It calls the API on its own address (/v1), because the
//                  runtime serves both through one port, and asks the computer whether it is the demo or the shop server.
// Usage: node apps/desktop/scripts/prepare-demo.mjs
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const desktop = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(desktop, '..', '..');
const api = join(root, 'apps', 'api');
const web = join(root, 'apps', 'web');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', ...opts });

// 1. API + database runtime
// Both parts live under demo/ so their node_modules folders are not at the top of what the installer copies
// (electron-builder leaves out a top-level node_modules folder in extra resources).
const rt = join(desktop, 'demo', 'runtime');
rmSync(rt, { recursive: true, force: true });
mkdirSync(rt, { recursive: true });
// esbuild through its JS API (not the command line), so the banner text is passed exactly on Windows too.
const esbuild = createRequire(join(api, 'package.json'))('esbuild');
esbuild.buildSync({
  entryPoints: [join(api, 'src', 'demo-runtime.ts')], bundle: true, platform: 'node', format: 'esm', target: 'node22',
  outfile: join(rt, 'runtime.mjs'), external: ['@electric-sql/*'], logLevel: 'info',
  banner: { js: 'import { createRequire as __zbCreateRequire } from "node:module"; const require = __zbCreateRequire(import.meta.url);' },
});
cpSync(join(root, 'db'), join(rt, 'db'), { recursive: true });
const pkg = JSON.parse(readFileSync(join(api, 'package.json'), 'utf8')).devDependencies;
writeFileSync(join(rt, 'package.json'), JSON.stringify({ name: 'zahi-bazaar-demo-runtime', private: true, type: 'module',
  dependencies: { '@electric-sql/pglite': pkg['@electric-sql/pglite'], '@electric-sql/pglite-socket': pkg['@electric-sql/pglite-socket'] } }, null, 2));
run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: rt });

// 2. Website for the demo and the shop server
const env = { ...process.env, NEXT_OUTPUT: 'standalone', NEXT_PUBLIC_API_URL: '', NEXT_PUBLIC_DEMO: 'auto', NEXT_TELEMETRY_DISABLED: '1' };
run('pnpm', ['--filter', './apps/web', 'exec', 'next', 'build'], { cwd: root, env });
const out = join(desktop, 'demo', 'web');
rmSync(out, { recursive: true, force: true });
cpSync(join(web, '.next', 'standalone'), out, { recursive: true, dereference: true });
const appDir = join(out, 'apps', 'web');
cpSync(join(web, '.next', 'static'), join(appDir, '.next', 'static'), { recursive: true });
if (existsSync(join(web, 'public'))) cpSync(join(web, 'public'), join(appDir, 'public'), { recursive: true, dereference: true });
console.log('Demo ready: demo/runtime and demo/web');
