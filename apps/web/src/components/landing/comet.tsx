import { Button } from '@/components/ui/button';
import { CometPrint } from '@/components/ui/comet-print';
import { useState } from 'react';

export function Comet() {
  const [version, setVersion] = useState(0);

  return (
    <Button
      aria-label='A comet over a house. Show another version'
      className='h-auto w-full max-w-80 overflow-hidden rounded-card p-0'
      onClick={() => setVersion(version + 1)}
      variant='link'
    >
      <CometPrint version={version} />
    </Button>
  );
}
