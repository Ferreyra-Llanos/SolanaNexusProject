import { beforeEach, describe, expect, it, vi } from 'vitest';

const { checkPersistentRateLimit } = vi.hoisted(() => ({ checkPersistentRateLimit: vi.fn() }));

vi.mock('@/lib/rate-limit', () => ({ checkPersistentRateLimit }));
vi.mock('@/lib/ai-privacy', () => ({ clientIp: () => '203.0.113.10' }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

import { POST } from './route';

describe('POST /api/checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkPersistentRateLimit.mockResolvedValue({ ok: true });
  });

  it('rejects an invalid request before creating an order', async () => {
    const response = await POST(new Request('http://localhost/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId: 'invalid', items: [] }),
    }));

    expect(response.status).toBe(400);
  });

  it('rejects requests over the persistent IP limit', async () => {
    checkPersistentRateLimit.mockResolvedValue({ ok: false, retryAfterSec: 42 });
    const response = await POST(new Request('http://localhost/api/checkout', { method: 'POST' }));

    expect(response.status).toBe(429);
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      '203.0.113.10',
      expect.objectContaining({ bucket: 'checkout' }),
    );
  });
});
