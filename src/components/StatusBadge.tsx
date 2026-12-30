import type { StockStatus } from '../types/inventory';

interface StatusBadgeProps {
  status: StockStatus;
}

const STATUS_STYLES: Record<StockStatus, { bg: string; text: string; ring: string; dot: string }> = {
  'Urgent Stockout': {
    bg: 'bg-status-urgent-bg',
    text: 'text-status-urgent-text',
    ring: 'ring-status-urgent/25',
    dot: 'bg-status-urgent',
  },
  'Low Stock': {
    bg: 'bg-status-low-bg',
    text: 'text-status-low-text',
    ring: 'ring-status-low/25',
    dot: 'bg-status-low',
  },
  Healthy: {
    bg: 'bg-status-healthy-bg',
    text: 'text-status-healthy-text',
    ring: 'ring-status-healthy/25',
    dot: 'bg-status-healthy',
  },
  'Overstock / Dead': {
    bg: 'bg-status-dead-bg',
    text: 'text-status-dead-text',
    ring: 'ring-status-dead/25',
    dot: 'bg-status-dead',
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full whitespace-nowrap ring-1 ring-inset ${style.bg} ${style.text} ${style.ring}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} aria-hidden="true" />
      <span className="font-label text-[11px] font-semibold leading-4">{status}</span>
    </span>
  );
}
