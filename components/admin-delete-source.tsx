'use client';

import { Trash2 } from 'lucide-react';
import { deleteEventSourceAction } from '@/app/actions/sources';
import { Button } from '@/components/ui/button';

export function AdminDeleteSource({ sourceId, name }: { sourceId: string; name: string }) {
  return (
    <form
      action={deleteEventSourceAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Delete “${name}” and every event imported from it? This cannot be undone.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="sourceId" value={sourceId} />
      <Button type="submit" variant="ghost" size="sm" className="gap-1.5 text-danger">
        <Trash2 className="size-3.5" /> Delete
      </Button>
    </form>
  );
}
