import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, Plus, Search } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Modal } from '../components/ui/Modal';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/ui/StateViews';
import { apiRequest, ApiError } from '../services/api';
import type { AttendanceRecord, Member } from '../types';
import { formatShortDate } from '../utils/format';

interface AttendancePayload {
  records: AttendanceRecord[];
  total: number;
  irregularMembers: Array<{
    memberId: string;
    memberCode: string;
    memberName: string;
    lastVisitDate: string | null;
    daysInactive: number;
    visitsLast30d: number;
    declinePct: number;
    weeklyAvg: number;
  }>;
  trend: Array<{ date: string; checkIns: number }>;
}

export const AttendancePage: React.FC = () => {
  const [data, setData] = useState<AttendancePayload | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [checkInOpen, setCheckInOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [checkInDate, setCheckInDate] = useState(new Date().toISOString().slice(0, 10));
  const [checkInTime, setCheckInTime] = useState(new Date().toTimeString().slice(0, 5));
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ range });
      if (search.trim()) qs.set('search', search.trim());
      if (dateFilter) qs.set('date', dateFilter);
      const [att, mem] = await Promise.all([
        apiRequest<AttendancePayload>(`/attendance?${qs.toString()}`),
        apiRequest<{ members: Member[] }>('/members'),
      ]);
      setData(att);
      setMembers(mem.members);
      if (!selectedMemberId && mem.members.length > 0) setSelectedMemberId(mem.members[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load attendance records.');
    } finally {
      setLoading(false);
    }
  }, [range, search, dateFilter, selectedMemberId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMemberId) return;
    setSubmitting(true);
    try {
      await apiRequest('/attendance', {
        method: 'POST',
        body: JSON.stringify({ memberId: selectedMemberId, date: checkInDate, checkInTime }),
      });
      setCheckInOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record check-in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async (id: string) => {
    try {
      await apiRequest(`/attendance/${id}/checkout`, {
        method: 'PUT',
        body: JSON.stringify({ checkOutTime: new Date().toTimeString().slice(0, 5) }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record check-out.');
    }
  };

  return (
    <Layout
      headerAction={
        <button
          type="button"
          onClick={() => setCheckInOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-blue-700 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Record Check-in
        </button>
      }
    >
      <div className="space-y-6">
        {/* Filter Toolbar */}
        <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit">
            {(['daily', 'weekly', 'monthly'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  range === r ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member or ID…"
                aria-label="Search attendance"
                className="rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs w-56 focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter attendance by date"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
            />
            {dateFilter && (
              <button type="button" onClick={() => setDateFilter('')} className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer">
                Clear date
              </button>
            )}
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

        {loading && !data ? (
          <LoadingSkeleton rows={6} />
        ) : data ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900">Check-in Volume</h2>
                <p className="text-xs text-slate-500 mb-4">{data.total} attendance record(s) in current view</p>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.trend} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="checkIns" name="Check-ins" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900">Irregular Attendance</h2>
                <p className="text-xs text-slate-500 mb-3">14+ active days idle or 30%+ drop</p>
                <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {data.irregularMembers.slice(0, 8).map((im) => (
                    <li key={im.memberId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{im.memberName}</p>
                        <p className="text-slate-500 font-mono">{im.memberCode} · {im.visitsLast30d} visits / 30d</p>
                      </div>
                      <span className="font-mono font-semibold text-amber-700 whitespace-nowrap">{im.daysInactive}d gap</span>
                    </li>
                  ))}
                  {data.irregularMembers.length === 0 && (
                    <li className="py-6 text-center text-xs text-slate-500">All active members are attending regularly.</li>
                  )}
                </ul>
              </div>
            </div>

            {data.records.length === 0 ? (
              <EmptyState
                title="No attendance logs found"
                description="Try switching to Weekly or Monthly, or record a new member check-in."
                actionLabel="Record Check-in"
                onAction={() => setCheckInOpen(true)}
              />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Member</th>
                        <th className="px-3 py-3 font-semibold">Date</th>
                        <th className="px-3 py-3 font-semibold">Check-in</th>
                        <th className="px-3 py-3 font-semibold">Check-out</th>
                        <th className="px-3 py-3 font-semibold">Duration</th>
                        <th className="px-3 py-3 font-semibold">Source</th>
                        <th className="px-5 py-3 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.records.map((rec) => (
                        <tr key={rec.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-slate-900">{rec.memberName}</p>
                            <p className="text-slate-500 font-mono">{rec.memberCode}</p>
                          </td>
                          <td className="px-3 py-3 tabular-nums text-slate-700">{formatShortDate(rec.date)}</td>
                          <td className="px-3 py-3 font-mono tabular-nums text-slate-900">{rec.checkInTime}</td>
                          <td className="px-3 py-3 font-mono tabular-nums text-slate-600">{rec.checkOutTime ?? 'In gym'}</td>
                          <td className="px-3 py-3 tabular-nums text-slate-600">{rec.durationMinutes ? `${rec.durationMinutes} min` : '—'}</td>
                          <td className="px-3 py-3 text-slate-600">{rec.source}</td>
                          <td className="px-5 py-3 text-right">
                            {!rec.checkOutTime ? (
                              <button
                                type="button"
                                onClick={() => void handleCheckOut(rec.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Check out
                              </button>
                            ) : (
                              <span className="text-slate-400">Done</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>

      <Modal open={checkInOpen} title="Record Member Check-in" onClose={() => setCheckInOpen(false)}>
        <form onSubmit={handleCheckIn} className="space-y-4">
          <div>
            <label htmlFor="att-member" className="block text-xs font-semibold text-slate-700 mb-1">Member</label>
            <select
              id="att-member"
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.fullName} ({m.memberCode})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="att-date" className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input id="att-date" type="date" value={checkInDate} onChange={(e) => setCheckInDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="att-time" className="block text-xs font-semibold text-slate-700 mb-1">Check-in time</label>
              <input id="att-time" type="time" value={checkInTime} onChange={(e) => setCheckInTime(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCheckInOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" disabled={submitting} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer">
              {submitting ? 'Saving…' : 'Log Check-in'}
            </button>
          </div>
        </form>
      </Modal>
    </Layout>
  );
};
