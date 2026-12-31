import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import { Layout } from '../components/Layout';
import { ErrorBanner, LoadingSkeleton, RiskLabel, StatusLabel } from '../components/ui/StateViews';
import { apiRequest, ApiError } from '../services/api';
import type { DashboardPayload } from '../types';
import { formatDateTime, formatPercent, formatShortDate } from '../utils/format';

const PLAN_COLORS = ['#4f46e5', '#2563eb', '#0d9488', '#64748b'];
const RISK_COLORS: Record<string, string> = {
  'Low Risk': '#16a34a',
  'Medium Risk': '#d97706',
  'High Risk': '#dc2626',
};
const STATUS_COLORS: Record<string, string> = {
  Active: '#16a34a',
  'Expiring Soon': '#d97706',
  Inactive: '#64748b',
  Expired: '#dc2626',
  Frozen: '#2563eb',
  Cancelled: '#94a3b8',
};

export const DashboardPage: React.FC = () => {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attendanceView, setAttendanceView] = useState<'monthly' | 'daily'>('daily');

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiRequest<DashboardPayload>('/dashboard');
      setData(payload);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  const headerAction = (
    <Link
      to="/members?add=1"
      className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-blue-700 transition-colors whitespace-nowrap shrink-0"
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      Add Member
    </Link>
  );

  return (
    <Layout headerAction={headerAction}>
      {loading && !data ? (
        <LoadingSkeleton rows={8} />
      ) : error ? (
        <ErrorBanner message={error} onRetry={() => void fetchDashboard()} />
      ) : data ? (
        <div className="space-y-6">
          {/* Context Line */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              <span>Engine: Rule-Based Engine</span>
              <span className="mx-2 text-slate-300">·</span>
              <span>Last scored: {formatDateTime(data.summary.lastPredictionRunAt)}</span>
              <span className="mx-2 text-slate-300">·</span>
              <span>{data.summary.labelledOutcomesCount} labelled renewal outcomes</span>
            </p>
            <button
              type="button"
              onClick={() => void fetchDashboard()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>

          {/* 8 Summary KPI Cards */}
          <section className="grid grid-cols-2 md:grid-cols-4 gap-4" aria-label="Key metrics">
            {[
              { label: 'Total Members', value: data.summary.totalMembers, sub: `${data.summary.frozenMembers} frozen` },
              { label: 'Active Members', value: data.summary.activeMembers, sub: 'In good standing', tone: 'text-emerald-700' },
              { label: 'Inactive Members', value: data.summary.inactiveMembers, sub: 'Extended visit gap' },
              { label: 'Expired Memberships', value: data.summary.expiredMembers, sub: 'Past plan end date', tone: 'text-red-700' },
              { label: "Today's Attendance", value: data.summary.todayAttendance, sub: 'Check-ins logged today' },
              { label: 'Expiring Soon', value: data.summary.expiringSoonMembers, sub: 'Within warning window', tone: 'text-amber-700' },
              { label: 'High Churn Risk', value: data.summary.highChurnRisk, sub: 'Needs staff follow-up', tone: 'text-red-700' },
              {
                label: 'Renewal Rate',
                value: data.summary.renewalRate !== null ? `${data.summary.renewalRate}%` : 'Pending',
                sub: data.summary.renewalRate !== null ? 'From closed plan periods' : 'Insufficient closed data',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-slate-200 bg-white px-5 py-4"
              >
                <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${kpi.tone ?? 'text-slate-900'}`}>
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
              </div>
            ))}
          </section>

          {/* Charts Row 1 */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Attendance Trends</h2>
                  <p className="text-xs text-slate-500">Observed check-ins from member logs</p>
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setAttendanceView('daily')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      attendanceView === 'daily' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    14 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttendanceView('monthly')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      attendanceView === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    6 Months
                  </button>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={
                      attendanceView === 'daily'
                        ? data.charts.dailyAttendance.map((d) => ({ label: d.date, checkIns: d.checkIns }))
                        : data.charts.monthlyAttendance.map((m) => ({ label: m.month, checkIns: m.checkIns }))
                    }
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="checkIns" name="Check-ins" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">Membership Renewal Trends</h2>
                <p className="text-xs text-slate-500">Renewed vs non-renewed plan periods by month</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.renewalTrends} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="renewed" name="Renewed" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="churned" name="Non-Renewed" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Charts Row 2 */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Monthly Registrations</h2>
              <p className="text-xs text-slate-500 mb-3">New member sign-ups</p>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.monthlyRegistrations} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748b' }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="registrations" name="Sign-ups" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Churn Risk Distribution</h2>
              <p className="text-xs text-slate-500 mb-3">Predicted tiers across members</p>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie isAnimationActive={false} data={data.charts.riskDistribution} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={2}>
                      {data.charts.riskDistribution.map((entry) => (
                        <Cell key={entry.name} fill={RISK_COLORS[entry.name] ?? '#64748b'} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Membership Plans</h2>
              <p className="text-xs text-slate-500 mb-3">Active plan mix</p>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie isAnimationActive={false} data={data.charts.planDistribution} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={2}>
                      {data.charts.planDistribution.map((entry, idx) => (
                        <Cell key={entry.name} fill={PLAN_COLORS[idx % PLAN_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Member Status</h2>
              <p className="text-xs text-slate-500 mb-3">Current subscription states</p>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie isAnimationActive={false} data={data.charts.statusDistribution} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={2}>
                      {data.charts.statusDistribution.map((entry) => (
                        <Cell key={entry.name} fill={STATUS_COLORS[entry.name] ?? '#64748b'} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Operational Tables */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* High-Risk Members */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">High-Risk Members</h2>
                <Link to="/predictions" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                  View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">Member</th>
                      <th className="px-3 py-2.5 font-semibold">Risk</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Prob.</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.lists.highRiskMembers.map((p) => (
                      <tr key={p.memberId} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-slate-900">{p.memberName}</p>
                          <p className="text-slate-500 font-mono">{p.memberCode} · {p.attendancePattern}</p>
                        </td>
                        <td className="px-3 py-3"><RiskLabel risk={p.riskCategory} /></td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">{formatPercent(p.probability)}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-slate-600">{formatShortDate(p.membershipExpiryDate)}</td>
                      </tr>
                    ))}
                    {data.lists.highRiskMembers.length === 0 && (
                      <tr><td colSpan={4} className="px-5 py-6 text-center text-slate-500">No high-risk members currently flagged.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Upcoming Membership Expiry */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Upcoming Membership Expiry</h2>
                <Link to="/memberships" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                  Manage <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">Member</th>
                      <th className="px-3 py-2.5 font-semibold">Plan</th>
                      <th className="px-3 py-2.5 font-semibold">Payment</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Expires</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.lists.upcomingExpiry.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-slate-900">{m.fullName}</p>
                          <p className="text-slate-500 font-mono">{m.memberCode}</p>
                        </td>
                        <td className="px-3 py-3 text-slate-700">{m.plan}</td>
                        <td className="px-3 py-3"><StatusLabel status={m.paymentStatus} /></td>
                        <td className="px-5 py-3 text-right tabular-nums text-slate-700">{formatShortDate(m.membershipExpiryDate)}</td>
                      </tr>
                    ))}
                    {data.lists.upcomingExpiry.length === 0 && (
                      <tr><td colSpan={4} className="px-5 py-6 text-center text-slate-500">No memberships expiring in the next 21 days.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Alerts */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Recent Alerts</h2>
                <Link to="/alerts" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                  Open Alerts <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <ul className="divide-y divide-slate-100">
                {data.lists.recentAlerts.map((a) => (
                  <li key={a.id} className="px-5 py-3 text-xs flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {a.memberName} <span className="font-normal text-slate-500">· {a.alertType}</span>
                      </p>
                      <p className="mt-0.5 text-slate-600 line-clamp-1">{a.description}</p>
                    </div>
                    <RiskLabel risk={a.riskLevel} />
                  </li>
                ))}
                {data.lists.recentAlerts.length === 0 && (
                  <li className="px-5 py-6 text-center text-xs text-slate-500">All alerts resolved.</li>
                )}
              </ul>
            </div>

            {/* Recent Staff Follow-ups & Registrations */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Recent Staff Follow-ups</h2>
                <Link to="/predictions" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                  Retention Queue <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <ul className="divide-y divide-slate-100">
                {data.lists.recentFollowUps.map((f) => (
                  <li key={f.id} className="px-5 py-3 text-xs flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        {f.memberName} <span className="font-normal text-slate-500">· {f.channel} · {formatShortDate(f.contactDate)}</span>
                      </p>
                      <p className="mt-0.5 text-slate-600 line-clamp-1">{f.notes || 'Follow-up logged'}</p>
                    </div>
                    <StatusLabel status={f.status} />
                  </li>
                ))}
                {data.lists.recentFollowUps.length === 0 && (
                  <li className="px-5 py-6 text-center text-xs text-slate-500">No follow-ups recorded yet.</li>
                )}
              </ul>
            </div>
          </section>

          {/* Row 3: Recent Registrations & Recent Attendance */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Recent Member Registrations</h2>
              </div>
              <ul className="divide-y divide-slate-100">
                {data.lists.recentRegistrations.map((m) => (
                  <li key={m.id} className="px-5 py-3 text-xs flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-slate-900">{m.fullName}</p>
                      <p className="text-slate-500 font-mono">{m.memberCode} · {m.plan}</p>
                    </div>
                    <div className="text-right">
                      <StatusLabel status={m.membershipStatus} />
                      <p className="text-slate-500 tabular-nums mt-0.5">{formatShortDate(m.joiningDate)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Recent Attendance</h2>
                <Link to="/attendance" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                  Log Check-in <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <ul className="divide-y divide-slate-100">
                {data.lists.recentAttendance.map((a) => (
                  <li key={a.id} className="px-5 py-3 text-xs flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-slate-900">{a.memberName}</p>
                      <p className="text-slate-500 font-mono">{a.memberCode} · {a.source}</p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-slate-900 font-medium">{a.checkInTime}{a.checkOutTime ? ` → ${a.checkOutTime}` : ''}</p>
                      <p className="text-slate-500 mt-0.5">{formatShortDate(a.date)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      ) : null}
    </Layout>
  );
};
