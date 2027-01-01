import type { ComponentType } from 'react';

import { CasesPicture } from './cases';
import { ComposerPicture } from './composer';
import { DoorsPicture } from './doors';
import { FolderPicture } from './folder';
import { MessagePicture } from './message';
import { PanelPicture } from './panel';
import { ReachPicture } from './reach';
import { RoomPicture } from './room';
import { SetupPicture } from './setup-picture';
import { ShelfPicture } from './shelf';
import { AppsStrip, SchedulesStrip } from './strip';
import { TimesPicture } from './times';

export const pictures: Record<string, ComponentType<{ source: string }>> = {
  cases: CasesPicture,
  composer: ComposerPicture,
  doors: DoorsPicture,
  folder: FolderPicture,
  message: MessagePicture,
  panel: PanelPicture,
  reach: ReachPicture,
  room: RoomPicture,
  setup: SetupPicture,
  shelf: ShelfPicture,
  'strip apps': AppsStrip,
  'strip schedules': SchedulesStrip,
  times: TimesPicture,
};
