import { FileDrop } from '@/components/shared/file-drop';
import { receivePanelFiles } from '@/lib/extension/panel-files';
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
} from 'react';

type Receive = (files: File[], source?: string) => void;

const SetReceive = createContext<
  Dispatch<SetStateAction<Receive | undefined>> | undefined
>(undefined);

export function useDroppedFiles(onFiles: Receive) {
  const setReceive = useContext(SetReceive);

  const receive = useEffectEvent(onFiles);

  useEffect(() => {
    if (!setReceive) {
      return undefined;
    }

    setReceive(() => (files: File[]) => receive(files));

    return () => setReceive(undefined);
  }, [setReceive]);

  useEffect(
    () => receivePanelFiles(({ files, source }) => receive(files, source)),
    []
  );
}

export function ComposerDrop({ children }: { children: ReactNode }) {
  const [receive, setReceive] = useState<Receive>();

  return (
    <SetReceive value={setReceive}>
      <FileDrop label='Drop to add to your message' onFiles={receive}>
        {children}
      </FileDrop>
    </SetReceive>
  );
}
