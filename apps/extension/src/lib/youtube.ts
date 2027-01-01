export function isVideo(source: string) {
  const { hostname, pathname } = new URL(source);

  return (
    /(^|\.)youtube\.com$/.test(hostname) &&
    /^\/(watch$|shorts\/)/.test(pathname)
  );
}

export async function readTranscript() {
  const LINES =
    'transcript-segment-view-model, ytd-transcript-segment-renderer';

  const shown = () =>
    Array.from(
      document.querySelectorAll(
        'ytd-engagement-panel-section-list-renderer[visibility$="EXPANDED"]'
      )
    ).find((panel) => panel.querySelector(LINES));

  const wasOpen = shown() !== undefined;

  if (!wasOpen) {
    const button = document.querySelector<HTMLElement>(
      'ytd-video-description-transcript-section-renderer button'
    );

    if (!button) {
      return '';
    }

    button.click();

    for (let waited = 0; waited < 5000 && !shown(); waited += 100) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  const panel = shown();

  const parts = Array.from(panel?.querySelectorAll(`h3, ${LINES}`) ?? []);

  const text = parts
    .map((part) => {
      if (part.matches('h3')) {
        return `\n### ${part.textContent.trim()}\n`;
      }

      const [time, words] = [
        '[class*="imestamp"]',
        '[role="text"], .segment-text',
      ].map((name) => part.querySelector(name)?.textContent.trim() ?? '');

      return `${time} ${words}`;
    })
    .join('\n')
    .trim();

  if (!wasOpen) {
    panel?.querySelector<HTMLElement>('#visibility-button button')?.click();
  }

  return text;
}
