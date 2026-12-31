declare global {
  interface Navigator {
    standalone?: boolean;
  }
}

export function inHomeScreenApp() {
  return navigator.standalone === true && navigator.maxTouchPoints > 0;
}
