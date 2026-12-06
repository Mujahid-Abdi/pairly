'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

interface UserReportRow {
  id: string;
  reporterDisplayName: string;
  reportedDisplayName: string | null;
  category: string;
  status: string;
  explanation: string | null;
  internalNotes: string | null;
  createdAt: string;
}

interface CustomQuestionModRow {
  id: string;
  creatorDisplayName: string;
  questionText: string;
  moderationStatus: string;
  options: Array<{ displayOrder: number; optionText: string }>;
}

interface ProhibitedTermRow {
  id: string;
  term: string;
  language: string | null;
  isRegex: boolean;
  isActive: boolean;
}

export default function ModerationPage() {
  const [reports, setReports] = useState<UserReportRow[]>([]);
  const [customQuestions, setCustomQuestions] = useState<CustomQuestionModRow[]>([]);
  const [terms, setTerms] = useState<ProhibitedTermRow[]>([]);
  const [newTerm, setNewTerm] = useState('');
  const [termLanguage, setTermLanguage] = useState<string>('');
  const [isRegex, setIsRegex] = useState(false);
  const [reportNote, setReportNote] = useState<Record<string, string>>({});
  const [cqReason, setCqReason] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rRes, cqRes, tRes] = await Promise.all([
        apiRequest<{ reports: UserReportRow[] }>('/api/v1/moderation/admin/reports'),
        apiRequest<{ customQuestions: CustomQuestionModRow[] }>(
          '/api/v1/moderation/admin/custom-questions',
        ),
        apiRequest<{ terms: ProhibitedTermRow[] }>(
          '/api/v1/moderation/admin/prohibited-terms',
        ),
      ]);
      setReports(rRes.reports);
      setCustomQuestions(cqRes.customQuestions);
      setTerms(tRes.terms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load moderation queues');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleUpdateReport = async (
    reportId: string,
    status: 'REVIEWING' | 'RESOLVED' | 'REJECTED',
  ) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/moderation/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: {
          status,
          internalNote: reportNote[reportId]?.trim() || undefined,
        },
      });
      setFeedback(`Report updated to ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update report');
    }
  };

  const handleReviewCustomQuestion = async (
    customQuestionId: string,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(
        `/api/v1/moderation/admin/custom-questions/${customQuestionId}/decision`,
        {
          method: 'POST',
          body: {
            decision,
            reason:
              cqReason[customQuestionId]?.trim() ||
              (decision === 'REJECTED' ? 'Violates content policy' : undefined),
          },
        },
      );
      setFeedback(`Custom question marked ${decision}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Custom question moderation failed');
    }
  };

  const handleAddTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/moderation/admin/prohibited-terms', {
        method: 'POST',
        body: {
          term: newTerm.trim(),
          language: termLanguage || null,
          isRegex,
        },
      });
      setNewTerm('');
      setTermLanguage('');
      setFeedback('Prohibited term rule added.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add prohibited term');
    }
  };

  const handleToggleTermActive = async (term: ProhibitedTermRow) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/moderation/admin/prohibited-terms/${term.id}`, {
        method: 'PATCH',
        body: { isActive: !term.isActive },
      });
      setFeedback(
        `Prohibited term ${!term.isActive ? 'activated' : 'deactivated'}.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle term');
    }
  };

  const handleDeleteTerm = async (termId: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/moderation/admin/prohibited-terms/${termId}`, {
        method: 'DELETE',
      });
      setFeedback('Prohibited term deleted.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete term');
    }
  };

  return (
    <DashboardShell
      title="Moderation & Safety"
      subtitle="Review user reports, moderate flagged custom questions, and manage prohibited terms"
      requiredPermission="moderation:manage"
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

        {/* User Reports */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            User Reports ({reports.length})
          </h2>
          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading reports...</p>
          ) : reports.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No reports submitted.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-slate-200 p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      [{r.category}] Reporter: {r.reporterDisplayName}
                      {r.reportedDisplayName
                        ? ` · Target: ${r.reportedDisplayName}`
                        : ''}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">
                      {r.status}
                    </span>
                  </div>
                  {r.explanation && (
                    <p className="mt-1 text-xs text-slate-700">{r.explanation}</p>
                  )}
                  {r.internalNotes && (
                    <p className="mt-1 text-xs italic text-slate-500">
                      Internal Note: {r.internalNotes}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={reportNote[r.id] ?? ''}
                      onChange={(e) =>
                        setReportNote((p) => ({ ...p, [r.id]: e.target.value }))
                      }
                      placeholder="Internal moderator note..."
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUpdateReport(r.id, 'REVIEWING')}
                      className="rounded bg-amber-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      Mark Reviewing
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateReport(r.id, 'RESOLVED')}
                      className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateReport(r.id, 'REJECTED')}
                      className="rounded bg-rose-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Custom Questions Moderation */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Custom Question Moderation Queue ({customQuestions.length})
          </h2>
          {customQuestions.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No custom questions pending or recorded.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {customQuestions.map((cq) => (
                <div
                  key={cq.id}
                  className="rounded-lg border border-slate-200 p-4 text-sm"
                >
                  <div className="flex justify-between">
                    <span className="font-semibold">
                      Creator: {cq.creatorDisplayName}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">
                      {cq.moderationStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-900">{cq.questionText}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Options: {cq.options.map((o) => o.optionText).join(' | ')}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={cqReason[cq.id] ?? ''}
                      onChange={(e) =>
                        setCqReason((p) => ({ ...p, [cq.id]: e.target.value }))
                      }
                      placeholder="Decision reason..."
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleReviewCustomQuestion(cq.id, 'APPROVED')}
                      className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReviewCustomQuestion(cq.id, 'REJECTED')}
                      className="rounded bg-rose-600 px-3 py-1 text-xs font-semibold text-white"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Prohibited Terms */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Prohibited Words & Phrases ({terms.length})
          </h2>
          <form onSubmit={handleAddTerm} className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder="Word, phrase, or regex pattern..."
              className="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm"
            />
            <select
              aria-label="Prohibited term language scope"
              value={termLanguage}
              onChange={(e) => setTermLanguage(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="">All Languages (Global)</option>
              <option value="ENGLISH">ENGLISH</option>
              <option value="AFAN_OROMO">AFAN_OROMO</option>
              <option value="AMHARIC">AMHARIC</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={isRegex}
                onChange={(e) => setIsRegex(e.target.checked)}
              />
              Regex
            </label>
            <button
              type="submit"
              className="rounded bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Add Rule
            </button>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            {terms.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs"
              >
                <span className="font-mono">{t.term}</span>
                <span className="rounded bg-slate-200 px-1.5 text-[10px]">
                  {t.language ?? 'GLOBAL'}
                </span>
                {t.isRegex && (
                  <span className="rounded bg-amber-100 px-1 text-[10px]">
                    REGEX
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleToggleTermActive(t)}
                  className="text-slate-600 underline"
                >
                  {t.isActive ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteTerm(t.id)}
                  className="text-rose-600 hover:text-rose-800"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
