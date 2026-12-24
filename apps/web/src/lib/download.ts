const DOWNLOAD_MS = 60_000;

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');

  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_MS);
}
