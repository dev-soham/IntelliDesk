import { useState } from 'react';
import { ArrowRight, CheckCircle2, FileText, LineChart, ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

const HERO_IMAGE = '/src/assets/images/intellidesk_hero_desk_1797770116015.jpg';

interface SignInViewProps {
  onSignedIn?: () => void;
  externalError?: string | null;
}

export function SignInView({ onSignedIn, externalError }: SignInViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      onSignedIn?.();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not complete Google sign-in. Please try again.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const displayError = error || externalError;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <header className="w-full max-w-[1360px] mx-auto px-6 md:px-10 h-16 flex items-center justify-between gap-8 border-b border-slate-200/80">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          IntelliDesk
        </span>
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Workflow
          </a>
          <a href="#workspaces" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Workspaces
          </a>
          <a href="#knowledge-rag" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Knowledge Base
          </a>
          <a href="#analytics" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Analytics
          </a>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 md:px-10 py-8 md:py-10 flex flex-col gap-12">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center gap-6">
            <p className="text-xs font-medium text-indigo-700 tracking-wide">
              AI-assisted customer support workspace
            </p>
            <h1 className="font-display balance-text text-4xl md:text-5xl font-bold tracking-tight text-slate-900 leading-[1.08]">
              Resolve support tickets faster with grounded AI triage.
            </h1>
            <p className="text-base md:text-lg text-slate-600 leading-relaxed max-w-xl">
              IntelliDesk automatically classifies incoming requests, estimates urgency, detects customer sentiment, drafts replies from your verified knowledge base, and tracks model accuracy over time.
            </p>

            {displayError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800 max-w-md"
              >
                {displayError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{loading ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500">
                Role-based access for Customers, Agents, and Admins
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 mt-2 border-t border-slate-200">
              <div>
                <p className="font-display text-sm font-semibold text-slate-900">
                  Confidence routing
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Flags uncertain predictions below 70% for manual agent review.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-slate-900">
                  Source-cited drafts
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Every reply cites published articles and requires agent approval.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-slate-900">
                  PostgreSQL records
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Stores tickets, audit history, feedback, and AI corrections cleanly.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-center">
            <div className="w-full relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-[340px] sm:h-[420px] lg:h-[580px]">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Modern customer support operations studio with desks and natural light"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover object-[50%_62%]"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-100 via-indigo-50 to-slate-200 p-8">
                  <div className="text-center max-w-xs">
                    <ShieldCheck className="w-10 h-10 text-indigo-700 mx-auto mb-3" />
                    <p className="font-display text-lg font-semibold text-slate-900">
                      IntelliDesk Operations Studio
                    </p>
                    <p className="text-sm text-slate-600 mt-1">
                      Structured triage and knowledge-base retrieval for modern support teams.
                    </p>
                  </div>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent p-6 md:p-8 text-white">
                <p className="text-xs font-mono text-slate-200 tabular-nums">
                  Example triage · TKT-1001 · Duplicate payment ₹999
                </p>
                <p className="font-display text-lg font-semibold mt-1">
                  Billing · 96% confidence · High priority · Negative sentiment
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          id="workflow"
          className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-10 border-t border-slate-200"
        >
          <div id="workspaces" className="flex flex-col gap-2">
            <CheckCircle2 className="w-5 h-5 text-indigo-700" />
            <h2 className="font-display text-base font-semibold text-slate-900 mt-1">
              01. Strict role workspaces
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Customers submit tickets, upload receipts, and rate resolutions privately. Support agents handle assigned queues, internal notes, and AI drafts. Admins manage users, categories, articles, and analytics.
            </p>
          </div>
          <div id="knowledge-rag" className="flex flex-col gap-2">
            <FileText className="w-5 h-5 text-indigo-700" />
            <h2 className="font-display text-base font-semibold text-slate-900 mt-1">
              02. Knowledge-base RAG drafting
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Hybrid vector and lexical retrieval locates relevant published support guides before generating a polite draft. Agents stay in full control and approve every response before sending.
            </p>
          </div>
          <div id="analytics" className="flex flex-col gap-2">
            <LineChart className="w-5 h-5 text-indigo-700" />
            <h2 className="font-display text-base font-semibold text-slate-900 mt-1">
              03. Operational and AI reports
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Track ticket volume, average resolution time, and customer sentiment separately from prediction accuracy, per-category F1 scores, and agent-corrected confusion matrices.
            </p>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-[1360px] mx-auto px-6 md:px-10 py-6 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-4">
        <span>IntelliDesk · AI-Powered Customer Support System</span>
        <span>Built with React, Express, PostgreSQL, and Firebase Authentication</span>
      </footer>
    </div>
  );
}
