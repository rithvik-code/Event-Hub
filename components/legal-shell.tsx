import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export function LegalShell({
  eyebrow,
  title,
  updated,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <div className="container-page py-10 sm:py-14">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back home
      </Link>

      <div className="mx-auto mt-6 max-w-3xl">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          <ShieldCheck className="size-3.5" /> {eyebrow}
        </p>
        <h1 className="mt-3 text-4xl">{title}</h1>
        <p className="mt-2 text-xs text-muted-foreground">Last updated {updated}</p>
        <p className="mt-5 text-pretty text-[15px] leading-7 text-muted-foreground">{intro}</p>

        <div className="legal-prose mt-8 space-y-8">{children}</div>

        <div className="mt-10 rounded-2xl border bg-secondary/40 p-5 text-sm text-muted-foreground">
          Questions? Email{' '}
          <a href="mailto:privacy@localhub.dev" className="font-medium text-primary underline underline-offset-2">
            privacy@localhub.dev
          </a>
          . This document is a production-style template, not legal advice; have counsel review it
          before launch.
        </div>
      </div>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-xl">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-muted-foreground">{children}</div>
    </section>
  );
}

export function LegalList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
