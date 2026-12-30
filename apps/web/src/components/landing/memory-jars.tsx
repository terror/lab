import { Button } from '@/components/ui/button';
import { Jar, type JarContents } from '@/components/ui/jar';
import { useState } from 'react';

import { Note } from './shelf';
import { Thing } from './thing';

const memories: { holds: JarContents; label: string; text: string }[] = [
  { holds: 'leaf', label: 'Ana', text: 'Ana doesn’t eat meat' },
  { holds: 'fish', label: 'The cat', text: 'The cat is called Biscuit' },
  { holds: 'bin', label: 'Bins', text: 'Bins go out on Thursday' },
];

export function MemoryJars() {
  const [chosen, setChosen] = useState<JarContents>('leaf');
  const [forgotten, setForgotten] = useState<JarContents[]>([]);

  const gone = forgotten.includes(chosen);

  return (
    <>
      {memories.map(({ holds, label }) => (
        <Thing
          key={holds}
          className='w-20 @xs:w-24'
          label={label}
          onPress={() => setChosen(holds)}
          pressed={holds === chosen}
        >
          <Jar
            empty={forgotten.includes(holds)}
            holds={holds}
            open={holds === chosen}
          />
        </Thing>
      ))}
      <Note>
        <p className='font-medium'>
          {gone
            ? 'Forgotten'
            : memories.find(({ holds }) => holds === chosen)?.text}
        </p>
        <Button
          className='mt-0.5 -ml-2.5 h-11'
          onClick={() =>
            setForgotten(
              gone
                ? forgotten.filter((holds) => holds !== chosen)
                : [...forgotten, chosen]
            )
          }
          variant='quiet'
        >
          {gone ? 'Put it back' : 'Forget'}
        </Button>
      </Note>
    </>
  );
}
