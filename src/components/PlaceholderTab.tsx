import type { LucideIcon } from 'lucide-react';

interface PlaceholderTabProps {
  title: string;
  description: string;
  icon: LucideIcon;
}

export function PlaceholderTab({ title, description, icon: Icon }: PlaceholderTabProps) {
  return (
    <section
      aria-label={`${title} screen`}
      className="max-w-xl mx-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-6 py-14 text-center"
    >
      <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        {title}
      </h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
        {description}
      </p>
    </section>
  );
}
