import { ArrowLeft, SunMoon, UserRound } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

import { routePaths } from '@/app/routePaths';
import { useAuthStore } from '@/store/auth-store';

import './Settings.less';

export function Settings() {
  const origin: unknown = useLocation().state;
  const returnTo = typeof origin === 'string' && /^\/(chat|creation|repository)(?:[/?#]|$)/.test(origin)
    ? origin
    : routePaths.chat;
  const nickname = useAuthStore((state) => state.user?.nickname);
  const loading = useAuthStore((state) => state.bootstrapStatus === 'pending');

  return (
    <div className='settings-page'>
      <aside className='settings-sidebar'>
        <header>
          <Link to={returnTo} replace>
            <ArrowLeft size={19} aria-hidden='true' />
            <span>返回工作区</span>
          </Link>
          <h1 className='sr-only'>设置</h1>
        </header>
        <nav aria-label='设置分类'>
          <NavLink to={routePaths.settingsProfile} state={returnTo}
            className={({ isActive }) => isActive ? 'liquid-glass-surface' : undefined}>
            <span className='settings-avatar' aria-hidden='true'>
              {nickname ? Array.from(nickname)[0] : <UserRound size={14} />}
            </span>
            <span className='settings-nickname' title={nickname}>
              {nickname || (loading ? '…' : '未登录')}
            </span>
          </NavLink>
          <NavLink to={routePaths.settingsAppearance} state={returnTo}
            className={({ isActive }) => isActive ? 'liquid-glass-surface' : undefined}>
            <SunMoon size={19} aria-hidden='true' />外观
          </NavLink>
        </nav>
      </aside>
      <main className='settings-main'>
        <div className='settings-content'>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
