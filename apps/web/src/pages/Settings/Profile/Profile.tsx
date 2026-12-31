import { UserRound } from 'lucide-react';
import { useState } from 'react';

import { retryAuthInitialization } from '@/api/client';
import { AuthDialog } from '@/components/AuthDialog/AuthDialog';
import { Glass } from '@/components/LiquidGlass/LiquidGlass';
import { useAuthStore } from '@/store/auth-store';

import './Profile.less';

export function Profile() {
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.bootstrapStatus);
  const [loginOpen, setLoginOpen] = useState(false);

  return (
    <>
      <h2 className='sr-only'>个人信息</h2>
      <Glass className='settings-card'>
        {user ? (
          <>
            <div className='settings-identity'>
              <span className='settings-avatar' aria-hidden='true'>{Array.from(user.nickname)[0] ?? <UserRound />}</span>
              <strong>{user.nickname}</strong>
            </div>
            <dl className='settings-phone'>
              <dt>手机号</dt>
              <dd>{user.phone}</dd>
            </dl>
          </>
        ) : status === 'pending' ? (
          <div className='settings-profile-loading' role='status' aria-label='正在加载个人信息' />
        ) : status === 'error' ? (
          <button className='settings-action' type='button' onClick={() => void retryAuthInitialization()}>
            重新检查登录状态
          </button>
        ) : (
          <>
            <p>登录后可查看昵称和手机号。</p>
            <button className='settings-action' type='button' onClick={() => setLoginOpen(true)}>登录 / 注册</button>
            <AuthDialog open={loginOpen} onClose={() => setLoginOpen(false)} />
          </>
        )}
      </Glass>
    </>
  );
}
