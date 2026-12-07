'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  CalendarDays,
  Compass,
  CreditCard,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Settings,
  Shield,
  Sparkles,
  Star,
  Bell,
  X,
} from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { ThemeToggle } from '@/components/theme-toggle';
import { LocationPicker } from '@/components/location-picker';
import { logoutAction } from '@/app/actions/auth';
import type { CitySummary, ViewerLocation } from '@/lib/location';
import { cn } from '@/lib/utils';

type HeaderUser = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: 'USER' | 'ADMIN';
};

const publicLinks = [
  { href: '/events', label: 'Browse' },
  { href: '/calendar', label: 'Calendar' },
  { href: '/pricing', label: 'Pricing' },
];

function initials(name: string | null, email: string) {
  const source = name?.trim() || email;
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function SiteHeader({
  user,
  isPremium,
  location,
  cities,
}: {
  user: HeaderUser | null;
  isPremium: boolean;
  location: ViewerLocation | null;
  cities: CitySummary[];
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl">
      <div className="container-page flex h-16 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 rounded-lg"
            aria-label="Local-Event Hub home"
          >
            <span className="relative flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Compass className="size-5" strokeWidth={2.2} />
              <span className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-background bg-accent" />
            </span>
            <span className="hidden text-[17px] font-semibold tracking-[-0.03em] sm:inline">
              Local-Event <span className="text-primary">Hub</span>
            </span>
          </Link>
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
          <div className="hidden min-w-0 sm:block">
            <LocationPicker location={location} cities={cities} />
          </div>
        </div>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {publicLinks.map((link) => {
            const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground',
                  active && 'bg-secondary text-foreground',
                )}
              >
                {link.label}
              </Link>
            );
          })}
          {user && isPremium ? (
            <Link
              href="/dashboard"
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground',
                pathname.startsWith('/dashboard') && 'bg-secondary text-foreground',
              )}
            >
              Dashboard
            </Link>
          ) : null}
        </nav>

        <div className="flex items-center gap-1.5">
          <div className="hidden md:block">
            <ThemeToggle />
          </div>

          {user ? (
            <>
              {!isPremium ? (
                <Link
                  href="/pricing"
                  className={cn(buttonVariants({ size: 'sm' }), 'hidden gap-1.5 sm:inline-flex')}
                >
                  <Sparkles className="size-3.5" />
                  Upgrade
                </Link>
              ) : (
                <Badge variant="success" className="hidden sm:inline-flex">
                  <Star className="size-3" />
                  Premium
                </Badge>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="rounded-full" aria-label="Open account menu">
                    <Avatar className="size-8">
                      {user.image ? <AvatarImage src={user.image} alt="" /> : null}
                      <AvatarFallback>{initials(user.name, user.email)}</AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="pb-1">
                    <span className="block truncate text-sm font-semibold text-foreground">
                      {user.name ?? 'Your account'}
                    </span>
                    <span className="block truncate text-xs font-normal">{user.email}</span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {isPremium ? (
                    <>
                      <DropdownMenuItem asChild>
                        <Link href="/dashboard">
                          <LayoutDashboard className="size-4" /> Dashboard
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/reminders">
                          <Bell className="size-4" /> Reminders
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/vip">
                          <Star className="size-4" /> VIP events
                        </Link>
                      </DropdownMenuItem>
                    </>
                  ) : (
                    <DropdownMenuItem asChild>
                      <Link href="/pricing">
                        <Lock className="size-4" /> Unlock Premium
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link href="/account">
                      <Settings className="size-4" /> Account settings
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/account/billing">
                      <CreditCard className="size-4" /> Billing
                    </Link>
                  </DropdownMenuItem>
                  {user.role === 'ADMIN' ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/admin">
                          <Shield className="size-4" /> Admin
                        </Link>
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <form action={logoutAction} className="w-full">
                      <button type="submit" className="flex w-full items-center gap-2 text-left">
                        <LogOut className="size-4" /> Sign out
                      </button>
                    </form>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                Sign in
              </Link>
              <Link href="/signup" className={buttonVariants({ size: 'sm' })}>
                Join free
              </Link>
            </div>
          )}

          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="fixed inset-x-0 top-16 z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t bg-background p-4 shadow-lift lg:hidden">
          <div className="mb-3 flex items-center justify-between rounded-xl bg-secondary/60 px-1.5 py-1">
            <LocationPicker location={location} cities={cities} className="max-w-none" />
            <span className="pr-2 text-[11px] font-medium text-muted-foreground">Your city</span>
          </div>
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {publicLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-3 text-base font-medium hover:bg-secondary"
                onClick={() => setMobileOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            {user && isPremium ? (
              <>
                <Link href="/dashboard" className="rounded-lg px-3 py-3 text-base font-medium hover:bg-secondary">
                  Dashboard
                </Link>
                <Link href="/reminders" className="rounded-lg px-3 py-3 text-base font-medium hover:bg-secondary">
                  Reminders
                </Link>
                <Link href="/vip" className="rounded-lg px-3 py-3 text-base font-medium hover:bg-secondary">
                  VIP events
                </Link>
              </>
            ) : null}
            {user ? (
              <>
                <Link href="/account" className="rounded-lg px-3 py-3 text-base font-medium hover:bg-secondary">
                  Account settings
                </Link>
                <Link
                  href="/account/billing"
                  className="rounded-lg px-3 py-3 text-base font-medium hover:bg-secondary"
                >
                  Billing
                </Link>
                {user.role === 'ADMIN' ? (
                  <Link href="/admin" className="rounded-lg px-3 py-3 text-base font-medium hover:bg-secondary">
                    Admin
                  </Link>
                ) : null}
                {!isPremium ? (
                  <Link
                    href="/pricing"
                    className={cn(buttonVariants({ size: 'lg' }), 'mt-2 w-full gap-2')}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Sparkles className="size-4" /> Unlock Premium
                  </Link>
                ) : null}
                <form action={logoutAction} className="mt-1">
                  <Button type="submit" variant="outline" size="lg" className="w-full gap-2">
                    <LogOut className="size-4" /> Sign out
                  </Button>
                </form>
              </>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link
                  href="/login"
                  className={buttonVariants({ variant: 'outline', size: 'lg' })}
                  onClick={() => setMobileOpen(false)}
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className={buttonVariants({ size: 'lg' })}
                  onClick={() => setMobileOpen(false)}
                >
                  Join free
                </Link>
              </div>
            )}
          </nav>
          <div className="mt-4 flex items-center justify-between border-t pt-4">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarDays className="size-4" /> Appearance
            </span>
            <ThemeToggle />
          </div>
        </div>
      ) : null}
    </header>
  );
}
