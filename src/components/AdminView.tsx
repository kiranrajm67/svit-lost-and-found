import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Shield, Trash2 } from 'lucide-react';
import { apiRequest } from '../api';
import { ItemStatus, User } from '../types';
import { StatusText } from './StatusText';

interface AdminViewProps {
  currentUser: User | null;
  token: string | null;
  onAuthSuccess: (token: string, user: User) => void;
  onSelectItem: (id: number) => void;
  onOpenClaimThread: (claimId: number) => void;
}

interface PendingClaimRow {
  id: number;
  item_id: number;
  item_name: string;
  report_type: 'lost' | 'found';
  private_notes: string | null;
  verification_answer: string;
  proof_url: string | null;
  poster_name: string;
  poster_email: string;
  poster_phone: string;
  claimant_name: string;
  claimant_email: string;
  claimant_phone: string;
  claimant_campus_id: string | null;
}

interface AdminItemRow {
  id: number;
  name: string;
  report_type: 'lost' | 'found';
  location: string;
  item_date: string;
  status: ItemStatus;
  reporter_name: string;
  reporter_email: string;
  reporter_phone: string;
}

const STATUSES: ItemStatus[] = [
  'Reported',
  'Under Review',
  'Claimed',
  'Returned',
  'Closed',
];

export function AdminView({
  currentUser,
  token,
  onAuthSuccess,
  onSelectItem,
  onOpenClaimThread,
}: AdminViewProps) {
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    envManaged: boolean;
  } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [adminName, setAdminName] = useState('SVIT Campus Admin');
  const [adminEmail, setAdminEmail] = useState('admin@svit.edu');
  const [authError, setAuthError] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const [pendingClaims, setPendingClaims] = useState<PendingClaimRow[]>([]);
  const [items, setItems] = useState<AdminItemRow[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [returnedCount, setReturnedCount] = useState(0);
  const [remarksMap, setRemarksMap] = useState<Record<number, string>>({});
  const [statusMap, setStatusMap] = useState<Record<number, ItemStatus>>({});
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!token || currentUser?.role !== 'admin') return;
    setLoading(true);
    try {
      const res = await apiRequest<{
        pending_claims: PendingClaimRow[];
        items: AdminItemRow[];
        total_users: number;
        returned_count: number;
      }>('/api/admin/overview', {}, token);
      setPendingClaims(res.pending_claims);
      setItems(res.items);
      setTotalUsers(res.total_users);
      setReturnedCount(res.returned_count);
      const nextStatuses: Record<number, ItemStatus> = {};
      for (const it of res.items) nextStatuses[it.id] = it.status;
      setStatusMap(nextStatuses);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to load admin panel.');
    } finally {
      setLoading(false);
    }
  }, [token, currentUser]);

  useEffect(() => {
    apiRequest<{ configured: boolean; envManaged: boolean }>(
      '/api/auth/admin-status'
    )
      .then((res) => {
        setAdminStatus(res);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (currentUser?.role === 'admin' && token) {
      loadOverview();
    }
  }, [currentUser, token, loadOverview]);

  const handleFirstRunSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: User }>(
        '/api/auth/admin-setup',
        {
          method: 'POST',
          body: JSON.stringify({
            full_name: adminName.trim(),
            email: adminEmail.trim(),
            passcode,
          }),
        }
      );
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed.');
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: User }>(
        '/api/auth/admin-login',
        {
          method: 'POST',
          body: JSON.stringify({ passcode }),
        }
      );
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const handleReviewClaim = async (
    claimId: number,
    decision: 'approve' | 'reject'
  ) => {
    if (!token) return;
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/claims/${claimId}/review`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            admin_remarks: remarksMap[claimId] || '',
          }),
        },
        token
      );
      setFeedback(res.message);
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Review failed.');
    }
  };

  const handleUpdateStatus = async (itemId: number) => {
    if (!token) return;
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/items/${itemId}/status`,
        {
          method: 'POST',
          body: JSON.stringify({ status: statusMap[itemId] }),
        },
        token
      );
      setFeedback(res.message);
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleRemoveSpam = async (itemId: number) => {
    if (!token) return;
    if (!window.confirm('Remove this report permanently for spam/misuse?')) return;
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/items/${itemId}`,
        { method: 'DELETE' },
        token
      );
      setFeedback(res.message);
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Removal failed.');
    }
  };

  // First-Run Setup or Admin Sign-In Gate
  if (currentUser?.role !== 'admin') {
    return (
      <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3">
          {!logoFailed ? (
            <img
              src="/assets/aistudio/image_e592c257.png"
              alt="Sai Vidya Institute of Technology logo"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="w-10 h-10 object-contain shrink-0"
            />
          ) : (
            <Shield className="w-5 h-5 text-[#0F294A]" aria-hidden="true" />
          )}
          <h1 className="text-xl font-bold text-slate-900">
            {adminStatus && !adminStatus.configured
              ? 'First-Run Admin Setup'
              : 'Admin Portal Sign In'}
          </h1>
        </div>

        {authError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-lg p-3 text-xs">
            {authError}
          </div>
        )}

        {adminStatus && !adminStatus.configured ? (
          <form onSubmit={handleFirstRunSetup} className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              No campus Admin passcode has been configured yet. Claim the Admin
              workspace below by setting an initial Admin passcode (stored hashed on
              the server).
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Coordinator Name
              </label>
              <input
                type="text"
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Choose Admin Passcode (Min 6 characters) *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Claim Admin Access
            </button>
          </form>
        ) : (
          <form onSubmit={handleAdminLogin} className="space-y-4">
            <p className="text-xs text-slate-600">
              Enter the campus Admin passcode to access claim verification and
              moderation tools.
            </p>
            <div>
              <label
                htmlFor="admin-passcode"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Admin Passcode *
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Unlock Admin Dashboard
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Admin Moderation Dashboard
        </h1>
        <p className="text-sm text-slate-500">
          Verify ownership claims using private clues, manage status transitions, and
          remove spam.
        </p>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-4 text-sm">
          {feedback}
        </div>
      )}
      {authError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
          {authError}
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pending Claims</div>
          <div className="mt-1 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {pendingClaims.length}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Reports</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {items.length}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Returned Items</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {returnedCount}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Registered Users</div>
          <div className="mt-1 text-2xl font-bold text-[#0F294A] font-mono tabular-nums">
            {totalUsers}
          </div>
        </div>
      </div>

      {/* Pending Claims Verification Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            Pending Claim Verification Queue ({pendingClaims.length})
          </h2>
        </div>

        {loading ? (
          <div className="p-6 animate-pulse h-24 bg-slate-50" />
        ) : pendingClaims.length > 0 ? (
          <div className="divide-y divide-slate-200">
            {pendingClaims.map((c) => (
              <div key={c.id} className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectItem(c.item_id)}
                      className="font-bold text-slate-900 hover:underline cursor-pointer"
                    >
                      {c.item_name}
                    </button>
                    <span className="text-xs text-slate-500 uppercase font-mono">
                      {c.report_type}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    <span className="font-semibold">Poster:</span> {c.poster_name} (
                    {c.poster_email} · {c.poster_phone})
                  </p>
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    <span className="font-semibold">Private Clues: </span>
                    {c.private_notes || 'No private clues recorded.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenClaimThread(c.id)}
                    className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                  >
                    Open In-App Message Thread &rarr;
                  </button>
                </div>

                <div className="lg:col-span-6 space-y-3 text-sm">
                  <p className="text-xs text-slate-600">
                    <span className="font-semibold">Claimant:</span> {c.claimant_name}{' '}
                    {c.claimant_campus_id ? `(${c.claimant_campus_id})` : ''} ·{' '}
                    {c.claimant_email} · {c.claimant_phone}
                  </p>
                  <p className="text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <span className="font-semibold">Claimant Answer: </span>
                    {c.verification_answer}
                  </p>
                  {c.proof_url && (
                    <a
                      href={c.proof_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-xs font-semibold text-sky-700 hover:underline"
                    >
                      View Supporting Proof Image
                    </a>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={remarksMap[c.id] || ''}
                      onChange={(e) =>
                        setRemarksMap((prev) => ({
                          ...prev,
                          [c.id]: e.target.value,
                        }))
                      }
                      placeholder="Admin remarks (e.g., Collect at Desk with ID)"
                      className="flex-1 min-w-[200px] border border-slate-200 rounded-lg px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleReviewClaim(c.id, 'approve')}
                      className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Approve (&rarr; Claimed)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewClaim(c.id, 'reject')}
                      className="px-3.5 py-1.5 bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-6 py-8 text-center text-sm text-slate-500">
            No pending claims awaiting verification.
          </p>
        )}
      </section>

      {/* All Reports Moderation Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">
            All Item Reports &amp; Lifecycle Control
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-6 font-semibold">ID</th>
                <th className="py-3 px-4 font-semibold">Item</th>
                <th className="py-3 px-4 font-semibold">Reporter (Admin Only)</th>
                <th className="py-3 px-4 font-semibold">Current Status</th>
                <th className="py-3 px-4 font-semibold">Update Status</th>
                <th className="py-3 px-6 font-semibold text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-6 font-mono tabular-nums text-xs text-slate-500">
                    #{item.id}
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => onSelectItem(item.id)}
                      className="font-semibold text-slate-900 hover:underline text-left cursor-pointer"
                    >
                      {item.name}
                    </button>
                    <div className="text-xs text-slate-500">
                      {item.report_type.toUpperCase()} · {item.location} ·{' '}
                      <span className="font-mono tabular-nums">{item.item_date}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    <div className="font-semibold text-slate-800">
                      {item.reporter_name}
                    </div>
                    <div>
                      {item.reporter_email} · {item.reporter_phone}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <StatusText status={item.status} />
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5">
                      <select
                        value={statusMap[item.id] || item.status}
                        onChange={(e) =>
                          setStatusMap((prev) => ({
                            ...prev,
                            [item.id]: e.target.value as ItemStatus,
                          }))
                        }
                        aria-label={`Change status for ${item.name}`}
                        className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                      >
                        {STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(item.id)}
                        className="px-3 py-1.5 bg-[#0F294A] text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </td>
                  <td className="py-3 px-6 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemoveSpam(item.id)}
                      className="px-3 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Remove Spam
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
