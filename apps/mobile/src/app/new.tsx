import { WebPage } from '@/components/web-page';
import { useLocalSearchParams } from 'expo-router';

export default function NewChat() {
  const search = useLocalSearchParams<Record<string, string>>();

  const query = new URLSearchParams(search).toString();

  return <WebPage path={`/${query && `?${query}`}`} />;
}
