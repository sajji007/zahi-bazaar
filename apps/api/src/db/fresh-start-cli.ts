// DATABASE_URL=… MODE=count | run  SETUP_HASH=…  CONFIRM="START FROM ZERO"
import { createSql } from './client';
import { counts, freshStart } from './fresh-start';
import type { Db } from '../env';
const { DATABASE_URL: url, MODE: mode, SETUP_HASH: hash, CONFIRM: confirm } = process.env;
if (!url) { console.error('DATABASE_URL is required'); process.exit(1); }
const sql = createSql(url, { max: 1 }), show = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join('  ');
(async () => {
  if (mode !== 'run') { console.log(`COUNT  ${show(await counts(sql as unknown as Db))}`); return; }
  if (confirm !== 'START FROM ZERO') throw new Error('Not confirmed; nothing was changed');
  const r = await freshStart(sql, hash ?? ''); console.log(`BEFORE  ${show(r.before)}\nAFTER   ${show(r.after)}\nFRESH START DONE`);
})().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => sql.end());
