import dark from './shots/workspace-dark.avif';
import light from './shots/workspace-light.avif';
import phoneDark from './shots/workspace-phone-dark.avif';
import phoneLight from './shots/workspace-phone-light.avif';

const shots = [
  { className: 'dark:hidden', phone: phoneLight, wide: light },
  { className: 'hidden dark:block', phone: phoneDark, wide: dark },
];

export function WorkspaceShot() {
  return shots.map(({ className, phone, wide }) => (
    <picture key={wide} className={className}>
      <source
        height={1440}
        media='(max-width: 767px)'
        srcSet={phone}
        width={1120}
      />
      <img
        alt='Lab with a chat about home energy. Three subagents are done, a plan is nearly finished, a weekly report waits for approval, and a live dashboard shows what used the most.'
        className='h-auto w-full rounded-card'
        decoding='async'
        height={2224}
        loading='lazy'
        src={wide}
        width={3040}
      />
    </picture>
  ));
}
