import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { Category, KBArticle } from '../lib/types';
import { authFetch } from '../lib/firebase';

interface KnowledgeBaseViewProps {
  canManage: boolean;
  categories: Category[];
  initialArticleId?: number | null;
  onClearInitialArticle?: () => void;
}

export function KnowledgeBaseView({
  canManage,
  categories,
  initialArticleId,
  onClearInitialArticle,
}: KnowledgeBaseViewProps) {
  const [articles, setArticles] = useState<KBArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const [selected, setSelected] = useState<KBArticle | null>(null);
  const [editing, setEditing] = useState<Partial<KBArticle> | null>(null);
  const [saving, setSaving] = useState(false);

  const loadArticles = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (catFilter !== 'all') params.set('categoryId', catFilter);
      const res = await authFetch(`/api/articles?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load articles.');
      setArticles(data.articles);
      if (initialArticleId) {
        const hit = (data.articles as KBArticle[]).find(
          (a) => a.id === initialArticleId,
        );
        if (hit) setSelected(hit);
        onClearInitialArticle?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load knowledge base.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadArticles();
  }, [search, catFilter, initialArticleId]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const isNew = !editing.id;
      const res = await authFetch(
        isNew ? '/api/articles' : `/api/articles/${editing.id}`,
        {
          method: isNew ? 'POST' : 'PATCH',
          body: JSON.stringify({
            title: editing.title,
            description: editing.description,
            content: editing.content,
            categoryId: editing.categoryId || categories[0]?.id,
            tags: editing.tags || '',
            published: editing.published !== false,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save article.');
      setEditing(null);
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/articles/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete article.');
      if (selected?.id === id) setSelected(null);
      await loadArticles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Knowledge base
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Verified support guides used for customer self-service and AI-grounded reply drafting.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                title: '',
                description: '',
                content: '',
                categoryId: categories[0]?.id,
                tags: '',
                published: true,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New article</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search guides, policies, and tags..."
            aria-label="Search knowledge base"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-700"
          />
        </div>
        <select
          aria-label="Filter articles by category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading articles...</div>
          ) : articles.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No articles found.</div>
          ) : (
            articles.map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() => setSelected(art)}
                className={`w-full text-left p-4 hover:bg-slate-50 transition-colors cursor-pointer ${
                  selected?.id === art.id ? 'bg-indigo-50/50' : ''
                }`}
              >
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <span>{art.categoryName}</span>
                  {canManage && !art.published && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">Draft</span>
                    </>
                  )}
                </div>
                <p className="font-display text-sm font-semibold text-slate-900 mt-0.5">
                  {art.title}
                </p>
                <p className="text-xs text-slate-600 line-clamp-2 mt-1">
                  {art.description}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 min-h-[280px]">
          {!selected ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 text-slate-500">
              <BookOpen className="w-8 h-8 text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-700">
                Select an article to read
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Published articles power AI response recommendations across IntelliDesk.
              </p>
            </div>
          ) : (
            <article className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                    <span>{selected.categoryName}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Updated{' '}
                      {new Date(selected.updatedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selected.published ? 'Published' : 'Draft'}</span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                    {selected.title}
                  </h2>
                </div>
                {canManage && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditing(selected)}
                      aria-label={`Edit ${selected.title}`}
                      className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(selected.id)}
                      aria-label={`Delete ${selected.title}`}
                      className="p-2 border border-slate-200 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <p className="text-sm font-medium text-slate-700">
                {selected.description}
              </p>
              <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                {selected.content}
              </div>

              {selected.tags && (
                <p className="text-xs text-slate-500 pt-4 border-t border-slate-100">
                  Tags: {selected.tags.split(',').map((t) => t.trim()).filter(Boolean).join(' · ')}
                </p>
              )}
            </article>
          )}
        </div>
      </div>

      {/* Article Editor Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing.id ? 'Edit article' : 'New article'}
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editing.id ? 'Edit article' : 'New knowledge-base article'}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 flex flex-col gap-4">
              <div>
                <label htmlFor="kb-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Title
                </label>
                <input
                  id="kb-title"
                  required
                  value={editing.title ?? ''}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="kb-category" className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="kb-category"
                    value={editing.categoryId ?? categories[0]?.id ?? ''}
                    onChange={(e) =>
                      setEditing({ ...editing, categoryId: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="kb-tags" className="block text-xs font-medium text-slate-700 mb-1">
                    Tags (comma separated)
                  </label>
                  <input
                    id="kb-tags"
                    value={editing.tags ?? ''}
                    onChange={(e) => setEditing({ ...editing, tags: e.target.value })}
                    placeholder="refund, billing, receipt"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="kb-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Short description
                </label>
                <input
                  id="kb-desc"
                  required
                  value={editing.description ?? ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="kb-content" className="block text-xs font-medium text-slate-700 mb-1">
                  Article content
                </label>
                <textarea
                  id="kb-content"
                  required
                  rows={6}
                  value={editing.content ?? ''}
                  onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={editing.published !== false}
                  onChange={(e) =>
                    setEditing({ ...editing, published: e.target.checked })
                  }
                />
                <span>Published (available to customers and RAG reply drafting)</span>
              </label>
              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save article'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
