export const routePaths = {
  root: '/',
  chat: '/chat',
  settings: '/settings',
  settingsProfile: '/settings/profile',
  settingsAppearance: '/settings/appearance',
  repository: '/repository',
  creation: '/creation',
  creationDetail: '/creation/:threadId',
  chatDetail: '/chat/:threadId',
} as const;

export function createChatDetailPath(threadId: string) {
  return `${routePaths.chat}/${encodeURIComponent(threadId)}`;
}

export function createCreationDetailPath(threadId: string) {
  return `${routePaths.creation}/${encodeURIComponent(threadId)}`;
}
