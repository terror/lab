const KEY = 'lab-first-request';

export function readFirstRequest() {
  try {
    return window.sessionStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function keepFirstRequest(text: string) {
  try {
    if (text) {
      window.sessionStorage.setItem(KEY, text);
    } else {
      window.sessionStorage.removeItem(KEY);
    }
  } catch {
    return;
  }
}

export function takeFirstRequest() {
  const text = readFirstRequest();

  keepFirstRequest('');

  return text.trim();
}
