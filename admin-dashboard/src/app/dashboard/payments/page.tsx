'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, fetchProtectedBlob } from '@/lib/api';
import { useAdminAuth } from '@/lib/auth-context';

interface PaymentMethodRow {
  id: string;
  code: string;
  name: string;
  methodType: string;
  accountName: string;
  accountNumber: string;
  isActive: boolean;
}

interface SubmissionRow {
  id: string;
  purchaseReference: string;
  userDisplayName: string;
  packageName: string;
  paymentMethodName: string;
  transactionId: string;
  amountPaidEtb: string;
  expectedAmountEtb: string;
  status: string;
  rejectionReason: string | null;
  internalVerificationNote: string | null;
  isDuplicateFlagged: boolean;
  duplicateFlagReason: string | null;
}

interface DuplicateFlagRow {
  id: string;
  submittedTransactionId: string;
  paymentMethodName: string;
  amountPaidEtb: string;
  status: string;
  flagReason: string;
}

export default function PaymentsPage() {
  const { admin } = useAdminAuth();
  const isSuperAdmin = admin?.role === 'SUPER_ADMIN';

  const [methods, setMethods] = useState<PaymentMethodRow[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateFlagRow[]>([]);
  const [proofPreview, setProofPreview] = useState<{
    submissionId: string;
    kind: 'blob' | 'telegram_file_id';
    blobUrl?: string;
    mimeType?: string;
    telegramFileId?: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [noteInput, setNoteInput] = useState<Record<string, string>>({});

  // Create method (SUPER_ADMIN)
  const [mCode, setMCode] = useState('');
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState<'BANK_TRANSFER' | 'MOBILE_MONEY'>('MOBILE_MONEY');
  const [mAccName, setMAccName] = useState('');
  const [mAccNum, setMAccNum] = useState('');

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, sRes, dRes] = await Promise.all([
        apiRequest<{ paymentMethods: PaymentMethodRow[] }>(
          '/api/v1/payment-methods/admin',
        ),
        apiRequest<{ submissions: SubmissionRow[] }>(
          '/api/v1/payments/admin/submissions',
        ),
        apiRequest<{ duplicateFlags: DuplicateFlagRow[] }>(
          '/api/v1/payments/admin/duplicates',
        ),
      ]);
      setMethods(mRes.paymentMethods);
      setSubmissions(sRes.submissions);
      setDuplicates(dRes.duplicateFlags);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleInspectProof = async (submissionId: string) => {
    setError(null);
    if (proofPreview?.blobUrl) {
      URL.revokeObjectURL(proofPreview.blobUrl);
    }
    try {
      const res = await fetchProtectedBlob(
        `/api/v1/payments/admin/submissions/${submissionId}/proof`,
      );
      if (res.kind === 'blob') {
        setProofPreview({
          submissionId,
          kind: 'blob',
          blobUrl: res.blobUrl,
          mimeType: res.mimeType,
        });
      } else {
        setProofPreview({
          submissionId,
          kind: 'telegram_file_id',
          telegramFileId: res.telegramFileId,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load proof');
    }
  };

  const handleApprove = async (submissionId: string) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/payments/admin/submissions/${submissionId}/approve`, {
        method: 'POST',
        body: { verificationNote: noteInput[submissionId]?.trim() || undefined },
      });
      setFeedback('Payment approved and package activated cleanly.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const handleReject = async (submissionId: string) => {
    setFeedback(null);
    setError(null);
    const reason = rejectReason[submissionId]?.trim() ?? '';
    if (reason.length < 3) {
      setError('Mandatory rejection reason (at least 3 chars) is required.');
      return;
    }
    try {
      await apiRequest(`/api/v1/payments/admin/submissions/${submissionId}/reject`, {
        method: 'POST',
        body: {
          rejectionReason: reason,
          verificationNote: noteInput[submissionId]?.trim() || undefined,
        },
      });
      setFeedback('Submission rejected with reason.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
    }
  };

  const handleResolveDuplicate = async (
    flagId: string,
    status: 'RESOLVED' | 'DISMISSED',
  ) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/payments/admin/duplicates/${flagId}`, {
        method: 'PATCH',
        body: {
          status,
          resolution:
            status === 'RESOLVED'
              ? 'Confirmed duplicate transaction ID'
              : 'Verified false positive after manual check',
        },
      });
      setFeedback(`Duplicate flag marked ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update flag');
    }
  };

  const handleCreateMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/payment-methods/admin', {
        method: 'POST',
        body: {
          code: mCode.trim(),
          name: mName.trim(),
          methodType: mType,
          accountName: mAccName.trim(),
          accountNumber: mAccNum.trim(),
          isActive: true,
        },
      });
      setMCode('');
      setMName('');
      setMAccName('');
      setMAccNum('');
      setFeedback('Payment method created.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create method');
    }
  };

  return (
    <DashboardShell
      title="Manual ETB Payment Verification"
      subtitle="Verify receipts securely, approve or reject submissions, and resolve duplicate transaction flags"
      requiredPermission="payments:verify"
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

        {/* Protected Proof Viewer Modal/Panel */}
        {proofPreview && (
          <section className="rounded-xl border border-teal-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Private Receipt Proof ({proofPreview.submissionId})
              </h3>
              <button
                type="button"
                onClick={() => setProofPreview(null)}
                className="text-xs font-medium text-slate-600"
              >
                Close Proof
              </button>
            </div>
            <div className="mt-3">
              {proofPreview.kind === 'telegram_file_id' ? (
                <p className="rounded bg-slate-100 p-3 font-mono text-xs">
                  Telegram File ID: {proofPreview.telegramFileId}
                </p>
              ) : proofPreview.mimeType?.includes('pdf') ? (
                <iframe
                  src={proofPreview.blobUrl}
                  className="h-96 w-full rounded border"
                  title="Payment Proof PDF"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={proofPreview.blobUrl}
                  alt="Receipt Proof"
                  className="max-h-96 rounded border object-contain"
                />
              )}
            </div>
          </section>
        )}

        {/* Submissions Queue */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Payment Submissions ({submissions.length})
          </h2>
          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading submissions...</p>
          ) : submissions.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No payment submissions found.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {submissions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-lg border border-slate-200 p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold">
                        {s.purchaseReference}
                      </span>{' '}
                      · <strong>{s.userDisplayName}</strong> · {s.packageName}
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">
                      {s.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Method: {s.paymentMethodName} · TX ID:{' '}
                    <span className="font-mono">{s.transactionId}</span> · Paid:{' '}
                    <strong>{s.amountPaidEtb} ETB</strong> (Expected:{' '}
                    {s.expectedAmountEtb} ETB)
                  </p>
                  {s.isDuplicateFlagged && (
                    <p className="mt-1 text-xs font-semibold text-rose-700">
                      DUPLICATE FLAGGED: {s.duplicateFlagReason}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleInspectProof(s.id)}
                      className="rounded border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                    >
                      View Private Proof
                    </button>

                    {s.status === 'PENDING' && (
                      <>
                        <input
                          type="text"
                          value={noteInput[s.id] ?? ''}
                          onChange={(e) =>
                            setNoteInput((p) => ({ ...p, [s.id]: e.target.value }))
                          }
                          placeholder="Internal note..."
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleApprove(s.id)}
                          className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                        >
                          Approve
                        </button>
                        <input
                          type="text"
                          value={rejectReason[s.id] ?? ''}
                          onChange={(e) =>
                            setRejectReason((p) => ({ ...p, [s.id]: e.target.value }))
                          }
                          placeholder="Rejection reason..."
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleReject(s.id)}
                          className="rounded bg-rose-600 px-3 py-1 text-xs font-semibold text-white"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Duplicate Flags */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Duplicate Transaction Flags ({duplicates.length})
          </h2>
          {duplicates.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No duplicate flags open.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {duplicates.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-col justify-between gap-2 rounded border border-amber-200 bg-amber-50/40 p-3 text-xs sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-semibold">
                      TX: {d.submittedTransactionId} · {d.paymentMethodName} ·{' '}
                      {d.amountPaidEtb} ETB [{d.status}]
                    </p>
                    <p className="text-slate-600">{d.flagReason}</p>
                  </div>
                  {d.status === 'OPEN' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResolveDuplicate(d.id, 'RESOLVED')}
                        className="rounded bg-rose-600 px-2.5 py-1 text-white"
                      >
                        Confirm Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveDuplicate(d.id, 'DISMISSED')}
                        className="rounded bg-slate-800 px-2.5 py-1 text-white"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Payment Methods (SUPER_ADMIN creates) */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Configured ETB Payment Methods ({methods.length})
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {methods.map((m) => (
              <div key={m.id} className="rounded border border-slate-200 p-3 text-xs">
                <p className="font-semibold text-slate-900">
                  {m.name} ({m.methodType})
                </p>
                <p className="text-slate-600">
                  {m.accountName} · {m.accountNumber} ·{' '}
                  {m.isActive ? 'ACTIVE' : 'INACTIVE'}
                </p>
              </div>
            ))}
          </div>

          {isSuperAdmin && (
            <form onSubmit={handleCreateMethod} className="mt-4 space-y-3 border-t pt-4">
              <p className="text-xs font-semibold uppercase text-slate-600">
                Add Payment Method (SUPER_ADMIN)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                <input
                  type="text"
                  required
                  value={mCode}
                  onChange={(e) => setMCode(e.target.value)}
                  placeholder="Code"
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  required
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  placeholder="Name (Telebirr)"
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <select
                  value={mType}
                  onChange={(e) =>
                    setMType(e.target.value as 'BANK_TRANSFER' | 'MOBILE_MONEY')
                  }
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="MOBILE_MONEY">MOBILE_MONEY</option>
                  <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                </select>
                <input
                  type="text"
                  required
                  value={mAccName}
                  onChange={(e) => setMAccName(e.target.value)}
                  placeholder="Account Name"
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  required
                  value={mAccNum}
                  onChange={(e) => setMAccNum(e.target.value)}
                  placeholder="Account Number"
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                className="rounded bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Add Payment Method
              </button>
            </form>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
