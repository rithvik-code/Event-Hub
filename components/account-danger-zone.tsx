'use client';

import { useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { deleteAccountAction } from '@/app/actions/account';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function AccountDangerZone({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');

  return (
    <>
      <div className="rounded-2xl border border-danger/25 bg-danger-soft/40 p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-danger">
          <AlertTriangle className="size-4" /> Delete account
        </h2>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          Deletes your profile, RSVPs, reminders, saved events, and billing link. Any active
          subscription is canceled first. This cannot be undone.
        </p>
        <Button variant="destructive" size="sm" className="mt-3 gap-1.5" onClick={() => setOpen(true)}>
          <Trash2 className="size-3.5" /> Delete my account
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This permanently removes your account and all associated data. Type your email to
              confirm.
            </DialogDescription>
          </DialogHeader>
          <form action={deleteAccountAction} className="space-y-4">
            <div>
              <Label htmlFor="confirm-email">Type {email} to confirm</Label>
              <Input
                id="confirm-email"
                name="confirmEmail"
                type="email"
                autoComplete="off"
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                className="mt-1.5"
              />
            </div>
            <DialogFooter className="gap-2 sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Keep my account
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={confirm.trim().toLowerCase() !== email.toLowerCase()}
                className="gap-2"
              >
                <Trash2 className="size-4" /> Delete permanently
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
