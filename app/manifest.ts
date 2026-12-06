import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Local-Event Hub',
    short_name: 'LocalHub',
    description:
      'Find your next local thing. Browse community events free; RSVP, set reminders, and unlock VIP events with Premium.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#f8f6f1',
    theme_color: '#0f766e',
    categories: ['events', 'lifestyle', 'social'],
    icons: [
      {
        src: '/icons/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      { name: 'Browse events', url: '/events' },
      { name: 'Calendar', url: '/calendar' },
      { name: 'My dashboard', url: '/dashboard' },
    ],
  };
}
