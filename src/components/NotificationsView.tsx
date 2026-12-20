import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '../lib/types';
import { authFetch } from '../lib/firebase';

interface NotificationsViewProps {
  onOpenTicket: (id: number) => void;
  onUnreadChanged: (count: number) => void;
}

export function NotificationsView({
  onOpenTicket,
  onUnreadChanged,
}: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/notifications');
      const data = await res.json();
      if (res.ok) {
        setItems(data.notifications);
        onUnreadChanged(
          (data.notifications as NotificationItem[]).filter((n) => !n.isRead).length,
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const markRead = async (n: NotificationItem) => {
    if (!n.isRead) {
      await authFetch(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
      const next = items.map((x) => (x.id === n.id ? { ...x, isRead: true } : x));
      setItems(next);
      onUnreadChanged(next.filter((x) => !x.isRead).length);
    }
    if (n.ticketId) onOpenTicket(n.ticketId);
  };

  const markAllRead = async () => {
    await authFetch('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
    onUnreadChanged(0);
  };

  const unread = items.filter((n) => !n.isRead).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Notifications
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Updates on ticket assignments, replies, escalations, and resolutions.
          </p>
        </div>
        {unread > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">You are all caught up</p>
            <p className="text-xs text-slate-500 mt-1">
              New ticket events will appear here automatically.
            </p>
          </div>
        ) : (
          items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => markRead(n)}
              className={`w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors cursor-pointer ${
                !n.isRead ? 'bg-indigo-50/40' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <p className={`text-sm ${!n.isRead ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                  {n.message}
                </p>
                <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                  {new Date(n.createdAt).toLocaleDateString()}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {!n.isRead ? 'Unread · ' : ''}
                {n.ticketId ? 'Open ticket' : n.type.replace(/_/g, ' ')}
              </p>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
