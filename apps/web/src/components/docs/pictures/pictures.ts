import type { ComponentType } from 'react';

import { MessagePicture } from './message';
import { ReachPicture } from './reach';
import { RoomPicture } from './room';
import { TimesPicture } from './times';

export const pictures: Record<string, ComponentType<{ source: string }>> = {
  message: MessagePicture,
  reach: ReachPicture,
  room: RoomPicture,
  times: TimesPicture,
};
