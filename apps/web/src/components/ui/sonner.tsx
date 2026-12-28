import { useDark } from '@/lib/feel/theme';
import type { CSSProperties } from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster(props: ToasterProps) {
  const dark = useDark();

  return (
    <Sonner
      className='group'
      closeButton
      mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 3.75rem)' }}
      offset={{ top: '3.5rem' }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-border': 'var(--border)',
          '--normal-text': 'var(--popover-foreground)',
          pointerEvents: 'auto',
        } as CSSProperties
      }
      theme={dark ? 'dark' : 'light'}
      toastOptions={{ closeButtonAriaLabel: 'Dismiss' }}
      {...props}
    />
  );
}

export { Toaster };
