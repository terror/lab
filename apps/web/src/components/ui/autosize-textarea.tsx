import {
  type ComponentProps,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import TextareaAutosize from 'react-textarea-autosize';

export function AutosizeTextarea({
  ref,
  ...props
}: ComponentProps<typeof TextareaAutosize>) {
  const box = useRef<HTMLTextAreaElement>(null);

  const [, setWidth] = useState<number>();

  useImperativeHandle<HTMLTextAreaElement | null, HTMLTextAreaElement | null>(
    ref,
    () => box.current,
    []
  );

  useLayoutEffect(() => {
    const element = box.current;

    if (!element) {
      return undefined;
    }

    const observer = new ResizeObserver(() =>
      flushSync(() => setWidth(element.offsetWidth))
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return <TextareaAutosize {...props} ref={box} />;
}
