'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { ReauthBox } from '@/components/admin';

type Role = { code: string; name_en: string; is_system: boolean; requires_mfa: boolean; permissions: string[] };
export default function Roles() {
  const { data, error, reload } = useApi<{ roles: Role[]; permissions: { code: string; description?: string; group_name?: string }[] }>('/admin/roles');
  const [f, setF] = useState({ code: '', nameEn: '', requiresMfa: true, permissions: [] as string[] });
  const [staff, setStaff] = useState({ userId: '', role: '', cityId: '' });
  const act = useAction();
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Roles & permissions</h1>
      <ReauthBox />
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>Role</th><th>Permissions</th></tr></thead><tbody>
        {data?.roles.map((r) => <tr key={r.code}><td><b>{r.name_en}</b> <code className="muted">{r.code}</code> {r.is_system && <span className="badge gray">system (locked)</span>} {r.requires_mfa && <span className="badge red">MFA</span>}</td>
          <td className="muted">{r.permissions.join(', ')}</td></tr>)}
      </tbody></table>
      <div className="two">
        <div className="card"><h3 style={{ marginTop: 0 }}>New custom role</h3>
          <label>Code (lowercase_with_underscores)</label><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
          <label>Name</label><input value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} />
          <label><input type="checkbox" checked={f.requiresMfa} onChange={(e) => setF({ ...f, requiresMfa: e.target.checked })} /> Require two-step verification</label>
          <label>Permissions</label>
          <div style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--zb-border)', borderRadius: 8, padding: 8 }}>
            {data?.permissions.map((p) => <label key={p.code} style={{ fontWeight: 400, margin: 0 }}><input type="checkbox" checked={f.permissions.includes(p.code)}
              onChange={(e) => setF({ ...f, permissions: e.target.checked ? [...f.permissions, p.code] : f.permissions.filter((x) => x !== p.code) })} /> {p.code}</label>)}
          </div>
          <p><button className="btn" onClick={() => act.run(() => api('/admin/roles', { method: 'POST', body: f }), 'Role created').then(reload)}>Create role</button></p>
        </div>
        <div className="card"><h3 style={{ marginTop: 0 }}>Give a role to a staff member</h3>
          <label>User ID</label><input value={staff.userId} onChange={(e) => setStaff({ ...staff, userId: e.target.value })} />
          <label>Role</label><select value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}><option value="">—</option>{data?.roles.map((r) => <option key={r.code}>{r.code}</option>)}</select>
          <label>City ID (for City Managers)</label><input value={staff.cityId} onChange={(e) => setStaff({ ...staff, cityId: e.target.value })} />
          <p><button className="btn" onClick={() => act.run(() => api(`/admin/staff/${staff.userId}/roles`, { method: 'POST', body: { roleCode: staff.role, cityId: staff.cityId || null } }), 'Updated')}>Save</button></p>
        </div>
      </div>
    </div>
  );
}
