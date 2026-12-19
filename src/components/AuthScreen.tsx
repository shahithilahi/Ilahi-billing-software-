import React, { useState } from 'react';
import { ArrowRight, Check, Moon, Sun } from 'lucide-react';
import { IlahiLogo } from './IlahiLogo.tsx';
import { Button } from './ui.tsx';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  onStartPreview: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
  error?: string;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onGoogleSignIn,
  onStartPreview,
  darkMode,
  onToggleDark,
  error,
}) => {
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleGoogle = async () => {
    setLoading(true);
    setLocalError('');
    try {
      await onGoogleSignIn();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Sign-in popup was cancelled or blocked. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const displayError = error || localError;

  return (
    <div className="min-h-screen bg-white text-black dark:bg-[#0a0a0a] dark:text-white flex flex-col">
      <header className="flex items-center justify-between gap-8 border-b border-[#E5E5E5] dark:border-neutral-800 px-6 py-4 max-w-[1440px] w-full mx-auto">
        <IlahiLogo />
        <nav className="hidden md:flex items-center gap-6 text-sm text-[#555555] dark:text-neutral-400">
          <a href="#gst-billing" className="hover:text-black dark:hover:text-white whitespace-nowrap">
            GST Billing
          </a>
          <a href="#inventory" className="hover:text-black dark:hover:text-white whitespace-nowrap">
            Inventory
          </a>
          <a href="#reports" className="hover:text-black dark:hover:text-white whitespace-nowrap">
            Reports
          </a>
          <a href="#mobile-sync" className="hover:text-black dark:hover:text-white whitespace-nowrap">
            Android Sync
          </a>
        </nav>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle color theme"
            className="rounded-md p-2 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Button size="sm" onClick={handleGoogle} disabled={loading}>
            Sign In
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="grid w-full max-w-5xl grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-balance">
              ILAHI Billings Software
            </h1>
            <p className="text-base text-[#555555] dark:text-neutral-400 max-w-xl leading-relaxed">
              Minimalist Indian GST billing, inventory control, purchase tracking, payment ledgers,
              and A4 invoice PDFs powered by a centralized PostgreSQL cloud database shared across
              web and Android.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 pt-2 text-sm text-[#333333] dark:text-neutral-300">
              <div id="gst-billing" className="flex items-start gap-2.5">
                <Check className="h-4 w-4 mt-0.5 shrink-0" />
                <span>CGST + SGST &amp; IGST with 0% to 28% slabs</span>
              </div>
              <div id="inventory" className="flex items-start gap-2.5">
                <Check className="h-4 w-4 mt-0.5 shrink-0" />
                <span>Auto stock deduction, barcode &amp; low-stock alerts</span>
              </div>
              <div id="reports" className="flex items-start gap-2.5">
                <Check className="h-4 w-4 mt-0.5 shrink-0" />
                <span>13 live financial, GST &amp; outstanding reports</span>
              </div>
              <div id="mobile-sync" className="flex items-start gap-2.5">
                <Check className="h-4 w-4 mt-0.5 shrink-0" />
                <span>7 A4 invoice templates, UPI QR &amp; Capacitor APK</span>
              </div>
            </div>
            <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-[#777777] dark:text-neutral-500">
              <span>Multi-Business Isolation</span>
              <span aria-hidden="true">·</span>
              <span>Role-Based Access Control</span>
              <span aria-hidden="true">·</span>
              <span>Indian Rupee (₹)</span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-7 space-y-5">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Sign in to your workspace</h2>
                <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
                  Use your Google account for secure access and real-time PostgreSQL cloud sync
                  across desktop and Android.
                </p>
              </div>

              {displayError ? (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                >
                  {displayError}
                </div>
              ) : null}

              <Button
                onClick={handleGoogle}
                disabled={loading}
                className="w-full py-2.5 justify-center"
              >
                {loading ? 'Signing in…' : 'Continue with Google'}
              </Button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#E5E5E5] dark:border-neutral-800" />
                <span className="mx-3 shrink-0 text-[11px] text-[#777777] dark:text-neutral-500">
                  or explore immediately
                </span>
                <div className="flex-grow border-t border-[#E5E5E5] dark:border-neutral-800" />
              </div>

              <Button
                variant="outline"
                onClick={onStartPreview}
                className="w-full py-2.5 justify-center"
              >
                Open Sample Workspace
                <ArrowRight className="h-4 w-4" />
              </Button>

              <p className="text-[11px] leading-relaxed text-[#777777] dark:text-neutral-500">
                Sample workspace runs locally with preloaded Indian GST data and an option to clear
                it. Sign in with Google to save records permanently to your isolated PostgreSQL
                database.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-[#E5E5E5] dark:border-neutral-800 px-6 py-4 text-xs text-[#777777] dark:text-neutral-500">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>© 2026 ILAHI Billings Software</span>
          <span>Indian GST Billing · Cloud PostgreSQL · Android Ready</span>
        </div>
      </footer>
    </div>
  );
};
