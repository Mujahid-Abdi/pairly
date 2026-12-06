'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api';
import { useAdminAuth } from '@/lib/auth-context';

interface PackageItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  assessmentCredits: number;
  priceEtb: string;
  validityDays: number | null;
  isActive: boolean;
  displayOrder: number;
}

interface PurchaseItem {
  id: string;
  userDisplayName: string;
  userTelegramId: string;
  packageName: string;
  purchaseReference: string;
  amountEtb: string;
  purchaseStatus: string;
  userPackageStatus: string;
  initialCredits: number;
  remainingCredits: number;
  expiresAt: string | null;
}

export default function PackagesPage() {
  const { admin } = useAdminAuth();
  const isSuperAdmin = admin?.role === 'SUPER_ADMIN';

  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseItem[]>([]);
  const [welcomeCount, setWelcomeCount] = useState('1');
  const [monthlyCount, setMonthlyCount] = useState('1');
  const [lowThreshold, setLowThreshold] = useState('1');

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('3');
  const [priceEtb, setPriceEtb] = useState('250');
  const [validityDays, setValidityDays] = useState('30');

  const [adjustUserId, setAdjustUserId] = useState('');
  const [adjustDelta, setAdjustDelta] = useState('1');
  const [adjustReason, setAdjustReason] = useState('');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignPackageId, setAssignPackageId] = useState('');
  const [assignReason, setAssignReason] = useState('');

  const [editingPkg, setEditingPkg] = useState<PackageItem | null>(null);
  const [editPkgName, setEditPkgName] = useState('');
  const [editPkgCredits, setEditPkgCredits] = useState('');
  const [editPkgPrice, setEditPkgPrice] = useState('');
  const [editPkgValidity, setEditPkgValidity] = useState('');

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, upRes, cfg] = await Promise.all([
        apiRequest<{ packages: PackageItem[] }>('/api/v1/packages/admin'),
        apiRequest<{ purchases: PurchaseItem[] }>(
          '/api/v1/packages/admin/purchases',
        ),
        apiRequest<{
          welcomeAllowanceCount: number;
          monthlyFreeAllowanceCount: number;
          lowBalanceThreshold: number;
        }>('/api/v1/allowances/config'),
      ]);
      setPackages(pRes.packages);
      setPurchases(upRes.purchases);
      setWelcomeCount(String(cfg.welcomeAllowanceCount));
      setMonthlyCount(String(cfg.monthlyFreeAllowanceCount));
      setLowThreshold(String(cfg.lowBalanceThreshold));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load packages');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveAllowanceConfig = async () => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/allowances/config', {
        method: 'PUT',
        body: {
          welcomeAllowanceCount: Number(welcomeCount),
          monthlyFreeAllowanceCount: Number(monthlyCount),
          lowBalanceThreshold: Number(lowThreshold),
        },
      });
      setFeedback('Welcome and monthly allowance settings updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update config');
    }
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/packages/admin', {
        method: 'POST',
        body: {
          code: code.trim(),
          name: name.trim(),
          assessmentCredits: Number(credits),
          priceEtb: Number(priceEtb),
          validityDays: validityDays.trim() ? Number(validityDays) : null,
          isActive: true,
        },
      });
      setCode('');
      setName('');
      setFeedback('ETB package created cleanly.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create package');
    }
  };

  const handleTogglePackage = async (pkg: PackageItem) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/packages/admin/${pkg.id}/status`, {
        method: 'PATCH',
        body: { isActive: !pkg.isActive },
      });
      setFeedback(`Package ${pkg.code} ${!pkg.isActive ? 'activated' : 'deactivated'}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toggle failed');
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/allowances/admin/adjust', {
        method: 'POST',
        body: {
          userId: adjustUserId.trim(),
          delta: Number(adjustDelta),
          reason: adjustReason.trim(),
        },
      });
      setAdjustReason('');
      setFeedback('Manual allowance adjustment applied and audited.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed');
    }
  };

  const handleAssignPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/v1/packages/admin/assign', {
        method: 'POST',
        body: {
          userId: assignUserId.trim(),
          packageId: assignPackageId.trim(),
          reason: assignReason.trim(),
        },
      });
      setAssignReason('');
      setFeedback('Package manually assigned and activated cleanly.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Manual package assignment failed');
    }
  };

  const startEditPackage = (pkg: PackageItem) => {
    setEditingPkg(pkg);
    setEditPkgName(pkg.name);
    setEditPkgCredits(String(pkg.assessmentCredits));
    setEditPkgPrice(String(pkg.priceEtb));
    setEditPkgValidity(pkg.validityDays ? String(pkg.validityDays) : '');
  };

  const handleUpdatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPkg) return;
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/packages/admin/${editingPkg.id}`, {
        method: 'PATCH',
        body: {
          name: editPkgName.trim(),
          assessmentCredits: Number(editPkgCredits),
          priceEtb: Number(editPkgPrice),
          validityDays: editPkgValidity.trim() ? Number(editPkgValidity) : null,
        },
      });
      setEditingPkg(null);
      setFeedback('Package updated cleanly.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update package');
    }
  };

  return (
    <DashboardShell
      title="Packages & Allowances"
      subtitle="Configure ETB assessment packages, welcome/monthly allowances, balances, and manual adjustments"
      requiredPermission="admin:read"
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

        {/* Allowance Policy Config */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Welcome & Monthly Free Allowance Configuration
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs text-slate-600">
                Welcome Allowance Count
              </label>
              <input
                type="number"
                value={welcomeCount}
                onChange={(e) => setWelcomeCount(e.target.value)}
                disabled={!isSuperAdmin}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Monthly Free Allowance Count
              </label>
              <input
                type="number"
                value={monthlyCount}
                onChange={(e) => setMonthlyCount(e.target.value)}
                disabled={!isSuperAdmin}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600">
                Low Balance Warning Threshold
              </label>
              <input
                type="number"
                value={lowThreshold}
                onChange={(e) => setLowThreshold(e.target.value)}
                disabled={!isSuperAdmin}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => void handleSaveAllowanceConfig()}
              className="mt-3 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Save Allowance Policy
            </button>
          )}
        </section>

        {/* Create Package & Adjust Allowance (SUPER_ADMIN only) */}
        {isSuperAdmin && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleCreatePackage}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Create ETB Package
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Code (STARTER_3)"
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name (Starter 3)"
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  type="number"
                  required
                  value={credits}
                  onChange={(e) => setCredits(e.target.value)}
                  placeholder="Credits"
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  value={priceEtb}
                  onChange={(e) => setPriceEtb(e.target.value)}
                  placeholder="Price ETB"
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  type="number"
                  value={validityDays}
                  onChange={(e) => setValidityDays(e.target.value)}
                  placeholder="Validity Days"
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white"
              >
                Create Package
              </button>
            </form>

            <form
              onSubmit={handleAdjust}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Manual Allowance Adjustment (Audited)
              </h2>
              <input
                type="text"
                required
                value={adjustUserId}
                onChange={(e) => setAdjustUserId(e.target.value)}
                placeholder="Target User UUID"
                className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  required
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="w-28 rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Mandatory audit reason"
                  className="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Apply Adjustment
              </button>
            </form>

            <form
              onSubmit={handleAssignPackage}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 lg:col-span-2"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Manual Package Assignment (Audited)
              </h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={assignUserId}
                  onChange={(e) => setAssignUserId(e.target.value)}
                  placeholder="Target User UUID"
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
                <select
                  required
                  aria-label="Select package to assign"
                  value={assignPackageId}
                  onChange={(e) => setAssignPackageId(e.target.value)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="">Select ETB Package...</option>
                  {packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.assessmentCredits} credits · {p.priceEtb} ETB)
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  placeholder="Mandatory assignment reason"
                  className="rounded border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white"
              >
                Assign Package to User
              </button>
            </form>
          </div>
        )}

        {editingPkg && isSuperAdmin && (
          <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Edit Package: {editingPkg.code}
              </h2>
              <button
                type="button"
                onClick={() => setEditingPkg(null)}
                className="text-xs text-slate-600"
              >
                Close
              </button>
            </div>
            <form
              onSubmit={handleUpdatePackage}
              className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-4"
            >
              <input
                type="text"
                required
                value={editPkgName}
                onChange={(e) => setEditPkgName(e.target.value)}
                placeholder="Name"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="number"
                required
                value={editPkgCredits}
                onChange={(e) => setEditPkgCredits(e.target.value)}
                placeholder="Credits"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="number"
                step="0.01"
                required
                value={editPkgPrice}
                onChange={(e) => setEditPkgPrice(e.target.value)}
                placeholder="Price ETB"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <input
                type="number"
                value={editPkgValidity}
                onChange={(e) => setEditPkgValidity(e.target.value)}
                placeholder="Validity Days (empty = unlimited)"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <div className="sm:col-span-4">
                <button
                  type="submit"
                  className="rounded bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  Save Package Changes
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Package Catalog */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            Packages Catalog ({packages.length})
          </h2>
          {loading ? (
            <p className="mt-3 text-sm text-slate-500">Loading packages...</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="py-2 pr-4">Code</th>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Credits</th>
                    <th className="py-2 pr-4">Price (ETB)</th>
                    <th className="py-2 pr-4">Validity</th>
                    <th className="py-2 pr-4">Status</th>
                    {isSuperAdmin && <th className="py-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {packages.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs">{p.code}</td>
                      <td className="py-2.5 pr-4 font-medium">{p.name}</td>
                      <td className="py-2.5 pr-4">{p.assessmentCredits}</td>
                      <td className="py-2.5 pr-4 font-semibold">{p.priceEtb} ETB</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {p.validityDays ? `${p.validityDays} days` : 'Unlimited'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {p.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </td>
                      {isSuperAdmin && (
                        <td className="py-2.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => startEditPackage(p)}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTogglePackage(p)}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                          >
                            {p.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Activated Purchases */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">
            User Package Purchases ({purchases.length})
          </h2>
          {purchases.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No package activations recorded yet.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead>
                  <tr className="uppercase text-slate-500">
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">User</th>
                    <th className="py-2 pr-3">Package</th>
                    <th className="py-2 pr-3">Remaining / Initial</th>
                    <th className="py-2 pr-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchases.map((up) => (
                    <tr key={up.id}>
                      <td className="py-2 pr-3 font-mono">{up.purchaseReference}</td>
                      <td className="py-2 pr-3">{up.userDisplayName}</td>
                      <td className="py-2 pr-3">{up.packageName}</td>
                      <td className="py-2 pr-3">
                        {up.remainingCredits} / {up.initialCredits}
                      </td>
                      <td className="py-2 pr-3 font-semibold">
                        {up.userPackageStatus}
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
