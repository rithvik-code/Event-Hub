'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { createEventSourceAction } from '@/app/actions/sources';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type SourceKind = 'TICKETMASTER' | 'SEATGEEK' | 'EVENTBRITE' | 'ICS' | 'DEVFOLIO';

const KIND_OPTIONS: Array<{ value: SourceKind; label: string; hint: string }> = [
  {
    value: 'TICKETMASTER',
    label: 'Ticketmaster',
    hint: 'Requires TICKETMASTER_API_KEY on the server.',
  },
  {
    value: 'SEATGEEK',
    label: 'SeatGeek',
    hint: 'Requires SEATGEEK_CLIENT_ID on the server.',
  },
  {
    value: 'EVENTBRITE',
    label: 'Eventbrite',
    hint: 'Requires EVENTBRITE_TOKEN on the server.',
  },
  {
    value: 'ICS',
    label: 'ICS / iCalendar feed',
    hint: 'Requires the feed host in ICS_ALLOWED_HOSTS.',
  },
  {
    value: 'DEVFOLIO',
    label: 'Devfolio hackathons',
    hint: 'Public Devfolio directory. No key needed.',
  },
];

const selectClass =
  'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-sm focus-visible:border-ring';

export function AdminSourceForm() {
  const [kind, setKind] = useState<SourceKind>('TICKETMASTER');
  const isIcs = kind === 'ICS';
  const isDevfolio = kind === 'DEVFOLIO';
  const hint = KIND_OPTIONS.find((option) => option.value === kind)?.hint;

  return (
    <form action={createEventSourceAction} className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="source-name">Source name</Label>
          <Input
            id="source-name"
            name="name"
            required
            minLength={2}
            maxLength={80}
            placeholder="Portland music calendar"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="source-kind">Connector</Label>
          <select
            id="source-kind"
            name="kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as SourceKind)}
            className={selectClass}
          >
            {KIND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      </div>

      {isIcs ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="source-feed">HTTPS feed URL</Label>
            <Input
              id="source-feed"
              name="feedUrl"
              type="url"
              required
              maxLength={500}
              placeholder="https://calendar.example.org/events.ics"
            />
            <p className="text-xs text-muted-foreground">
              The host must be listed in <code>ICS_ALLOWED_HOSTS</code>. Redirects are not followed.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="source-city">City</Label>
              <Input id="source-city" name="city" required maxLength={80} placeholder="Portland" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-region">State / region</Label>
              <Input id="source-region" name="region" maxLength={40} placeholder="OR" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-category">Default category</Label>
              <select id="source-category" name="category" className={selectClass} defaultValue="community">
                <option value="music">Music</option>
                <option value="tech">Tech</option>
                <option value="wellness">Wellness</option>
                <option value="food">Food</option>
                <option value="arts">Arts</option>
                <option value="community">Community</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="source-lat">Latitude (optional)</Label>
              <Input id="source-lat" name="lat" inputMode="decimal" placeholder="45.5152" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-lng">Longitude (optional)</Label>
              <Input id="source-lng" name="lng" inputMode="decimal" placeholder="-122.6784" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-timezone">Timezone</Label>
              <Input
                id="source-timezone"
                name="timezone"
                defaultValue="America/Los_Angeles"
                maxLength={64}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Add coordinates so these events appear in “near me” results when the feed has no location
            data.
          </p>
        </>
      ) : isDevfolio ? (
        <p className="rounded-lg border bg-secondary/50 p-3 text-xs leading-5 text-muted-foreground">
          Imports upcoming in-person hackathons in India from Devfolio&apos;s public directory, with
          cover images, taglines, and the organizer&apos;s registration link. Online-only hackathons
          are skipped because browsing here is city-first. Sync runs daily.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="source-lat">Latitude</Label>
              <Input
                id="source-lat"
                name="lat"
                required
                inputMode="decimal"
                placeholder="45.5152"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-lng">Longitude</Label>
              <Input
                id="source-lng"
                name="lng"
                required
                inputMode="decimal"
                placeholder="-122.6784"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-radius">Radius (miles)</Label>
              <Input
                id="source-radius"
                name="radius"
                type="number"
                min={1}
                max={100}
                defaultValue={25}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="source-keyword">Keyword (optional)</Label>
              <Input id="source-keyword" name="keyword" maxLength={80} placeholder="jazz" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-city">Fallback city</Label>
              <Input id="source-city" name="city" maxLength={80} placeholder="Portland" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="source-region">Fallback region</Label>
              <Input id="source-region" name="region" maxLength={40} placeholder="OR" />
            </div>
          </div>
        </>
      )}

      <div>
        <Button type="submit" className="gap-2">
          <Plus className="size-4" /> Add source
        </Button>
      </div>
    </form>
  );
}
