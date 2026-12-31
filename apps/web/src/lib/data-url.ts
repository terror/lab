export function readDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener('load', () =>
      resolve(typeof reader.result === 'string' ? reader.result : '')
    );

    reader.addEventListener('error', () =>
      reject(reader.error ?? new Error('Could not read the file'))
    );

    reader.readAsDataURL(blob);
  });
}
