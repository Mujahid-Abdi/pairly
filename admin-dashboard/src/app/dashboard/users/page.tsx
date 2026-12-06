'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';
import { useAdminAuth } from '@/lib/auth-context';

interface PublicUser {
  id: string;
  telegramId: string;
  telegramUsername: string | null;
  displayName: string;
  preferredLanguage: string;
  religion: string;
  gender: string;
  accountStatus: string;
  createdAt: string;
}

interface ChangeRequestRow {
  id: string;
  userId: string;
  userDisplayName?: string;
  requestType: string;
  status: string;
  requestedReligion: string | null;
  requestedGender: string | null;
  hasRequestedDateOfBirth: boolean;
  reason: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export default function UsersPage() {
  const { admin } = useAdminAuth();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestRow[]>([]);
  const [selectedUser, setSelectedUser] = useState<PublicUser | null>(null);
  const [moderationReason, setModerationReason] = useState('');
  const [adjustDelta, setAdjustDelta] = useState('1');
  const [adjustReason, setAdjustReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter) params.set('status', statusFilter);

      const [uRes, crRes] = await Promise.all([
        apiRequest<{ users: PublicUser[] }>(
          `/api/v1/users?${params.toString()}`,
        ),
        apiRequest<{ changeRequests: ChangeRequestRow[] }>(
          '/api/v1/users/change-requests',
        ),
      ]);
      setUsers(uRes.users);
      setChangeRequests(crRes.changeRequests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleModerate = async (
    userId: string,
    action: 'SUSPEND' | 'BAN' | 'RESTORE',
  ) => {
    setFeedback(null);
    setError(null);
    if (moderationReason.trim().length < 3) {
      setError('Please enter a moderation reason (min 3 chars)');
      return;
    }
    try {
      await apiRequest(`/api/v1/moderation/admin/users/${userId}/status`, {
        method: 'POST',
        body: { action, reason: moderationReason.trim() },
      });
      setFeedback(`User status updated cleanly (${action}).`);
      setModerationReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation failed');
    }
  };

  const handleAdjustAllowance = async (userId: string) => {
    setFeedback(null);
    setError(null);
    const delta = Number(adjustDelta);
    if (!Number.isInteger(delta) || delta === 0 || adjustReason.trim().length < 3) {
      setError('Enter a non-zero integer delta and mandatory reason');
      return;
    }
    try {
      await apiRequest('/api/v1/allowances/admin/adjust', {
        method: 'POST',
        body: { userId, delta, reason: adjustReason.trim() },
      });
      setFeedback(`Allowance adjusted by ${delta}.`);
      setAdjustReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Allowance adjustment failed');
    }
  };

  const handleReviewChangeRequest = async (
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/users/change-requests/${requestId}/review`, {
        method: 'PATCH',
        body: { decision },
      });
      setFeedback(`Change request marked ${decision}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed');
    }
  };

  return (
    <DashboardShell
      title="User Management"
      subtitle="Search profiles, moderate account statuses, and review protected profile change requests (date of birth omitted)"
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

        {/* Search & Filter */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by display name, @username, or Telegram ID..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="BANNED">BANNED</option>
          </select>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            Search
          </button>
        </div>

        {/* Users Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Registered Users ({users.length})
          </h2>
          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading users...</p>
          ) : users.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No users matched.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="py-2 pr-4">Display Name</th>
                    <th className="py-2 pr-4">Username / TG ID</th>
                    <th className="py-2 pr-4">Religion / Gender</th>
                    <th className="py-2 pr-4">Language</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">
                        {u.displayName}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {u.telegramUsername ? `@${u.telegramUsername}` : '—'} (
                        {u.telegramId})
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-700">
                        {u.religion} · {u.gender}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-700">
                        {u.preferredLanguage}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-800">
                          {u.accountStatus}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedUser(u)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected User Action Drawer */}
        {selectedUser && (
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedUser.displayName} ({selectedUser.accountStatus})
                </h3>
                <p className="text-xs text-slate-600">
                  User ID: {selectedUser.id} · Telegram: {selectedUser.telegramId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Close
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <h4 className="text-xs font-semibold uppercase text-slate-600">
                  Account Moderation
                </h4>
                <input
                  type="text"
                  value={moderationReason}
                  onChange={(e) => setModerationReason(e.target.value)}
                  placeholder="Mandatory reason for audit log..."
                  className="mt-2 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleModerate(selectedUser.id, 'SUSPEND')}
                    className="rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Suspend
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleModerate(selectedUser.id, 'BAN')}
                    className="rounded bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    Ban
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleModerate(selectedUser.id, 'RESTORE')}
                    className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Restore Active
                  </button>
                </div>
              </div>

              {admin?.role === 'SUPER_ADMIN' && (
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <h4 className="text-xs font-semibold uppercase text-slate-600">
                    Super Admin Allowance Adjustment
                  </h4>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="number"
                      value={adjustDelta}
                      onChange={(e) => setAdjustDelta(e.target.value)}
                      className="w-24 rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="Mandatory adjustment reason"
                      className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAdjustAllowance(selectedUser.id)}
                    className="mt-3 rounded bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    Apply Allowance Adjustment
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Protected Account Change Requests */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Protected Account Change Requests ({changeRequests.length})
          </h2>
          {changeRequests.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No protected profile change requests pending or recorded.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="py-2 pr-4">User</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Requested Change</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {changeRequests.map((cr) => (
                    <tr key={cr.id}>
                      <td className="py-2.5 pr-4 font-medium">
                        {cr.userDisplayName ?? cr.userId}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{cr.requestType}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-700">
                        {cr.requestedReligion ??
                          cr.requestedGender ??
                          (cr.hasRequestedDateOfBirth ? 'DOB Update' : '—')}
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-semibold">
                        {cr.status}
                      </td>
                      <td className="py-2.5 text-right">
                        {cr.status === 'PENDING' && (
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleReviewChangeRequest(cr.id, 'APPROVED')
                              }
                              className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleReviewChangeRequest(cr.id, 'REJECTED')
                              }
                              className="rounded bg-rose-600 px-2.5 py-1 text-xs font-medium text-white"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
