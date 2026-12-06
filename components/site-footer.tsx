import Link from 'next/link';
import { Compass, Github, Instagram, Mail } from 'lucide-react';

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t bg-secondary/30">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-sm">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Compass className="size-5" />
            </span>
            <span className="text-[17px] font-semibold tracking-[-0.03em]">
              Local-Event <span className="text-primary">Hub</span>
            </span>
          </Link>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            The community calendar for people who actually want to leave the house. Browse free,
            forever.
          </p>
          <div className="mt-4 flex items-center gap-2 text-muted-foreground">
            <a
              href="mailto:hello@localhub.dev"
              className="rounded-lg p-2 hover:bg-secondary hover:text-foreground"
              aria-label="Email Local-Event Hub"
            >
              <Mail className="size-4" />
            </a>
            <a
              href="https://instagram.com"
              rel="noreferrer noopener"
              target="_blank"
              className="rounded-lg p-2 hover:bg-secondary hover:text-foreground"
              aria-label="Local-Event Hub on Instagram"
            >
              <Instagram className="size-4" />
            </a>
            <a
              href="https://github.com"
              rel="noreferrer noopener"
              target="_blank"
              className="rounded-lg p-2 hover:bg-secondary hover:text-foreground"
              aria-label="Local-Event Hub on GitHub"
            >
              <Github className="size-4" />
            </a>
          </div>
        </div>

        <FooterColumn
          title="Discover"
          links={[
            ['All events', '/events'],
            ['Calendar', '/calendar'],
            ['VIP events', '/vip'],
            ['Pricing', '/pricing'],
          ]}
        />
        <FooterColumn
          title="Members"
          links={[
            ['Dashboard', '/dashboard'],
            ['Reminders', '/reminders'],
            ['Offline sync', '/offline'],
            ['Account', '/account'],
          ]}
        />
        <FooterColumn
          title="Company"
          links={[
            ['Privacy', '/privacy'],
            ['Terms', '/terms'],
            ['Cookies', '/cookies'],
            ['Security', '/security'],
          ]}
        />
      </div>
      <div className="border-t">
        <div className="container-page flex flex-col items-start justify-between gap-2 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Local-Event Hub. Built for neighbors.</p>
          <p>
            Browsing is always free. Premium keeps the lights on.
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: Array<[string, string]> }) {
  return (
    <div>
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</h2>
      <ul className="mt-4 space-y-2.5">
        {links.map(([label, href]) => (
          <li key={href}>
            <Link href={href} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
