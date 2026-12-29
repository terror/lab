import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { usePersistentState } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId } from 'react';
import { z } from 'zod';

const collapsedSchema = z.boolean();

export function HeaderButton({
  className,
  label,
  ...props
}: ComponentProps<'button'> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          aria-label={label}
          className={cn(
            'hit-area relative flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground pointer-coarse:size-9',
            className
          )}
          type='button'
          {...props}
        />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function SidebarSection({
  actions,
  children,
  collapsible = true,
  header = true,
  label,
  storageKey,
  subject,
  title,
}: {
  actions?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  header?: boolean;
  label: string;
  storageKey: string;
  subject: string;
  title: string;
}) {
  const list = useId();

  const [collapsed, setCollapsed] = usePersistentState(
    storageKey,
    collapsedSchema,
    false
  );

  return (
    <div className='flex flex-col gap-1'>
      {header && (
        <div className='sticky top-0 z-10 flex items-center gap-1 bg-sidebar px-2 pointer-coarse:gap-0 pointer-coarse:pr-0'>
          <h2 className='text-xs font-medium text-muted-foreground'>{title}</h2>
          {collapsible && (
            <HeaderButton
              aria-controls={list}
              aria-expanded={!collapsed}
              label={collapsed ? `Show ${subject}` : `Hide ${subject}`}
              onClick={() => setCollapsed(!collapsed)}
            >
              <ChevronDown
                aria-hidden='true'
                className={cn(
                  'size-3.5 transition-transform',
                  collapsed && '-rotate-90'
                )}
              />
            </HeaderButton>
          )}
          {actions}
        </div>
      )}
      <nav aria-label={label} hidden={collapsible && collapsed} id={list}>
        {children}
      </nav>
    </div>
  );
}
