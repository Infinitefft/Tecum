import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useMutation } from '@tanstack/react-query';
import { ChevronRight, LogOut, RefreshCw, Settings, UserRound, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import Skeleton, { SkeletonTheme } from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

import { logout } from '@/api/auth';
import { retryAuthInitialization } from '@/api/client';
import { getApiError } from '@/api/errors';
import { routePaths } from '@/app/routePaths';
import creationEntryIcon from '@/assets/icons/creation-entry.svg';
import { AppDropdownMenuContent } from '@/components/AppDropdownMenuContent/AppDropdownMenuContent';
import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { AuthDialog } from '@/components/AuthDialog/AuthDialog';
import { Glass } from '@/components/LiquidGlass/LiquidGlass';
import { ChatHistoryList } from '@/features/chat/components/ChatHistoryList';
import { useAuthStore } from '@/store/auth-store';
import type { AuthUser } from '@/types/auth';

import './WorkspaceLayout.less';

function getInitialSidebarState() {
  return !window.matchMedia('(max-width: 800px)').matches;
}

function RoundedComposeIcon() {
  return (
    <svg
      className='workspace-compose-nav-icon'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
      focusable='false'
    >
      <path d='M10 3H8a5 5 0 0 0-5 5v8a5 5 0 0 0 5 5h8a5 5 0 0 0 5-5v-2' />
      <path d='M17.625 3.375a1 1 0 0 1 3 3l-8.263 8.264a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852Z' />
    </svg>
  );
}

function RoundedBookIcon() {
  return (
    <svg
      className='workspace-rounded-nav-svg'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.75'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
      focusable='false'
    >
      <rect x='2.75' y='3.5' width='5.5' height='17' rx='1.55' />
      <rect x='9.25' y='3.5' width='5.5' height='17' rx='1.55' />
      <rect x='16.1' y='3.5' width='5.15' height='17' rx='1.55' transform='rotate(-8 18.675 12)' />
    </svg>
  );
}

/** 工作区主布局，组合侧栏、路由内容和全局认证入口。 */
export function WorkspaceLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(getInitialSidebarState);
  const [authDialogVersion, setAuthDialogVersion] = useState<number | null>(null);
  const user = useAuthStore((state) => state.user);
  const bootstrapStatus = useAuthStore((state) => state.bootstrapStatus);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const requestAuth = () => setAuthDialogVersion(sessionVersion);
  // 弹窗只属于发起打开时的会话版本；登录或跨标签退出后不会意外再次出现。
  const isAuthOpen =
    user === null && authDialogVersion !== null && authDialogVersion === sessionVersion;

  const closeSidebarOnMobile = () => {
    if (window.matchMedia('(max-width: 800px)').matches) {
      setIsSidebarOpen(false);
    }
  };

  return (
    <div className={`workspace-shell ${isSidebarOpen ? 'sidebar-open' : 'sidebar-collapsed'}`}>
      <aside className='workspace-sidebar' aria-label='主导航' aria-hidden={!isSidebarOpen}>
        <header className='sidebar-header'>
          <NavLink
            className='workspace-product-mark'
            to={routePaths.chat}
            aria-label='返回新会话'
            onClick={closeSidebarOnMobile}
          >
            <span className='workspace-product-name'>Tecum</span>
          </NavLink>
          <div className='sidebar-header-actions'>
            <AppTooltip side='bottom' label='隐藏侧边栏'>
              <button
                className='workspace-icon-button sidebar-toggle-button'
                type='button'
                aria-label='隐藏侧边栏'
                onClick={() => setIsSidebarOpen(false)}
              >
                <span className='sidebar-panel-icon' aria-hidden='true' />
              </button>
              </AppTooltip>
          </div>
        </header>

        <div className='sidebar-body'>
          <nav className='sidebar-primary-nav' aria-label='工作区导航'>
            <NavLink
              className={({ isActive }) => `sidebar-link ${isActive ? 'is-active' : ''}`}
              to={routePaths.chat}
              end
              onClick={closeSidebarOnMobile}
            >
              <span className='sidebar-nav-icon' aria-hidden='true'>
                <RoundedComposeIcon />
              </span>
              <span>新会话</span>
            </NavLink>
            <NavLink
              className={({ isActive }) => `sidebar-link ${isActive ? 'is-active' : ''}`}
              to={routePaths.repository}
              onClick={closeSidebarOnMobile}
            >
              <span className='sidebar-nav-icon' aria-hidden='true'>
                <RoundedBookIcon />
              </span>
              <span>知识库</span>
            </NavLink>
            <NavLink
              className={({ isActive }) => `sidebar-link ${isActive ? 'is-active' : ''}`}
              to={routePaths.creation}
              end
              onClick={closeSidebarOnMobile}
            >
              <span className='sidebar-nav-icon' aria-hidden='true'>
                <img src={creationEntryIcon} width={22} height={22} alt='' />
              </span>
              <span>创作</span>
            </NavLink>
          </nav>

          <ChatHistoryList onNavigate={closeSidebarOnMobile} />
        </div>

        <footer className='sidebar-footer'>
          <Glass variant='clear' className='sidebar-account-glass'>
            <AccountControl
              user={user}
              bootstrapStatus={bootstrapStatus}
              onRequestAuth={requestAuth}
              onNavigate={closeSidebarOnMobile}
            />
          </Glass>
        </footer>
      </aside>

      <button
        className='sidebar-backdrop'
        type='button'
        aria-label='关闭侧边栏'
        onClick={() => setIsSidebarOpen(false)}
      />

      <main className='workspace-main'>
        {!isSidebarOpen ? (
          <div className='workspace-quick-actions workspace-quick-actions-floating'>
            <AppTooltip side='bottom' label='显示侧边栏'>
              <button
                className='workspace-icon-button sidebar-toggle-button'
                type='button'
                aria-label='显示侧边栏'
                onClick={() => setIsSidebarOpen(true)}
              >
                <span className='sidebar-panel-icon' aria-hidden='true' />
              </button>
              </AppTooltip>
            <AppTooltip side='bottom' label='新会话'>
              <NavLink className='workspace-icon-button sidebar-toggle-button' to={routePaths.chat}
                aria-label='新会话'>
                <RoundedComposeIcon />
              </NavLink>
              </AppTooltip>
          </div>
        ) : null}
        <Outlet context={requestAuth} />
      </main>

      <AuthDialog open={isAuthOpen} onClose={() => setAuthDialogVersion(null)} />
    </div>
  );
}

type AccountControlProps = {
  /** 当前登录用户；null 表示当前没有可用会话。 */
  user: AuthUser | null;
  /** 控制未登录账户入口显示加载、重试或登录状态。 */
  bootstrapStatus: 'pending' | 'ready' | 'error';
  /** 请求工作区打开登录注册弹窗。 */
  onRequestAuth: () => void;
  onNavigate: () => void;
};

/** 根据认证状态选择未登录入口或已登录账户菜单。 */
function AccountControl({ user, bootstrapStatus, onRequestAuth, onNavigate }: AccountControlProps) {
  const { pathname, search, hash } = useLocation();
  const returnTo = pathname + search + hash;
  if (user !== null) {
    return <AuthenticatedAccountMenu user={user} onNavigate={onNavigate} returnTo={returnTo} />;
  }

  return (
    <>
      <AnonymousAccountControl bootstrapStatus={bootstrapStatus} onRequestAuth={onRequestAuth} />
      {bootstrapStatus !== 'pending' && (
        <AppTooltip label='设置'>
          <NavLink to={routePaths.settingsProfile} state={returnTo} onClick={onNavigate} className='workspace-icon-button sidebar-settings-link' aria-label='设置'>
            <Settings size={18} aria-hidden='true' />
          </NavLink>
        </AppTooltip>
      )}
    </>
  );
}

type AnonymousAccountControlProps = Pick<AccountControlProps, 'bootstrapStatus' | 'onRequestAuth'>;

/** 展示启动恢复、恢复失败和正常未登录三种账户入口。 */
function AnonymousAccountControl({ bootstrapStatus, onRequestAuth }: AnonymousAccountControlProps) {
  if (bootstrapStatus === 'pending') {
    return (
      <div className='account-button workspace-account-profile workspace-account-skeleton' role='status' aria-label='正在加载账户' aria-busy='true'>
        <SkeletonTheme baseColor='var(--skeleton-base)' highlightColor='var(--skeleton-highlight)' duration={1.4}>
          <Skeleton circle width='var(--workspace-avatar-size)' height='var(--workspace-avatar-size)' inline />
          <span className='account-copy' aria-hidden='true'>
            <Skeleton width='54%' height={14} borderRadius={5} inline />
          </span>
        </SkeletonTheme>
      </div>
    );
  }

  if (bootstrapStatus === 'error') {
    return (
      <button
        className='account-button account-retry-button'
        type='button'
        onClick={() => {
          void retryAuthInitialization();
        }}
      >
        <span className='account-avatar' aria-hidden='true'>
          <RefreshCw size={17} />
        </span>
        <span className='account-copy'>
          <strong>认证服务暂不可用</strong>
          <small>点击重新检查登录状态</small>
        </span>
      </button>
    );
  }

  return (
    <button
      className='account-button'
      type='button'
      aria-label='登录或注册'
      onClick={onRequestAuth}
    >
      <span className='account-avatar' aria-hidden='true'>
        <UserRound size={17} />
      </span>
      <span className='account-copy'>
        <strong>登录 / 注册</strong>
        <small>同步你的个人工作区</small>
      </span>
      <ChevronRight size={16} aria-hidden='true' />
    </button>
  );
}

/** 登录后的账户菜单；退出失败时保留本地会话并允许用户重试。 */
function AuthenticatedAccountMenu({ user, onNavigate, returnTo }: { user: AuthUser; onNavigate: () => void; returnTo: string }) {
  const accountButton = useRef<HTMLButtonElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const logoutMutation = useMutation({
    mutationFn: logout,
  });

  const logoutError = getApiError(logoutMutation.error);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button ref={accountButton} className='account-button workspace-account-profile' type='button' aria-label='打开账户菜单'>
          <span className='account-avatar account-avatar-authenticated' aria-hidden='true'>
            {Array.from(user.nickname)[0] ?? <UserRound size={17} />}
          </span>
          <span className='account-copy'>
            <strong>{user.nickname}</strong>
          </span>
          <ChevronRight size={14} aria-hidden='true' />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <AppDropdownMenuContent
          className='account-menu liquid-glass-surface'
          side='top'
          align='start'
          sideOffset={8}
          onCloseAutoFocus={(event) => {
            if (confirmOpen) event.preventDefault();
          }}
        >
          <DropdownMenu.Label className='account-menu-profile'>
            <strong>{user.nickname}</strong>
            <span>{user.phone}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Separator className='account-menu-separator' />
          <DropdownMenu.Item asChild className='account-menu-item'>
            <NavLink to={routePaths.settingsProfile} state={returnTo} onClick={onNavigate}>
              <Settings size={16} aria-hidden='true' />
              <span>设置</span>
            </NavLink>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className='account-menu-item account-menu-logout'
            onSelect={() => {
              logoutMutation.reset();
              setConfirmOpen(true);
            }}
          >
            <LogOut size={16} />
            <span>退出登录</span>
          </DropdownMenu.Item>
        </AppDropdownMenuContent>
      </DropdownMenu.Portal>
      <Dialog.Root
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!logoutMutation.isPending) setConfirmOpen(open);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className='logout-overlay' />
          <Dialog.Content
            className='logout-dialog liquid-glass-surface'
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              accountButton.current?.focus();
            }}
          >
            <span className='logout-icon' aria-hidden='true'><LogOut size={28} /></span>
            <Dialog.Title>确认退出登录？</Dialog.Title>
            <Dialog.Description>退出后将清除本地登录状态，需要重新登录。</Dialog.Description>
            {logoutMutation.isError && (
              <p role='alert'>{logoutError?.message ?? '退出失败，请检查网络后重试'}</p>
            )}
            <div className='logout-actions'>
              <Dialog.Close disabled={logoutMutation.isPending}>取消</Dialog.Close>
              <button
                type='button'
                className='logout-confirm'
                disabled={logoutMutation.isPending}
                onClick={() => logoutMutation.mutate()}
              >
                {logoutMutation.isPending ? '正在退出…' : '退出登录'}
              </button>
            </div>
            <Dialog.Close className='logout-close' aria-label='关闭退出确认' disabled={logoutMutation.isPending}>
              <X size={18} />
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </DropdownMenu.Root>
  );
}
