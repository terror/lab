import * as React from 'react';

function Listbox(props: React.ComponentProps<'div'>) {
  return <div data-slot='listbox' role='listbox' {...props} />;
}

function ListboxOption({
  selected,
  ...props
}: React.ComponentProps<'button'> & { selected: boolean }) {
  return (
    <button
      aria-selected={selected}
      data-slot='listbox-option'
      role='option'
      tabIndex={-1}
      type='button'
      {...props}
    />
  );
}

export { Listbox, ListboxOption };
