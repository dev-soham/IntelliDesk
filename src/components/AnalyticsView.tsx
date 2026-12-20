import { useEffect, useState } from 'react';
import type {
  AIPerformanceAnalytics,
  AgentPerformanceRow,
  OverviewAnalytics,
} from '../lib/types';
import { authFetch } from '../lib/firebase';
import {
  HorizontalDistributionList,
  VerticalBarChart,
  priorityColor,
  sentimentColor,
} from './Charts';

interface AnalyticsViewProps {
  isAdmin: boolean;
}

export function AnalyticsView({ isAdmin }: AnalyticsViewProps) {
  const [tab, setTab] = useState<'ops' | 'ai'>('ops');
  const [overview, setOverview] = useState<OverviewAnalytics | null>(null);
  const [agents, setAgents] = useState<AgentPerformanceRow[]>([]);
  const [aiPerf, setAiPerf] = useState<AIPerformanceAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [ovRes, agRes] = await Promise.all([
          authFetch('/api/analytics/overview'),
          authFetch('/api/analytics/agents'),
        ]);
        const ovData = await ovRes.json();
        const agData = await agRes.json();
        if (!ovRes.ok) throw new Error(ovData.error || 'Could not load overview.');
        if (!agRes.ok) throw new Error(agData.error || 'Could not load agent stats.');
        setOverview(ovData);
        setAgents(agData.agents);

        if (isAdmin) {
          const aiRes = await authFetch('/api/analytics/ai-performance');
          const aiData = await aiRes.json();
          if (aiRes.ok) setAiPerf(aiData);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load analytics.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [isAdmin]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Reports &amp; analytics
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Operational support performance and AI model evaluation tracked separately.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ops'}
            onClick={() => setTab('ops')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'ops'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Operational performance
          </button>
          {isAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ai'}
              onClick={() => setTab('ai')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'ai'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              AI model performance
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
          Loading analytics reports...
        </div>
      ) : tab === 'ops' && overview ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs text-slate-500">Total tickets</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
                {overview.totalTickets}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {overview.openTickets} open · {overview.inProgressTickets} active
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Avg. resolution time</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
                {overview.avgResolutionHours}h
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {overview.resolvedTickets + overview.closedTickets} completed
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Escalated tickets</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
                {overview.escalatedTickets}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {overview.highPriorityTickets} high or critical
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Customer rating</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
                {overview.avgCustomerRating !== null
                  ? `${overview.avgCustomerRating} / 5`
                  : '—'}
              </p>
              <p className="text-xs text-slate-500 mt-1">Post-resolution feedback</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Ticket volume (last 7 days)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">
                Daily incoming support requests recorded in PostgreSQL.
              </p>
              <VerticalBarChart
                data={overview.ticketVolumeByDay.map((d) => ({
                  label: d.date.slice(5),
                  value: d.count,
                }))}
              />
            </section>

            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Customer sentiment distribution
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-5">
                Detected across the latest AI ticket analyses.
              </p>
              <HorizontalDistributionList
                items={overview.sentimentDistribution.map((s) => ({
                  name: s.label,
                  count: s.count,
                }))}
                colorForLabel={sentimentColor}
              />
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="font-display text-sm font-semibold text-slate-900 mb-4">
                Category distribution
              </h2>
              <HorizontalDistributionList items={overview.categoryDistribution} />
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="font-display text-sm font-semibold text-slate-900 mb-4">
                Priority distribution
              </h2>
              <HorizontalDistributionList
                items={overview.priorityDistribution}
                colorForLabel={priorityColor}
              />
            </section>
          </div>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Agent performance
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5 font-medium">Agent</th>
                    <th className="py-3 px-5 font-medium">Department</th>
                    <th className="py-3 px-5 font-medium text-right">Assigned</th>
                    <th className="py-3 px-5 font-medium text-right">Open</th>
                    <th className="py-3 px-5 font-medium text-right">Resolved</th>
                    <th className="py-3 px-5 font-medium text-right">Avg. time</th>
                    <th className="py-3 px-5 font-medium text-right">Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {agents.map((ag) => (
                    <tr key={ag.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5">
                        <p className="font-medium text-slate-900">{ag.name}</p>
                        <p className="text-xs text-slate-500">{ag.email}</p>
                      </td>
                      <td className="py-3 px-5 text-xs text-slate-700">{ag.department}</td>
                      <td className="py-3 px-5 font-mono tabular-nums text-xs text-right text-slate-900">
                        {ag.assignedCount}
                      </td>
                      <td className="py-3 px-5 font-mono tabular-nums text-xs text-right text-amber-700">
                        {ag.openCount}
                      </td>
                      <td className="py-3 px-5 font-mono tabular-nums text-xs text-right text-emerald-700">
                        {ag.resolvedCount}
                      </td>
                      <td className="py-3 px-5 font-mono tabular-nums text-xs text-right text-slate-700">
                        {ag.avgResolutionHours}h
                      </td>
                      <td className="py-3 px-5 font-mono tabular-nums text-xs text-right text-slate-700">
                        {ag.avgRating !== null ? `${ag.avgRating} / 5` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : tab === 'ai' && aiPerf ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs text-slate-500">Total predictions</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
                {aiPerf.totalPredictions}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {aiPerf.reviewedCount} agent-verified
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Category accuracy</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-indigo-700 mt-1">
                {Math.round(aiPerf.categoryAccuracy * 100)}%
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {aiPerf.correctedCategoryCount} overridden
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Priority accuracy</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
                {Math.round(aiPerf.priorityAccuracy * 100)}%
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {aiPerf.correctedPriorityCount} overridden
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Low-confidence reviews</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
                {aiPerf.confidenceBands.find((b) => b.band === 'Below 70%')?.count ?? 0}
              </p>
              <p className="text-xs text-slate-500 mt-1">Below 70% threshold</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="font-display text-sm font-semibold text-slate-900 mb-4">
                Confidence calibration bands
              </h2>
              <div className="flex flex-col gap-4">
                {aiPerf.confidenceBands.map((b) => (
                  <div key={b.band} className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-900">{b.band}</span>
                      <span className="font-mono tabular-nums text-slate-600">{b.count}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{b.meaning}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Per-category precision, recall &amp; F1-score
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Category</th>
                      <th className="py-2.5 px-4 font-medium text-right">Support</th>
                      <th className="py-2.5 px-4 font-medium text-right">Precision</th>
                      <th className="py-2.5 px-4 font-medium text-right">Recall</th>
                      <th className="py-2.5 px-4 font-medium text-right">F1-score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                    {aiPerf.perCategoryMetrics.map((m) => (
                      <tr key={m.category}>
                        <td className="py-2.5 px-4 font-sans font-medium text-slate-900">
                          {m.category}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-600">{m.support}</td>
                        <td className="py-2.5 px-4 text-right text-slate-800">{m.precision.toFixed(2)}</td>
                        <td className="py-2.5 px-4 text-right text-slate-800">{m.recall.toFixed(2)}</td>
                        <td className="py-2.5 px-4 text-right font-semibold text-indigo-700">{m.f1.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="bg-white border border-slate-200 rounded-lg p-6 overflow-x-auto">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Confusion matrix (actual rows vs. predicted columns)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Computed live from agent-verified predictions so misclassifications stay transparent.
            </p>
            <table className="border-collapse text-xs font-mono tabular-nums min-w-[520px]">
              <thead>
                <tr>
                  <th className="p-2 text-left text-slate-500 font-sans font-medium">Actual \ Pred</th>
                  {aiPerf.confusionMatrix.labels.map((lbl) => (
                    <th key={lbl} className="p-2 text-center text-slate-600 font-sans font-medium">
                      {lbl}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {aiPerf.confusionMatrix.labels.map((rowLbl, rIdx) => (
                  <tr key={rowLbl}>
                    <td className="p-2 font-sans font-medium text-slate-800 whitespace-nowrap">
                      {rowLbl}
                    </td>
                    {aiPerf.confusionMatrix.matrix[rIdx].map((val, cIdx) => {
                      const isDiag = rIdx === cIdx;
                      const bg =
                        val === 0
                          ? 'bg-slate-50 text-slate-400'
                          : isDiag
                            ? 'bg-emerald-100 text-emerald-900 font-semibold'
                            : 'bg-red-100 text-red-900 font-semibold';
                      return (
                        <td key={cIdx} className={`p-2 text-center border border-white ${bg}`}>
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {aiPerf.recentCorrections.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Verified predictions &amp; corrections log
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Ticket</th>
                      <th className="py-2.5 px-4 font-medium">Predicted</th>
                      <th className="py-2.5 px-4 font-medium">Verified label</th>
                      <th className="py-2.5 px-4 font-medium text-right">Confidence</th>
                      <th className="py-2.5 px-4 font-medium text-right">Verified at</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {aiPerf.recentCorrections.map((c, idx) => (
                      <tr key={`${c.ticketId}-${idx}`}>
                        <td className="py-2.5 px-4 font-mono text-slate-700">{c.ticketNumber}</td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {c.predictedCategory} · {c.predictedPriority}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {c.correctedCategory} · {c.correctedPriority}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-600">
                          {Math.round(c.confidence * 100)}%
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-500">
                          {new Date(c.correctedAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
