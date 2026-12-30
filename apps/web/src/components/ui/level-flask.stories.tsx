import preview from '../../../.storybook/preview';
import { LevelFlask } from './level-flask';

const meta = preview.meta({
  component: LevelFlask,
  title: 'Components/Level flask',
});

export const Levels = meta.story({
  args: { level: 1 },
  render: () => (
    <div className='flex gap-3'>
      {[0, 0.1, 0.5, 1].map((level) => (
        <LevelFlask key={level} level={level} />
      ))}
    </div>
  ),
});
