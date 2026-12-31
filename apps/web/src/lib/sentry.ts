import * as Sentry from '@sentry/react';

export const sentryOptions = {
  dataCollection: { httpBodies: [], urlQueryParams: false, userInfo: false },
  integrations: (integrations) => [
    ...integrations.filter(({ name }) => name !== 'Console'),
    Sentry.breadcrumbsIntegration({ dom: false }),
  ],
} satisfies Sentry.BrowserOptions;

export function initSentry() {
  const dsn = document.querySelector<HTMLMetaElement>('meta[name=sentry-dsn]');

  if (dsn) {
    Sentry.init({ ...sentryOptions, dsn: dsn.content });
  }
}

export const reportReactError = Sentry.reactErrorHandler();
