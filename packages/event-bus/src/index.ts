/**
 * Event Bus - Transactional Outbox + Event Publishing (ADR-009)
 * 
 * Domain events are written to outbox in same DB transaction as money.
 * Relay publishes outbox rows to broker (Redpanda/NATS).
 * Consumers are idempotent (key on event_id).
 */

import { Type, Static } from '@sinclair/typebox';
import { v4 as uuidv4 } from 'uuid';

// ============================================================================
// Domain Events (from contracts)
// ============================================================================

export const DomainEventSchema = Type.Object({
  event_id: Type.String({ format: 'uuid' }),
  event_type: Type.String(),
  aggregate_id: Type.String(),
  aggregate_type: Type.String(),
  payload: Type.Unknown(),
  metadata: Type.Object({
    trace_id: Type.String({ pattern: '^[0-9a-f]{32}$' }),
    timestamp: Type.String({ format: 'date-time' }),
    causation_id: Type.Optional(Type.String({ format: 'uuid' })),
    correlation_id: Type.Optional(Type.String({ format: 'uuid' })),
  }),
  version: Type.Literal(1),
});

export type DomainEvent = Static<typeof DomainEventSchema>;

// ============================================================================
// Event Types
// ============================================================================

export const EventTypes = {
  // Customer events
  CUSTOMER_REGISTERED: 'customer.registered',
  CUSTOMER_CERTIFIED: 'customer.certified',
  CUSTOMER_REJECTED: 'customer.rejected',
  CUSTOMER_RESUBMITTED: 'customer.resubmitted',
  
  // Account events
  ACCOUNT_OPENED: 'account.opened',
  ACCOUNT_FROZEN: 'account.frozen',
  ACCOUNT_UNFROZEN: 'account.unfrozen',
  ACCOUNT_CLOSED: 'account.closed',
  
  // Transaction events
  TRANSACTION_POSTED: 'transaction.posted',
  TRANSACTION_FAILED: 'transaction.failed',
  
  // Authentication events
  USER_LOGGED_IN: 'user.logged_in',
  USER_LOGGED_OUT: 'user.logged_out',
  TOKEN_REFRESHED: 'token.refreshed',
  
  // Partner events
  PARTNER_REGISTERED: 'partner.registered',
  PARTNER_GRANT_CREATED: 'partner.grant_created',
  PARTNER_GRANT_REVOKED: 'partner.grant_revoked',
} as const;

export type EventType = typeof EventTypes[keyof typeof EventTypes];

// ============================================================================
// Event Payloads
// ============================================================================

export interface CustomerRegisteredPayload {
  user_id: string;
  email: string;
  name: string;
}

export interface CustomerCertifiedPayload {
  user_id: string;
  certified_by: string;
  certified_at: string;
}

export interface CustomerRejectedPayload {
  user_id: string;
  rejected_by: string;
  reason: string;
  rejected_at: string;
}

export interface AccountOpenedPayload {
  account_id: string;
  user_id: string;
  overdraft_limit: number;
}

export interface TransactionPostedPayload {
  transaction_id: string;
  type: 'TRANSFER' | 'DEPOSIT' | 'WITHDRAWAL';
  account_from: string;
  account_to: string;
  amount: number;
  posted_at: string;
}

// ============================================================================
// Event Factory
// ============================================================================

export function createEvent<T extends object>(
  eventType: EventType,
  aggregateId: string,
  aggregateType: string,
  payload: T,
  traceId: string,
  options?: { causationId?: string; correlationId?: string }
): DomainEvent {
  return {
    event_id: uuidv4(),
    event_type: eventType,
    aggregate_id: aggregateId,
    aggregate_type: aggregateType,
    payload,
    metadata: {
      trace_id: traceId,
      timestamp: new Date().toISOString(),
      causation_id: options?.causationId,
      correlation_id: options?.correlationId,
    },
    version: 1,
  };
}

// ============================================================================
// Outbox Record (written in same DB transaction)
// ============================================================================

export interface OutboxRecord {
  readonly id: string; // UUID
  readonly event: DomainEvent;
  readonly created_at: Date;
  readonly published_at?: Date;
  readonly attempts: number;
  readonly last_error?: string;
}

/** Creates outbox record from domain event */
export function createOutboxRecord(event: DomainEvent): OutboxRecord {
  return {
    id: uuidv4(),
    event,
    created_at: new Date(),
    attempts: 0,
  };
}

// ============================================================================
// Event Publisher Interface
// ============================================================================

export interface EventPublisher {
  publish(event: DomainEvent): Promise<void>;
  publishBatch(events: DomainEvent[]): Promise<void>;
}

/** No-op publisher for testing */
export class NoopEventPublisher implements EventPublisher {
  async publish(): Promise<void> {}
  async publishBatch(): Promise<void> {}
}

/** In-memory publisher for testing */
export class InMemoryEventPublisher implements EventPublisher {
  private events: DomainEvent[] = [];
  
  async publish(event: DomainEvent): Promise<void> {
    this.events.push(event);
  }
  
  async publishBatch(events: DomainEvent[]): Promise<void> {
    this.events.push(...events);
  }
  
  getEvents(): DomainEvent[] {
    return [...this.events];
  }
  
  clear(): void {
    this.events = [];
  }
}

// ============================================================================
// Consumer Interface (idempotent)
// ============================================================================

export interface EventConsumer {
  handle(event: DomainEvent): Promise<void>;
}

export interface EventHandler {
  readonly eventType: EventType;
  readonly handle: (event: DomainEvent) => Promise<void>;
}

/** Creates idempotent consumer wrapper */
export function createIdempotentConsumer(
  handler: EventHandler,
  checkProcessed: (eventId: string) => Promise<boolean>,
  markProcessed: (eventId: string) => Promise<void>
): EventConsumer {
  return {
    async handle(event: DomainEvent): Promise<void> {
      const processed = await checkProcessed(event.event_id);
      if (processed) {
        return; // Already processed, skip
      }
      await handler.handle(event);
      await markProcessed(event.event_id);
    },
  };
}