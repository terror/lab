import { focusNewChat } from '@/lib/data/capabilities';
import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

export function useNewChat() {
  const navigate = useNavigate();

  return useCallback(() => {
    focusNewChat();
    void navigate({ to: '/' });
  }, [navigate]);
}
