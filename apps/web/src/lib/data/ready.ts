const READY_WAIT_MS = 300;

export async function readySoon(
  work: Promise<unknown>[],
  wait = READY_WAIT_MS
) {
  await Promise.race([
    Promise.allSettled(work),
    new Promise((resolve) => setTimeout(resolve, wait)),
  ]);
}
