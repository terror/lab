const day = {
  blue: '#4d9abf',
  coral: '#f09082',
  deepBlue: '#34789c',
  deepCoral: '#d0705f',
  deepYellow: '#cf9836',
  earth: '#e9e2d8',
  edge: '#c3d1e3',
  floor: '#c3cad6',
  glass: '#e4f1f7',
  lit: '#fdf0cf',
  mist: '#d8dde6',
  outline: '#4a566b',
  pebble: '#d6ccbe',
  room: '#f4f5f7',
  screen: '#ffffff',
  silver: '#bcc4d1',
  snow: '#e9eef6',
  steel: '#99a4b5',
  wall: '#8f9bae',
  white: '#ffffff',
  yellow: '#f1be58',
};

export type Ink = typeof day;

const night: Ink = {
  blue: '#4d9abf',
  coral: '#f09082',
  deepBlue: '#34789c',
  deepCoral: '#c46a5b',
  deepYellow: '#c8922f',
  earth: '#1f1c19',
  edge: '#4a586e',
  floor: '#343f52',
  glass: '#15252f',
  lit: '#372f1d',
  mist: '#2f3949',
  outline: '#8593ab',
  pebble: '#332e29',
  room: '#151a23',
  screen: '#0b0f16',
  silver: '#485469',
  snow: '#1e2632',
  steel: '#5f6d84',
  wall: '#56637a',
  white: '#e8edf4',
  yellow: '#f1be58',
};

export function inkFor(dark: boolean) {
  return dark ? night : day;
}
