export const homeSizes = {
  small: { height: 232, width: 232 },
  medium: { height: 360, width: 360 },
  wide: { height: 360, width: 736 },
  tall: { height: 736, width: 360 },
  large: { height: 736, width: 736 },
};

export type HomeSize = keyof typeof homeSizes;

export const homeSizeNames = Object.keys(homeSizes) as HomeSize[];

export const PHONE_WIDTH = 360;

export const SMALL_WIDTH = 300;
