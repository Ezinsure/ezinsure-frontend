import type {
  PlateLookupQuery,
  PlateLookupReminderRecipient,
  PlateLookupResult,
} from './types';
import { newIdempotencyKey } from '@/features/finance-ledger/ui/idempotency';
import { normalizePlateNumber, parsePlateLookupResponse } from './normalize';

export async function fetchPlateLookup(
  token: string,
  query: PlateLookupQuery,
): Promise<PlateLookupResult> {
  const plateNumber = normalizePlateNumber(query.plateNumber);
  if (!plateNumber) {
    throw new Error('Enter a plate number to search');
  }
  if (!query.startDate || !query.endDate) {
    throw new Error('Select a start and end date');
  }

  const search = new URLSearchParams({
    plateNumber,
    startDate: query.startDate,
    endDate: query.endDate,
  });

  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_BASE_URL}/getMotorPlateLookup?${search.toString()}`,
    {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );

  if (!response.ok) {
    let message = `Failed to load plate history (${response.status})`;
    try {
      const errorBody = await response.json();
      message = String(errorBody.message ?? errorBody.error ?? message);
    } catch {
      try {
        const text = await response.text();
        if (text.trim()) message = text;
      } catch {
        // keep default message
      }
    }
    throw new Error(message);
  }

  const payload = await response.json();
  return parsePlateLookupResponse(payload, {
    plateNumber,
    startDate: query.startDate,
    endDate: query.endDate,
  });
}

/**
 * Send plate-lookup SMS reminders to client and/or agent using the same
 * templates as expiring-insurance notifications (backend-owned).
 */
export async function sendPlateLookupReminders(
  token: string,
  input: {
    applicationId: string;
    recipients: PlateLookupReminderRecipient[];
  },
): Promise<{ sent: number; message?: string }> {
  if (!input.applicationId.trim()) {
    throw new Error('applicationId is required');
  }
  if (!input.recipients.length) {
    throw new Error('Select at least one recipient');
  }

  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_BASE_URL}/sendPlateLookupReminders`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': newIdempotencyKey(),
      },
      body: JSON.stringify({
        applicationId: input.applicationId,
        recipients: input.recipients,
      }),
    },
  );

  if (!response.ok) {
    let message = `Failed to send reminders (${response.status})`;
    try {
      const errorBody = await response.json();
      message = String(errorBody.message ?? errorBody.error ?? message);
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  const payload = await response.json();
  const data =
    payload && typeof payload === 'object' && 'data' in payload
      ? (payload as { data: Record<string, unknown> }).data
      : (payload as Record<string, unknown>);
  return {
    sent: Number(data?.sent ?? input.recipients.length) || 0,
    message: typeof data?.message === 'string' ? data.message : undefined,
  };
}
