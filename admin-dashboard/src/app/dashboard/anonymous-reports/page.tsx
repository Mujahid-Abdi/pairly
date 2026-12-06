'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

interface ChannelRow {
  id: string;
  telegramChannelId: string;
  channelUsername: string | null;
  channelTitle: string;
  isActive: boolean;
}

interface ReportActivity {
  requests: Array<{
    id: string;
    assessmentId: string;
    channelTitle: string;
    status: string;
    pairwiseCompatibilityScore: number | null;
    averageIndividualScore: number | null;
    requestedAt: string;
  }>;
  publications: Array<{
    id: string;
    channelTitle: string;
    pairwiseCompatibilityScore: number;
    averageIndividualScore: number;
    publishedAt: string;
  }>;
}

export default function AnonymousReportsPage() {
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [activity, setActivity] = useState<ReportActivity>({
    requests: [],
    publications: [],
  });
  const [publishingEnabled, setPublishingEnabled] = useState(true);
  const [allowedFormats, setAllowedFormats] = useState<Array<'SUMMARY' | 'PAIRWISE_ONLY'>>([
    'SUMMARY',
    'PAIRWISE_ONLY',
  ]);
  const [includePairwise, setIncludePairwise] = useState(true);
  const [includeAverage, setIncludeAverage] = useState(true);

  const [telegramChannelId, setTelegramChannelId] = useState('');
  const [channelUsername, setChannelUsername] = useState('');
  const [channelTitle, setChannelTitle] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [cRes, aRes, cfg] = await Promise.all([
        apiRequest<{ channels: ChannelRow[] }>(
          '/api/v1/anonymous-reports/channels',
        ),
        apiRequest<ReportActivity>('/api/v1/anonymous-reports/activity'),
        apiRequest<{
          publishingEnabled: boolean;
          allowedFormats?: Array<'SUMMARY' | 'PAIRWISE_ONLY'>;
          includePairwiseScore: boolean;
          includeAverageScore: boolean;
        }>('/api/v1/anonymous-reports/config'),
      ]);
      setChannels(cRes.channels);
      setActivity(aRes);
      setPublishingEnabled(cfg.publishingEnabled);
      setAllowedFormats(
        cfg.allowedFormats && cfg.allowedFormats.length > 0
          ? cfg.allowedFormats
          : ['SUMMARY', 'PAIRWISE_ONLY'],
      );
      setIncludePairwise(cfg.includePairwiseScore);
      setIncludeAverage(cfg.includeAverageScore);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load anonymous report data',
      );
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveConfig = async () => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/anonymous-reports/config', {
        method: 'PUT',
        body: {
          publishingEnabled,
          allowedFormats,
          includePairwiseScore: includePairwise,
          includeAverageScore: allowedFormats.includes('SUMMARY') ? includeAverage : false,
        },
      });
      setFeedback('Anonymous publication rules saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Config save failed');
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/anonymous-reports/channels', {
        method: 'POST',
        body: {
          telegramChannelId: telegramChannelId.trim(),
          channelUsername: channelUsername.trim() || null,
          channelTitle: channelTitle.trim(),
        },
      });
      setTelegramChannelId('');
      setChannelUsername('');
      setChannelTitle('');
      setFeedback('Approved Telegram channel registered.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Channel creation failed');
    }
  };

  const handleToggleChannel = async (c: ChannelRow) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/anonymous-reports/channels/${c.id}`, {
        method: 'PATCH',
        body: { isActive: !c.isActive },
      });
      setFeedback(`Channel ${c.channelTitle} updated.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Channel update failed');
    }
  };

  const handlePublish = async (requestId: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/anonymous-reports/requests/${requestId}/publish`, {
        method: 'POST',
      });
      setFeedback('Anonymous score summary published cleanly (zero PII shared).');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication failed');
    }
  };

  return (
    <DashboardShell
      title="Anonymous Channel Reports"
      subtitle="Manage approved Telegram channels, strict score-only formatting, and anonymous report publications"
      requiredPermission="reports:manage"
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

        {/* Privacy Config */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Privacy & Output Format Settings
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Names, usernames, Telegram IDs, individual participant scores, and raw
            answers are never permitted in anonymous channel posts.
          </p>
          <div className="mt-3 flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={publishingEnabled}
                onChange={(e) => setPublishingEnabled(e.target.checked)}
              />
              Enable Channel Publishing
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={allowedFormats.includes('SUMMARY')}
                onChange={(e) => {
                  const next = e.target.checked
                    ? Array.from(new Set([...allowedFormats, 'SUMMARY' as const]))
                    : allowedFormats.filter((f) => f !== 'SUMMARY');
                  setAllowedFormats(next.length > 0 ? next : ['PAIRWISE_ONLY']);
                }}
              />
              Allow SUMMARY Format
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={allowedFormats.includes('PAIRWISE_ONLY')}
                onChange={(e) => {
                  const next = e.target.checked
                    ? Array.from(new Set([...allowedFormats, 'PAIRWISE_ONLY' as const]))
                    : allowedFormats.filter((f) => f !== 'PAIRWISE_ONLY');
                  setAllowedFormats(next.length > 0 ? next : ['SUMMARY']);
                }}
              />
              Allow PAIRWISE_ONLY Format
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includePairwise}
                onChange={(e) => setIncludePairwise(e.target.checked)}
              />
              Include Pairwise Score
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!allowedFormats.includes('SUMMARY')}
                checked={allowedFormats.includes('SUMMARY') && includeAverage}
                onChange={(e) => setIncludeAverage(e.target.checked)}
              />
              Include Average Individual Score
            </label>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveConfig()}
            className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white"
          >
            Save Privacy Settings
          </button>
        </section>

        {/* Channels */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Approved Telegram Channels ({channels.length})
          </h2>
          <form onSubmit={handleAddChannel} className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={telegramChannelId}
              onChange={(e) => setTelegramChannelId(e.target.value)}
              placeholder="Channel ID (e.g. -1001234567890)"
              className="rounded border border-slate-300 px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={channelUsername}
              onChange={(e) => setChannelUsername(e.target.value)}
              placeholder="@channel_handle (optional)"
              className="rounded border border-slate-300 px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              required
              value={channelTitle}
              onChange={(e) => setChannelTitle(e.target.value)}
              placeholder="Channel Title"
              className="flex-1 rounded border border-slate-300 px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Approve Channel
            </button>
          </form>

          <div className="mt-4 space-y-2">
            {channels.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded border border-slate-200 p-3 text-xs"
              >
                <div>
                  <strong>{c.channelTitle}</strong> ({c.telegramChannelId}) ·{' '}
                  {c.isActive ? 'ACTIVE' : 'REVOKED'}
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleChannel(c)}
                  className="rounded border border-slate-300 px-2.5 py-1"
                >
                  {c.isActive ? 'Revoke' : 'Re-activate'}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Requests Queue */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Publication Requests & History ({activity.requests.length})
          </h2>
          {activity.requests.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No anonymous publication requests yet.
            </p>
          ) : (
            <div className="mt-4 space-y-2">
              {activity.requests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <strong>{r.channelTitle}</strong> · Status: {r.status} · Pairwise:{' '}
                    {r.pairwiseCompatibilityScore ?? '—'} · Avg:{' '}
                    {r.averageIndividualScore ?? '—'}
                  </div>
                  {r.status === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => void handlePublish(r.id)}
                      className="rounded bg-teal-700 px-3 py-1 font-semibold text-white"
                    >
                      Publish Anonymous Summary
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
