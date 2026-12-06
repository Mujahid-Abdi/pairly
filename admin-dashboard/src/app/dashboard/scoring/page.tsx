'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

interface ReligionCombinationOption {
  id: string;
  code: string;
  religionA: string;
  religionB: string;
}

interface ScoringQuestion {
  id: string;
  code: string | null;
  status: string;
  isActive: boolean;
  importanceWeight: number;
  prompt: string;
  options: Array<{ id: string; optionKey: string; displayOrder: number; label: string }>;
  individualScoringRules: Array<{ answerOptionId: string; points: number }>;
  compatibilityScoringRules: Array<{
    optionAId: string;
    optionBId: string;
    religionCombinationId: string | null;
    religionCombinationCode: string | null;
    compatibilityPoints: number;
    isExactMatch: boolean;
  }>;
}

function normalizePointsByOrder(
  raw: Record<string, number> | number[] | undefined,
): Array<{ order: string; points: number }> {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((points, idx) => ({ order: String(idx + 1), points: Number(points) }));
  }
  return Object.entries(raw)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([order, points]) => ({ order, points: Number(points) }));
}

export default function ScoringPage() {
  const [questions, setQuestions] = useState<ScoringQuestion[]>([]);
  const [religionCombinations, setReligionCombinations] = useState<
    ReligionCombinationOption[]
  >([]);
  const [customConfig, setCustomConfig] = useState({
    defaultWeight: 1,
    pointsPerOrder: [] as Array<{ order: string; points: number }>,
    exactMatchCompatibilityPoints: null as number | null,
    partialCompatibilityPoints: null as number | null,
  });
  const [selectedQuestion, setSelectedQuestion] = useState<ScoringQuestion | null>(
    null,
  );
  const [selectedCompatScope, setSelectedCompatScope] = useState<string>('GLOBAL');
  const [customWeightInput, setCustomWeightInput] = useState('1');
  const [customOrderPointsInput, setCustomOrderPointsInput] = useState('1:10, 2:5, 3:0');
  const [customExactPtsInput, setCustomExactPtsInput] = useState('10');
  const [customPartialPtsInput, setCustomPartialPtsInput] = useState('5');
  const [customQIdLookup, setCustomQIdLookup] = useState('');
  const [customQIndivJson, setCustomQIndivJson] = useState('');
  const [weightInput, setWeightInput] = useState('1');
  const [indivPoints, setIndivPoints] = useState<Record<string, string>>({});
  const [compatPoints, setCompatPoints] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sRes = await apiRequest<{
        religionCombinations?: ReligionCombinationOption[];
        questions: ScoringQuestion[];
      }>('/api/v1/scoring/questions');
      setQuestions(sRes.questions);
      setReligionCombinations(sRes.religionCombinations ?? []);

      const cwRes = await apiRequest<{ defaultWeight: number }>(
        '/api/v1/assessments/config/custom-question-weight',
      ).catch(() => ({ defaultWeight: 1 }));
      const csRes = await apiRequest<{
        individualPointsByOrder?: Record<string, number> | number[];
        exactMatchCompatibilityPoints?: number;
        partialCompatibilityPoints?: number;
      }>('/api/v1/assessments/config/custom-question-scoring').catch(() => ({
        individualPointsByOrder: undefined,
        exactMatchCompatibilityPoints: undefined,
        partialCompatibilityPoints: undefined,
      }));
      const normOrder = normalizePointsByOrder(csRes.individualPointsByOrder);
      setCustomConfig({
        defaultWeight: cwRes.defaultWeight,
        pointsPerOrder: normOrder,
        exactMatchCompatibilityPoints:
          typeof csRes.exactMatchCompatibilityPoints === 'number'
            ? csRes.exactMatchCompatibilityPoints
            : null,
        partialCompatibilityPoints:
          typeof csRes.partialCompatibilityPoints === 'number'
            ? csRes.partialCompatibilityPoints
            : null,
      });
      setCustomWeightInput(String(cwRes.defaultWeight));
      if (normOrder.length > 0) {
        setCustomOrderPointsInput(
          normOrder.map((e) => `${e.order}:${e.points}`).join(', '),
        );
      }
      if (typeof csRes.exactMatchCompatibilityPoints === 'number') {
        setCustomExactPtsInput(String(csRes.exactMatchCompatibilityPoints));
      }
      if (typeof csRes.partialCompatibilityPoints === 'number') {
        setCustomPartialPtsInput(String(csRes.partialCompatibilityPoints));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scoring config');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const populateCompatPointsForScope = (q: ScoringQuestion, scope: string) => {
    const scopeId = scope === 'GLOBAL' ? null : scope;
    const compatMap: Record<string, string> = {};
    for (const a of q.options) {
      for (const b of q.options) {
        const key = `${a.id}:${b.id}`;
        const existingScoped = q.compatibilityScoringRules.find(
          (r) =>
            (r.religionCombinationId ?? null) === scopeId &&
            r.optionAId === a.id &&
            r.optionBId === b.id,
        );
        const existingGlobal =
          scopeId !== null
            ? q.compatibilityScoringRules.find(
                (r) =>
                  !r.religionCombinationId &&
                  r.optionAId === a.id &&
                  r.optionBId === b.id,
              )
            : undefined;
        compatMap[key] = String(
          existingScoped?.compatibilityPoints ??
            existingGlobal?.compatibilityPoints ??
            (a.id === b.id ? 10 : 5),
        );
      }
    }
    setCompatPoints(compatMap);
  };

  const openEditor = (q: ScoringQuestion) => {
    setSelectedQuestion(q);
    setSelectedCompatScope('GLOBAL');
    setWeightInput(String(q.importanceWeight));

    const indivMap: Record<string, string> = {};
    for (const opt of q.options) {
      const existing = q.individualScoringRules.find(
        (r) => r.answerOptionId === opt.id,
      );
      indivMap[opt.id] = String(existing?.points ?? 0);
    }
    setIndivPoints(indivMap);
    populateCompatPointsForScope(q, 'GLOBAL');
  };

  const handleScopeChange = (scope: string) => {
    setSelectedCompatScope(scope);
    if (selectedQuestion) {
      populateCompatPointsForScope(selectedQuestion, scope);
    }
  };

  const handleSaveStandardScoring = async () => {
    if (!selectedQuestion) return;
    setFeedback(null);
    setError(null);
    try {
      const individualRules = selectedQuestion.options.map((opt) => ({
        answerOptionId: opt.id,
        points: Number(indivPoints[opt.id] ?? 0),
      }));

      const scopeId = selectedCompatScope === 'GLOBAL' ? null : selectedCompatScope;
      const compatibilityRules: Array<{
        optionAId: string;
        optionBId: string;
        religionCombinationId: string | null;
        compatibilityPoints: number;
        isExactMatch: boolean;
      }> = [];

      for (const a of selectedQuestion.options) {
        for (const b of selectedQuestion.options) {
          compatibilityRules.push({
            optionAId: a.id,
            optionBId: b.id,
            religionCombinationId: scopeId,
            compatibilityPoints: Number(compatPoints[`${a.id}:${b.id}`] ?? 0),
            isExactMatch: a.id === b.id,
          });
        }
      }

      await apiRequest(`/api/v1/scoring/questions/${selectedQuestion.id}`, {
        method: 'PUT',
        body: {
          importanceWeight: Number(weightInput) || 1,
          individualRules,
          compatibilityRules,
        },
      });
      setFeedback(`Saved weights and scoring rules for ${selectedQuestion.prompt}.`);
      setSelectedQuestion(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save scoring rules');
    }
  };

  const handleSaveCustomDefaultScoring = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const individualPointsByOrder: Record<string, number> = {};
      for (const part of customOrderPointsInput.split(',')) {
        const [k, v] = part.split(':').map((s) => s.trim());
        if (k && v !== undefined && Number.isFinite(Number(v))) {
          individualPointsByOrder[k] = Number(v);
        }
      }

      await apiRequest('/api/v1/assessments/config/custom-question-weight', {
        method: 'PUT',
        body: { defaultWeight: Number(customWeightInput) || 1 },
      });
      await apiRequest('/api/v1/assessments/config/custom-question-scoring', {
        method: 'PUT',
        body: {
          individualPointsByOrder,
          exactMatchCompatibilityPoints: Number(customExactPtsInput) || 0,
          partialCompatibilityPoints: Number(customPartialPtsInput) || 0,
        },
      });
      setFeedback('Custom question default weight & scoring matrix saved.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save custom scoring settings',
      );
    }
  };

  const handleSaveCustomQuestionOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const parsed = JSON.parse(customQIndivJson || '{}') as {
        individualRules?: Array<{ customAnswerOptionId: string; points: number }>;
        compatibilityRules?: Array<{
          optionAId: string;
          optionBId: string;
          compatibilityPoints: number;
          isExactMatch?: boolean;
        }>;
      };
      await apiRequest(
        `/api/v1/assessments/custom-questions/${customQIdLookup.trim()}/scoring`,
        {
          method: 'PUT',
          body: {
            individualRules: parsed.individualRules ?? [],
            compatibilityRules: parsed.compatibilityRules ?? [],
          },
        },
      );
      setFeedback('Custom question scoring rules updated.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save custom question override',
      );
    }
  };

  return (
    <DashboardShell
      title="Scoring & Compatibility Matrix"
      subtitle="Configure individual scores, pairwise & partial-match compatibility rules, weights, and custom-question defaults"
      requiredPermission="scoring:manage"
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

        {/* Custom Question Default Weight & Rules Editor */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Custom Question Default Scoring & Weight Configuration
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Default Importance Weight: <strong>{customConfig.defaultWeight}</strong> ·
            Configured Option Order Points:{' '}
            <strong>
              {customConfig.pointsPerOrder.length > 0
                ? customConfig.pointsPerOrder
                    .map((entry) => `#${entry.order}: ${entry.points}`)
                    .join(', ')
                : 'Not configured'}
            </strong>
            {customConfig.exactMatchCompatibilityPoints !== null && (
              <>
                {' '}
                · Exact Match:{' '}
                <strong>{customConfig.exactMatchCompatibilityPoints}</strong> · Partial:{' '}
                <strong>{customConfig.partialCompatibilityPoints ?? 0}</strong>
              </>
            )}
          </p>

          <form
            onSubmit={handleSaveCustomDefaultScoring}
            className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4"
          >
            <div>
              <label className="block text-xs text-slate-600">Default Weight</label>
              <input
                type="number"
                step="0.1"
                value={customWeightInput}
                onChange={(e) => setCustomWeightInput(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Points By Order (order:pts, ...)
              </label>
              <input
                type="text"
                value={customOrderPointsInput}
                onChange={(e) => setCustomOrderPointsInput(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Exact Match Compatibility Pts
              </label>
              <input
                type="number"
                step="0.5"
                value={customExactPtsInput}
                onChange={(e) => setCustomExactPtsInput(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Partial Compatibility Pts
              </label>
              <input
                type="number"
                step="0.5"
                value={customPartialPtsInput}
                onChange={(e) => setCustomPartialPtsInput(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Save Custom Question Defaults
              </button>
            </div>
          </form>

          <form onSubmit={handleSaveCustomQuestionOverride} className="mt-4 border-t border-slate-100 pt-3 space-y-2">
            <h3 className="text-xs font-semibold text-slate-700">
              Override Scoring For Specific Custom Question
            </h3>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                required
                value={customQIdLookup}
                onChange={(e) => setCustomQIdLookup(e.target.value)}
                placeholder="Custom Question UUID"
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs sm:w-72"
              />
              <input
                type="text"
                required
                value={customQIndivJson}
                onChange={(e) => setCustomQIndivJson(e.target.value)}
                placeholder='JSON: {"individualRules":[...],"compatibilityRules":[...]}'
                className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
              <button
                type="submit"
                className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Save Override
              </button>
            </div>
          </form>
        </section>

        {/* Standard Questions List */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Standard Question Scoring Rules ({questions.length})
          </h2>
          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading scoring rules...</p>
          ) : (
            <div className="mt-4 space-y-3">
              {questions.map((q) => (
                <div
                  key={q.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {q.prompt}
                    </p>
                    <p className="text-xs text-slate-600">
                      Weight: {q.importanceWeight} · Individual Rules:{' '}
                      {q.individualScoringRules.length} · Compatibility Rules:{' '}
                      {q.compatibilityScoringRules.length}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditor(q)}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    Configure Rules
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Matrix Editor */}
        {selectedQuestion && (
          <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Edit Rules: {selectedQuestion.prompt}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedQuestion(null)}
                className="text-xs font-medium text-slate-600"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Question Importance Weight
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="mt-1 w-32 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase text-slate-600">
                  Individual Option Scores
                </h4>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {selectedQuestion.options.map((opt) => (
                    <div
                      key={opt.id}
                      className="flex items-center justify-between rounded border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <span>{opt.label}</span>
                      <input
                        type="number"
                        step="0.5"
                        value={indivPoints[opt.id] ?? '0'}
                        onChange={(e) =>
                          setIndivPoints((prev) => ({
                            ...prev,
                            [opt.id]: e.target.value,
                          }))
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-right text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <h4 className="text-xs font-semibold uppercase text-slate-600">
                    Pairwise & Partial-Match Compatibility Scores
                  </h4>
                  <select
                    aria-label="Compatibility rule scope"
                    value={selectedCompatScope}
                    onChange={(e) => handleScopeChange(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  >
                    <option value="GLOBAL">Global (Default / Unscoped)</option>
                    {religionCombinations.map((combo) => (
                      <option key={combo.id} value={combo.id}>
                        {combo.code}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                  {selectedQuestion.options.map((a) =>
                    selectedQuestion.options.map((b) => {
                      const key = `${a.id}:${b.id}`;
                      return (
                        <div
                          key={key}
                          className="flex items-center justify-between rounded border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <span>
                            {a.label} ↔ {b.label}{' '}
                            {a.id === b.id ? '(Exact)' : '(Partial)'}
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            value={compatPoints[key] ?? '0'}
                            onChange={(e) =>
                              setCompatPoints((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))
                            }
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right"
                          />
                        </div>
                      );
                    }),
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSaveStandardScoring()}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Save Scoring Configuration
              </button>
            </div>
          </section>
        )}
      </div>
    </DashboardShell>
  );
}
