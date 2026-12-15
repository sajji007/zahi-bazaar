// Removes the throwaway e2e customer (and only it) from the test database.
import postgres from 'postgres';
// Removes every account this check ever made (also one left by an earlier run): name + 0399 test number only.
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  await sql.begin(async (tx) => {
    const users = await tx`SELECT id FROM users WHERE phone LIKE '+92399%' AND full_name = 'E2E check (auto removed)'`;
    for (const { id } of users) {
      for (const t of ['sessions', 'security_events', 'notification_preferences', 'notifications', 'user_roles', 'carts', 'addresses'])
        await tx.savepoint((sp) => sp.unsafe(`DELETE FROM ${t} WHERE user_id = $1`, [id])).catch(() => {});
      await tx.savepoint((sp) => sp`DELETE FROM audit_logs WHERE actor_id = ${id}`).catch(() => {});
      // the test shop this account added (pending, no orders or products)
      for (const { id: sid } of await tx`SELECT id FROM sellers WHERE owner_user_id = ${id}`) {
        for (const t of ['stores', 'seller_delivery_settings', 'seller_documents', 'user_roles'])
          await tx.savepoint((sp) => sp.unsafe(`DELETE FROM ${t} WHERE seller_id = $1`, [sid])).catch(() => {});
        await tx.savepoint((sp) => sp`DELETE FROM audit_logs WHERE seller_id = ${sid}`).catch(() => {});
        await tx`DELETE FROM sellers WHERE id = ${sid}`;
      }
      await tx`DELETE FROM users WHERE id = ${id}`;
    }
    console.log(`removed ${users.length} e2e account(s)`);
  });
} finally { await sql.end(); }
