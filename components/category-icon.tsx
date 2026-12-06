import {
  Cpu,
  HeartPulse,
  Music2,
  Palette,
  Sparkles,
  UsersRound,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  music: Music2,
  tech: Cpu,
  wellness: HeartPulse,
  food: UtensilsCrossed,
  arts: Palette,
  community: UsersRound,
};

export function CategoryIcon({ slug, className }: { slug: string; className?: string }) {
  const Icon = ICONS[slug] ?? Sparkles;
  return <Icon className={className} aria-hidden />;
}

export function categoryIcon(slug: string): LucideIcon {
  return ICONS[slug] ?? Sparkles;
}
