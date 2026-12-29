type Loading<T> = Promise<T> & { status?: 'fulfilled'; value?: T };

export function loadOnce<T>(load: () => Promise<T>) {
  let loading: Loading<T> | undefined;

  return (): Promise<T> => {
    if (loading) {
      return loading;
    }

    const started: Loading<T> = load().then(
      (value) => {
        started.status = 'fulfilled';
        started.value = value;

        return value;
      },
      (error: unknown) => {
        loading = undefined;

        throw error;
      }
    );

    loading = started;

    return started;
  };
}
