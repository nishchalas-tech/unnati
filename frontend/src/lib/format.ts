export function inr(value: number | string | null | undefined, opts: { decimals?: number; compact?: boolean } = {}) {
  const n = Number(value ?? 0);
  if (!isFinite(n)) return '₹0';
  if (opts.compact) {
    if (Math.abs(n) >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`;
    if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(2)} L`;
    if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(1)}k`;
  }
  return (
    '₹' +
    n.toLocaleString('en-IN', {
      minimumFractionDigits: opts.decimals ?? 0,
      maximumFractionDigits: opts.decimals ?? 0,
    })
  );
}

export function num(value: number | string | null | undefined) {
  return Number(value ?? 0).toLocaleString('en-IN');
}

export function pct(value: number | null | undefined, digits = 0) {
  if (value === null || value === undefined) return '—';
  return `${Number(value).toFixed(digits)}%`;
}

export function dateShort(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function dateLong(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function dateTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function daysUntil(iso?: string | null) {
  if (!iso) return null;
  const deadline = new Date(iso);
  if (isNaN(deadline.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  deadline.setHours(0, 0, 0, 0);
  return Math.round((deadline.getTime() - today.getTime()) / 86400000);
}

export function deadlineLabel(iso?: string | null) {
  const d = daysUntil(iso);
  if (d === null) return '—';
  if (d < 0) return `${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'} overdue`;
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  return `${d} days left`;
}

export function timeAgo(iso?: string | null) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (isNaN(then)) return '';
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return dateShort(iso);
}

export function initials(name?: string) {
  if (!name) return '—';
  const parts = name.trim().split(/\s+/);
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

export function clamp(v: number, min = 0, max = 100) {
  return Math.min(max, Math.max(min, v));
}

export function titleCase(s?: string | null) {
  if (!s) return '';
  return s
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusTone(status?: string | null): 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'gold' {
  switch ((status || '').toLowerCase()) {
    case 'delivered':
    case 'paid':
    case 'approved':
    case 'accepted':
    case 'completed':
    case 'viable':
    case 'closed':
      return 'ok';
    case 'in_production':
    case 'allocated':
    case 'proposed':
    case 'quoted':
      return 'info';
    case 'thin':
    case 'quality':
    case 'earnings':
    case 'partial':
    case 'rework':
    case 'payout_approved':
      return 'warn';
    case 'unviable':
    case 'failed':
    case 'cancelled':
    case 'declined':
    case 'critical':
      return 'danger';
    case 'intake':
    case 'calculated':
      return 'neutral';
    default:
      return 'neutral';
  }
}
