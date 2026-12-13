import { zodResolver } from '@hookform/resolvers/zod';
import { Clapperboard, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useForm } from 'react-hook-form';

import { login, sendSMS } from '@/api/auth';
import { getApiError } from '@/api/errors';
import { loginSchema, normalizeLoginPayload } from '@/features/auth/authSchemas';
import type { LoginFormValues } from '@/features/auth/authSchemas';
import { useAuthStore } from '@/store/auth-store';

import './AuthDialog.less';

type AuthDialogProps = {
  open: boolean;
  onClose: () => void;
};

/** 手机号验证码登录弹窗，复用现有认证会话。 */
export function AuthDialog({ open, onClose }: AuthDialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab') return;
      const controls = document.querySelectorAll<HTMLElement>(
        '.auth-dialog button:not(:disabled), .auth-dialog input',
      );
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className='auth-overlay'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className='auth-dialog' role='dialog' aria-modal='true' aria-labelledby={titleId}>
        <button
          className='auth-close-button'
          type='button'
          aria-label='关闭登录窗口'
          onClick={onClose}
        >
          <X size={20} strokeWidth={1.8} />
        </button>
        <aside className='auth-media' aria-label='模板视频占位'>
          <span className='auth-media-brand'>TECUM</span>
          <div className='auth-media-placeholder'>
            <Clapperboard size={32} strokeWidth={1} />
            <span>模板视频展示区</span>
            <small>精彩，即将呈现</small>
          </div>
          <div className='auth-media-caption'>
            <span>让灵感，成为可能。</span>
            <p>从一次对话，开启无限创作。</p>
          </div>
        </aside>
        <div className='auth-panel'>
          <div className='auth-panel-content'>
            <div className='auth-brand' aria-hidden='true'>
              <img src='/brand/tecum-logo.png' alt='' />
            </div>
            <h2 className='auth-title' id={titleId}>
              欢迎登录 Tecum
            </h2>
            <p className='auth-subtitle'>与你的下一个灵感相遇</p>
            <PhoneLoginForm onSuccess={onClose} />
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

function remainingSeconds(retryAt: number) {
  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}

function PhoneLoginForm({ onSuccess }: { onSuccess: () => void }) {
  const phoneId = useId();
  const codeId = useId();
  const statusId = useId();
  const retryAt = useAuthStore((state) => state.smsRetryAt);
  const [countdown, setCountdown] = useState(() => remainingSeconds(retryAt));
  const isSending = useAuthStore((state) => state.isSendingSms);
  const requestLoginCode = useAuthStore((state) => state.requestLoginCode);
  const [notice, setNotice] = useState('');
  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { phone: '', code: '' },
  });
  const isSubmitting = form.formState.isSubmitting;
  const isBusy = isSending || isSubmitting;
  const phoneError = form.formState.errors.phone;
  const codeError = form.formState.errors.code;

  useEffect(() => {
    let timer: number;
    const tick = () => {
      const remaining = remainingSeconds(retryAt);
      setCountdown(remaining);
      if (remaining > 0) timer = window.setTimeout(tick, 1000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  const showError = (error: unknown) => {
    const apiError = getApiError(error);
    if (!apiError) {
      setNotice('暂时无法连接认证服务，请稍后重试');
      return;
    }
    for (const name of ['phone', 'code'] as const) {
      const message = apiError.fields?.[name];
      if (message) form.setError(name, { message }, { shouldFocus: true });
    }
    if (apiError.code === 'AUTH_SMS_CODE_INVALID') {
      form.setError('code', { message: apiError.message }, { shouldFocus: true });
    }
    setNotice(apiError.message);
  };

  const requestCode = async () => {
    if (isBusy || countdown > 0) return;
    if (!(await form.trigger('phone'))) return;
    setNotice('');
    try {
      const phone = form.getValues('phone').trim();
      const sent = await requestLoginCode(() => sendSMS({ phone }));
      if (sent) setNotice('验证码已发送，请注意查收【北京恒创联众】的短信。');
    } catch (error) {
      showError(error);
    }
  };

  const submit = async (values: LoginFormValues) => {
    if (isBusy) return;
    setNotice('');
    const sessionVersion = useAuthStore.getState().sessionVersion;
    try {
      const session = await login(normalizeLoginPayload(values));
      const current = useAuthStore.getState();
      if (current.sessionVersion !== sessionVersion) return;
      current.setSession(session);
      onSuccess();
    } catch (error) {
      showError(error);
    }
  };

  return (
    <form
      className='auth-form'
      noValidate
      onSubmit={(event) => {
        void form.handleSubmit(submit)(event);
      }}
      onChange={() => setNotice('')}
    >
      <div className='auth-method-heading'>手机号登录</div>
      <div className='auth-fields'>
        <div className='auth-field'>
          <label className='sr-only' htmlFor={phoneId}>
            手机号
          </label>
          <div className='auth-input-group'>
            <span className='auth-phone-prefix' aria-hidden='true'>
              +86
            </span>
            <input
              {...form.register('phone')}
              readOnly={isBusy}
              id={phoneId}
              type='tel'
              inputMode='numeric'
              autoComplete='tel-national'
              placeholder='请输入手机号'
              maxLength={11}
              autoFocus
              aria-invalid={!!phoneError}
              aria-describedby={phoneError ? `${phoneId}-error` : undefined}
            />
          </div>
          {phoneError && (
            <p className='auth-field-error' id={`${phoneId}-error`} role='alert'>
              {phoneError.message}
            </p>
          )}
        </div>
        <div className='auth-field'>
          <label className='sr-only' htmlFor={codeId}>
            验证码
          </label>
          <div className='auth-input-group'>
            <input
              {...form.register('code')}
              readOnly={isSubmitting}
              id={codeId}
              type='text'
              inputMode='numeric'
              autoComplete='one-time-code'
              placeholder='请输入验证码'
              maxLength={6}
              aria-invalid={!!codeError}
              aria-describedby={codeError ? `${codeId}-error` : undefined}
            />
            <button
              className='auth-code-button'
              type='button'
              disabled={countdown > 0 || isBusy}
              onClick={() => {
                void requestCode();
              }}
            >
              {isSending ? '发送中…' : countdown > 0 ? `${countdown}s 后重试` : '获取验证码'}
            </button>
          </div>
          {codeError && (
            <p className='auth-field-error' id={`${codeId}-error`} role='alert'>
              {codeError.message}
            </p>
          )}
        </div>
      </div>
      <button className='auth-submit-button' type='submit' disabled={isBusy}>
        {isSubmitting ? '正在登录…' : '登录'}
      </button>
      <p className='auth-preview-note'>未注册的手机号验证通过后将自动创建账号。</p>
      <p className='auth-status' id={statusId} role='status'>
        {notice}
      </p>
    </form>
  );
}
