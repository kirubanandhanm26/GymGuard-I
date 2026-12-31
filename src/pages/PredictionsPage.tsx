import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, Search } from 'lucide-react';
import { Layout } from '../components/Layout';
import { Modal } from '../components/ui/Modal';
import { ErrorBanner, LoadingSkeleton, RiskLabel } from '../components/ui/StateViews';
import { apiRequest, ApiError } from '../services/api';
import type { ChurnPrediction, FollowUpStatus, MLModelEvaluation } from '../types';
import { formatDateTime, formatPercent, formatShortDate } from '../utils/format';

interface PredictionsPayload {
  summary: {
    totalAnalyzed: number;
    lowRisk: number;
    mediumRisk: number;
    highRisk: number;
    decliningAttendance: number;
    approachingExpiry: number;
    lastUpdatedAt: string | null;
  };
  evaluation: MLModelEvaluation | null;
  predictions: ChurnPrediction[];
}

export const PredictionsPage: React.FC = () => {
  const [data, setData] = useState<PredictionsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [gracePeriodDays, setGracePeriodDays] = useState(14);
  const [selectedPred, setSelectedPred] = useState<ChurnPrediction | null>(null);

  const [flwStatus, setFlwStatus] = useState<FollowUpStatus>('Contacted');
  const [flwNotes, setFlwNotes] = useState('');
  const [flwSaved, setFlwSaved] = useState<string | null>(null);

  const loadPredictions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (riskFilter !== 'All') qs.set('risk', riskFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest<PredictionsPayload>(`/predictions?${qs.toString()}`);
      setData(res);
      if (res.evaluation) setGracePeriodDays(res.evaluation.gracePeriodDays);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load churn predictions.');
    } finally {
      setLoading(false);
    }
  }, [riskFilter, search]);

  useEffect(() => {
    void loadPredictions();
  }, [loadPredictions]);

  const handleRunModel = async (minLabelsOverride?: number) => {
    setRunning(true);
    setError(null);
    try {
      await apiRequest('/predictions/run', {
        method: 'POST',
        body: JSON.stringify({
          gracePeriodDays,
          minimumLabelsRequired: minLabelsOverride ?? 20,
        }),
      });
      await loadPredictions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to run churn pipeline.');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPred) return;
    setFlwSaved(null);
    try {
      await apiRequest('/follow-ups', {
        method: 'POST',
        body: JSON.stringify({
          memberId: selectedPred.memberId,
          status: flwStatus,
          notes: flwNotes,
        }),
      });
      setFlwNotes('');
      setFlwSaved('Follow-up logged to member retention history.');
    } catch (err) {
      setFlwSaved(err instanceof ApiError ? err.message : 'Could not save follow-up.');
    }
  };

  const evalData = data?.evaluation;
  const comparisonChart =
    evalData?.mlMetrics && evalData?.baselineMetrics
      ? [
          { metric: 'Precision', model: evalData.mlMetrics.precision, baseline: evalData.baselineMetrics.precision },
          { metric: 'Recall', model: evalData.mlMetrics.recall, baseline: evalData.baselineMetrics.recall },
          { metric: 'F1 Score', model: evalData.mlMetrics.f1, baseline: evalData.baselineMetrics.f1 },
          { metric: 'PR-AUC', model: evalData.mlMetrics.prAuc, baseline: evalData.baselineMetrics.prAuc },
        ]
      : [];

  const riskChart = data
    ? [
        { name: 'Low Risk', value: data.summary.lowRisk, color: '#16a34a' },
        { name: 'Medium Risk', value: data.summary.mediumRisk, color: '#d97706' },
        { name: 'High Risk', value: data.summary.highRisk, color: '#dc2626' },
      ]
    : [];

  return (
    <Layout
      headerAction={
        <div className="flex items-center gap-2">
          <select
            aria-label="Grace period days"
            value={gracePeriodDays}
            onChange={(e) => setGracePeriodDays(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
          >
            <option value={7}>7d grace</option>
            <option value={14}>14d grace</option>
            <option value={30}>30d grace</option>
          </select>
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRunModel()}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white hover:from-indigo-700 hover:to-blue-700 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${running ? 'animate-spin' : ''}`} aria-hidden="true" />
            {running ? 'Running…' : 'Run Rules'}
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {error && <ErrorBanner message={error} onRetry={() => void loadPredictions()} />}

        {loading && !data ? (
          <LoadingSkeleton rows={7} />
        ) : data ? (
          <>
            {/* Summary Metrics */}
            <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {[
                { label: 'Analyzed', value: data.summary.totalAnalyzed },
                { label: 'Low Risk', value: data.summary.lowRisk, tone: 'text-emerald-700' },
                { label: 'Medium Risk', value: data.summary.mediumRisk, tone: 'text-amber-700' },
                { label: 'High Risk', value: data.summary.highRisk, tone: 'text-red-700' },
                { label: 'Declining Visits', value: data.summary.decliningAttendance },
                { label: 'Expiring ≤14d', value: data.summary.approachingExpiry },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
                  <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                  <p className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${kpi.tone ?? 'text-slate-900'}`}>
                    {kpi.value}
                  </p>
                </div>
              ))}
            </section>

            {/* Rule-Based Engine Summary Card */}
            {evalData && (
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{evalData.modelName}</h2>
                    <p className="mt-1 text-xs text-slate-600">
                      Rule evaluation date: {formatShortDate(evalData.cutoffDate)} · Grace period: {evalData.gracePeriodDays} days · Last updated: {formatDateTime(evalData.evaluatedAt)}
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 md:text-right">
                    <p>Mode: <span className="font-semibold text-slate-900">Rule-Based Engine</span></p>
                    <p className="mt-0.5">Historical records: <span className="font-mono">{evalData.totalLabelledPeriods}</span></p>
                  </div>
                </div>

                <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 p-4 text-xs text-indigo-950">
                  <p className="font-semibold">Predefined business rules active (no AI model training)</p>
                  <p className="mt-1">
                    {evalData.fallbackReason ||
                      'Churn risk is calculated using configurable rules for inactivity days, declining attendance, upcoming expiry windows, overdue payments, and repeat renewals.'}
                  </p>
                </div>
              </section>
            )}

            {/* Risk Distribution + Feature Weights */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900 mb-1">Risk Tier Distribution</h2>
                <p className="text-xs text-slate-500 mb-3">Predicted non-renewal probability bands (frozen plans protected)</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie isAnimationActive={false} data={riskChart} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                        {riskChart.map((r) => (
                          <Cell key={r.name} fill={r.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900 mb-1">Configured Rule Weights</h2>
                <p className="text-xs text-slate-500 mb-3">Positive points increase churn risk score; negative points reduce it</p>
                {evalData?.featureWeights && evalData.featureWeights.length > 0 ? (
                  <div className="space-y-2.5 mt-4">
                    {evalData.featureWeights.slice(0, 6).map((fw) => {
                      const pct = Math.min(100, Math.abs(fw.weight) * 2.2);
                      return (
                        <div key={fw.feature} className="text-xs">
                          <div className="flex justify-between mb-1">
                            <span className="text-slate-700">{fw.label}</span>
                            <span className={`font-mono font-semibold tabular-nums ${fw.weight > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                              {fw.weight > 0 ? '+' : ''}{fw.weight} pts
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${fw.weight > 0 ? 'bg-red-500' : 'bg-emerald-500'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 py-8 text-center">Click Run Rules to display active rule weights.</p>
                )}
              </div>
            </section>

            {/* Member-wise Predictions Table */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit">
                  {['All', 'High Risk', 'Medium Risk', 'Low Risk'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRiskFilter(r)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        riskFilter === r ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search member…"
                    aria-label="Search predictions"
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Member</th>
                        <th className="px-3 py-3 font-semibold">Pattern</th>
                        <th className="px-3 py-3 font-semibold">Last Visit</th>
                        <th className="px-3 py-3 font-semibold">Expiry</th>
                        <th className="px-3 py-3 font-semibold">Risk Category</th>
                        <th className="px-3 py-3 font-semibold text-right">Prob.</th>
                        <th className="px-5 py-3 font-semibold text-right">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.predictions.map((p) => (
                        <tr key={p.memberId} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-slate-900">{p.memberName}</p>
                            <p className="text-slate-500 font-mono">{p.memberCode} · {p.plan}</p>
                          </td>
                          <td className="px-3 py-3 text-slate-700">{p.attendancePattern}</td>
                          <td className="px-3 py-3 tabular-nums text-slate-600">{formatShortDate(p.lastVisitDate)}</td>
                          <td className="px-3 py-3 tabular-nums text-slate-600">{formatShortDate(p.membershipExpiryDate)}</td>
                          <td className="px-3 py-3"><RiskLabel risk={p.riskCategory} /></td>
                          <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatPercent(p.probability)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => { setSelectedPred(p); setFlwSaved(null); }}
                              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                            >
                              Details & Action
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        ) : null}
      </div>

      {/* Prediction Explanation & Follow-up Modal */}
      <Modal
        open={Boolean(selectedPred)}
        title={selectedPred ? `${selectedPred.memberName} · Churn Analysis` : ''}
        subtitle={selectedPred ? `${selectedPred.memberCode} · ${selectedPred.riskCategory} (${formatPercent(selectedPred.probability)})` : undefined}
        onClose={() => setSelectedPred(null)}
        size="lg"
      >
        {selectedPred && (
          <div className="space-y-5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
              <p className="font-semibold text-slate-900">Recommended Retention Action</p>
              <p className="text-slate-700 text-sm">{selectedPred.suggestedAction}</p>
              <p className="text-slate-500">{selectedPred.consentNote}</p>
            </div>

            <div>
              <h3 className="font-semibold text-slate-900 mb-2">Contributing Factors</h3>
              <div className="space-y-2">
                {selectedPred.contributingFactors.map((f) => (
                  <div key={f.label} className="flex items-start justify-between gap-4 border-b border-slate-100 pb-2">
                    <div>
                      <p className="font-semibold text-slate-900">{f.label}</p>
                      <p className="text-slate-600">{f.explanation}</p>
                    </div>
                    <span className="font-mono font-semibold text-slate-800 whitespace-nowrap">{f.valueDisplay}</span>
                  </div>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveFollowUp} className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900">Log Staff Follow-up</h3>
                {flwSaved && <span className="text-emerald-700 font-medium">{flwSaved}</span>}
              </div>
              <select
                value={flwStatus}
                onChange={(e) => setFlwStatus(e.target.value as FollowUpStatus)}
                aria-label="Follow-up status"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option>Not Contacted</option>
                <option>Contacted</option>
                <option>Follow-up Required</option>
                <option>Renewal in Progress</option>
                <option>Renewed</option>
                <option>Not Interested</option>
              </select>
              <textarea
                rows={2}
                value={flwNotes}
                onChange={(e) => setFlwNotes(e.target.value)}
                placeholder="Record outreach notes and renewal outcome…"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setSelectedPred(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 cursor-pointer">Close</button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 cursor-pointer">Save Follow-up</button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </Layout>
  );
};
