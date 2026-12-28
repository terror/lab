export function focusAtEnd(element: HTMLTextAreaElement | null) {
  element?.focus();
  element?.setSelectionRange(element.value.length, element.value.length);
}

export function focusOnMount(element: HTMLElement | null) {
  element?.focus();
}
