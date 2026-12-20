import { useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import type { AppUser } from '../lib/types';
import { authFetch } from '../lib/firebase';

interface ProfileViewProps {
  user: AppUser;
  onUserUpdated: (user: AppUser) => void;
  onSignOut: () => void;
}

export function ProfileView({
  user,
  onUserUpdated,
  onSignOut,
}: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [department, setDepartment] = useState(user.department);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), department: department.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save profile.');
      onUserUpdated(data.user);
      setNotice('Profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Profile settings
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Manage your display name and account preferences.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col gap-4"
      >
        {error && (
          <div role="alert" className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
            {notice}
          </div>
        )}

        <div>
          <label htmlFor="p-email" className="block text-xs font-medium text-slate-600 mb-1">
            Signed-in email
          </label>
          <input
            id="p-email"
            disabled
            value={user.email}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
          />
        </div>

        <div>
          <label htmlFor="p-role" className="block text-xs font-medium text-slate-600 mb-1">
            Assigned role
          </label>
          <input
            id="p-role"
            disabled
            value={user.role.charAt(0).toUpperCase() + user.role.slice(1)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
          />
        </div>

        <div>
          <label htmlFor="p-name" className="block text-xs font-medium text-slate-700 mb-1">
            Display name
          </label>
          <input
            id="p-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
          />
        </div>

        {user.role !== 'customer' && (
          <div>
            <label htmlFor="p-dept" className="block text-xs font-medium text-slate-700 mb-1">
              Support department
            </label>
            <input
              id="p-dept"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
