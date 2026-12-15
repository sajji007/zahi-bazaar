// Removes the throwaway e2e customer (and only it) from the test database.
import postgres from 'postgres';
const phone = process.env.E2E_PHONE;
if (!/^0399\d{7}$/.test(phone ?? '')) throw new Error('refusing: not an e2e phone');
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  await sql.begin(async (tx) => {
    const users = await tx`SELECT id FROM users WHERE phone = ${phone} AND full_name = 'E2E check (auto removed)'`;
    for (const { id } of users) {
      for (const t of ['sessions', 'security_events', 'notification_preferences', 'notifications', 'user_roles', 'carts', 'addresses'])
        await tx.savepoint((sp) => sp.unsafe(`DELETE FROM ${t} WHERE user_id = $1`, [id])).catch(() => {});
      await tx.savepoint((sp) => sp`DELETE FROM audit_logs WHERE actor_id = ${id}`).catch(() => {});
      await tx`DELETE FROM users WHERE id = ${id}`;
    }
    console.log(`removed ${users.length} e2e account(s)`);
  });
} finally { await sql.end(); }
