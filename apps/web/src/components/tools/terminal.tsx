export function Terminal({
  command,
  output,
}: {
  command: string;
  output: string;
}) {
  return (
    <pre className='max-h-80 overflow-auto rounded-card bg-foreground/4 px-3.5 py-3 font-mono text-xs/relaxed whitespace-pre-wrap text-foreground/80'>
      <span className='text-muted-foreground'>$ </span>
      {command}
      {output && `\n${output.trimEnd()}`}
    </pre>
  );
}
