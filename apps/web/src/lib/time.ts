const DAY = 86_400_000;

const month = new Intl.DateTimeFormat('en-US', { month: 'long' });

const monthYear = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
});

export function period(value: string, now: Date) {
  const date = new Date(value);

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const days = Math.ceil((today.getTime() - date.getTime()) / DAY);

  if (days <= 0) {
    return 'Today';
  }

  if (days === 1) {
    return 'Yesterday';
  }

  if (days <= 7) {
    return 'Previous 7 days';
  }

  if (days <= 30) {
    return 'Previous 30 days';
  }

  return date.getFullYear() === now.getFullYear()
    ? month.format(date)
    : monthYear.format(date);
}

export function duration(milliseconds: number) {
  const seconds = Math.max(1, Math.round(milliseconds / 1_000));

  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.floor(seconds / 60);

  if (minutes < 60) {
    return `${minutes}m ${seconds % 60}s`;
  }

  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
