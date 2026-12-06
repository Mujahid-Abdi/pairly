'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';

interface AdminItem {
  id: string;
  supabaseAuthId: string;
  email: string | null;
  displayName: string;
  roleCode: string;
  isActive: boolean;
}

interface AuditLogItem {
  id: string;
  adminDisplayName: string;
  adminRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
}

interface JobItem {
  name: string;
  isRunning: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
}

export default function AdministrationPage() {
  const [admins, setAdmins] = useState<AdminItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);

  const [invRemindHrs, setInvRemindHrs] = useState('12');
  const [asmtRemindHrs, setAsmtRemindHrs] = useState('24');
  const [pkgWarnHrs, setPkgWarnHrs] = useState('48');
  const [asmtTimeoutHrs, setAsmtTimeoutHrs] = useState('168');

  const [supabaseUid, setSupabaseUid] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [roleCode, setRoleCode] = useState<
    'QUESTION_ADMIN' | 'SCORING_ADMIN' | 'MODERATOR' | 'PAYMENT_ADMIN' | 'SUPER_ADMIN'
  >('MODERATOR');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [aRes, lRes, sCfg, jRes] = await Promise.all([
        apiRequest<{ admins: AdminItem[] }>('/api/v1/admins'),
        apiRequest<{ auditLogs: AuditLogItem[] }>('/api/v1/admins/audit-logs'),
        apiRequest<{
          invitationReminderHoursBeforeExpiry: number;
          assessmentReminderHoursBeforeExpiry: number;
          packageExpiryWarningHours: number;
          assessmentCompletionTimeoutHours: number;
        }>('/api/v1/admins/settings/schedules'),
        apiRequest<{ jobs: JobItem[] }>('/api/v1/admins/jobs/status'),
      ]);
      setAdmins(aRes.admins);
      setAuditLogs(lRes.auditLogs);
      setJobs(jRes.jobs);
      setInvRemindHrs(String(sCfg.invitationReminderHoursBeforeExpiry));
      setAsmtRemindHrs(String(sCfg.assessmentReminderHoursBeforeExpiry));
      setPkgWarnHrs(String(sCfg.packageExpiryWarningHours));
      setAsmtTimeoutHrs(String(sCfg.assessmentCompletionTimeoutHours));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load administration data',
      );
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/admins', {
        method: 'POST',
        body: {
          supabaseAuthId: supabaseUid.trim(),
          displayName: displayName.trim(),
          email: email.trim() || undefined,
          roleCode,
        },
      });
      setSupabaseUid('');
      setDisplayName('');
      setEmail('');
      setFeedback('Administrator added and audited.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create admin');
    }
  };

  const handleRemoveAdmin = async (id: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/admins/${id}`, { method: 'DELETE' });
      setFeedback('Administrator deactivated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to deactivate admin');
    }
  };

  const handleUpdateRole = async (id: string, nextRole: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/admins/${id}/role`, {
        method: 'PATCH',
        body: { roleCode: nextRole },
      });
      setFeedback(`Updated administrator role to ${nextRole}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update admin role');
    }
  };

  const handleSaveSchedules = async () => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/admins/settings/schedules', {
        method: 'PUT',
        body: {
          invitationReminderHoursBeforeExpiry: Number(invRemindHrs),
          assessmentReminderHoursBeforeExpiry: Number(asmtRemindHrs),
          packageExpiryWarningHours: Number(pkgWarnHrs),
          assessmentCompletionTimeoutHours: Number(asmtTimeoutHrs),
        },
      });
      setFeedback('Reminder schedules & assessment timeout saved.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Schedule update failed');
    }
  };

  const handleRunJob = async (jobName: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/admins/jobs/${jobName}/run`, { method: 'POST' });
      setFeedback(`Triggered job: ${jobName}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Job run failed');
    }
  };

  return (
    <DashboardShell
      title="Administration, Audit Logs & Automation"
      subtitle="SUPER_ADMIN controls for admin roles, reminder schedules, cron job status, and immutable audit trail"
      requiredRoles={['SUPER_ADMIN']}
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

        {/* Admin Management */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Administrators ({admins.length})
          </h2>
          <form onSubmit={handleAddAdmin} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">
            <input
              type="text"
              required
              value={supabaseUid}
              onChange={(e) => setSupabaseUid(e.target.value)}
              placeholder="Supabase Auth UUID"
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Display Name"
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <select
              value={roleCode}
              onChange={(e) => setRoleCode(e.target.value as typeof roleCode)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="MODERATOR">MODERATOR</option>
              <option value="PAYMENT_ADMIN">PAYMENT_ADMIN</option>
              <option value="QUESTION_ADMIN">QUESTION_ADMIN</option>
              <option value="SCORING_ADMIN">SCORING_ADMIN</option>
              <option value="SUPER_ADMIN">SUPER_ADMIN</option>
            </select>
            <button
              type="submit"
              className="rounded bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Add Admin
            </button>
          </form>

          <div className="mt-4 space-y-2">
            {admins.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded border border-slate-200 p-3 text-xs"
              >
                <div>
                  <strong>{a.displayName}</strong> ({a.email ?? a.supabaseAuthId}) ·{' '}
                  <span className="rounded bg-teal-50 px-2 py-0.5 font-semibold text-teal-800">
                    {a.roleCode}
                  </span>{' '}
                  · {a.isActive ? 'ACTIVE' : 'INACTIVE'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Role for ${a.displayName}`}
                    value={a.roleCode}
                    onChange={(e) => void handleUpdateRole(a.id, e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="MODERATOR">MODERATOR</option>
                    <option value="PAYMENT_ADMIN">PAYMENT_ADMIN</option>
                    <option value="QUESTION_ADMIN">QUESTION_ADMIN</option>
                    <option value="SCORING_ADMIN">SCORING_ADMIN</option>
                    <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                  </select>
                  {a.isActive && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveAdmin(a.id)}
                      className="rounded border border-rose-300 px-2.5 py-1 text-rose-700"
                    >
                      Deactivate
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Reminder & Timeout Config + Jobs */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Reminder Schedules, Timeouts & Cron Jobs
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs text-slate-600">
                Invitation Reminder (hrs pre-expiry)
              </label>
              <input
                type="number"
                value={invRemindHrs}
                onChange={(e) => setInvRemindHrs(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Assessment Reminder (hrs pre-timeout)
              </label>
              <input
                type="number"
                value={asmtRemindHrs}
                onChange={(e) => setAsmtRemindHrs(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Package Expiry Warning (hrs)
              </label>
              <input
                type="number"
                value={pkgWarnHrs}
                onChange={(e) => setPkgWarnHrs(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Assessment Timeout (hrs)
              </label>
              <input
                type="number"
                value={asmtTimeoutHrs}
                onChange={(e) => setAsmtTimeoutHrs(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveSchedules()}
            className="mt-3 rounded bg-teal-700 px-4 py-2 text-xs font-semibold text-white"
          >
            Save Schedule Settings
          </button>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {jobs.map((j) => (
              <div
                key={j.name}
                className="flex items-center justify-between rounded border border-slate-200 p-3 text-xs"
              >
                <div>
                  <p className="font-mono font-semibold">{j.name}</p>
                  <p className="text-slate-600">
                    Status: {j.lastStatus ?? 'IDLE'}
                    {j.lastError ? ` · Error: ${j.lastError}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRunJob(j.name)}
                  className="rounded bg-slate-900 px-2.5 py-1 text-white"
                >
                  Run Now
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Audit Logs */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Admin Audit Trail ({auditLogs.length})
          </h2>
          <div className="mt-3 max-h-80 overflow-y-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="uppercase text-slate-500">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Admin</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 font-mono">
                      {l.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2 pr-3">
                      {l.adminDisplayName} ({l.adminRole})
                    </td>
                    <td className="py-2 pr-3 font-semibold">{l.action}</td>
                    <td className="py-2 pr-3">
                      {l.entityType} {l.entityId ? `(${l.entityId.slice(0, 8)})` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
