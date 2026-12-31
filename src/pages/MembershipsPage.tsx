import React, { useCallback, useEffect, useState } from 'react';
import { PauseCircle, RefreshCw, Upload, XCircle } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorBanner, LoadingSkeleton, StatusLabel } from '../components/ui/StateViews';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../services/api';
import type { MembershipPeriod, MembershipPlan } from '../types';
import { formatCurrency, formatShortDate } from '../utils/format';

interface MembershipsPayload {
  memberships: MembershipPeriod[];
  planPrices: Record<MembershipPlan, number>;
  gracePeriodDays: number;
}

const SAMPLE_MEMBERS_CSV = `full_name,email,plan,start_date,expiry_date,payment_status,age,contact_consent
Jordan Blake,jordan.blake@example.com,Quarterly,2026-10-01,2026-12-30,Paid,31,true
Maya Lin,maya.lin@example.com,Monthly,2026-11-15,2026-12-15,Pending,27,false`;

export const MembershipsPage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<MembershipsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'upcoming' | 'expired' | 'frozen' | 'all'>('upcoming');

  const [freezeTarget, setFreezeTarget] = useState<MembershipPeriod | null>(null);
  const [freezeStart, setFreezeStart] = useState(new Date().toISOString().slice(0, 10));
  const [freezeEnd, setFreezeEnd] = useState('');
  const [freezeReason, setFreezeReason] = useState('Travel pause');

  const [renewTarget, setRenewTarget] = useState<MembershipPeriod | null>(null);
  const [renewPlan, setRenewPlan] = useState<MembershipPlan>('Monthly');

  const [cancelTarget, setCancelTarget] = useState<MembershipPeriod | null>(null);
  const [cancelReason, setCancelReason] = useState('Schedule change');

  const [importOpen, setImportOpen] = useState(false);
  const [importKind, setImportKind] = useState<'members' | 'attendance'>('members');
  const [csvText, setCsvText] = useState(SAMPLE_MEMBERS_CSV);
  const [importResult, setImportResult] = useState<{ imported: number; duplicatesSkipped: number; errors: Array<{ rowNumber: number; reason: string }> } | null>(null);

  const canManage = user?.role === 'admin' || user?.role === 'manager';

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<MembershipsPayload>('/memberships');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load memberships.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = (data?.memberships ?? []).filter((p) => {
    if (tab === 'upcoming') return p.renewalOutcome === 'Pending' && p.status !== 'Frozen' && (p.daysUntilExpiry ?? 99) >= 0 && (p.daysUntilExpiry ?? 99) <= 21;
    if (tab === 'expired') return p.status === 'Expired' || p.renewalOutcome === 'Churned' || (p.renewalOutcome === 'Pending' && (p.daysUntilExpiry ?? 1) < 0);
    if (tab === 'frozen') return p.status === 'Frozen' || p.freezes.length > 0;
    return true;
  });

  const handleFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freezeTarget) return;
    try {
      await apiRequest(`/memberships/${freezeTarget.id}/freeze`, {
        method: 'POST',
        body: JSON.stringify({ startDate: freezeStart, endDate: freezeEnd || freezeStart, reason: freezeReason }),
      });
      setFreezeTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to freeze plan.');
    }
  };

  const handleRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    try {
      await apiRequest(`/memberships/${renewTarget.id}/renew`, {
        method: 'POST',
        body: JSON.stringify({ plan: renewPlan }),
      });
      setRenewTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to renew plan.');
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    try {
      await apiRequest(`/memberships/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      setCancelTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to cancel plan.');
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportResult(null);
    try {
      const res = await apiRequest<{ imported: number; duplicatesSkipped: number; errors: Array<{ rowNumber: number; reason: string }> }>('/import', {
        method: 'POST',
        body: JSON.stringify({ kind: importKind, csvText }),
      });
      setImportResult(res);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'CSV import failed.');
    }
  };

  return (
    <Layout
      headerAction={
        canManage ? (
          <button
            type="button"
            onClick={() => { setImportResult(null); setImportOpen(true); }}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-blue-700 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import CSV
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {/* Plan Overview Strip */}
        {data && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Membership plan catalog">
            {(['Monthly', 'Quarterly', 'Half-yearly', 'Yearly'] as MembershipPlan[]).map((plan) => {
              const count = data.memberships.filter((p) => p.plan === plan && p.renewalOutcome === 'Pending').length;
              return (
                <div key={plan} className="rounded-xl border border-slate-200 bg-white px-5 py-4">
                  <p className="text-xs font-medium text-slate-500">{plan}</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(data.planPrices[plan])}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{count} active period(s)</p>
                </div>
              );
            })}
          </section>
        )}

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {[
              { id: 'upcoming', label: 'Upcoming Renewals' },
              { id: 'expired', label: 'Expired & Churned' },
              { id: 'frozen', label: 'Frozen Plans' },
              { id: 'all', label: 'All Periods' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {data && (
            <p className="text-xs text-slate-500">Grace period: <span className="font-mono font-medium text-slate-800">{data.gracePeriodDays} days</span></p>
          )}
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

        {loading && !data ? (
          <LoadingSkeleton rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No plan periods in this view"
            description="Switch tabs above to inspect other membership lifecycles."
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Member</th>
                    <th className="px-3 py-3 font-semibold">Plan</th>
                    <th className="px-3 py-3 font-semibold">Window</th>
                    <th className="px-3 py-3 font-semibold">Payment</th>
                    <th className="px-3 py-3 font-semibold">Status / Outcome</th>
                    <th className="px-3 py-3 font-semibold text-right">Fee</th>
                    <th className="px-5 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.slice(0, 80).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{p.memberName}</p>
                        <p className="text-slate-500 font-mono">{p.memberCode}</p>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{p.plan}</td>
                      <td className="px-3 py-3 tabular-nums text-slate-600 whitespace-nowrap">
                        {formatShortDate(p.startDate)} → {formatShortDate(p.endDate)}
                      </td>
                      <td className="px-3 py-3"><StatusLabel status={p.paymentStatus} /></td>
                      <td className="px-3 py-3">
                        <StatusLabel status={p.renewalOutcome === 'Pending' ? p.status : p.renewalOutcome} />
                        {p.freezes.length > 0 && (
                          <span className="ml-1.5 text-slate-500">({p.freezes.length} freeze)</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900">{formatCurrency(p.price)}</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {p.renewalOutcome === 'Pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => { setRenewTarget(p); setRenewPlan(p.plan); }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" aria-hidden="true" />
                              Renew
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFreezeTarget(p);
                                const today = new Date();
                                const end = new Date(today);
                                end.setDate(today.getDate() + 14);
                                setFreezeStart(today.toISOString().slice(0, 10));
                                setFreezeEnd(end.toISOString().slice(0, 10));
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 cursor-pointer"
                            >
                              <PauseCircle className="h-3 w-3" aria-hidden="true" />
                              Freeze
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(p)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                <XCircle className="h-3 w-3" aria-hidden="true" />
                                Cancel
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Closed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Freeze Modal */}
      <Modal open={Boolean(freezeTarget)} title="Freeze Membership Plan" subtitle={freezeTarget?.memberName} onClose={() => setFreezeTarget(null)}>
        <form onSubmit={handleFreeze} className="space-y-4">
          <p className="text-xs text-slate-600">Approved freeze days automatically pause inactivity churn scoring and extend the plan expiry date.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="frz-start" className="block text-xs font-semibold text-slate-700 mb-1">Start date</label>
              <input id="frz-start" type="date" required value={freezeStart} onChange={(e) => setFreezeStart(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="frz-end" className="block text-xs font-semibold text-slate-700 mb-1">End date</label>
              <input id="frz-end" type="date" required value={freezeEnd} onChange={(e) => setFreezeEnd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="frz-reason" className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
            <input id="frz-reason" value={freezeReason} onChange={(e) => setFreezeReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setFreezeTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer">Apply Freeze</button>
          </div>
        </form>
      </Modal>

      {/* Renew Modal */}
      <Modal open={Boolean(renewTarget)} title="Record Membership Renewal" subtitle={renewTarget?.memberName} onClose={() => setRenewTarget(null)}>
        <form onSubmit={handleRenew} className="space-y-4">
          <p className="text-xs text-slate-600">Marks the current period as Renewed, starts a new period, and resolves open expiry/churn alerts for this member.</p>
          <div>
            <label htmlFor="rnw-plan" className="block text-xs font-semibold text-slate-700 mb-1">Renewal plan</label>
            <select id="rnw-plan" value={renewPlan} onChange={(e) => setRenewPlan(e.target.value as MembershipPlan)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option>Monthly</option>
              <option>Quarterly</option>
              <option>Half-yearly</option>
              <option>Yearly</option>
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setRenewTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer">Confirm Renewal</button>
          </div>
        </form>
      </Modal>

      {/* Cancel Modal */}
      <Modal open={Boolean(cancelTarget)} title="Cancel Membership" subtitle={cancelTarget?.memberName} onClose={() => setCancelTarget(null)}>
        <form onSubmit={handleCancel} className="space-y-4">
          <div>
            <label htmlFor="cnl-reason" className="block text-xs font-semibold text-slate-700 mb-1">Cancellation reason</label>
            <input id="cnl-reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCancelTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">Keep Active</button>
            <button type="submit" className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer">Confirm Cancellation</button>
          </div>
        </form>
      </Modal>

      {/* CSV Import Modal */}
      <Modal open={importOpen} title="Import & Validate CSV Data" subtitle="Duplicate protection and row-level validation enabled." onClose={() => setImportOpen(false)} size="lg">
        <form onSubmit={handleImport} className="space-y-4">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
            <button
              type="button"
              onClick={() => { setImportKind('members'); setCsvText(SAMPLE_MEMBERS_CSV); setImportResult(null); }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${importKind === 'members' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Members
            </button>
            <button
              type="button"
              onClick={() => { setImportKind('attendance'); setCsvText('member_code,date,check_in_time,check_out_time\nGG-1001,2026-12-20,07:15,08:10'); setImportResult(null); }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${importKind === 'attendance' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Check-ins
            </button>
          </div>
          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            aria-label="CSV content"
            className="w-full rounded-lg border border-slate-300 font-mono text-xs p-3"
          />
          {importResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
              <p className="font-semibold text-slate-900">
                Imported: {importResult.imported} · Duplicates skipped: {importResult.duplicatesSkipped} · Errors: {importResult.errors.length}
              </p>
              {importResult.errors.map((err, i) => (
                <p key={i} className="text-red-700">Row {err.rowNumber}: {err.reason}</p>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setImportOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">Close</button>
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer">Validate & Import</button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
};
