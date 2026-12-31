import { createBrowserRouter, Navigate } from 'react-router-dom';

import { WorkspaceLayout } from '@/app/layouts/WorkspaceLayout/WorkspaceLayout';
import { routePaths } from '@/app/routePaths';
import { Chat } from '@/pages/Chat/Chat';
import { ChatDetail } from '@/pages/ChatDetail/ChatDetail';
import { Creation } from '@/pages/Creation/Creation';
import { CreationDetail } from '@/pages/CreationDetail/CreationDetail';
import { NotFound } from '@/pages/NotFound/NotFound';
import { Repository } from '@/pages/Repository/Repository';
import { Appearance } from '@/pages/Settings/Appearance/Appearance';
import { Profile } from '@/pages/Settings/Profile/Profile';
import { Settings } from '@/pages/Settings/Settings';

export const router = createBrowserRouter([
  {
    path: routePaths.root,
    element: <Navigate to={routePaths.chat} replace />,
  },
  {
    path: routePaths.settings,
    element: <Settings />,
    children: [
      { index: true, element: <Navigate to={routePaths.settingsProfile} replace /> },
      { path: routePaths.settingsProfile, element: <Profile /> },
      { path: routePaths.settingsAppearance, element: <Appearance /> },
    ],
    errorElement: <NotFound />,
  },
  {
    element: <WorkspaceLayout />,
    errorElement: <NotFound />,
    children: [
      {
        path: routePaths.chat,
        element: <Chat />,
      },
      {
        path: routePaths.chatDetail,
        element: <ChatDetail />,
      },
      {
        path: routePaths.repository,
        element: <Repository />,
      },
      {
        path: routePaths.creation,
        element: <Creation />,
      },
      {
        path: routePaths.creationDetail,
        element: <CreationDetail />,
      },
    ],
  },
  {
    path: '*',
    element: <NotFound />,
  },
]);
