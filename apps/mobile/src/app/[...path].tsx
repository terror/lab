import { WebPage } from '@/components/web-page';
import { useLocalSearchParams } from 'expo-router';

export default function Page() {
  const { path, ...search } = useLocalSearchParams<
    { path: string[] } & Record<string, string>
  >();

  const query = new URLSearchParams(search).toString();

  return <WebPage path={`/${path.join('/')}${query && `?${query}`}`} />;
}
