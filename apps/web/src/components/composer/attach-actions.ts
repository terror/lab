import { useStarters } from '@/lib/data/capabilities';
import { skillsQueryOptions } from '@/lib/data/skills';
import { useQuery } from '@tanstack/react-query';
import {
  AtSign,
  LibraryBig,
  type LucideIcon,
  SendHorizontal,
  Slash,
} from 'lucide-react';

export type AttachAction = {
  disabled?: boolean;
  icon: LucideIcon;
  label: string;
  run: () => void;
  shortcut?: string;
  when: 'closed' | 'now';
};

type AttachGroup = {
  actions: AttachAction[];
  id: 'add' | 'background' | 'starters';
  label?: string;
};

export type AttachOptions = {
  background?: { disabled: boolean; run: () => void };
  blank: boolean;
  full: boolean;
  onLibrary: () => void;
  onMention: () => void;
  onSlash?: () => void;
  onStarter?: (prompt: string) => void;
};

export function useAttachActions({
  background,
  blank,
  full,
  onLibrary,
  onMention,
  onSlash,
  onStarter,
}: AttachOptions) {
  const { data } = useQuery({
    ...skillsQueryOptions,
    enabled: onSlash !== undefined && !blank,
  });

  const starters = useStarters(onStarter !== undefined);

  const slashable = blank || (data !== undefined && data.skills.length > 0);

  const groups: AttachGroup[] = [
    {
      actions: [
        {
          disabled: full,
          icon: LibraryBig,
          label: 'Add from library',
          run: onLibrary,
          when: 'now',
        },
        {
          icon: AtSign,
          label: 'Point at something',
          run: onMention,
          shortcut: '@',
          when: 'closed',
        },
        ...(onSlash && slashable
          ? [
              {
                icon: Slash,
                label: 'Use a skill or action',
                run: onSlash,
                shortcut: '/',
                when: 'closed',
              } as const,
            ]
          : []),
      ],
      id: 'add',
    },
    {
      actions: starters.map(({ icon, label, prompt }) => ({
        icon,
        label,
        run: () => onStarter?.(prompt),
        when: 'closed',
      })),
      id: 'starters',
      label: 'Try',
    },
    {
      actions:
        background && !onStarter
          ? [
              {
                ...background,
                icon: SendHorizontal,
                label: 'Start in background',
                shortcut: '⌥↵',
                when: 'now',
              },
            ]
          : [],
      id: 'background',
    },
  ];

  return groups.filter(({ actions }) => actions.length > 0);
}
