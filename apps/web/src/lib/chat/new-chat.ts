import { focusNewChat } from '@/lib/data/capabilities';
import { useCurrentPath } from '@/lib/location';
import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

export function useNewChat() {
  const navigate = useNavigate();

  return useCallback(() => {
    focusNewChat();
    void navigate({ to: '/' });
  }, [navigate]);
}

export function useRefocusNewChat() {
  const currentPath = useCurrentPath();

  return () => {
    if (currentPath() === '/') {
      focusNewChat();
    }
  };
}
