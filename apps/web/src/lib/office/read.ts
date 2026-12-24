import { readExcel } from './excel';
import { readWord } from './word';

export { UnpackedTooLargeError } from './zip';

export const readers = { docx: readWord, xlsx: readExcel };
