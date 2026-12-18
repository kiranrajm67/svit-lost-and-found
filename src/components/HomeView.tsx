import { FormEvent, useState } from 'react';
import { ArrowRight, Building2, MapPin, Search } from 'lucide-react';
import { CampusStats, Item } from '../types';
import { ItemCard } from './ItemCard';

interface HomeViewProps {
  stats: CampusStats;
  recentFound: Item[];
  recentLost: Item[];
  onSearch: (q: string, type: 'all' | 'lost' | 'found') => void;
  onReport: (type: 'lost' | 'found') => void;
  onBrowseType: (type: 'all' | 'lost' | 'found') => void;
  onSelectItem: (itemId: number) => void;
}

const CAMPUS_ZONES = [
  {
    title: 'Main Academic Block & Admin Desk',
    subtitle: 'Primary Lost & Found handover desk and ID verification counter',
    locationKeyword: 'Main Block',
    image: '/assets/aistudio/image_384d2df8.png',
    alt: 'Sai Vidya Institute of Technology main campus building entrance with curved glass facade',
  },
  {
    title: 'Central Library & Study Halls',
    subtitle: 'Reading halls, reference tables, and quiet study bays',
    locationKeyword: 'Library',
    image: '/assets/aistudio/image_b6a8f602.png',
    alt: 'Sai Vidya Institute of Technology Central Library bookshelves and reading hall',
    imagePosition: 'object-[25%_center]',
  },
  {
    title: 'Campus Courtyard & Canteen Plaza',
    subtitle: 'Student dining plaza, shaded walkways, and auditorium corridor',
    locationKeyword: 'Canteen',
    image: '/assets/aistudio/image_67b06c7f.png',
    alt: 'Sai Vidya Institute of Technology campus courtyard, shaded walkways, and academic block',
  },
];

export function HomeView({
  stats,
  recentFound,
  recentLost,
  onSearch,
  onReport,
  onBrowseType,
  onSelectItem,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const [searchType, setSearchType] = useState<'all' | 'lost' | 'found'>('all');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [zoneImgFailed, setZoneImgFailed] = useState<Record<string, boolean>>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(query.trim(), searchType);
  };

  return (
    <div className="space-y-10">
      {/* Hero Section with SVIT Campus Backdrop */}
      <section className="relative overflow-hidden bg-[#0F294A] text-white rounded-2xl">
        {!heroImgFailed && (
          <img
            src="/assets/aistudio/image_384d2df8.png"
            alt="Sai Vidya Institute of Technology main campus building in Bengaluru"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0F294A]/95 via-[#0F294A]/88 to-[#0F294A]/75 lg:from-[#0F294A]/92 lg:via-[#0F294A]/76 lg:to-[#0F294A]/30"
        />

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-3xl space-y-5">
          <p className="text-xs font-medium text-sky-200 tracking-wide">
            Sai Vidya Institute of Technology · Rajanukunte, Bengaluru
          </p>
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Lost something on campus? Report it securely and get matched fast.
          </h1>
          <p className="text-sm sm:text-base text-slate-100 leading-relaxed max-w-2xl">
            Students, staff, and visitors can report lost or found belongings, discover
            possible matches automatically, and verify ownership without exposing phone
            numbers or email addresses publicly.
          </p>

          <form
            onSubmit={handleSubmit}
            className="flex flex-col sm:flex-row gap-2.5 pt-1"
          >
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by item name, brand, colour, or campus block..."
                className="w-full bg-white text-slate-900 placeholder:text-slate-400 rounded-lg pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
            <select
              value={searchType}
              onChange={(e) =>
                setSearchType(e.target.value as 'all' | 'lost' | 'found')
              }
              aria-label="Filter report type"
              className="bg-white text-slate-900 rounded-lg px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <option value="all">All Reports</option>
              <option value="found">Found Items</option>
              <option value="lost">Lost Items</option>
            </select>
            <button
              type="submit"
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-5 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Search Listings
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onReport('lost')}
              className="bg-white/15 hover:bg-white/25 text-white border border-white/25 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Report Lost Item
            </button>
            <button
              type="button"
              onClick={() => onReport('found')}
              className="bg-white/15 hover:bg-white/25 text-white border border-white/25 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Post Found Item
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column Campus KPI Strip */}
      <section aria-label="Campus recovery summary">
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Total Reports</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {stats.total}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Found Postings</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
              {stats.found_count}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Lost Reports</div>
            <div className="mt-1 text-2xl font-bold text-rose-700 font-mono tabular-nums">
              {stats.lost_count}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Items Returned</div>
            <div className="mt-1 text-2xl font-bold text-[#0F294A] font-mono tabular-nums">
              {stats.returned_count}
            </div>
          </div>
        </div>
      </section>

      {/* Recent Found Items */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Recent Found Items</h2>
            <p className="text-sm text-slate-500">
              Items turned in across SVIT classrooms, labs, and common areas
            </p>
          </div>
          <button
            type="button"
            onClick={() => onBrowseType('found')}
            className="text-sm font-semibold text-[#0F294A] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all found
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {recentFound.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {recentFound.map((item) => (
              <ItemCard key={item.id} item={item} onSelect={onSelectItem} />
            ))}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-sm text-slate-600 mb-3">
              No found items have been posted yet.
            </p>
            <button
              type="button"
              onClick={() => onReport('found')}
              className="px-4 py-2 bg-[#0F294A] text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Post Found Item
            </button>
          </div>
        )}
      </section>

      {/* Recent Lost Reports */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Recent Lost Reports</h2>
            <p className="text-sm text-slate-500">
              Help fellow students and staff reunite with misplaced belongings
            </p>
          </div>
          <button
            type="button"
            onClick={() => onBrowseType('lost')}
            className="text-sm font-semibold text-[#0F294A] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all lost
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {recentLost.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {recentLost.map((item) => (
              <ItemCard key={item.id} item={item} onSelect={onSelectItem} />
            ))}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-sm text-slate-600 mb-3">
              No lost items reported right now.
            </p>
            <button
              type="button"
              onClick={() => onReport('lost')}
              className="px-4 py-2 bg-[#0F294A] text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Report Lost Item
            </button>
          </div>
        )}
      </section>

      {/* SVIT Campus Zones Gallery */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            SVIT Campus Recovery Zones
          </h2>
          <p className="text-sm text-slate-500">
            Select a campus area to filter reported items from that location
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {CAMPUS_ZONES.map((zone) => (
            <button
              key={zone.locationKeyword}
              type="button"
              onClick={() => onSearch(zone.locationKeyword, 'all')}
              className="group text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-300 transition-colors cursor-pointer"
            >
              <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                {!zoneImgFailed[zone.locationKeyword] ? (
                  <img
                    src={zone.image}
                    alt={zone.alt}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setZoneImgFailed((prev) => ({
                        ...prev,
                        [zone.locationKeyword]: true,
                      }))
                    }
                    className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02] ${
                      zone.imagePosition || 'object-center'
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-slate-100 text-slate-500">
                    <Building2 className="w-8 h-8 text-slate-400" aria-hidden="true" />
                    <span className="text-xs font-medium">{zone.title}</span>
                  </div>
                )}
              </div>
              <div className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    SVIT Campus Zone
                  </span>
                  <span className="font-semibold text-[#0F294A] inline-flex items-center gap-1">
                    Browse
                    <ArrowRight
                      className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform"
                      aria-hidden="true"
                    />
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  {zone.title}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {zone.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
