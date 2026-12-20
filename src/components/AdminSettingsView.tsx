import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { AppUser, Category, UserRole } from '../lib/types';
import { authFetch } from '../lib/firebase';

interface AdminSettingsViewProps {
  currentUserId: number;
  categories: Category[];
  onCategoriesChanged: () => void;
}

export function AdminSettingsView({
  currentUserId,
  categories,
  onCategoriesChanged,
}: AdminSettingsViewProps) {
  const [subTab, setSubTab] = useState<'users' | 'categories'>('users');
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New user form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('agent');
  const [newDept, setNewDept] = useState('Billing');

  // New category form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catSla, setCatSla] = useState(24);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/users');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load users.');
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          role: newRole,
          department: newDept.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create user.');
      setNewName('');
      setNewEmail('');
      await loadUsers();
      flash('Account pre-provisioned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed.');
    }
  };

  const handleUpdateUser = async (id: number, patch: Record<string, unknown>) => {
    setError(null);
    try {
      const res = await authFetch(`/api/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed.');
      await loadUsers();
      flash('User updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: catName.trim(),
          description: catDesc.trim(),
          defaultSlaHours: catSla,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add category.');
      setCatName('');
      setCatDesc('');
      onCategoriesChanged();
      flash('Category created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed.');
    }
  };

  const handleDeleteCategory = async (id: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/categories/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete category.');
      onCategoriesChanged();
      flash('Category deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Administration
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage support agents, customer access, and ticket categories with SLA targets.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'users'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Users &amp; roles
          </button>
          <button
            type="button"
            onClick={() => setSubTab('categories')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'categories'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Categories &amp; SLAs
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {subTab === 'users' ? (
        <>
          <form
            onSubmit={handleCreateUser}
            className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label htmlFor="u-name" className="block text-xs text-slate-600 mb-1">
                Full name
              </label>
              <input
                id="u-name"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Maya Patel"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="u-email" className="block text-xs text-slate-600 mb-1">
                Google email
              </label>
              <input
                id="u-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="maya@company.com"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="u-role" className="block text-xs text-slate-600 mb-1">
                Role
              </label>
              <select
                id="u-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="agent">Support Agent</option>
                <option value="admin">Administrator</option>
                <option value="customer">Customer</option>
              </select>
            </div>
            <div>
              <label htmlFor="u-dept" className="block text-xs text-slate-600 mb-1">
                Department
              </label>
              <input
                id="u-dept"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add account</span>
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {loading ? (
              <div className="p-8 text-sm text-slate-500">Loading users...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-3 px-4 font-medium">User</th>
                      <th className="py-3 px-4 font-medium">Role</th>
                      <th className="py-3 px-4 font-medium">Department</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{u.name}</p>
                          <p className="text-xs text-slate-500">{u.email}</p>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Role for ${u.name}`}
                            value={u.role}
                            onChange={(e) =>
                              handleUpdateUser(u.id, { role: e.target.value })
                            }
                            className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                          >
                            <option value="customer">Customer</option>
                            <option value="agent">Agent</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">{u.department}</td>
                        <td className="py-3 px-4 text-xs">
                          <span className={u.isActive ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                            {u.isActive ? 'Active' : 'Deactivated'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {u.id !== currentUserId ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateUser(u.id, { isActive: !u.isActive })
                              }
                              className="text-xs font-medium text-slate-700 hover:text-indigo-700 cursor-pointer"
                            >
                              {u.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">You</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <form
            onSubmit={handleCreateCategory}
            className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label htmlFor="c-name" className="block text-xs text-slate-600 mb-1">
                Category name
              </label>
              <input
                id="c-name"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Security"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="c-desc" className="block text-xs text-slate-600 mb-1">
                Description
              </label>
              <input
                id="c-desc"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Account security & SSO enquiries"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="c-sla" className="block text-xs text-slate-600 mb-1">
                Default SLA (hours)
              </label>
              <input
                id="c-sla"
                type="number"
                min={1}
                max={720}
                value={catSla}
                onChange={(e) => setCatSla(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add category</span>
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                  <th className="py-3 px-4 font-medium text-right">SLA target</th>
                  <th className="py-3 px-4 font-medium text-right">Tickets</th>
                  <th className="py-3 px-4 font-medium text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{c.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{c.description}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-right text-slate-700">
                      {c.defaultSlaHours}h
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-right text-slate-700">
                      {c.ticketCount ?? 0}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        aria-label={`Delete ${c.name}`}
                        onClick={() => handleDeleteCategory(c.id)}
                        className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
