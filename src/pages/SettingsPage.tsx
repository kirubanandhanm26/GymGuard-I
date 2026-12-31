import React, { useCallback, useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { ErrorBanner, LoadingSkeleton } from '../components/ui/StateViews';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../services/api';
import type { GymSettings, SafeUser, UserRole } from '../types';

export const SettingsPage: React.FC = () => {
  const { user, updateCurrentUser } = useAuth();
  const [settings, setSettings] = useState<GymSettings | null>(null);
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [profileName, setProfileName] = useState(user?.name ?? '');
  const [notifPrefs, setNotifPrefs] = useState(
    user?.notificationPrefs ?? { highRiskAlerts: true, expiryAlerts: true, dailySummary: false }
  );
  const [storageMode, setStorageMode] = useState<'mongodb_atlas' | 'disconnected' | 'local_json'>('mongodb_atlas');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';
  const canEditGym = isAdmin || user?.role === 'manager';

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        settings: GymSettings;
        currentUser: SafeUser | null;
        storage?: 'mongodb_atlas' | 'disconnected' | 'local_json';
      }>('/settings');
      setSettings(res.settings);
      if (res.storage) {
        setStorageMode(res.storage);
      }
      if (res.currentUser) {
        setProfileName(res.currentUser.name);
        setNotifPrefs(res.currentUser.notificationPrefs);
      }
      if (isAdmin) {
        const uRes = await apiRequest<{ users: SafeUser[] }>('/users');
        setUsers(uRes.users);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const saveGymSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setNotice(null);
    setError(null);
    try {
      const res = await apiRequest<{ settings: GymSettings }>('/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      setNotice('Gym profile and rule thresholds saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save gym settings.');
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      const res = await apiRequest<{ user: SafeUser }>('/settings/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: profileName, notificationPrefs: notifPrefs }),
      });
      updateCurrentUser(res.user);
      setNotice('Profile and notification preferences updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update profile.');
    }
  };

  const changeRole = async (targetId: string, role: UserRole) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/users/${targetId}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      setNotice('User role updated.');
      await loadSettings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to change user role.');
    }
  };

  const handleResetDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ membersCount: number }>('/settings/reset-demo', { method: 'POST' });
      setNotice(`Sample dataset refreshed (${res.membersCount} members). User accounts were preserved.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reset sample data.');
    }
  };

  return (
    <Layout>
      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6 max-w-4xl">
          {error && <ErrorBanner message={error} onRetry={() => void loadSettings()} />}
          {notice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              {notice}
            </div>
          )}

          {/* Gym Profile & Rule Thresholds */}
          {settings && (
            <form onSubmit={saveGymSettings} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Gym Profile & Retention Thresholds</h2>
                <p className="text-xs text-slate-500 mt-0.5">Configure gym contact details, expiry warnings, and churn labeling grace window.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="s-gym" className="block text-xs font-semibold text-slate-700 mb-1">Gym name</label>
                  <input id="s-gym" disabled={!canEditGym} value={settings.gymName} onChange={(e) => setSettings({ ...settings, gymName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
                </div>
                <div>
                  <label htmlFor="s-loc" className="block text-xs font-semibold text-slate-700 mb-1">Branch location</label>
                  <input id="s-loc" disabled={!canEditGym} value={settings.branchLocation} onChange={(e) => setSettings({ ...settings, branchLocation: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
                </div>
                <div>
                  <label htmlFor="s-email" className="block text-xs font-semibold text-slate-700 mb-1">Contact email</label>
                  <input id="s-email" disabled={!canEditGym} value={settings.contactEmail} onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
                </div>
                <div>
                  <label htmlFor="s-phone" className="block text-xs font-semibold text-slate-700 mb-1">Contact phone</label>
                  <input id="s-phone" disabled={!canEditGym} value={settings.contactPhone} onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
                </div>
                <div>
                  <label htmlFor="s-grace" className="block text-xs font-semibold text-slate-700 mb-1">Grace period (days)</label>
                  <input id="s-grace" type="number" min={0} max={60} disabled={!canEditGym} value={settings.gracePeriodDays} onChange={(e) => setSettings({ ...settings, gracePeriodDays: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50" />
                </div>
                <div>
                  <label htmlFor="s-warn" className="block text-xs font-semibold text-slate-700 mb-1">Expiry warning window (days)</label>
                  <input id="s-warn" type="number" min={3} max={45} disabled={!canEditGym} value={settings.expiryWarningDays} onChange={(e) => setSettings({ ...settings, expiryWarningDays: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canEditGym}
                  checked={settings.reminderAutoSchedule}
                  onChange={(e) => setSettings({ ...settings, reminderAutoSchedule: e.target.checked })}
                />
                <span>Automatically queue one logical reminder per expiry/risk event when contact consent is granted.</span>
              </label>
              {canEditGym && (
                <div className="pt-2">
                  <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer">
                    Save Gym Settings
                  </button>
                </div>
              )}
            </form>
          )}

          {/* User Profile & Notification Preferences */}
          <form onSubmit={saveProfile} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Your Profile & Notifications</h2>
              <p className="text-xs text-slate-500 mt-0.5">{user?.email} · Role: <span className="capitalize font-medium text-slate-800">{user?.role}</span></p>
            </div>
            <div className="max-w-sm">
              <label htmlFor="u-name" className="block text-xs font-semibold text-slate-700 mb-1">Display name</label>
              <input id="u-name" value={profileName} onChange={(e) => setProfileName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={notifPrefs.highRiskAlerts} onChange={(e) => setNotifPrefs({ ...notifPrefs, highRiskAlerts: e.target.checked })} />
                <span>High churn risk alerts</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={notifPrefs.expiryAlerts} onChange={(e) => setNotifPrefs({ ...notifPrefs, expiryAlerts: e.target.checked })} />
                <span>Upcoming membership expiry alerts</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={notifPrefs.dailySummary} onChange={(e) => setNotifPrefs({ ...notifPrefs, dailySummary: e.target.checked })} />
                <span>Daily retention summary preference</span>
              </label>
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer">
              Update Profile
            </button>
          </form>

          {/* Security & Role Management (Admin Only) */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Security & Role Management</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sessions use in-memory signed JWT tokens and salted scrypt password hashing. Active database:{' '}
                <span className="font-medium text-slate-700">
                  {storageMode === 'mongodb_atlas'
                    ? 'MongoDB Atlas (PyMongo)'
                    : storageMode === 'disconnected'
                      ? 'MongoDB not connected'
                      : 'Local JSON storage'}
                </span>
                .
              </p>
            </div>
            {isAdmin && users.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">User</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-slate-900">{u.name}</p>
                          <p className="text-slate-500">{u.email}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            onChange={(e) => void changeRole(u.id, e.target.value as UserRole)}
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            <option value="admin">Admin</option>
                            <option value="manager">Manager</option>
                            <option value="staff">Staff</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {isAdmin && (
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
                <p className="text-xs text-slate-600">Reload the deterministic 12-month sample gym history (accounts stay intact).</p>
                <button
                  type="button"
                  onClick={() => void handleResetDemo()}
                  className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Reset Sample Data
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
};
