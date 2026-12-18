import { useCallback, useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { apiRequest } from './api';
import { AdminView } from './components/AdminView';
import { AuthView } from './components/AuthView';
import { ClaimThreadView } from './components/ClaimThreadView';
import { DashboardView } from './components/DashboardView';
import { HomeView } from './components/HomeView';
import { ItemDetailView } from './components/ItemDetailView';
import { ReportView } from './components/ReportView';
import { SearchView } from './components/SearchView';
import { CampusStats, Category, Item, User } from './types';

type ActiveView =
  | { name: 'home' }
  | { name: 'search'; q: string; type: 'all' | 'lost' | 'found' }
  | { name: 'report'; type: 'lost' | 'found'; editingItem?: Item | null }
  | { name: 'detail'; itemId: number }
  | { name: 'claim'; claimId: number }
  | { name: 'dashboard' }
  | { name: 'admin' }
  | { name: 'auth' };

export default function App() {
  const [view, setView] = useState<ActiveView>({ name: 'home' });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  // In-memory auth session token (never stored in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const [categories, setCategories] = useState<Category[]>([]);
  const [stats, setStats] = useState<CampusStats>({
    total: 0,
    found_count: 0,
    lost_count: 0,
    returned_count: 0,
  });
  const [recentFound, setRecentFound] = useState<Item[]>([]);
  const [recentLost, setRecentLost] = useState<Item[]>([]);

  const loadPublicData = useCallback(async () => {
    try {
      const [catsRes, statsRes, foundRes, lostRes] = await Promise.all([
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<CampusStats>('/api/stats'),
        apiRequest<{ items: Item[] }>('/api/items?type=found&per_page=3'),
        apiRequest<{ items: Item[] }>('/api/items?type=lost&per_page=3'),
      ]);
      setCategories(catsRes.categories);
      setStats(statsRes);
      setRecentFound(foundRes.items);
      setRecentLost(lostRes.items);
    } catch {
      // Handled gracefully by child views
    }
  }, []);

  const refreshMe = useCallback(async (authToken: string | null) => {
    if (!authToken) {
      setUnreadCount(0);
      return;
    }
    try {
      const res = await apiRequest<{
        user: User | null;
        unread_notifications: number;
      }>('/api/auth/me', {}, authToken);
      if (res.user) {
        setCurrentUser(res.user);
        setUnreadCount(res.unread_notifications);
      } else {
        setToken(null);
        setCurrentUser(null);
        setUnreadCount(0);
      }
    } catch {
      setToken(null);
      setCurrentUser(null);
      setUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  const navigate = (next: ActiveView) => {
    setView(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthSuccess = (newToken: string, user: User) => {
    setToken(newToken);
    setCurrentUser(user);
    refreshMe(newToken);
    if (user.role === 'admin') {
      navigate({ name: 'admin' });
    } else {
      navigate({ name: 'dashboard' });
    }
  };

  const handleSignOut = () => {
    setToken(null);
    setCurrentUser(null);
    setUnreadCount(0);
    navigate({ name: 'home' });
  };

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 cursor-pointer ${
      active
        ? 'text-[#0F294A] border-[#0F294A] font-semibold'
        : 'text-slate-600 border-transparent hover:text-slate-900'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: College Logo & Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate({ name: 'home' })}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0F294A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {!logoFailed && (
              <img
                src="/assets/aistudio/image_e592c257.png"
                alt="Sai Vidya Institute of Technology logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-10 h-10 object-contain shrink-0"
              />
            )}
            <span>SVIT Lost &amp; Found</span>
          </button>

          {/* Zone 2: 5 Concise Single-Line Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6"
          >
            <button
              type="button"
              onClick={() => navigate({ name: 'home' })}
              className={navLinkClass(view.name === 'home')}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'search', q: '', type: 'all' })}
              className={navLinkClass(view.name === 'search')}
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'report', type: 'lost' })}
              className={navLinkClass(view.name === 'report')}
            >
              Report Item
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'dashboard' })}
              className={navLinkClass(view.name === 'dashboard')}
            >
              Dashboard
              {unreadCount > 0 && (
                <span className="ml-1 font-mono tabular-nums text-xs text-sky-700">
                  ({unreadCount})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'admin' })}
              className={navLinkClass(view.name === 'admin')}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {currentUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="hidden md:inline-flex px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign Out ({currentUser.full_name.split(' ')[0]})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate({ name: 'auth' })}
                className="hidden md:inline-flex px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            <button
              type="button"
              onClick={() => navigate({ name: 'home' })}
              className="block w-full text-left py-2 text-sm font-medium text-slate-700"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'search', q: '', type: 'all' })}
              className="block w-full text-left py-2 text-sm font-medium text-slate-700"
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'report', type: 'lost' })}
              className="block w-full text-left py-2 text-sm font-medium text-slate-700"
            >
              Report Item
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'dashboard' })}
              className="block w-full text-left py-2 text-sm font-medium text-slate-700"
            >
              Dashboard {unreadCount > 0 ? `(${unreadCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'admin' })}
              className="block w-full text-left py-2 text-sm font-medium text-slate-700"
            >
              Admin
            </button>
            <div className="pt-2 border-t border-slate-100">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-lg"
                >
                  Sign Out ({currentUser.full_name})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate({ name: 'auth' })}
                  className="w-full py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg"
                >
                  Sign In / Register
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {view.name === 'home' && (
          <HomeView
            stats={stats}
            recentFound={recentFound}
            recentLost={recentLost}
            onSearch={(q, type) => navigate({ name: 'search', q, type })}
            onReport={(type) => navigate({ name: 'report', type })}
            onBrowseType={(type) => navigate({ name: 'search', q: '', type })}
            onSelectItem={(itemId) => navigate({ name: 'detail', itemId })}
          />
        )}

        {view.name === 'search' && (
          <SearchView
            categories={categories}
            initialQuery={view.q}
            initialType={view.type}
            onSelectItem={(itemId) => navigate({ name: 'detail', itemId })}
          />
        )}

        {view.name === 'report' && (
          <ReportView
            key={
              view.editingItem
                ? `edit-${view.editingItem.id}`
                : `new-${view.type}`
            }
            categories={categories}
            token={token}
            initialType={view.type}
            editingItem={view.editingItem}
            onSaved={(itemId) => {
              loadPublicData();
              navigate({ name: 'detail', itemId });
            }}
            onCancel={() => navigate({ name: 'home' })}
            onRequireAuth={() => navigate({ name: 'auth' })}
          />
        )}

        {view.name === 'detail' && (
          <ItemDetailView
            itemId={view.itemId}
            currentUser={currentUser}
            token={token}
            onBack={() => navigate({ name: 'search', q: '', type: 'all' })}
            onSelectItem={(itemId) => navigate({ name: 'detail', itemId })}
            onEditItem={(item) =>
              navigate({
                name: 'report',
                type: item.report_type,
                editingItem: item,
              })
            }
            onDeleted={() => {
              loadPublicData();
              navigate({ name: 'dashboard' });
            }}
            onPhotosChanged={loadPublicData}
            onOpenClaimThread={(claimId) =>
              navigate({ name: 'claim', claimId })
            }
            onRequireAuth={() => navigate({ name: 'auth' })}
          />
        )}

        {view.name === 'claim' && (
          <ClaimThreadView
            claimId={view.claimId}
            currentUser={currentUser}
            token={token}
            onBackToItem={(itemId) => navigate({ name: 'detail', itemId })}
            onNotificationsChanged={() => refreshMe(token)}
          />
        )}

        {view.name === 'dashboard' && (
          <DashboardView
            currentUser={currentUser}
            token={token}
            onReport={(type) => navigate({ name: 'report', type })}
            onSelectItem={(itemId) => navigate({ name: 'detail', itemId })}
            onEditItem={(item) =>
              navigate({
                name: 'report',
                type: item.report_type,
                editingItem: item,
              })
            }
            onOpenClaimThread={(claimId) =>
              navigate({ name: 'claim', claimId })
            }
            onNotificationsChanged={() => refreshMe(token)}
            onRequireAuth={() => navigate({ name: 'auth' })}
          />
        )}

        {view.name === 'admin' && (
          <AdminView
            currentUser={currentUser}
            token={token}
            onAuthSuccess={handleAuthSuccess}
            onSelectItem={(itemId) => navigate({ name: 'detail', itemId })}
            onOpenClaimThread={(claimId) =>
              navigate({ name: 'claim', claimId })
            }
          />
        )}

        {view.name === 'auth' && <AuthView onAuthSuccess={handleAuthSuccess} />}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-2">
            {!logoFailed && (
              <img
                src="/assets/aistudio/image_e592c257.png"
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-6 h-6 object-contain shrink-0"
              />
            )}
            <span>
              &copy; 2026 Sai Vidya Institute of Technology · Campus Lost &amp; Found
              Portal
            </span>
          </span>
          <span>
            Privacy Protected: Personal phone numbers and emails are never shown
            publicly.
          </span>
        </div>
      </footer>
    </div>
  );
}
