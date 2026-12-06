'use client';

import React, { useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

interface OverviewAnalytics {
  users: {
    total: number;
    active: number;
    suspended: number;
    banned: number;
    registrationTrends: Array<{ date: string; count: number }>;
  };
  assessments: {
    total: number;
    draft: number;
    active: number;
    completed: number;
    cancelled: number;
    expired: number;
    completionRatePercent: number;
    cancellationRatePercent: number;
  };
  religionCombinations: Array<{ code: string; count: number }>;
  languageUsage: Array<{ language: string; count: number }>;
  mostUsedQuestions: Array<{
    questionId: string;
    code: string;
    usageCount: number;
    promptPreview: string;
  }>;
  anonymousSharing: {
    revealedAnswerPreferences: number;
    pendingRequests: number;
    publishedReports: number;
  };
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<OverviewAnalytics>('/api/v1/analytics/overview')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <DashboardShell
      title="Overview & Platform Analytics"
      subtitle="Aggregated compatibility KPIs without exposing private answers or participant identities"
      requiredPermission="admin:read"
    >
      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading platform analytics...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {data && !loading && (
        <div className="space-y-6">
          {/* Primary KPI Cards */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Users"
              value={data.users.total}
              detail={`Active: ${data.users.active} · Suspended: ${data.users.suspended} · Banned: ${data.users.banned}`}
            />
            <StatCard
              label="Total Assessments"
              value={data.assessments.total}
              detail={`Active: ${data.assessments.active} · Completed: ${data.assessments.completed}`}
            />
            <StatCard
              label="Completion Rate"
              value={`${data.assessments.completionRatePercent}%`}
              detail={`Cancelled: ${data.assessments.cancelled} (${data.assessments.cancellationRatePercent}%) · Expired: ${data.assessments.expired}`}
            />
            <StatCard
              label="Anonymous Sharing"
              value={data.anonymousSharing.publishedReports}
              detail={`Pending requests: ${data.anonymousSharing.pendingRequests} · Revealed answer prefs: ${data.anonymousSharing.revealedAnswerPreferences}`}
            />
          </section>

          <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Language Usage */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">
                Language Usage
              </h2>
              <div className="mt-4 space-y-3">
                {data.languageUsage.map((item) => {
                  const pct =
                    data.users.total > 0
                      ? Math.round((item.count / data.users.total) * 100)
                      : 0;
                  return (
                    <div key={item.language}>
                      <div className="flex justify-between text-xs font-medium text-slate-700">
                        <span>{item.language}</span>
                        <span>
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-teal-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Religion Combinations */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">
                Religion Combinations
              </h2>
              {data.religionCombinations.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">
                  No assessment pairings recorded yet.
                </p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {data.religionCombinations.map((combo) => (
                    <div
                      key={combo.code}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"
                    >
                      <span className="font-medium text-slate-700">
                        {combo.code}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {combo.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Registration Trends */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">
                Registration Trends (Last 30 Active Days)
              </h2>
              {data.users.registrationTrends.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">
                  No registrations recorded yet.
                </p>
              ) : (
                <div className="mt-4 max-h-48 space-y-1.5 overflow-y-auto">
                  {data.users.registrationTrends.slice(-10).map((t) => (
                    <div
                      key={t.date}
                      className="flex items-center justify-between text-xs text-slate-700"
                    >
                      <span>{t.date}</span>
                      <span className="rounded bg-teal-50 px-2 py-0.5 font-semibold text-teal-800">
                        +{t.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Most-Used Standard Questions */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">
              Most-Used Standard Questions
            </h2>
            {data.mostUsedQuestions.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No question usage statistics available yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead>
                    <tr className="text-xs uppercase text-slate-500">
                      <th className="py-2 pr-4">Code</th>
                      <th className="py-2 pr-4">English Preview</th>
                      <th className="py-2 text-right">Usage Count</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.mostUsedQuestions.map((q) => (
                      <tr key={q.questionId}>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-700">
                          {q.code}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-800">
                          {q.promptPreview}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-slate-900">
                          {q.usageCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </DashboardShell>
  );
}

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: number | string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
        {value}
      </p>
      <p className="mt-2 text-xs text-slate-600">{detail}</p>
    </div>
  );
}
