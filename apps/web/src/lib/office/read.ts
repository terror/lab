import { readExcel } from './excel';
import { readPowerPoint } from './powerpoint';
import { readWord } from './word';

export { UnpackedTooLargeError } from './zip';

export const readers = {
  docx: readWord,
  pptx: readPowerPoint,
  xlsx: readExcel,
};
