import type { ComponentType } from 'react';

import { BackupPicture } from './backup';
import { CasesPicture } from './cases';
import { ComposerPicture } from './composer';
import { DoorsPicture } from './doors';
import { FolderPicture } from './folder';
import { MessagePicture } from './message';
import { PanelPicture } from './panel';
import { ReachPicture } from './reach';
import { RoomPicture } from './room';
import { SearchesPicture } from './searches';
import { SetupPicture } from './setup-picture';
import { ShelfPicture } from './shelf';
import { AppsStrip, PeopleStrip, SchedulesStrip } from './strip';
import { TimesPicture } from './times';
import { VoicePicture } from './voice';

export const pictures: Record<string, ComponentType<{ source: string }>> = {
  backup: BackupPicture,
  cases: CasesPicture,
  composer: ComposerPicture,
  doors: DoorsPicture,
  folder: FolderPicture,
  message: MessagePicture,
  panel: PanelPicture,
  reach: ReachPicture,
  room: RoomPicture,
  searches: SearchesPicture,
  setup: SetupPicture,
  shelf: ShelfPicture,
  'strip apps': AppsStrip,
  'strip people': PeopleStrip,
  'strip schedules': SchedulesStrip,
  times: TimesPicture,
  voice: VoicePicture,
};
