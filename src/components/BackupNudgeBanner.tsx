import { DatabaseBackup, Download, X } from 'lucide-react';

interface BackupNudgeBannerProps {
  daysSinceBackup: number | null;
  onOpenExport: () => void;
  onSnooze: () => void;
}

export function BackupNudgeBanner({
  daysSinceBackup,
  onOpenExport,
  onSnooze,
}: BackupNudgeBannerProps) {
  const subtitle =
    daysSinceBackup === null
      ? 'Download a quick JSON or CSV copy of your expenses.'
      : `Last backup was ${daysSinceBackup} days ago. Save a fresh copy.`;

  return (
    <div
      role="region"
      aria-label="Backup reminder"
      data-testid="today-backup-nudge"
      className="rounded-2xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/70 dark:bg-teal-950/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <DatabaseBackup
          className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Back up your data
          </p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          data-testid="backup-nudge-export-btn"
          className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Export</span>
        </button>

        <button
          type="button"
          onClick={onSnooze}
          data-testid="backup-nudge-snooze-btn"
          aria-label="Snooze backup reminder for 7 days"
          className="min-h-[44px] px-3 inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/90 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Later</span>
        </button>
      </div>
    </div>
  );
}
