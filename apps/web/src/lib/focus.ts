export function focusAtEnd(element: HTMLTextAreaElement | null) {
  element?.focus();
  element?.setSelectionRange(element.value.length, element.value.length);
}

export function focusBlank(element: HTMLTextAreaElement | null) {
  const text = element?.value ?? '';
  const at = text.indexOf('…');
  const [start, end] = at === -1 ? [text.length, text.length] : [at, at + 1];

  element?.focus();
  element?.setSelectionRange(start, end);
}

export function focusOnMount(element: HTMLElement | null) {
  element?.focus();
}
