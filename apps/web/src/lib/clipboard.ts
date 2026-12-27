export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    throw new Error('Couldn’t copy that. Try again.', { cause: error });
  }
}
