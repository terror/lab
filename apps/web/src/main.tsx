import { sendCommand } from '@/lib/commands';
import { queryClient } from '@/lib/data/query-client';
import { installDesktopDownloads } from '@/lib/desktop/downloads';
import { installDesktopNotifications } from '@/lib/desktop/notifications';
import { spring } from '@/lib/feel/motion';
import { inHomeScreenApp } from '@/lib/home-screen';
import { host } from '@/lib/host';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';

import './index.css';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { AppUpdates } from './components/shell/app-updates';
import { Toaster } from './components/ui/sonner';
import { TooltipProvider } from './components/ui/tooltip';
import { refreshSession, watchSession } from './lib/data/auth';
import { watchKeyboard } from './lib/keyboard';
import { watchModality } from './lib/modality';
import { installPhoneDownloads } from './lib/phone-downloads';
import { initSentry, reportReactError } from './lib/sentry';
import { installServiceWorker } from './lib/service-worker';
import { router } from './router';

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element not found');
}

function openChat(id: number) {
  void router.navigate({ params: { id }, to: '/c/$id' });
}

initSentry();

watchKeyboard();

watchModality();

watchSession();

installDesktopDownloads();

host.on('menu.picked', sendCommand);

if (host.can('notifications.show')) {
  void installDesktopNotifications(openChat);
}

if (inHomeScreenApp()) {
  installPhoneDownloads();
}

void installServiceWorker(openChat, () => {
  refreshSession();

  void queryClient.invalidateQueries();
});

createRoot(root, {
  onCaughtError: reportReactError,
  onRecoverableError: reportReactError,
  onUncaughtError: reportReactError,
}).render(
  <StrictMode>
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion='user' transition={spring.glide}>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <RouterProvider router={router} />
            <Toaster position='top-right' />
            {host.can('update.check') &&
              window.location.pathname !== '/ask' && <AppUpdates />}
          </TooltipProvider>
        </QueryClientProvider>
      </MotionConfig>
    </LazyMotion>
  </StrictMode>
);
