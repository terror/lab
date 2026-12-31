import { client } from './client';

const route = client.conversations[':id'].artifacts[':artifactId'];

export function artifactApi(conversationId: number, artifactId: string) {
  return { param: { artifactId, id: String(conversationId) }, route };
}
