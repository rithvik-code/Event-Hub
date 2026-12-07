import {
  Baby,
  Clapperboard,
  Code2,
  Cpu,
  Drama,
  Handshake,
  HeartPulse,
  Laugh,
  Mic,
  Music2,
  Palette,
  PartyPopper,
  Sparkles,
  Trophy,
  UsersRound,
  UtensilsCrossed,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  concerts: Mic,
  music: Music2,
  comedy: Laugh,
  theatre: Drama,
  film: Clapperboard,
  hackathons: Code2,
  tech: Cpu,
  workshops: Wrench,
  sports: Trophy,
  food: UtensilsCrossed,
  nightlife: PartyPopper,
  arts: Palette,
  wellness: HeartPulse,
  community: UsersRound,
  kids: Baby,
  networking: Handshake,
};

export function CategoryIcon({ slug, className }: { slug: string; className?: string }) {
  const Icon = ICONS[slug] ?? Sparkles;
  return <Icon className={className} aria-hidden />;
}

export function categoryIcon(slug: string): LucideIcon {
  return ICONS[slug] ?? Sparkles;
}
