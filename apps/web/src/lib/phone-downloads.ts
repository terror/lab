import { notifyError } from './feel/notify';

function canceled(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

function fileName(name: string, type: string) {
  const [kind, extension] = type.split('/');

  return kind === 'image' && !name.includes('.')
    ? `${name}.${extension}`
    : name;
}

async function share({ download, href }: HTMLAnchorElement) {
  const response = await fetch(href);

  if (!response.ok) {
    throw new Error(`Download failed with ${response.status}`);
  }

  const blob = await response.blob();

  await navigator.share({
    files: [new File([blob], fileName(download, blob.type), blob)],
  });
}

function open(event: MouseEvent) {
  const link =
    event.target instanceof Element &&
    event.target.closest<HTMLAnchorElement>('a[download]');

  if (!link) {
    return;
  }

  event.preventDefault();

  share(link).catch((error: unknown) => {
    if (!canceled(error)) {
      notifyError(`Couldn’t download ${link.download}. Try again.`);
    }
  });
}

export function installPhoneDownloads() {
  document.addEventListener('click', open);

  return () => document.removeEventListener('click', open);
}
