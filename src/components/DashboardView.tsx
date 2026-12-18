import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api';
import { Item, ItemStatus, NotificationItem, User } from '../types';
import { StatusText } from './StatusText';

interface DashboardViewProps {
  currentUser: User | null;
  token: string | null;
  onReport: (type: 'lost' | 'found') => void;
  onSelectItem: (id: number) => void;
  onEditItem: (item: Item) => void;
  onOpenClaimThread: (claimId: number) => void;
  onNotificationsChanged: () => void;
  onRequireAuth: () => void;
}

interface DashboardClaim {
  id: number;
  item_id: number;
  status: 'Pending' | 'Approved' | 'Rejected';
  admin_remarks: string | null;
  item_name: string;
  item_status: ItemStatus;
  report_type: 'lost' | 'found';
}

export function DashboardView({
  currentUser,
  token,
  onReport,
  onSelectItem,
  onEditItem,
  onOpenClaimThread,
  onNotificationsChanged,
  onRequireAuth,
}: DashboardViewProps) {
  const [items, setItems] = useState<(Item & { claim_count: number })[]>([]);
  const [claims, setClaims] = useState<DashboardClaim[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        items: (Item & { claim_count: number })[];
        claims: DashboardClaim[];
        notifications: NotificationItem[];
      }>('/api/dashboard', {}, token);
      setItems(res.items);
      setClaims(res.claims);
      setNotifications(res.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      loadDashboard();
    } else {
      setLoading(false);
    }
  }, [token, loadDashboard]);

  if (!currentUser || !token) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">My Dashboard</h1>
        <p className="text-sm text-slate-600">
          Sign in to track your reported items, submitted claims, and in-app
          notifications.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-5 py-2.5 bg-[#0F294A] text-white text-sm font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  const markRead = async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' }, token);
    await loadDashboard();
    onNotificationsChanged();
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' }, token);
    await loadDashboard();
    onNotificationsChanged();
  };

  const deleteReport = async (id: number) => {
    if (!window.confirm('Delete this report permanently?')) return;
    try {
      await apiRequest(`/api/items/${id}`, { method: 'DELETE' }, token);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete report.');
    }
  };

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Dashboard</h1>
          <p className="text-sm text-slate-500">
            Signed in as {currentUser.full_name} ({currentUser.user_type})
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onReport('lost')}
            className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Report Lost
          </button>
          <button
            type="button"
            onClick={() => onReport('found')}
            className="px-4 py-2 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Post Found
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 animate-pulse space-y-4">
          <div className="h-4 bg-slate-200 rounded w-1/4" />
          <div className="h-32 bg-slate-200 rounded" />
        </div>
      ) : (
        <>
          {/* Notifications */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-slate-600" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">
                  Notifications{' '}
                  {unreadCount > 0 && (
                    <span className="font-mono tabular-nums text-sky-700">
                      ({unreadCount} unread)
                    </span>
                  )}
                </h2>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-xs font-semibold text-[#0F294A] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Mark all read
                </button>
              )}
            </div>

            {notifications.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      n.is_read === 0 ? 'bg-sky-50/40' : ''
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900">
                        {n.is_read === 0 && (
                          <span className="text-sky-700 mr-1.5">New ·</span>
                        )}
                        {n.title}
                      </div>
                      <p className="text-xs text-slate-600">
                        {n.message} ·{' '}
                        <span className="font-mono tabular-nums text-slate-400">
                          {n.created_at.slice(0, 16).replace('T', ' ')}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {n.item_id && (
                        <button
                          type="button"
                          onClick={() => onSelectItem(n.item_id!)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Open Item
                        </button>
                      )}
                      {n.is_read === 0 && (
                        <button
                          type="button"
                          onClick={() => markRead(n.id)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-6 py-8 text-center text-sm text-slate-500">
                No notifications yet. Updates about your claims and reports appear here.
              </p>
            )}
          </section>

          {/* My Reported Items Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                My Reported Items ({items.length})
              </h2>
            </div>

            {items.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-6 font-semibold">Item</th>
                      <th className="py-3 px-4 font-semibold">Type</th>
                      <th className="py-3 px-4 font-semibold">Location</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Claims</th>
                      <th className="py-3 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-6">
                          <button
                            type="button"
                            onClick={() => onSelectItem(item.id)}
                            className="font-semibold text-slate-900 hover:text-[#0F294A] hover:underline text-left cursor-pointer"
                          >
                            {item.name}
                          </button>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {item.item_date}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold capitalize">
                          <span
                            className={
                              item.report_type === 'found'
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }
                          >
                            {item.report_type}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{item.location}</td>
                        <td className="py-3 px-4">
                          <StatusText status={item.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {item.claim_count}
                        </td>
                        <td className="py-3 px-6 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectItem(item.id)}
                              className="text-xs font-medium text-slate-700 hover:underline cursor-pointer"
                            >
                              View
                            </button>
                            {(item.status === 'Reported' ||
                              currentUser.role === 'admin') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEditItem(item)}
                                  className="text-xs font-medium text-[#0F294A] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" aria-hidden="true" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteReport(item.id)}
                                  className="text-xs font-medium text-rose-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-6 py-10 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  You have not submitted any lost or found reports yet.
                </p>
                <button
                  type="button"
                  onClick={() => onReport('lost')}
                  className="px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Log First Report
                </button>
              </div>
            )}
          </section>

          {/* My Submitted Claims Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                My Submitted Claims ({claims.length})
              </h2>
            </div>

            {claims.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-6 font-semibold">Item</th>
                      <th className="py-3 px-4 font-semibold">Claim Status</th>
                      <th className="py-3 px-4 font-semibold">Item Status</th>
                      <th className="py-3 px-4 font-semibold">Admin Remarks</th>
                      <th className="py-3 px-6 font-semibold text-right">Thread</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {claims.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-6">
                          <button
                            type="button"
                            onClick={() => onSelectItem(c.item_id)}
                            className="font-semibold text-slate-900 hover:underline text-left cursor-pointer"
                          >
                            {c.item_name}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          <span
                            className={
                              c.status === 'Approved'
                                ? 'text-emerald-700'
                                : c.status === 'Rejected'
                                ? 'text-rose-700'
                                : 'text-amber-700'
                            }
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <StatusText status={c.item_status} />
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {c.admin_remarks || 'Awaiting review'}
                        </td>
                        <td className="py-3 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenClaimThread(c.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            Open Thread
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-6 py-8 text-center text-sm text-slate-500">
                No claims submitted yet.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
