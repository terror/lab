function DayCard({ day }: { day: string }) {
  return (
    <span
      className='flex size-full flex-col overflow-hidden rounded-menu border bg-card text-foreground'
      data-slot='day-card'
    >
      <span className='h-6.5 shrink-0 bg-spark-coral' />
      <span
        aria-live='polite'
        className='flex flex-1 items-center justify-center text-3xl font-semibold tracking-tight'
      >
        {day}
      </span>
    </span>
  );
}

export { DayCard };
