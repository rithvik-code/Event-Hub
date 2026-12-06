import Link from 'next/link';
import { CalendarDays, Check, Compass, Sparkles, Star } from 'lucide-react';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_0.9fr] lg:items-stretch">
        <div className="rounded-3xl border bg-card p-6 shadow-soft sm:p-8">{children}</div>

        <aside className="relative hidden overflow-hidden rounded-3xl bg-primary p-8 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
          <div className="absolute -right-16 -top-16 size-64 rounded-full bg-white/5" aria-hidden />
          <div className="absolute -bottom-20 -left-12 size-72 rounded-full bg-accent/20 blur-2xl" aria-hidden />
          <div className="relative">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/15">
                <Compass className="size-5" />
              </span>
              <span className="text-[17px] font-semibold tracking-[-0.03em]">
                Local-Event Hub
              </span>
            </Link>
            <h2 className="mt-10 text-balance text-3xl leading-tight text-primary-foreground">
              The best plans start with a small yes.
            </h2>
            <p className="mt-3 text-sm leading-6 text-primary-foreground/75">
              Browse free. When you are ready to commit, Premium remembers the date, holds the spot,
              and gets you into the rooms worth showing up for.
            </p>
          </div>

          <div className="relative mt-10 space-y-3">
            {[
              'Unlimited RSVPs and waitlists',
              'Reminders by email or push',
              'Members-only VIP events',
              'Offline access to your week',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm text-primary-foreground/90">
                <span className="flex size-5 items-center justify-center rounded-full bg-white/15">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {item}
              </div>
            ))}
          </div>

          <div className="relative mt-10 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
            <p className="text-sm leading-6 text-primary-foreground/90">
              “I stopped screenshotting events I never went to. The reminder does the work.”
            </p>
            <p className="mt-2 flex items-center gap-2 text-xs text-primary-foreground/70">
              <span className="flex size-6 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <Star className="size-3 fill-current" />
              </span>
              Priya, Premium member in Portland
            </p>
          </div>

          <div className="relative mt-8 flex items-center gap-4 text-xs text-primary-foreground/60">
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5" /> 30+ events this season
            </span>
            <span className="flex items-center gap-1.5">
              <Sparkles className="size-3.5" /> 7-day free trial
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
