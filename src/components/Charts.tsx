import type { SentimentLabel, TicketPriority } from '../lib/types';

interface BarDatum {
  label: string;
  value: number;
  hint?: string;
}

export function VerticalBarChart({
  data,
  height = 190,
  barColor = '#4338CA',
}: {
  data: BarDatum[];
  height?: number;
  barColor?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="w-full">
      <div
        className="flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200"
        style={{ height }}
        role="img"
        aria-label="Ticket volume bar chart"
      >
        {data.map((d) => {
          const pct = Math.max(d.value > 0 ? 8 : 2, (d.value / max) * 100);
          return (
            <div
              key={d.label}
              className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group"
              title={`${d.label}: ${d.value}${d.hint ? ` (${d.hint})` : ''}`}
            >
              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                {d.value}
              </span>
              <div
                className="w-full max-w-[44px] rounded-t-sm transition-opacity group-hover:opacity-85"
                style={{
                  height: `${pct}%`,
                  backgroundColor: d.value > 0 ? barColor : '#E2E8F0',
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2 sm:gap-3 mt-2">
        {data.map((d) => (
          <div
            key={d.label}
            className="flex-1 text-center text-[11px] font-mono text-slate-500 truncate"
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalDistributionList({
  items,
  colorForLabel,
}: {
  items: Array<{ name: string; count: number }>;
  colorForLabel?: (name: string) => string;
}) {
  const total = items.reduce((s, i) => s + i.count, 0) || 1;
  const max = Math.max(1, ...items.map((i) => i.count));

  if (items.length === 0) {
    return <p className="text-sm text-slate-500 py-4">No records yet.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => {
        const widthPct = Math.round((item.count / max) * 100);
        const sharePct = Math.round((item.count / total) * 100);
        const fill = colorForLabel ? colorForLabel(item.name) : '#4338CA';
        return (
          <div key={item.name} className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800">{item.name}</span>
              <span className="font-mono tabular-nums text-slate-500">
                {item.count} · {sharePct}%
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
              <div
                className="h-full rounded-sm transition-all duration-300"
                style={{ width: `${widthPct}%`, backgroundColor: fill }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function priorityColor(priority: TicketPriority | string): string {
  if (priority === 'Critical') return '#991B1B';
  if (priority === 'High') return '#DC2626';
  if (priority === 'Medium') return '#D97706';
  return '#64748B';
}

export function sentimentColor(sentiment: SentimentLabel | string): string {
  if (sentiment === 'Positive') return '#15803D';
  if (sentiment === 'Negative') return '#DC2626';
  return '#64748B';
}

export function priorityTextClass(priority: TicketPriority | string): string {
  if (priority === 'Critical') return 'text-red-800 font-semibold';
  if (priority === 'High') return 'text-red-700 font-medium';
  if (priority === 'Medium') return 'text-amber-700 font-medium';
  return 'text-slate-600';
}

export function statusTextClass(status: string): string {
  if (status === 'Resolved' || status === 'Closed') return 'text-emerald-700 font-medium';
  if (status === 'In Progress') return 'text-indigo-700 font-medium';
  if (status === 'Waiting') return 'text-amber-700 font-medium';
  return 'text-slate-900 font-medium';
}

export function sentimentTextClass(sentiment: SentimentLabel | string): string {
  if (sentiment === 'Positive') return 'text-emerald-700';
  if (sentiment === 'Negative') return 'text-red-700';
  return 'text-slate-600';
}
