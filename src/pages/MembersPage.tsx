import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Edit2, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorBanner, LoadingSkeleton, RiskLabel, StatusLabel } from '../components/ui/StateViews';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../services/api';
import type {
  AlertRecord,
  AttendanceRecord,
  ChurnPrediction,
  FollowUpRecord,
  FollowUpStatus,
  Member,
  MembershipPeriod,
  MembershipPlan,
  PaymentStatus,
  ReminderChannel,
} from '../types';
import { formatPercent, formatShortDate } from '../utils/format';

interface MemberDetailPayload {
  member: Member;
  periods: MembershipPeriod[];
  attendance: AttendanceRecord[];
  prediction: ChurnPrediction | null;
  followUps: FollowUpRecord[];
  alerts: AlertRecord[];
}

const EMPTY_FORM = {
  fullName: '',
  email: '',
  phone: '',
  age: 28,
  gender: 'Prefer not to say' as Member['gender'],
  address: '',
  plan: 'Monthly' as MembershipPlan,
  membershipStartDate: new Date().toISOString().slice(0, 10),
  paymentStatus: 'Paid' as PaymentStatus,
  emergencyContact: '',
  notes: '',
  contactConsent: true,
  preferredChannel: 'Email' as ReminderChannel,
};

export const MembersPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [planFilter, setPlanFilter] = useState('All');

  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [detail, setDetail] = useState<MemberDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Follow-up inline state inside profile modal
  const [flwStatus, setFlwStatus] = useState<FollowUpStatus>('Contacted');
  const [flwNotes, setFlwNotes] = useState('');
  const [flwChannel, setFlwChannel] = useState<ReminderChannel>('Phone Call');
  const [flwMessage, setFlwMessage] = useState<string | null>(null);

  const canDelete = user?.role === 'admin' || user?.role === 'manager';

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'All') qs.set('status', statusFilter);
      if (planFilter !== 'All') qs.set('plan', planFilter);
      const res = await apiRequest<{ members: Member[] }>(`/members?${qs.toString()}`);
      setMembers(res.members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load members.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, planFilter]);

  useEffect(() => {
    void fetchMembers();
  }, [fetchMembers]);

  useEffect(() => {
    if (searchParams.get('add') === '1') {
      openAdd();
      searchParams.delete('add');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAdd = () => {
    setEditingMember(null);
    setForm({ ...EMPTY_FORM, membershipStartDate: new Date().toISOString().slice(0, 10) });
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (m: Member) => {
    setEditingMember(m);
    setForm({
      fullName: m.fullName,
      email: m.email,
      phone: m.phone,
      age: m.age,
      gender: m.gender,
      address: m.address,
      plan: m.plan,
      membershipStartDate: m.membershipStartDate,
      paymentStatus: m.paymentStatus,
      emergencyContact: m.emergencyContact,
      notes: m.notes,
      contactConsent: m.contactConsent,
      preferredChannel: m.preferredChannel,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingMember) {
        await apiRequest(`/members/${editingMember.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiRequest('/members', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setFormOpen(false);
      await fetchMembers();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save member.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/members/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await fetchMembers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete member.');
      setDeleteTarget(null);
    }
  };

  const openProfile = async (m: Member) => {
    setDetailLoading(true);
    setFlwMessage(null);
    setFlwChannel(m.preferredChannel);
    try {
      const res = await apiRequest<MemberDetailPayload>(`/members/${m.id}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load member profile.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleLogFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setFlwMessage(null);
    try {
      await apiRequest('/follow-ups', {
        method: 'POST',
        body: JSON.stringify({
          memberId: detail.member.id,
          status: flwStatus,
          channel: flwChannel,
          notes: flwNotes,
        }),
      });
      setFlwNotes('');
      setFlwMessage('Follow-up recorded.');
      const refreshed = await apiRequest<MemberDetailPayload>(`/members/${detail.member.id}`);
      setDetail(refreshed);
    } catch (err) {
      setFlwMessage(err instanceof ApiError ? err.message : 'Failed to log follow-up.');
    }
  };

  return (
    <Layout
      headerAction={
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Member
        </button>
      }
    >
      <div className="space-y-5">
        {/* Toolbar */}
        <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, email, or phone…"
              aria-label="Search members"
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by membership status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
            >
              {['All', 'Active', 'Expiring Soon', 'Inactive', 'Expired', 'Frozen', 'Cancelled'].map((s) => (
                <option key={s} value={s}>{s === 'All' ? 'All Statuses' : s}</option>
              ))}
            </select>
            <select
              aria-label="Filter by membership plan"
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
            >
              {['All', 'Monthly', 'Quarterly', 'Half-yearly', 'Yearly'].map((p) => (
                <option key={p} value={p}>{p === 'All' ? 'All Plans' : p}</option>
              ))}
            </select>
            <span className="text-xs text-slate-500 pl-2 tabular-nums">{members.length} members</span>
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void fetchMembers()} />}

        {loading ? (
          <LoadingSkeleton rows={7} />
        ) : members.length === 0 ? (
          <EmptyState
            title="No matching members"
            description="Adjust your search or filters, or register a new gym member."
            actionLabel="Add Member"
            onAction={openAdd}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Member</th>
                    <th className="px-3 py-3 font-semibold">Plan</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Payment</th>
                    <th className="px-3 py-3 font-semibold">Expiry</th>
                    <th className="px-3 py-3 font-semibold">Churn Risk</th>
                    <th className="px-3 py-3 font-semibold">Consent</th>
                    <th className="px-5 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{m.fullName}</p>
                        <p className="text-slate-500 font-mono">{m.memberCode} · {m.email}</p>
                      </td>
                      <td className="px-3 py-3 text-slate-700 whitespace-nowrap">{m.plan}</td>
                      <td className="px-3 py-3"><StatusLabel status={m.membershipStatus} /></td>
                      <td className="px-3 py-3"><StatusLabel status={m.paymentStatus} /></td>
                      <td className="px-3 py-3 tabular-nums text-slate-700 whitespace-nowrap">{formatShortDate(m.membershipExpiryDate)}</td>
                      <td className="px-3 py-3">
                        {m.prediction ? (
                          <div>
                            <RiskLabel risk={m.prediction.riskCategory} />
                            <span className="ml-1.5 font-mono tabular-nums text-slate-500">{formatPercent(m.prediction.probability)}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                        {m.contactConsent ? 'Granted' : 'Opted out'}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openProfile(m)}
                            aria-label={`View profile for ${m.fullName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            aria-label={`Edit ${m.fullName}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(m)}
                              aria-label={`Delete ${m.fullName}`}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Member Modal */}
      <Modal
        open={formOpen}
        title={editingMember ? `Edit ${editingMember.fullName}` : 'Add New Member'}
        subtitle={editingMember ? editingMember.memberCode : 'Member ID is generated automatically.'}
        onClose={() => setFormOpen(false)}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="m-name" className="block text-xs font-semibold text-slate-700 mb-1">Full name</label>
              <input id="m-name" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="m-email" className="block text-xs font-semibold text-slate-700 mb-1">Email address</label>
              <input id="m-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="m-phone" className="block text-xs font-semibold text-slate-700 mb-1">Phone number</label>
              <input id="m-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="m-age" className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                <input id="m-age" type="number" min={14} max={100} value={form.age} onChange={(e) => setForm({ ...form, age: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="m-gender" className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
                <select id="m-gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as Member['gender'] })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                  <option>Prefer not to say</option>
                </select>
              </div>
            </div>
            {!editingMember && (
              <>
                <div>
                  <label htmlFor="m-plan" className="block text-xs font-semibold text-slate-700 mb-1">Membership plan</label>
                  <select id="m-plan" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value as MembershipPlan })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                    <option>Monthly</option>
                    <option>Quarterly</option>
                    <option>Half-yearly</option>
                    <option>Yearly</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="m-start" className="block text-xs font-semibold text-slate-700 mb-1">Start date</label>
                  <input id="m-start" type="date" value={form.membershipStartDate} onChange={(e) => setForm({ ...form, membershipStartDate: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </>
            )}
            <div>
              <label htmlFor="m-pay" className="block text-xs font-semibold text-slate-700 mb-1">Payment status</label>
              <select id="m-pay" value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value as PaymentStatus })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option>Paid</option>
                <option>Pending</option>
                <option>Overdue</option>
              </select>
            </div>
            <div>
              <label htmlFor="m-chan" className="block text-xs font-semibold text-slate-700 mb-1">Preferred channel</label>
              <select id="m-chan" value={form.preferredChannel} onChange={(e) => setForm({ ...form, preferredChannel: e.target.value as ReminderChannel })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option>Email</option>
                <option>SMS</option>
                <option>Phone Call</option>
                <option>WhatsApp</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="m-address" className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
            <input id="m-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="m-emergency" className="block text-xs font-semibold text-slate-700 mb-1">Emergency contact</label>
            <input id="m-emergency" value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="m-notes" className="block text-xs font-semibold text-slate-700 mb-1">Additional notes</label>
            <textarea id="m-notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={form.contactConsent} onChange={(e) => setForm({ ...form, contactConsent: e.target.checked })} className="rounded border-slate-300" />
            <span>Member has granted direct outreach consent for renewal reminders.</span>
          </label>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer">
              {saving ? 'Saving…' : editingMember ? 'Save Changes' : 'Create Member'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete member record?"
        subtitle={deleteTarget ? `${deleteTarget.fullName} (${deleteTarget.memberCode})` : undefined}
        onClose={() => setDeleteTarget(null)}
      >
        <p className="text-sm text-slate-600">
          This permanently removes the member profile, plan history, attendance logs, predictions, alerts, and follow-up records.
        </p>
        <div className="flex justify-end gap-3 mt-6">
          <button type="button" onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            Cancel
          </button>
          <button type="button" onClick={() => void handleDelete()} className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer">
            Delete Member
          </button>
        </div>
      </Modal>

      {/* Member Profile & Retention Modal */}
      <Modal
        open={Boolean(detail) || detailLoading}
        title={detail ? detail.member.fullName : 'Loading profile…'}
        subtitle={detail ? `${detail.member.memberCode} · ${detail.member.email} · ${detail.member.phone}` : undefined}
        onClose={() => setDetail(null)}
        size="xl"
      >
        {detailLoading && !detail ? (
          <LoadingSkeleton rows={4} />
        ) : detail ? (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p className="mt-1"><StatusLabel status={detail.member.membershipStatus} /></p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Plan & Expiry</p>
                <p className="mt-1 font-medium text-slate-900">{detail.member.plan} · {formatShortDate(detail.member.membershipExpiryDate)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Churn Risk</p>
                <p className="mt-1">
                  {detail.prediction ? (
                    <>
                      <RiskLabel risk={detail.prediction.riskCategory} />{' '}
                      <span className="font-mono text-xs text-slate-600">{formatPercent(detail.prediction.probability)}</span>
                    </>
                  ) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Outreach Consent</p>
                <p className="mt-1 font-medium text-slate-900">{detail.member.contactConsent ? `Yes (${detail.member.preferredChannel})` : 'Opted out'}</p>
              </div>
            </div>

            {detail.prediction && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">Prediction Factors & Suggested Action</h3>
                <p className="text-xs text-slate-600 mb-3">{detail.prediction.suggestedAction}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {detail.prediction.contributingFactors.map((f) => (
                    <div key={f.label} className="rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{f.label}</span>
                        <span className={`font-mono font-medium ${f.impact === 'high' ? 'text-red-700' : f.impact === 'medium' ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {f.valueDisplay}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600">{f.explanation}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Record Staff Follow-up */}
            <form onSubmit={handleLogFollowUp} className="rounded-lg border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Record Staff Follow-up</h3>
                {flwMessage && <span className="text-xs font-medium text-emerald-700">{flwMessage}</span>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select value={flwStatus} onChange={(e) => setFlwStatus(e.target.value as FollowUpStatus)} aria-label="Follow-up status" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
                  <option>Not Contacted</option>
                  <option>Contacted</option>
                  <option>Follow-up Required</option>
                  <option>Renewal in Progress</option>
                  <option>Renewed</option>
                  <option>Not Interested</option>
                </select>
                <select value={flwChannel} onChange={(e) => setFlwChannel(e.target.value as ReminderChannel)} aria-label="Contact channel" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
                  <option>Email</option>
                  <option>SMS</option>
                  <option>Phone Call</option>
                  <option>WhatsApp</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={flwNotes}
                onChange={(e) => setFlwNotes(e.target.value)}
                placeholder="Notes from call or front-desk conversation…"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button type="submit" className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer">
                Save Follow-up
              </button>
            </form>

            {/* Follow-up & Plan History */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Retention History ({detail.followUps.length})</h3>
                <ul className="divide-y divide-slate-100 border-t border-slate-200">
                  {detail.followUps.slice(0, 5).map((f) => (
                    <li key={f.id} className="py-2">
                      <p className="font-medium text-slate-900"><StatusLabel status={f.status} /> · {formatShortDate(f.contactDate)}</p>
                      <p className="text-slate-600 mt-0.5">{f.notes || 'No notes'}</p>
                    </li>
                  ))}
                  {detail.followUps.length === 0 && <li className="py-3 text-slate-500">No follow-ups logged yet.</li>}
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 mb-2">Plan Periods ({detail.periods.length})</h3>
                <ul className="divide-y divide-slate-100 border-t border-slate-200">
                  {detail.periods.slice(0, 5).map((p) => (
                    <li key={p.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{p.plan}</p>
                        <p className="text-slate-500 tabular-nums">{formatShortDate(p.startDate)} → {formatShortDate(p.endDate)}</p>
                      </div>
                      <StatusLabel status={p.renewalOutcome === 'Pending' ? p.status : p.renewalOutcome} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </Layout>
  );
};
