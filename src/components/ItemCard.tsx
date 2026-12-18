import { useEffect, useState } from 'react';
import { ArrowRight, MapPin, Package } from 'lucide-react';
import { Item } from '../types';
import { StatusText } from './StatusText';

interface ItemCardProps {
  item: Item;
  onSelect: (itemId: number) => void;
}

export function ItemCard({ item, onSelect }: ItemCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item.photo_url]);

  const photoMeta =
    (item.photo_count ?? 0) > 1
      ? `${item.photo_count} photos`
      : item.report_type === 'lost' && item.photo_url
      ? 'Reference photo'
      : '';

  return (
    <article
      onClick={() => onSelect(item.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item.id);
        }
      }}
      tabIndex={0}
      role="button"
      className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col cursor-pointer transition-colors hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A]"
    >
      <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden relative">
        {item.photo_url && !imgFailed ? (
          <img
            src={item.photo_url}
            alt={
              item.report_type === 'lost'
                ? `Reference photo of ${item.name}`
                : item.name
            }
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 px-4 text-center">
            <Package className="w-8 h-8 text-slate-400" aria-hidden="true" />
            <span className="text-xs font-medium text-slate-600 line-clamp-1">
              {item.name}
            </span>
          </div>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span
            className={`font-semibold ${
              item.report_type === 'found' ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {item.report_type === 'found' ? 'Found Item' : 'Lost Item'}
          </span>
          <StatusText status={item.status} />
        </div>

        <h3 className="text-base font-semibold text-slate-900 leading-snug line-clamp-1 group-hover:text-[#0F294A]">
          {item.name}
        </h3>

        <p className="text-xs text-slate-500 truncate">
          {item.category_name} <span aria-hidden="true">·</span> {item.colour}
          {item.brand ? (
            <>
              {' '}
              <span aria-hidden="true">·</span> {item.brand}
            </>
          ) : null}
          {photoMeta ? (
            <>
              {' '}
              <span aria-hidden="true">·</span> {photoMeta}
            </>
          ) : null}
        </p>

        <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.location}</span>
          </span>
          <span className="font-mono tabular-nums text-slate-500 shrink-0 inline-flex items-center gap-1">
            {item.item_date}
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
          </span>
        </div>
      </div>
    </article>
  );
}
