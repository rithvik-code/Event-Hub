import { devfolioConnector } from '@/lib/ingest/connectors/devfolio';
import { eventbriteConnector } from '@/lib/ingest/connectors/eventbrite';
import { icsConnector } from '@/lib/ingest/connectors/ics';
import { seatgeekConnector } from '@/lib/ingest/connectors/seatgeek';
import { ticketmasterConnector } from '@/lib/ingest/connectors/ticketmaster';
import type { ConnectorEnv, EventConnector, SourceKind } from '@/lib/ingest/types';

export const CONNECTORS: Record<SourceKind, EventConnector> = {
  TICKETMASTER: ticketmasterConnector,
  SEATGEEK: seatgeekConnector,
  EVENTBRITE: eventbriteConnector,
  ICS: icsConnector,
  DEVFOLIO: devfolioConnector,
};

export function connectorFor(kind: SourceKind): EventConnector {
  return CONNECTORS[kind];
}

export function connectorRequirement(kind: SourceKind): string | null {
  switch (kind) {
    case 'TICKETMASTER':
      return 'TICKETMASTER_API_KEY';
    case 'SEATGEEK':
      return 'SEATGEEK_CLIENT_ID';
    case 'EVENTBRITE':
      return 'EVENTBRITE_TOKEN';
    case 'ICS':
      return 'ICS_ALLOWED_HOSTS';
    case 'DEVFOLIO':
      return null;
    default:
      return null;
  }
}

export function isConnectorConfigured(kind: SourceKind, env: ConnectorEnv): boolean {
  switch (kind) {
    case 'TICKETMASTER':
      return Boolean(env.TICKETMASTER_API_KEY);
    case 'SEATGEEK':
      return Boolean(env.SEATGEEK_CLIENT_ID);
    case 'EVENTBRITE':
      return Boolean(env.EVENTBRITE_TOKEN);
    case 'ICS':
      return Boolean(env.ICS_ALLOWED_HOSTS);
    case 'DEVFOLIO':
      return true;
    default:
      return false;
  }
}
