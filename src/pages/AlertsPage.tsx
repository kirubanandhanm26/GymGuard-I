import React, { useCallback, useEffect, useState } from 'react';
import { Check, CheckCheck, RefreshCw, RotateCcw } from 'lucide-react';
import { Layout } from '../components/Layout';
import { EmptyState, ErrorBanner, LoadingSkeleton, RiskLabel, StatusLabel } from '../components/ui/StateViews';
import { apiRequest, ApiError } from '../services/api';
import type { AlertRecord, ReminderRecord, ReminderStatus } from '../types';
import { formatDateTime, formatShortDate } from '../utils/format';

export const AlertsPage: React.FC = () => {
  const [tab, setTab] = useState<'active' | 'history' | 'reminders'>('active');
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [alRes, remRes] = await Promise.all([
        apiRequest<{ alerts: AlertRecord[]; unreadCount: number }>(`/alerts?includeResolved=${tab === 'history'}`),
        apiRequest<{ reminders: ReminderRecord[] }>('/reminders'),
      ]);
      setAlerts(alRes.alerts);
      setUnreadCount(alRes.unreadCount);
      setReminders(remRes.reminders);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSync = async () => {
    setSyncMessage(null);
    try {
      const res = await apiRequest<{ alertsAdded: number; remindersAdded: number }>('/alerts/sync', { method: 'POST' });
      setSyncMessage(`Sync complete · ${res.alertsAdded} new alert(s), ${res.remindersAdded} new reminder(s) (duplicates prevented).`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to sync alerts.');
    }
  };

  const updateAlert = async (id: string, patch: { read?: boolean; resolved?: boolean }) => {
    try {
      await apiRequest(`/alerts/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update alert.');
    }
  };

  const updateReminder = async (id: string, status: ReminderStatus, outcomeNote?: string) => {
    try {
      await apiRequest(`/reminders/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, outcomeNote }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update reminder.');
    }
  };

  return (
    <Layout
      headerAction={
        <button
          type="button"
          onClick={() => void handleSync()}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-blue-700 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Check for Alerts
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${tab === 'active' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Active Alerts ({unreadCount} unread)
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${tab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Alert History
            </button>
            <button
              type="button"
              onClick={() => setTab('reminders')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${tab === 'reminders' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Reminder Schedule ({reminders.length})
            </button>
          </div>
          {syncMessage && <p className="text-xs text-emerald-700 font-medium">{syncMessage}</p>}
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

        {loading ? (
          <LoadingSkeleton rows={6} />
        ) : tab === 'reminders' ? (
          reminders.length === 0 ? (
            <EmptyState title="No scheduled reminders" description="Run Check for Alerts to generate deduplicated, consent-checked reminders." />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Member</th>
                      <th className="px-3 py-3 font-semibold">Trigger</th>
                      <th className="px-3 py-3 font-semibold">Channel</th>
                      <th className="px-3 py-3 font-semibold">Consent</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 font-semibold">Scheduled</th>
                      <th className="px-5 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reminders.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-slate-900">{r.memberName}</p>
                          <p className="text-slate-500 font-mono">{r.memberCode}</p>
                        </td>
                        <td className="px-3 py-3 text-slate-700">{r.triggerType}</td>
                        <td className="px-3 py-3 text-slate-600">{r.channel}</td>
                        <td className="px-3 py-3 text-slate-600">{r.consentVerified ? 'Verified' : 'Opted out'}</td>
                        <td className="px-3 py-3">
                          <StatusLabel status={r.status} />
                          {r.retryCount > 0 && <span className="ml-1 text-slate-500">({r.retryCount}/{r.maxRetries})</span>}
                        </td>
                        <td className="px-3 py-3 tabular-nums text-slate-600">{formatShortDate(r.scheduledFor)}</td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {r.consentVerified && r.status !== 'Completed' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void updateReminder(r.id, 'Completed', 'Logged by staff after manual confirmation')}
                                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                Mark Sent
                              </button>
                              <button
                                type="button"
                                onClick={() => void updateReminder(r.id, 'Retrying', 'Retry queued')}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 cursor-pointer"
                                aria-label={`Retry reminder for ${r.memberName}`}
                                title="Retry reminder"
                              >
                                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">{r.consentVerified ? 'Logged' : 'Blocked'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : alerts.length === 0 ? (
          <EmptyState
            title="No alerts to display"
            description="All member risk and renewal conditions are currently resolved."
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {alerts.map((a) => (
              <div
                key={a.id}
                className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${a.read ? 'bg-white' : 'bg-indigo-50/30'}`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <RiskLabel risk={a.riskLevel} />
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-900">{a.alertType}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono text-slate-500">{a.memberCode}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900">{a.memberName}</p>
                  <p className="text-xs text-slate-600">{a.description}</p>
                  <p className="text-xs text-slate-400">
                    Created {formatDateTime(a.createdAt)}
                    {a.resolved && a.resolvedBy ? ` · Resolved by ${a.resolvedBy}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!a.read && !a.resolved && (
                    <button
                      type="button"
                      onClick={() => void updateAlert(a.id, { read: true })}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Mark Read
                    </button>
                  )}
                  {!a.resolved && (
                    <button
                      type="button"
                      onClick={() => void updateAlert(a.id, { resolved: true })}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
};
