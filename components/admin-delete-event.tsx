'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { deleteEventAction } from '@/app/actions/admin';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function AdminDeleteEvent({ eventId, title }: { eventId: string; title: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${title}`}
        className="text-muted-foreground hover:text-danger"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{title}”?</DialogTitle>
            <DialogDescription>
              This removes the event and its RSVPs and reminders. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <form action={deleteEventAction}>
            <input type="hidden" name="eventId" value={eventId} />
            <DialogFooter className="gap-2 sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" className="gap-2">
                <Trash2 className="size-4" /> Delete event
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
