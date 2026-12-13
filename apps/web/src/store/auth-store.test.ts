import { afterEach, expect, it, vi } from 'vitest';

import { useAuthStore } from './auth-store';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  useAuthStore.setState(useAuthStore.getInitialState());
});

it('keeps the SMS request and cooldown active across form and session changes', async () => {
  vi.useFakeTimers();
  const setItem = vi.fn();
  vi.stubGlobal('localStorage', { setItem });
  const send = vi.fn().mockResolvedValue({ retry_after: 90 });
  const { requestLoginCode, clearSession } = useAuthStore.getState();
  const pending = requestLoginCode(send);
  expect(useAuthStore.getState().isSendingSms).toBe(true);
  expect(await requestLoginCode(send)).toBe(false);
  await pending;

  vi.advanceTimersByTime(15_000);
  clearSession();
  const deadline = Date.now() + 75_000;
  expect(useAuthStore.getState().smsRetryAt).toBe(deadline);
  expect(setItem).toHaveBeenCalledExactlyOnceWith('tecum.smsRetryAt', String(deadline));
  expect(await requestLoginCode(send)).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(75_000);
  expect(await requestLoginCode(send)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it('allows immediate retry after a failed send', async () => {
  const error = new Error('SMS unavailable');
  const send = vi.fn().mockRejectedValue(error);
  const { requestLoginCode } = useAuthStore.getState();
  await expect(requestLoginCode(send)).rejects.toBe(error);
  expect(useAuthStore.getState()).toMatchObject({ isSendingSms: false, smsRetryAt: 0 });
});

it('restores a deadline on reload and updates it when another tab sends an SMS', async () => {
  vi.useFakeTimers();
  const events = new EventTarget();
  vi.stubGlobal('window', events);
  let deadline = Date.now() + 30_000;
  vi.stubGlobal('localStorage', { getItem: () => String(deadline) });
  vi.resetModules();
  const { useAuthStore: restored } = await import('./auth-store');
  expect(restored.getState().smsRetryAt).toBe(deadline);
  expect(await restored.getState().requestLoginCode(vi.fn())).toBe(false);

  deadline += 15_000;
  const change = Object.assign(new Event('storage'), { key: 'tecum.smsRetryAt' });
  events.dispatchEvent(change);
  expect(restored.getState().smsRetryAt).toBe(deadline);
  vi.advanceTimersByTime(45_000);
  events.dispatchEvent(change);
  expect(restored.getState().smsRetryAt).toBe(0);
});

it('keeps the cooldown in memory when storage is blocked', async () => {
  vi.stubGlobal('localStorage', {
    setItem: () => {
      throw new Error('blocked');
    },
  });
  const send = vi.fn().mockResolvedValue({ retry_after: 60 });
  const { requestLoginCode } = useAuthStore.getState();
  expect(await requestLoginCode(send)).toBe(true);
  expect(await requestLoginCode(send)).toBe(false);
});
