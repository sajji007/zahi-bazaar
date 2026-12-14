import { createSql } from './client';
import { migrate } from './migrate';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is required'); process.exit(1); }
const sql = createSql(url, { max: 1 });
migrate(sql, { seed: process.env.SKIP_SEED !== '1' })
  .then((applied) => { console.log(applied.length ? `applied: ${applied.join(', ')}` : 'database is up to date'); })
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => sql.end());
