'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';
import { useAdminAuth } from '@/lib/auth-context';

interface AssessmentMeta {
  id: string;
  status: string;
  assessmentType?: string;
  hasCustomInstructions?: boolean;
  religionCombinationCode: string | null;
  questionCount: number;
  customQuestionCount: number;
  participants: Array<{
    displayName: string;
    role: string;
    status: string;
    language: string;
  }>;
  createdAt: string;
}

export default function AssessmentsPage() {
  const { admin, hasPermission } = useAdminAuth();
  const canManageSettings =
    admin?.role === 'SUPER_ADMIN' || hasPermission('settings:manage');
  const [assessments, setAssessments] = useState<AssessmentMeta[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [quantities, setQuantities] = useState('10, 20, 30');
  const [invExpiryHours, setInvExpiryHours] = useState('48');
  const [avgAnsweringSec, setAvgAnsweringSec] = useState('45');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{ assessments: AssessmentMeta[] }>(
        `/api/v1/assessments/admin/list?${params.toString()}`,
      );
      setAssessments(res.assessments);

      const qCfg = await apiRequest<{ quantities: number[] }>(
        '/api/v1/assessments/config/question-quantities',
      ).catch(() => null);
      if (qCfg?.quantities) setQuantities(qCfg.quantities.join(', '));

      const expCfg = await apiRequest<{ expiryHours: number }>(
        '/api/v1/invitations/config/expiry',
      ).catch(() => null);
      if (expCfg) setInvExpiryHours(String(expCfg.expiryHours));

      const avgCfg = await apiRequest<{ secondsPerQuestion: number }>(
        '/api/v1/invitations/config/average-answering-time',
      ).catch(() => null);
      if (avgCfg) setAvgAnsweringSec(String(avgCfg.secondsPerQuestion));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assessments');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveAssessmentSettings = async () => {
    setFeedback(null);
    setError(null);
    try {
      const parsedQty = quantities
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      await apiRequest('/api/v1/assessments/config/question-quantities', {
        method: 'PUT',
        body: { quantities: parsedQty },
      });
      await apiRequest('/api/v1/invitations/config/expiry', {
        method: 'PUT',
        body: { expiryHours: Number(invExpiryHours) },
      });
      await apiRequest('/api/v1/invitations/config/average-answering-time', {
        method: 'PUT',
        body: { secondsPerQuestion: Number(avgAnsweringSec) },
      });
      setFeedback('Assessment and invitation settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settings update failed');
    }
  };

  return (
    <DashboardShell
      title="Assessment Management"
      subtitle="Inspect assessment lifecycle statuses & configuration without exposing private participant answers"
      requiredRoles={['SUPER_ADMIN', 'MODERATOR']}
    >
      <div className="space-y-6">
        {feedback && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {/* Assessment Configuration */}
        {canManageSettings ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">
              Assessment & Invitation Parameters
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Allowed Question Quantities (CSV)
                </label>
                <input
                  type="text"
                  value={quantities}
                  onChange={(e) => setQuantities(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Invitation Expiry (Hours)
                </label>
                <input
                  type="number"
                  value={invExpiryHours}
                  onChange={(e) => setInvExpiryHours(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Avg Answering Time (Sec / Question)
                </label>
                <input
                  type="number"
                  value={avgAnsweringSec}
                  onChange={(e) => setAvgAnsweringSec(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveAssessmentSettings()}
              className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Save Configuration
            </button>
          </section>
        ) : (
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            Active Assessment Settings (Read-only): Quantities <strong>{quantities}</strong> · Invitation Expiry <strong>{invExpiryHours}h</strong> · Avg Time <strong>{avgAnsweringSec}s/question</strong>. Parameter updates require <strong>SUPER_ADMIN</strong>.
          </section>
        )}

        {/* Search & Table */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search participant display name..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">DRAFT</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="CANCELLED">CANCELLED</option>
              <option value="EXPIRED">EXPIRED</option>
            </select>
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            >
              Filter
            </button>
          </div>

          {loading ? (
            <p className="mt-4 text-sm text-slate-500">Loading assessments...</p>
          ) : assessments.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No assessments found.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="py-2 pr-4">Assessment ID</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Pairing</th>
                    <th className="py-2 pr-4">Questions</th>
                    <th className="py-2 pr-4">Participants (Metadata)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {assessments.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs">{a.id}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {a.assessmentType ?? 'PARTNERS'}
                        {a.hasCustomInstructions ? ' · Notes' : ''}
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-semibold">
                        {a.status}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {a.religionCombinationCode ?? '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {a.questionCount} ({a.customQuestionCount} custom)
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {a.participants
                          .map((p) => `${p.displayName} [${p.role}: ${p.status}]`)
                          .join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
