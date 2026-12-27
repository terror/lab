import { useDark } from '@/lib/feel/theme';
import type { CSSProperties } from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster(props: ToasterProps) {
  const dark = useDark();

  return (
    <Sonner
      className='group'
      mobileOffset={{ bottom: 'max(1rem, env(safe-area-inset-bottom))' }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-border': 'var(--border)',
          '--normal-text': 'var(--popover-foreground)',
          pointerEvents: 'auto',
        } as CSSProperties
      }
      theme={dark ? 'dark' : 'light'}
      {...props}
    />
  );
}

export { Toaster };
