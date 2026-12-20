import { Search, Plus, AlertTriangle } from 'lucide-react';
import type { Category, TicketListItem } from '../lib/types';
import {
  priorityTextClass,
  sentimentTextClass,
  statusTextClass,
} from './Charts';

interface TicketListViewProps {
  title: string;
  subtitle: string;
  isCustomerView: boolean;
  tickets: TicketListItem[];
  categories: Category[];
  loading: boolean;
  error: string | null;
  search: string;
  onSearchChange: (val: string) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  priorityFilter: string;
  onPriorityFilterChange: (val: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (val: string) => void;
  sortBy: string;
  onSortByChange: (val: string) => void;
  assignedFilter: string;
  onAssignedFilterChange: (val: string) => void;
  onOpenTicket: (id: number) => void;
  onNewTicket: () => void;
}

export function TicketListView({
  title,
  subtitle,
  isCustomerView,
  tickets,
  categories,
  loading,
  error,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  sortBy,
  onSortByChange,
  assignedFilter,
  onAssignedFilterChange,
  onOpenTicket,
  onNewTicket,
}: TicketListViewProps) {
  const totalCount = tickets.length;
  const openCount = tickets.filter((t) => t.status === 'Open').length;
  const inProgressCount = tickets.filter((t) => t.status === 'In Progress').length;
  const resolvedCount = tickets.filter(
    (t) => t.status === 'Resolved' || t.status === 'Closed',
  ).length;
  const urgentCount = tickets.filter(
    (t) => t.priority === 'High' || t.priority === 'Critical',
  ).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onNewTicket}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New ticket</span>
        </button>
      </div>

      {/* Single-elevation overview strip separated by hairline dividers */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">Total tickets</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {totalCount}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">Open</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {openCount}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">In progress</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-indigo-700 mt-1">
            {inProgressCount}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-slate-500">Resolved &amp; closed</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
            {resolvedCount}
          </p>
        </div>
        <div className="px-5 py-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500">High &amp; critical</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
            {urgentCount}
          </p>
        </div>
      </div>

      {/* Filter & search bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by ID, subject, customer, or category..."
            aria-label="Search tickets"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-700"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-700"
        >
          <option value="all">All statuses</option>
          <option value="Open">Open</option>
          <option value="In Progress">In Progress</option>
          <option value="Waiting">Waiting</option>
          <option value="Resolved">Resolved</option>
          <option value="Closed">Closed</option>
        </select>

        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => onPriorityFilterChange(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-700"
        >
          <option value="all">All priorities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => onCategoryFilterChange(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-700"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {!isCustomerView && (
          <select
            aria-label="Filter by assignment"
            value={assignedFilter}
            onChange={(e) => onAssignedFilterChange(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-700"
          >
            <option value="all">All queues</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
          </select>
        )}

        <select
          aria-label="Sort tickets"
          value={sortBy}
          onChange={(e) => onSortByChange(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-700"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="priority">Highest priority</option>
        </select>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* High-density ticket management table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 px-5 flex items-center gap-4 animate-pulse">
                <div className="h-3.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 flex-1 bg-slate-100 rounded" />
                <div className="h-3.5 w-20 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-slate-900">
              No matching tickets
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {isCustomerView
                ? 'Submit your first support request and our team will assist you right away.'
                : 'Adjust your search or filters, or create a new ticket.'}
            </p>
            <button
              type="button"
              onClick={onNewTicket}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create ticket</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 font-medium">Ticket ID</th>
                  <th className="py-3 px-4 font-medium">Subject &amp; details</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Priority</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  {!isCustomerView && <th className="py-3 px-4 font-medium">AI triage</th>}
                  {!isCustomerView && <th className="py-3 px-4 font-medium">Assigned</th>}
                  <th className="py-3 px-4 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {tickets.map((t) => {
                  const pred = t.latestPrediction;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => onOpenTicket(t.id)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {t.ticketNumber}
                      </td>
                      <td className="py-3 px-4 max-w-[320px]">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenTicket(t.id);
                            }}
                            className="font-medium text-slate-900 hover:text-indigo-700 truncate text-left cursor-pointer"
                          >
                            {t.subject}
                          </button>
                          {!isCustomerView && pred?.escalationFlag && (
                            <AlertTriangle
                              className="w-3.5 h-3.5 text-red-700 shrink-0"
                              aria-label="Escalation flagged"
                            />
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {isCustomerView ? t.description : `${t.customerName} · ${t.customerEmail}`}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {t.categoryName}
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${priorityTextClass(t.priority)}`}>
                        {t.priority}
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${statusTextClass(t.status)}`}>
                        {t.status}
                      </td>
                      {!isCustomerView && (
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          {pred ? (
                            <span className="text-slate-600">
                              <span className={sentimentTextClass(pred.sentiment)}>
                                {pred.sentiment}
                              </span>
                              <span aria-hidden="true" className="mx-1.5 text-slate-300">
                                ·
                              </span>
                              <span className="font-mono tabular-nums">
                                {Math.round(pred.categoryConfidence * 100)}%
                              </span>
                            </span>
                          ) : (
                            <span className="text-slate-400">Pending</span>
                          )}
                        </td>
                      )}
                      {!isCustomerView && (
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {t.assignedAgentName ?? 'Unassigned'}
                        </td>
                      )}
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500 text-right whitespace-nowrap">
                        {new Date(t.createdAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
