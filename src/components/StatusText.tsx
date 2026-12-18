import {
  Archive,
  CheckCircle2,
  Clock,
  FileSearch,
  Handshake,
} from 'lucide-react';
import { ItemStatus } from '../types';

interface StatusTextProps {
  status: ItemStatus;
}

const STATUS_STYLES: Record<
  ItemStatus,
  { color: string; Icon: typeof Clock }
> = {
  Reported: { color: 'text-sky-700', Icon: Clock },
  'Under Review': { color: 'text-amber-700', Icon: FileSearch },
  Claimed: { color: 'text-indigo-700', Icon: Handshake },
  Returned: { color: 'text-emerald-700', Icon: CheckCircle2 },
  Closed: { color: 'text-slate-600', Icon: Archive },
};

export function StatusText({ status }: StatusTextProps) {
  const { color, Icon } = STATUS_STYLES[status] || STATUS_STYLES.Reported;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
