import { afterEach, describe, expect, it, vi } from 'vitest';

import { login, sendSMS } from '@/api/auth';
import { publicApiClient } from '@/api/client';
import { loginSchema, normalizeLoginPayload } from '@/features/auth/authSchemas';
import type { AuthSession } from '@/types/auth';

afterEach(() => vi.restoreAllMocks());

describe('SMS authentication contract', () => {
  it('sends the phone to the public SMS endpoint and retains the server cooldown', async () => {
    const post = vi.spyOn(publicApiClient, 'post').mockResolvedValue({
      data: { data: { retry_after: 90 } },
    });
    expect(await sendSMS({ phone: '13800000000' })).toEqual({ retry_after: 90 });
    expect(post).toHaveBeenCalledWith('/auth/sms/send', { phone: '13800000000' });
  });

  it('preserves leading zeros in the code and returns the existing session format', async () => {
    const session: AuthSession = {
      access_token: 'test-token',
      token_type: 'Bearer',
      expires_in: 900,
      user: { id: 'test-user', phone: '13800000000', nickname: 'Tecum用户' },
    };
    const post = vi.spyOn(publicApiClient, 'post').mockResolvedValue({ data: { data: session } });
    const values = { phone: ' 13800000000 ', code: '012345' };
    expect(loginSchema.safeParse(values).success).toBe(true);
    expect(await login(normalizeLoginPayload(values))).toEqual(session);
    expect(post).toHaveBeenCalledWith('/auth/login', { phone: '13800000000', code: '012345' });
  });

  it.each(['', '12345', '1234567', 'abcdef', '１２３４５６'])(
    'rejects invalid code %s before submitting',
    (code) => {
      expect(loginSchema.safeParse({ phone: '13800000000', code }).success).toBe(false);
    },
  );

  it('rejects invalid mainland phone numbers', () => {
    expect(loginSchema.safeParse({ phone: '12345678901', code: '012345' }).success).toBe(false);
  });

  it('propagates service errors for the form to display', async () => {
    const error = new Error('SMS unavailable');
    vi.spyOn(publicApiClient, 'post').mockRejectedValue(error);
    await expect(sendSMS({ phone: '13800000000' })).rejects.toBe(error);
    await expect(login({ phone: '13800000000', code: '012345' })).rejects.toBe(error);
  });
});
