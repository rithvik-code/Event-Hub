import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Pagination({
  page,
  totalPages,
  basePath,
  searchParams,
}: {
  page: number;
  totalPages: number;
  basePath: string;
  searchParams: Record<string, string | undefined>;
}) {
  if (totalPages <= 1) return null;

  const hrefFor = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams)) {
      if (value && key !== 'page') params.set(key, value);
    }
    if (target > 1) params.set('page', String(target));
    const query = params.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  const windowStart = Math.max(1, Math.min(page - 2, totalPages - 4));
  const windowEnd = Math.min(totalPages, windowStart + 4);
  const pages = Array.from({ length: windowEnd - windowStart + 1 }, (_, index) => windowStart + index);

  return (
    <nav className="mt-8 flex items-center justify-center gap-1.5" aria-label="Pagination">
      {page > 1 ? (
        <Link
          href={hrefFor(page - 1)}
          className="flex h-9 items-center gap-1 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-secondary"
          rel="prev"
        >
          <ChevronLeft className="size-4" /> Previous
        </Link>
      ) : (
        <span className="flex h-9 items-center gap-1 rounded-lg border px-3 text-sm text-muted-foreground opacity-50">
          <ChevronLeft className="size-4" /> Previous
        </span>
      )}

      <div className="hidden items-center gap-1 sm:flex">
        {windowStart > 1 ? <span className="px-1 text-sm text-muted-foreground">…</span> : null}
        {pages.map((target) => (
          <Link
            key={target}
            href={hrefFor(target)}
            aria-current={target === page ? 'page' : undefined}
            className={cn(
              'flex size-9 items-center justify-center rounded-lg text-sm font-medium',
              target === page
                ? 'bg-primary text-primary-foreground'
                : 'border bg-background hover:bg-secondary',
            )}
          >
            {target}
          </Link>
        ))}
        {windowEnd < totalPages ? <span className="px-1 text-sm text-muted-foreground">…</span> : null}
      </div>

      <span className="text-sm text-muted-foreground sm:hidden">
        Page {page} of {totalPages}
      </span>

      {page < totalPages ? (
        <Link
          href={hrefFor(page + 1)}
          className="flex h-9 items-center gap-1 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-secondary"
          rel="next"
        >
          Next <ChevronRight className="size-4" />
        </Link>
      ) : (
        <span className="flex h-9 items-center gap-1 rounded-lg border px-3 text-sm text-muted-foreground opacity-50">
          Next <ChevronRight className="size-4" />
        </span>
      )}
    </nav>
  );
}
