export type Item = 'chores' | 'comet' | 'dinner' | 'sofa';

export const items: {
  done: string;
  label: string;
  name: Item;
  working: string;
}[] = [
  {
    done: 'An app you can tick',
    label: '“Make a chore chart”',
    name: 'chores',
    working: 'Building an app',
  },
  {
    done: 'An app that measures',
    label: '“Will the sofa fit?”',
    name: 'sofa',
    working: 'Building an app',
  },
  {
    done: 'A scheduled task',
    label: '“Dinner ideas at 5 PM”',
    name: 'dinner',
    working: 'Setting a scheduled task',
  },
  {
    done: 'An image, press for another',
    label: '“Draw me a comet”',
    name: 'comet',
    working: 'Making an image',
  },
];
