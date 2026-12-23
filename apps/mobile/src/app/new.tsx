import { WebPage } from '@/components/web-page';
import { useLocalSearchParams } from 'expo-router';

export default function NewChat() {
  const { shared, ...search } = useLocalSearchParams<Record<string, string>>();

  const query = new URLSearchParams(search).toString();

  return (
    <WebPage
      key={shared}
      path={`/${query && `?${query}`}`}
      shared={shared !== undefined}
    />
  );
}
