export function fail(error: Error): never {
  console.error(error.message);

  process.exit(1);
}
