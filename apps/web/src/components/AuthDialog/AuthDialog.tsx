import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert, ShieldCheck, Smartphone, X } from 'lucide-react';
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
      <section
        className='auth-dialog liquid-glass-surface'
        role='dialog'
        aria-modal='true'
        aria-labelledby={titleId}
      >
        <button
          className='auth-close-button'
          type='button'
          aria-label='关闭登录窗口'
          onClick={onClose}
        >
          <X size={20} strokeWidth={1.8} />
        </button>
        <video
          className='auth-media'
          src='/brand/person_then_turtle.mp4'
          autoPlay
          muted
          loop
          playsInline
          aria-hidden='true'
        />
        <div className='auth-panel'>
          <div className='auth-panel-content'>
            <div className='auth-brand' aria-hidden='true'>
              <img className='tecum-orbit-logo' src='/brand/tecum-logo.svg' alt='' />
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

function SmsTip({
  visible,
  setVisible,
}: {
  visible: boolean;
  setVisible: (visible: boolean) => void;
}) {
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [visible, setVisible]);
  if (!visible) return null;
  return (
    <div className='auth-sms-tip'>
      <CircleAlert size={24} aria-hidden='true' />
      <span role='status'>请注意查收北京恒创联众（阿里云）的短信</span>
      <button type='button' aria-label='关闭短信提示' onClick={() => setVisible(false)}>
        <X size={16} />
      </button>
    </div>
  );
}

function remainingSeconds(retryAt: number) {
  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}

function PhoneLoginForm({ onSuccess }: { onSuccess: () => void }) {
  const phoneId = useId();
  const codeId = useId();
  const [showSmsTip, setShowSmsTip] = useState(false);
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
      if (sent) setShowSmsTip(true);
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
      <SmsTip visible={showSmsTip} setVisible={setShowSmsTip} />
      <div className='auth-method-heading'>
        <Smartphone size={18} aria-hidden='true' />
        手机号登录
      </div>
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
            <ShieldCheck
              className='auth-code-icon'
              size={20}
              strokeWidth={1.7}
              aria-hidden='true'
            />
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
      <p className='auth-status' role='status'>
        {notice}
      </p>
    </form>
  );
}
