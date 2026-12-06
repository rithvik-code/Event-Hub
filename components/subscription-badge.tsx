import { Badge } from '@/components/ui/badge';
import { CalendarClock, CheckCircle2, Clock, Star } from 'lucide-react';

export function SubscriptionBadge({
  status,
  cancelAtPeriodEnd,
  isPremium,
}: {
  status: string;
  cancelAtPeriodEnd?: boolean;
  isPremium: boolean;
}) {
  if (!isPremium) return <Badge variant="secondary">Free plan</Badge>;
  if (cancelAtPeriodEnd) {
    return (
      <Badge variant="warning">
        <Clock className="size-3" /> Cancels at period end
      </Badge>
    );
  }
  if (status === 'trialing') {
    return (
      <Badge variant="warning">
        <CalendarClock className="size-3" /> Trial
      </Badge>
    );
  }
  if (status === 'past_due') {
    return (
      <Badge variant="danger">
        <Clock className="size-3" /> Payment issue
      </Badge>
    );
  }
  return (
    <Badge variant="success">
      <CheckCircle2 className="size-3" /> Premium
    </Badge>
  );
}

export function VipBadge({ className }: { className?: string }) {
  return (
    <Badge variant="solidVip" className={className}>
      <Star className="size-3 fill-current" /> VIP
    </Badge>
  );
}
