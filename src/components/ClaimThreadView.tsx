import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Send, Unlock } from 'lucide-react';
import { apiRequest } from '../api';
import { ClaimMessage, ItemStatus, User } from '../types';
import { StatusText } from './StatusText';

interface ClaimThreadViewProps {
  claimId: number;
  currentUser: User | null;
  token: string | null;
  onBackToItem: (itemId: number) => void;
  onNotificationsChanged: () => void;
}

interface ThreadResponse {
  claim: {
    id: number;
    item_id: number;
    claimant_id: number;
    verification_answer: string;
    proof_url: string | null;
    status: 'Pending' | 'Approved' | 'Rejected';
    contact_shared: boolean;
    admin_remarks: string | null;
    created_at: string;
  };
  item: {
    id: number;
    name: string;
    report_type: 'lost' | 'found';
    status: ItemStatus;
    location: string;
    item_date: string;
    user_id: number;
    category_name: string;
  };
  can_view_contact: boolean;
  contacts: {
    poster: { name: string; email: string; phone: string };
    claimant: { name: string; email: string; phone: string };
  } | null;
  messages: ClaimMessage[];
}

export function ClaimThreadView({
  claimId,
  currentUser,
  token,
  onBackToItem,
  onNotificationsChanged,
}: ClaimThreadViewProps) {
  const [data, setData] = useState<ThreadResponse | null>(null);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const loadThread = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ThreadResponse>(
        `/api/claims/${claimId}`,
        {},
        token
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load claim thread.');
    } finally {
      setLoading(false);
    }
  }, [claimId, token]);

  useEffect(() => {
    loadThread();
  }, [loadThread]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !body.trim()) return;
    setSending(true);
    try {
      await apiRequest(
        `/api/claims/${claimId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ body: body.trim() }),
        },
        token
      );
      setBody('');
      await loadThread();
      onNotificationsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleApproveContact = async () => {
    if (!token) return;
    try {
      await apiRequest(
        `/api/claims/${claimId}/approve-contact`,
        { method: 'POST' },
        token
      );
      await loadThread();
      onNotificationsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 animate-pulse space-y-4">
        <div className="h-5 bg-slate-200 rounded w-1/3" />
        <div className="h-48 bg-slate-200 rounded" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm text-rose-700 font-medium">
          {error || 'Claim thread unavailable.'}
        </p>
      </div>
    );
  }

  const { claim, item, can_view_contact, contacts, messages } = data;
  const isPoster = currentUser?.id === item.user_id;

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => onBackToItem(item.id)}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back to {item.name}
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Verification Summary & Privacy Gate */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-bold text-slate-900">
              Claim #{claim.id} Summary
            </h1>
            <StatusText status={item.status} />
          </div>

          <div className="text-sm space-y-1">
            <div className="font-semibold text-slate-900">{item.name}</div>
            <div className="text-xs text-slate-500">
              {item.category_name} · {item.location} · Claim Status:{' '}
              <span className="font-semibold text-slate-800">{claim.status}</span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-1.5">
            <div className="text-xs font-semibold text-slate-500">
              Verification Answer Submitted
            </div>
            <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
              {claim.verification_answer}
            </p>
          </div>

          {claim.proof_url && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-500">
                Supporting Proof Image
              </div>
              <img
                src={claim.proof_url}
                alt="Supporting ownership proof"
                referrerPolicy="no-referrer"
                className="max-h-44 rounded-lg border border-slate-200 object-contain"
              />
            </div>
          )}

          {claim.admin_remarks && (
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 text-xs text-sky-900">
              <span className="font-semibold">Admin Remarks: </span>
              {claim.admin_remarks}
            </div>
          )}

          {can_view_contact && contacts ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-2 text-xs text-emerald-950">
              <div className="font-bold inline-flex items-center gap-1.5">
                <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                Contact Details Unlocked for Handover
              </div>
              <div>
                <span className="font-semibold">Item Poster: </span>
                {contacts.poster.name} · {contacts.poster.email} ·{' '}
                <span className="font-mono tabular-nums">{contacts.poster.phone}</span>
              </div>
              <div>
                <span className="font-semibold">Claimant: </span>
                {contacts.claimant.name} · {contacts.claimant.email} ·{' '}
                <span className="font-mono tabular-nums">{contacts.claimant.phone}</span>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-2">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 flex items-start gap-2">
                <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Phone numbers and email addresses stay hidden until Admin approves
                  this claim or the item poster approves contact sharing.
                </span>
              </div>

              {isPoster && claim.status === 'Pending' && (
                <button
                  type="button"
                  onClick={handleApproveContact}
                  className="w-full py-2 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Approve Contact Sharing with Claimant
                </button>
              )}
            </div>
          )}
        </section>

        {/* Private In-App Messaging */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Private In-App Communication
            </h2>
            <p className="text-xs text-slate-500">
              Ask clarifying verification questions safely without sharing personal phone
              numbers.
            </p>
          </div>

          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
            {messages.length > 0 ? (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-lg border text-sm ${
                    m.is_me
                      ? 'bg-sky-50/70 border-sky-200 ml-6'
                      : 'bg-slate-50 border-slate-200 mr-6'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                    <span className="font-semibold text-slate-700">
                      {m.sender_label}
                    </span>
                    <span className="font-mono tabular-nums">
                      {m.created_at.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <p className="text-slate-800 leading-relaxed">{m.body}</p>
                </div>
              ))
            ) : (
              <div className="border border-dashed border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                No messages yet. Start the conversation below to confirm item details.
              </div>
            )}
          </div>

          <form onSubmit={handleSend} className="flex gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write a message..."
              required
              className="flex-1 border border-slate-200 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2 bg-[#0F294A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              Send
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
