import type { ComponentType } from 'react';

import { MessagePicture } from './message';
import { ReachPicture } from './reach';
import { RoomPicture } from './room';
import { SetupPicture } from './setup-picture';
import { TimesPicture } from './times';

export const pictures: Record<string, ComponentType<{ source: string }>> = {
  message: MessagePicture,
  reach: ReachPicture,
  room: RoomPicture,
  setup: SetupPicture,
  times: TimesPicture,
};
