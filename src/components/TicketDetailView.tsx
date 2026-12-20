import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  Lock,
  Paperclip,
  RefreshCw,
  Send,
  Star,
} from 'lucide-react';
import type {
  Category,
  TicketDetail,
  TicketPriority,
  TicketStatus,
} from '../lib/types';
import { authFetch } from '../lib/firebase';
import { classifyConfidenceBand } from '../lib/ml';
import { MAX_ATTACHMENT_BYTES } from '../lib/rbac';
import {
  priorityTextClass,
  sentimentTextClass,
  statusTextClass,
} from './Charts';

interface AgentOption {
  id: number;
  name: string;
  department: string;
  isActive: boolean;
}

interface TicketDetailViewProps {
  ticketId: number;
  isStaffView: boolean;
  categories: Category[];
  agents: AgentOption[];
  currentUserId: number;
  onBack: () => void;
  onTicketChanged: () => void;
  onOpenTicket: (id: number) => void;
  onOpenArticle: (articleId: number) => void;
}

export function TicketDetailView({
  ticketId,
  isStaffView,
  categories,
  agents,
  currentUserId,
  onBack,
  onTicketChanged,
  onOpenTicket,
  onOpenArticle,
}: TicketDetailViewProps) {
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [sending, setSending] = useState(false);

  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [draftEdits, setDraftEdits] = useState<Record<number, string>>({});

  // Correction state
  const [correcting, setCorrecting] = useState(false);
  const [correctCategory, setCorrectCategory] = useState('');
  const [correctPriority, setCorrectPriority] = useState<TicketPriority>('Medium');

  // Feedback state
  const [rating, setRating] = useState(5);
  const [fbComment, setFbComment] = useState('');
  const [savingFb, setSavingFb] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/tickets/${ticketId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load ticket.');
      setTicket(data.ticket);
      const pred = data.ticket.predictions?.[0];
      if (pred) {
        setCorrectCategory(pred.agentCorrectedCategory || pred.predictedCategory);
        setCorrectPriority(pred.agentCorrectedPriority || pred.predictedPriority);
      } else {
        setCorrectCategory(data.ticket.categoryName);
        setCorrectPriority(data.ticket.priority);
      }
      if (data.ticket.feedback) {
        setRating(data.ticket.feedback.rating);
        setFbComment(data.ticket.feedback.comments);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ticket.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDetail();
  }, [ticketId]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleMetaUpdate = async (patch: Record<string, unknown>) => {
    setError(null);
    try {
      const res = await authFetch(`/api/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed.');
      await loadDetail();
      onTicketChanged();
      showNotice('Ticket updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await authFetch(`/api/tickets/${ticketId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          message: replyText.trim(),
          isInternal: isStaffView && isInternalNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send reply.');
      setReplyText('');
      await loadDetail();
      onTicketChanged();
      showNotice(isInternalNote ? 'Internal note saved.' : 'Reply sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setSending(false);
    }
  };

  const handleUploadAttachment = async (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError('Attachments must be 2 MB or smaller.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await authFetch(`/api/tickets/${ticketId}/attachments`, {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            contentBase64: String(reader.result ?? ''),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload failed.');
        await loadDetail();
        showNotice(`Uploaded ${file.name}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadAttachment = async (attId: number, fileName: string) => {
    try {
      const res = await authFetch(`/api/attachments/${attId}/download`);
      if (!res.ok) throw new Error('Could not download attachment.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleRunAi = async (kind: 'analyse' | 'suggest-reply' | 'summarise') => {
    setAiBusy(kind);
    setError(null);
    try {
      const res = await authFetch(`/api/ai/tickets/${ticketId}/${kind}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `AI ${kind} failed.`);
      await loadDetail();
      onTicketChanged();
      if (kind === 'analyse') showNotice('AI classification updated.');
      else if (kind === 'suggest-reply') showNotice('Drafted reply from knowledge base.');
      else showNotice('Conversation summary updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleSaveCorrection = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch(`/api/ai/tickets/${ticketId}/correct`, {
        method: 'POST',
        body: JSON.stringify({
          category: correctCategory,
          priority: correctPriority,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save correction.');
      setCorrecting(false);
      await loadDetail();
      onTicketChanged();
      showNotice('Correction saved for model evaluation.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Correction failed.');
    }
  };

  const handleApproveDraft = async (replyId: number, text: string) => {
    setError(null);
    setAiBusy(`approve-${replyId}`);
    try {
      const res = await authFetch(`/api/ai/suggested-replies/${replyId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send approved draft.');
      await loadDetail();
      onTicketChanged();
      showNotice('Approved reply sent to customer.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleReopen = async () => {
    setError(null);
    try {
      const res = await authFetch(`/api/tickets/${ticketId}/reopen`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reopen ticket.');
      await loadDetail();
      onTicketChanged();
      showNotice('Ticket reopened.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reopen ticket.');
    }
  };

  const handleSubmitFeedback = async (e: FormEvent) => {
    e.preventDefault();
    setSavingFb(true);
    setError(null);
    try {
      const res = await authFetch(`/api/tickets/${ticketId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating, comments: fbComment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit feedback.');
      await loadDetail();
      showNotice('Thank you for rating your support experience.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Feedback submission failed.');
    } finally {
      setSavingFb(false);
    }
  };

  if (loading && !ticket) {
    return (
      <div className="p-8 bg-white border border-slate-200 rounded-lg animate-pulse flex flex-col gap-4">
        <div className="h-6 w-1/3 bg-slate-200 rounded" />
        <div className="h-4 w-2/3 bg-slate-100 rounded" />
        <div className="h-32 w-full bg-slate-100 rounded" />
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="p-8 bg-white border border-slate-200 rounded-lg">
        <p className="text-sm text-red-700">{error || 'Ticket not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 text-sm font-medium text-indigo-700 hover:underline cursor-pointer"
        >
          Back to tickets
        </button>
      </div>
    );
  }

  const latestPred = ticket.predictions[0] ?? null;
  const bandInfo = latestPred
    ? classifyConfidenceBand(latestPred.categoryConfidence)
    : null;
  const isResolvedOrClosed =
    ticket.status === 'Resolved' || ticket.status === 'Closed';
  const canCustomerRate =
    isResolvedOrClosed && ticket.customerId === currentUserId;

  return (
    <div className="flex flex-col gap-6">
      {/* Top breadcrumb & quick action row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to ticket list"
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono tabular-nums">{ticket.ticketNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{ticket.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className={priorityTextClass(ticket.priority)}>{ticket.priority}</span>
              <span aria-hidden="true">·</span>
              <span className={statusTextClass(ticket.status)}>{ticket.status}</span>
            </div>
            <h1 className="font-display text-xl md:text-2xl font-bold text-slate-900 truncate mt-0.5">
              {ticket.subject}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isResolvedOrClosed ? (
            <button
              type="button"
              onClick={handleReopen}
              className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Reopen ticket
            </button>
          ) : (
            isStaffView && (
              <>
                {!ticket.assignedAgentId && (
                  <button
                    type="button"
                    onClick={() => handleMetaUpdate({ assignedAgentId: currentUserId })}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Accept ticket
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleMetaUpdate({ status: 'Resolved' })}
                  className="px-4 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Resolve ticket
                </button>
              </>
            )
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Conversation & Reply composer */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Original ticket description */}
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="text-sm">
                <span className="font-semibold text-slate-900">{ticket.customerName}</span>
                <span className="text-slate-500 text-xs ml-2">{ticket.customerEmail}</span>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {new Date(ticket.createdAt).toLocaleString()}
              </span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap mt-3">
              {ticket.description}
            </p>

            {/* Attachments list */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {ticket.attachments.length === 0 ? (
                  <span className="text-xs text-slate-400">No attachments</span>
                ) : (
                  ticket.attachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => handleDownloadAttachment(att.id, att.fileName)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{att.fileName}</span>
                      <span className="text-slate-400 font-mono">
                        ({Math.max(1, Math.round(att.sizeBytes / 1024))} KB)
                      </span>
                    </button>
                  ))
                )}
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
                <Paperclip className="w-3.5 h-3.5" />
                <span>Add file</span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.csv"
                  className="sr-only"
                  onChange={(e) => handleUploadAttachment(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </section>

          {/* Conversation messages timeline */}
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Conversation timeline ({ticket.messages.length})
            </h2>

            {ticket.messages.length === 0 ? (
              <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-lg p-5">
                No replies yet.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {ticket.messages.map((msg) => (
                  <article
                    key={msg.id}
                    className={`rounded-lg p-4 border ${
                      msg.isInternal
                        ? 'bg-amber-50/70 border-amber-200'
                        : msg.senderRole === 'customer'
                          ? 'bg-white border-slate-200'
                          : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                      <div className="flex items-center gap-2">
                        {msg.isInternal && (
                          <Lock className="w-3.5 h-3.5 text-amber-700" aria-label="Internal note" />
                        )}
                        <span className="font-semibold text-slate-900">{msg.senderName}</span>
                        <span className="text-slate-500">
                          {msg.isInternal
                            ? 'Internal note · Hidden from customer'
                            : msg.senderRole === 'customer'
                              ? 'Customer'
                              : 'Support Agent'}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-500">
                        {new Date(msg.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {msg.message}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Reply / Internal note composer */}
          <form
            onSubmit={handleSendMessage}
            className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3"
          >
            {isStaffView && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setIsInternalNote(false)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    !isInternalNote
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Public reply
                </button>
                <button
                  type="button"
                  onClick={() => setIsInternalNote(true)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    isInternalNote
                      ? 'bg-amber-100 text-amber-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Internal note
                </button>
              </div>
            )}

            <textarea
              rows={4}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={
                isInternalNote
                  ? 'Add a private note visible only to support staff...'
                  : 'Write a clear, polite response...'
              }
              aria-label={isInternalNote ? 'Internal note' : 'Reply message'}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-700"
            />
            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={sending || !replyText.trim()}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white disabled:opacity-50 transition-colors cursor-pointer ${
                  isInternalNote
                    ? 'bg-amber-700 hover:bg-amber-800'
                    : 'bg-indigo-700 hover:bg-indigo-800'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sending
                    ? 'Sending...'
                    : isInternalNote
                      ? 'Save internal note'
                      : 'Send reply'}
                </span>
              </button>
            </div>
          </form>

          {/* Customer feedback panel after resolution */}
          {canCustomerRate && (
            <form
              onSubmit={handleSubmitFeedback}
              className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-3"
            >
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Rate your support experience
              </h3>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`Rate ${star} stars`}
                    onClick={() => setRating(star)}
                    className="p-1 cursor-pointer"
                  >
                    <Star
                      className={`w-5 h-5 ${
                        star <= rating
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
                <span className="text-xs font-mono text-slate-600 ml-2">
                  {rating}/5
                </span>
              </div>
              <textarea
                rows={2}
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
                placeholder="Optional feedback on how we handled your request..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-700"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingFb}
                  className="px-4 py-2 text-xs font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg cursor-pointer"
                >
                  {ticket.feedback ? 'Update feedback' : 'Submit feedback'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Right column: Controls + AI Analysis & RAG Replies (staff) OR Ticket summary (customer) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Ticket controls / metadata */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Ticket details
            </h2>

            {isStaffView ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <label htmlFor="detail-status" className="block text-xs text-slate-500 mb-1">
                    Status
                  </label>
                  <select
                    id="detail-status"
                    value={ticket.status}
                    onChange={(e) =>
                      handleMetaUpdate({ status: e.target.value as TicketStatus })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Waiting">Waiting</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="detail-priority" className="block text-xs text-slate-500 mb-1">
                    Priority
                  </label>
                  <select
                    id="detail-priority"
                    value={ticket.priority}
                    onChange={(e) =>
                      handleMetaUpdate({ priority: e.target.value as TicketPriority })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="detail-category" className="block text-xs text-slate-500 mb-1">
                    Category
                  </label>
                  <select
                    id="detail-category"
                    value={ticket.categoryId}
                    onChange={(e) =>
                      handleMetaUpdate({ categoryId: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="detail-agent" className="block text-xs text-slate-500 mb-1">
                    Assigned agent
                  </label>
                  <select
                    id="detail-agent"
                    value={ticket.assignedAgentId ?? ''}
                    onChange={(e) =>
                      handleMetaUpdate({
                        assignedAgentId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">Unassigned</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.department})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-slate-500">Status</dt>
                  <dd className={`mt-0.5 ${statusTextClass(ticket.status)}`}>
                    {ticket.status}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Priority</dt>
                  <dd className={`mt-0.5 ${priorityTextClass(ticket.priority)}`}>
                    {ticket.priority}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Category</dt>
                  <dd className="mt-0.5 text-slate-900">{ticket.categoryName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Support specialist</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {ticket.assignedAgentName ?? 'Awaiting assignment'}
                  </dd>
                </div>
              </dl>
            )}
          </section>

          {/* AI Analysis Panel (Agent / Admin only) */}
          {isStaffView && (
            <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    AI analysis &amp; triage
                  </h2>
                  {latestPred && (
                    <p className="text-[11px] font-mono text-slate-500">
                      Model: {latestPred.modelVersion}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRunAi('analyse')}
                  disabled={aiBusy !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${aiBusy === 'analyse' ? 'animate-spin' : ''}`} />
                  <span>{aiBusy === 'analyse' ? 'Analysing...' : 'Analyse'}</span>
                </button>
              </div>

              {!latestPred ? (
                <p className="text-xs text-slate-500">
                  No prediction recorded yet. Click Analyse to classify category, priority, sentiment, and summary.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {latestPred.escalationFlag && (
                    <div className="p-3 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2 text-xs text-red-800">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Escalation recommended</p>
                        <p className="mt-0.5">
                          {latestPred.escalationReason || 'Urgent language detected.'}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 text-xs">
                    <div>
                      <p className="text-slate-500">Category</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {latestPred.predictedCategory}
                      </p>
                      <p className="font-mono tabular-nums text-slate-500">
                        {Math.round(latestPred.categoryConfidence * 100)}%
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Priority</p>
                      <p className={`mt-0.5 ${priorityTextClass(latestPred.predictedPriority)}`}>
                        {latestPred.predictedPriority}
                      </p>
                      <p className="font-mono tabular-nums text-slate-500">
                        {Math.round(latestPred.priorityConfidence * 100)}%
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Sentiment</p>
                      <p className={`font-semibold mt-0.5 ${sentimentTextClass(latestPred.sentiment)}`}>
                        {latestPred.sentiment}
                      </p>
                      <p className="font-mono tabular-nums text-slate-500">
                        {Math.round(latestPred.sentimentConfidence * 100)}%
                      </p>
                    </div>
                  </div>

                  {bandInfo && (
                    <div className="text-xs text-slate-600">
                      <span
                        className={`font-semibold ${
                          bandInfo.band === '90-100%'
                            ? 'text-emerald-700'
                            : bandInfo.band === '70-89%'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {bandInfo.label} ({bandInfo.band})
                      </span>
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      <span>{bandInfo.guidance}</span>
                    </div>
                  )}

                  {latestPred.duplicateTicketId && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                      Possible duplicate of{' '}
                      <button
                        type="button"
                        onClick={() => onOpenTicket(latestPred.duplicateTicketId!)}
                        className="font-mono font-semibold underline cursor-pointer"
                      >
                        {latestPred.duplicateTicketNumber || `#${latestPred.duplicateTicketId}`}
                      </button>
                      {latestPred.duplicateTicketSubject
                        ? ` (${latestPred.duplicateTicketSubject})`
                        : ''}
                    </p>
                  )}

                  {latestPred.recommendedAgentName &&
                    !ticket.assignedAgentId && (
                      <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                        <span className="text-slate-700">
                          Suggested agent:{' '}
                          <strong className="text-slate-900">
                            {latestPred.recommendedAgentName}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleMetaUpdate({
                              assignedAgentId: latestPred.recommendedAgentId,
                            })
                          }
                          className="font-semibold text-indigo-700 hover:underline cursor-pointer"
                        >
                          Assign
                        </button>
                      </div>
                    )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-xs font-medium text-slate-700">Summary</p>
                      <button
                        type="button"
                        onClick={() => handleRunAi('summarise')}
                        disabled={aiBusy !== null}
                        className="text-[11px] font-medium text-indigo-700 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {aiBusy === 'summarise' ? 'Updating...' : 'Refresh summary'}
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {latestPred.summary}
                    </p>
                  </div>

                  {/* Agent correction control */}
                  {latestPred.agentCorrectedCategory && !correcting ? (
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 text-slate-600">
                      <span>
                        Verified: <strong className="text-slate-900">{latestPred.agentCorrectedCategory}</strong> ·{' '}
                        <strong className="text-slate-900">{latestPred.agentCorrectedPriority}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setCorrecting(true)}
                        className="text-indigo-700 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  ) : correcting ? (
                    <form
                      onSubmit={handleSaveCorrection}
                      className="pt-3 border-t border-slate-100 flex flex-col gap-2"
                    >
                      <p className="text-xs font-medium text-slate-800">
                        Record verified label (keeps original AI prediction for evaluation)
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label="Verified category"
                          value={correctCategory}
                          onChange={(e) => setCorrectCategory(e.target.value)}
                          className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Verified priority"
                          value={correctPriority}
                          onChange={(e) =>
                            setCorrectPriority(e.target.value as TicketPriority)
                          }
                          className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="Low">Low</option>
                          <option value="Medium">Medium</option>
                          <option value="High">High</option>
                          <option value="Critical">Critical</option>
                        </select>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setCorrecting(false)}
                          className="text-xs text-slate-600 px-2 py-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3 py-1 text-xs font-semibold bg-indigo-700 text-white rounded-md cursor-pointer"
                        >
                          Save verification
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCorrecting(true)}
                      className="self-start text-xs font-medium text-indigo-700 hover:underline pt-1 cursor-pointer"
                    >
                      Confirm or correct AI prediction
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* AI Suggested Reply (RAG) */}
          {isStaffView && (
            <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Suggested reply (RAG)
                </h2>
                <button
                  type="button"
                  onClick={() => handleRunAi('suggest-reply')}
                  disabled={aiBusy !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded-md disabled:opacity-50 cursor-pointer"
                >
                  <span>
                    {aiBusy === 'suggest-reply' ? 'Drafting...' : 'Draft reply'}
                  </span>
                </button>
              </div>

              {ticket.suggestedReplies.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Drafts retrieve verified answers from your knowledge base and never auto-send. Click Draft reply to prepare one.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {ticket.suggestedReplies.slice(0, 2).map((sr) => {
                    const edited = draftEdits[sr.id] ?? sr.generatedText;
                    return (
                      <div
                        key={sr.id}
                        className="flex flex-col gap-2.5 pt-3 border-t border-slate-100 first:pt-0 first:border-t-0"
                      >
                        {sr.insufficientInfo && (
                          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                            Knowledge base had partial or missing details — review carefully before sending.
                          </p>
                        )}
                        <textarea
                          rows={6}
                          disabled={sr.agentApproved}
                          value={edited}
                          onChange={(e) =>
                            setDraftEdits((prev) => ({
                              ...prev,
                              [sr.id]: e.target.value,
                            }))
                          }
                          aria-label="Suggested reply draft"
                          className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:border-indigo-700"
                        />

                        {sr.sourceArticles.length > 0 && (
                          <div className="flex flex-col gap-1">
                            <p className="text-[11px] font-medium text-slate-500">
                              Cited knowledge-base sources
                            </p>
                            {sr.sourceArticles.map((art) => (
                              <button
                                key={art.id}
                                type="button"
                                onClick={() => onOpenArticle(art.id)}
                                className="inline-flex items-center gap-1.5 text-xs text-indigo-700 hover:underline text-left cursor-pointer"
                              >
                                <BookOpen className="w-3 h-3 shrink-0" />
                                <span className="truncate">{art.title}</span>
                                <span className="font-mono text-slate-400">
                                  ({Math.round(art.score * 100)}%)
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {sr.agentApproved ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <Check className="w-3.5 h-3.5" />
                              Approved &amp; sent
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsInternalNote(false);
                                  setReplyText(edited);
                                  showNotice('Copied draft to reply box.');
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                              >
                                Copy to composer
                              </button>
                              <button
                                type="button"
                                disabled={aiBusy !== null}
                                onClick={() => handleApproveDraft(sr.id, edited)}
                                className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-md disabled:opacity-50 cursor-pointer"
                              >
                                Approve &amp; send
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Audit history (Staff only) */}
          {isStaffView && ticket.auditLogs.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Ticket history
              </h2>
              <ol className="flex flex-col gap-2.5 text-xs">
                {ticket.auditLogs.slice(0, 8).map((log) => (
                  <li key={log.id} className="flex flex-col gap-0.5 pb-2 border-b border-slate-100 last:border-b-0 last:pb-0">
                    <span className="text-slate-800">{log.details}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
