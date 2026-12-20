import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  BookOpen,
  Inbox,
  Menu,
  Plus,
  Settings,
  User,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase';
import type { AppUser, Category, TicketListItem } from './lib/types';
import { SignInView } from './components/SignInView';
import { TicketListView } from './components/TicketListView';
import { TicketDetailView } from './components/TicketDetailView';
import { NewTicketModal } from './components/NewTicketModal';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { AnalyticsView } from './components/AnalyticsView';
import { AdminSettingsView } from './components/AdminSettingsView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';

type NavView =
  | 'queue'
  | 'my-tickets'
  | 'ticket-detail'
  | 'kb'
  | 'analytics'
  | 'admin'
  | 'notifications'
  | 'profile';

interface AgentOption {
  id: number;
  name: string;
  department: string;
  isActive: boolean;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [view, setView] = useState<NavView>('queue');
  const [prevListView, setPrevListView] = useState<'queue' | 'my-tickets'>('queue');
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [tickets, setTickets] = useState<TicketListItem[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [assignedFilter, setAssignedFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const loadBootstrap = useCallback(async () => {
    try {
      setAuthError(null);
      const profRes = await authFetch('/api/auth/profile');
      const profData = await profRes.json();
      if (!profRes.ok) {
        throw new Error(profData.error || 'Could not load your account profile.');
      }
      const loadedUser: AppUser = profData.user;
      setUser(loadedUser);
      setUnreadCount(profData.unreadNotifications ?? 0);
      if (loadedUser.role === 'customer') {
        setView('my-tickets');
        setPrevListView('my-tickets');
      }

      const catRes = await authFetch('/api/categories');
      const catData = await catRes.json();
      if (catRes.ok) setCategories(catData.categories);

      if (loadedUser.role !== 'customer') {
        const agRes = await authFetch('/api/users/agents');
        const agData = await agRes.json();
        if (agRes.ok) setAgents(agData.agents);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to connect to IntelliDesk.',
      );
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        await loadBootstrap();
      } else {
        setUser(null);
        setTickets([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [loadBootstrap]);

  const loadCategories = useCallback(async () => {
    if (!user) return;
    const res = await authFetch('/api/categories');
    const data = await res.json();
    if (res.ok) setCategories(data.categories);
  }, [user]);

  const loadTickets = useCallback(async () => {
    if (!user) return;
    if (view !== 'queue' && view !== 'my-tickets') return;
    setTicketsLoading(true);
    setTicketsError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (priorityFilter !== 'all') params.set('priority', priorityFilter);
      if (categoryFilter !== 'all') params.set('categoryId', categoryFilter);
      if (view === 'my-tickets' || user.role === 'customer') {
        params.set('scope', 'mine');
      } else if (assignedFilter !== 'all') {
        params.set('assigned', assignedFilter);
      }
      params.set('sort', sortBy);

      const res = await authFetch(`/api/tickets?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load tickets.');
      setTickets(data.tickets);
    } catch (err) {
      setTicketsError(
        err instanceof Error ? err.message : 'Failed to load tickets.',
      );
    } finally {
      setTicketsLoading(false);
    }
  }, [
    user,
    view,
    search,
    statusFilter,
    priorityFilter,
    categoryFilter,
    assignedFilter,
    sortBy,
  ]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const openTicket = (id: number) => {
    if (view === 'queue' || view === 'my-tickets') {
      setPrevListView(view);
    }
    setSelectedTicketId(id);
    setView('ticket-detail');
    setSidebarOpen(false);
  };

  const navigate = (next: NavView) => {
    setView(next);
    setSidebarOpen(false);
  };

  const handleSignOut = async () => {
    await logOut();
    setUser(null);
    setView('queue');
    setSelectedTicketId(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <p className="text-sm text-slate-500">Loading IntelliDesk...</p>
      </div>
    );
  }

  if (!user) {
    return <SignInView externalError={authError} />;
  }

  const isStaff = user.role === 'agent' || user.role === 'admin';
  const isAdmin = user.role === 'admin';

  const breadcrumbLabel: Record<NavView, string> = {
    queue: 'Ticket Queue',
    'my-tickets': 'My Tickets',
    'ticket-detail': 'Ticket Details',
    kb: 'Knowledge Base',
    analytics: 'Reports & Analytics',
    admin: 'Administration',
    notifications: 'Notifications',
    profile: 'Profile Settings',
  };

  const navItems: Array<{
    id: NavView;
    label: string;
    icon: typeof Inbox;
    show: boolean;
    badge?: number;
  }> = [
    { id: 'queue', label: 'Ticket queue', icon: Inbox, show: isStaff },
    { id: 'my-tickets', label: 'My tickets', icon: User, show: true },
    { id: 'kb', label: 'Knowledge base', icon: BookOpen, show: true },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, show: isStaff },
    { id: 'admin', label: 'Administration', icon: Users, show: isAdmin },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      show: true,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    { id: 'profile', label: 'Settings', icon: Settings, show: true },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[248px] bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(isStaff ? 'queue' : 'my-tickets')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap cursor-pointer"
          >
            IntelliDesk
          </button>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 flex flex-col gap-1" aria-label="Main navigation">
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              const active =
                view === item.id ||
                (view === 'ticket-detail' && prevListView === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-indigo-50 text-indigo-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="font-mono tabular-nums text-[11px] font-semibold text-indigo-700">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => navigate('profile')}
            className="w-full text-left flex flex-col gap-0.5 hover:opacity-80 cursor-pointer"
          >
            <span className="text-sm font-semibold text-slate-900 truncate">
              {user.name}
            </span>
            <span className="text-xs text-slate-500 truncate">
              {user.role.charAt(0).toUpperCase() + user.role.slice(1)} · {user.department}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs text-slate-500 truncate">
              IntelliDesk <span aria-hidden="true" className="mx-1">/</span>{' '}
              <span className="text-slate-900 font-medium">
                {breadcrumbLabel[view]}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('notifications')}
              aria-label="View notifications"
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 relative cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="sr-only">{unreadCount} unread notifications</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setNewTicketOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New ticket</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
          {toast && (
            <div
              role="status"
              className="mb-5 p-3.5 rounded-lg border border-indigo-200 bg-indigo-50 text-sm text-indigo-900 flex items-center justify-between gap-4"
            >
              <span>{toast}</span>
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => setToast(null)}
                className="text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {(view === 'queue' || view === 'my-tickets') && (
            <TicketListView
              title={view === 'my-tickets' ? 'My support tickets' : 'Support ticket queue'}
              subtitle={
                view === 'my-tickets'
                  ? 'Submit requests, attach receipts, reply to agents, and rate completed resolutions.'
                  : 'Triage incoming requests with confidence-rated AI predictions and knowledge-base drafts.'
              }
              isCustomerView={view === 'my-tickets' || !isStaff}
              tickets={tickets}
              categories={categories}
              loading={ticketsLoading}
              error={ticketsError}
              search={search}
              onSearchChange={setSearch}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              priorityFilter={priorityFilter}
              onPriorityFilterChange={setPriorityFilter}
              categoryFilter={categoryFilter}
              onCategoryFilterChange={setCategoryFilter}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              assignedFilter={assignedFilter}
              onAssignedFilterChange={setAssignedFilter}
              onOpenTicket={openTicket}
              onNewTicket={() => setNewTicketOpen(true)}
            />
          )}

          {view === 'ticket-detail' && selectedTicketId !== null && (
            <TicketDetailView
              ticketId={selectedTicketId}
              isStaffView={isStaff && prevListView !== 'my-tickets'}
              categories={categories}
              agents={agents}
              currentUserId={user.id}
              onBack={() => navigate(prevListView)}
              onTicketChanged={() => void loadTickets()}
              onOpenTicket={openTicket}
              onOpenArticle={(articleId) => {
                setSelectedArticleId(articleId);
                setView('kb');
              }}
            />
          )}

          {view === 'kb' && (
            <KnowledgeBaseView
              canManage={isAdmin}
              categories={categories}
              initialArticleId={selectedArticleId}
              onClearInitialArticle={() => setSelectedArticleId(null)}
            />
          )}

          {view === 'analytics' && isStaff && <AnalyticsView isAdmin={isAdmin} />}

          {view === 'admin' && isAdmin && (
            <AdminSettingsView
              currentUserId={user.id}
              categories={categories}
              onCategoriesChanged={() => void loadCategories()}
            />
          )}

          {view === 'notifications' && (
            <NotificationsView
              onOpenTicket={openTicket}
              onUnreadChanged={setUnreadCount}
            />
          )}

          {view === 'profile' && (
            <ProfileView
              user={user}
              onUserUpdated={setUser}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {newTicketOpen && (
        <NewTicketModal
          categories={categories}
          onClose={() => setNewTicketOpen(false)}
          onCreated={(ticketId, aiWarning) => {
            setNewTicketOpen(false);
            showToast(
              aiWarning
                ? `Ticket created. Note: ${aiWarning}`
                : 'Ticket created and analysed.',
            );
            openTicket(ticketId);
          }}
        />
      )}
    </div>
  );
}
