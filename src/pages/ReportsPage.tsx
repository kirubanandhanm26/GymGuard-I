import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { Layout } from '../components/Layout';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/ui/StateViews';
import { apiRequest, ApiError } from '../services/api';
import { downloadCsv } from '../utils/format';

const REPORT_TYPES = [
  { id: 'registrations', label: 'Member Registration' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'memberships', label: 'Membership' },
  { id: 'expiry', label: 'Membership Expiry' },
  { id: 'churn', label: 'Rule-Based Churn Analysis' },
  { id: 'retention', label: 'Member Retention' },
  { id: 'followups', label: 'Staff Follow-up' },
];

interface ReportPayload {
  title: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
}

export const ReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState('registrations');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      const res = await apiRequest<ReportPayload>(`/reports/${reportType}?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load report.');
    } finally {
      setLoading(false);
    }
  }, [reportType, startDate, endDate]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExport = () => {
    if (!data || data.rows.length === 0) return;
    downloadCsv(`gymguard-${reportType}-report.csv`, data.columns, data.rows);
  };

  // Build quick distribution chart from whichever categorical column exists
  const chartData = React.useMemo(() => {
    if (!data || data.rows.length === 0) return [];
    const groupCol =
      data.columns.includes('riskCategory') ? 'riskCategory'
        : data.columns.includes('status') ? 'status'
          : data.columns.includes('plan') ? 'plan'
            : data.columns[0];
    const counts = new Map<string, number>();
    data.rows.forEach((r) => {
      const k = String(r[groupCol] ?? 'Other');
      counts.set(k, (counts.get(k) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([label, count]) => ({ label, count }))
      .slice(0, 8);
  }, [data]);

  return (
    <Layout
      headerAction={
        <button
          type="button"
          onClick={handleExport}
          disabled={!data || data.rows.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Export CSV
        </button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="flex flex-wrap gap-1.5">
            {REPORT_TYPES.map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => setReportType(rt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  reportType === rt.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input type="date" aria-label="Start date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
            <span className="text-xs text-slate-400">to</span>
            <input type="date" aria-label="End date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
          </div>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => void loadReport()} />}

        {loading ? (
          <LoadingSkeleton rows={6} />
        ) : data && data.rows.length > 0 ? (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900">{data.title}</h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">{data.rows.length} record(s)</span>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Records" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      {data.columns.map((col) => (
                        <th key={col} className="px-4 py-3 font-semibold capitalize whitespace-nowrap">
                          {col.replace(/([A-Z])/g, ' $1')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        {data.columns.map((col) => (
                          <td key={col} className="px-4 py-2.5 text-slate-700 whitespace-nowrap tabular-nums">
                            {String(row[col] ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <EmptyState title="No records match this date range" description="Adjust or clear the date range filter to view report data." />
        )}
      </div>
    </Layout>
  );
};
