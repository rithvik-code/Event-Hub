import { formatInTimeZone } from 'date-fns-tz';
import { createEventAction, updateEventAction } from '@/app/actions/admin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

type EventValues = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  categoryId: string;
  venueId: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  capacity: number | null;
  heroImageUrl: string | null;
  isVip: boolean;
  isPublished: boolean;
};

export function AdminEventForm({
  categories,
  venues,
  event,
}: {
  categories: Array<{ id: string; name: string }>;
  venues: Array<{ id: string; name: string; city: string }>;
  event?: EventValues;
}) {
  const action = event ? updateEventAction : createEventAction;
  const timezone = event?.timezone ?? 'America/Los_Angeles';
  const startValue = event ? formatInTimeZone(event.startAt, timezone, "yyyy-MM-dd'T'HH:mm") : '';
  const endValue = event ? formatInTimeZone(event.endAt, timezone, "yyyy-MM-dd'T'HH:mm") : '';

  return (
    <form action={action} className="space-y-6">
      {event ? <input type="hidden" name="eventId" value={event.id} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="event-title">Title</Label>
          <Input
            id="event-title"
            name="title"
            required
            minLength={3}
            maxLength={140}
            defaultValue={event?.title}
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor="event-slug">Slug (optional)</Label>
          <Input
            id="event-slug"
            name="slug"
            placeholder="auto-from-title"
            defaultValue={event?.slug}
            className="mt-1.5"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Lowercase letters, numbers, and hyphens. Duplicates are suffixed automatically.
          </p>
        </div>
        <div>
          <Label htmlFor="event-timezone">Timezone</Label>
          <Input
            id="event-timezone"
            name="timezone"
            required
            defaultValue={timezone}
            className="mt-1.5"
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="event-summary">Summary</Label>
          <Textarea
            id="event-summary"
            name="summary"
            required
            minLength={10}
            maxLength={300}
            rows={2}
            defaultValue={event?.summary}
            className="mt-1.5"
            placeholder="One or two sentences shown on cards and previews."
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="event-description">Description</Label>
          <Textarea
            id="event-description"
            name="description"
            required
            minLength={20}
            maxLength={20000}
            rows={10}
            defaultValue={event?.description}
            className="mt-1.5"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Plain text. Blank lines become paragraphs. VIP descriptions are never sent to free users.
          </p>
        </div>
      </div>

      <fieldset className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Schedule & place</legend>
        <div>
          <Label htmlFor="event-start">Starts</Label>
          <Input
            id="event-start"
            name="startAt"
            type="datetime-local"
            required
            defaultValue={startValue}
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor="event-end">Ends</Label>
          <Input
            id="event-end"
            name="endAt"
            type="datetime-local"
            required
            defaultValue={endValue}
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor="event-category">Category</Label>
          <select
            id="event-category"
            name="categoryId"
            required
            defaultValue={event?.categoryId}
            className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="" disabled>
              Choose a category
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="event-venue">Venue</Label>
          <select
            id="event-venue"
            name="venueId"
            required
            defaultValue={event?.venueId}
            className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="" disabled>
              Choose a venue
            </option>
            {venues.map((venue) => (
              <option key={venue.id} value={venue.id}>
                {venue.name} — {venue.city}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="event-capacity">Capacity (optional)</Label>
          <Input
            id="event-capacity"
            name="capacity"
            type="number"
            min={1}
            max={100000}
            defaultValue={event?.capacity ?? ''}
            className="mt-1.5"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Leave blank for unlimited. Waitlist opens automatically when full.
          </p>
        </div>
        <div>
          <Label htmlFor="event-image">Hero image URL (optional)</Label>
          <Input
            id="event-image"
            name="heroImageUrl"
            type="url"
            defaultValue={event?.heroImageUrl ?? ''}
            placeholder="https://images.unsplash.com/..."
            className="mt-1.5"
          />
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-xl border p-4">
        <legend className="px-1 text-sm font-medium">Visibility</legend>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="isPublished"
            defaultChecked={event?.isPublished ?? true}
            className="mt-0.5 size-4 rounded border-input accent-primary"
          />
          <span>
            <span className="font-medium">Published</span>
            <span className="block text-xs text-muted-foreground">
              Visible in browse, search, and the calendar.
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="isVip"
            defaultChecked={event?.isVip ?? false}
            className="mt-0.5 size-4 rounded border-input accent-primary"
          />
          <span>
            <span className="font-medium">VIP / members-only</span>
            <span className="block text-xs text-muted-foreground">
              Removed from free browse and calendars server-side. Detail API returns 403 to free
              accounts.
            </span>
          </span>
        </label>
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <Button type="submit">{event ? 'Save event' : 'Create event'}</Button>
      </div>
    </form>
  );
}
