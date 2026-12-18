import { useEffect, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { apiRequest } from '../api';
import { Category, Item, ItemStatus } from '../types';
import { ItemCard } from './ItemCard';

interface SearchViewProps {
  categories: Category[];
  initialQuery?: string;
  initialType?: 'all' | 'lost' | 'found';
  onSelectItem: (itemId: number) => void;
}

const STATUSES: ItemStatus[] = [
  'Reported',
  'Under Review',
  'Claimed',
  'Returned',
  'Closed',
];

export function SearchView({
  categories,
  initialQuery = '',
  initialType = 'all',
  onSelectItem,
}: SearchViewProps) {
  const [q, setQ] = useState(initialQuery);
  const [reportType, setReportType] = useState<'all' | 'lost' | 'found'>(
    initialType
  );
  const [categoryId, setCategoryId] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQ(initialQuery);
    setReportType(initialType);
    setPage(1);
  }, [initialQuery, initialType]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (reportType !== 'all') params.set('type', reportType);
        if (categoryId) params.set('category_id', categoryId);
        if (location.trim()) params.set('location', location.trim());
        if (status) params.set('status', status);
        if (dateFrom) params.set('date_from', dateFrom);
        if (dateTo) params.set('date_to', dateTo);
        params.set('page', String(page));
        params.set('per_page', '6');

        const res = await apiRequest<{
          items: Item[];
          pagination: { total: number; total_pages: number; page: number };
        }>(`/api/items?${params.toString()}`);

        if (!cancelled) {
          setItems(res.items);
          setTotal(res.pagination.total);
          setTotalPages(res.pagination.total_pages);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load items.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [q, reportType, categoryId, location, status, dateFrom, dateTo, page]);

  const resetFilters = () => {
    setQ('');
    setReportType('all');
    setCategoryId('');
    setLocation('');
    setStatus('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Filter Sidebar */}
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Filter Listings</h2>
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Report Type
          </label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'found', 'lost'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setReportType(t);
                  setPage(1);
                }}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors capitalize cursor-pointer ${
                  reportType === t
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="search-keyword"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Keyword
          </label>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="search-keyword"
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Name, brand, colour..."
              className="w-full border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="filter-category"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Category
          </label>
          <select
            id="filter-category"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0F294A]"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-location"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Campus Location
          </label>
          <input
            id="filter-location"
            type="text"
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setPage(1);
            }}
            placeholder="Library, Canteen, Lab..."
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#0F294A]"
          />
        </div>

        <div>
          <label
            htmlFor="filter-status"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Status
          </label>
          <select
            id="filter-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#0F294A]"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="date-from"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              From
            </label>
            <input
              id="date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-[#0F294A]"
            />
          </div>
          <div>
            <label
              htmlFor="date-to"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              To
            </label>
            <input
              id="date-to"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-[#0F294A]"
            />
          </div>
        </div>
      </aside>

      {/* Results Grid */}
      <div className="lg:col-span-9 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-slate-900">
            Browse Lost &amp; Found Items
          </h1>
          <span className="text-sm text-slate-500 font-mono tabular-nums">
            {total} matching item{total === 1 ? '' : 's'}
          </span>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-slate-200" />
                <div className="p-4 space-y-3">
                  <div className="h-3 bg-slate-200 rounded w-1/2" />
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-200 rounded w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length > 0 ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {items.map((item) => (
                <ItemCard key={item.id} item={item} onSelect={onSelectItem} />
              ))}
            </div>

            {totalPages > 1 && (
              <nav
                aria-label="Search pagination"
                className="flex items-center justify-between pt-4 border-t border-slate-200"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-4 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-700 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  Previous
                </button>
                <span className="text-sm text-slate-600 font-mono tabular-nums">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-4 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-700 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  Next
                </button>
              </nav>
            )}
          </>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900">
              No items matched your search filters
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Try clearing a few filters or searching with broader keywords like the
              item colour or campus block.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 bg-[#0F294A] text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
