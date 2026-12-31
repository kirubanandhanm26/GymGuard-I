import React from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import type { MembershipStatus, RiskCategory } from '../../types';

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading content">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-10 w-full rounded-md bg-slate-200/70 animate-pulse"
      />
    ))}
  </div>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div
    role="alert"
    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900"
  >
    <div className="flex items-start gap-3">
      <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
      <div>
        <p className="font-semibold text-red-900">Unable to load data</p>
        <p className="mt-0.5 text-red-700">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-2 self-start sm:self-center rounded-md border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Retry
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
    <Inbox className="h-8 w-8 text-slate-400 mb-3" aria-hidden="true" />
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    <p className="mt-1 max-w-sm text-sm text-slate-600">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const RiskLabel: React.FC<{ risk: RiskCategory }> = ({ risk }) => {
  const color =
    risk === 'High Risk'
      ? 'text-red-700'
      : risk === 'Medium Risk'
        ? 'text-amber-700'
        : 'text-emerald-700';
  return <span className={`font-semibold whitespace-nowrap ${color}`}>{risk}</span>;
};

export const StatusLabel: React.FC<{ status: MembershipStatus | string }> = ({ status }) => {
  const color =
    status === 'Active' || status === 'Renewed' || status === 'Paid' || status === 'Completed'
      ? 'text-emerald-700'
      : status === 'Expiring Soon' || status === 'Frozen' || status === 'Pending' || status === 'Follow-up Required' || status === 'Retrying'
        ? 'text-amber-700'
        : status === 'Expired' || status === 'Cancelled' || status === 'Overdue' || status === 'Failed' || status === 'Not Interested'
          ? 'text-red-700'
          : 'text-slate-600';
  return <span className={`font-medium whitespace-nowrap ${color}`}>{status}</span>;
};
