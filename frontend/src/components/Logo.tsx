/** The logo of kingabinti.com. `compact`: the name disappears where there is no room beside it. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`flex items-center gap-x-2 font-display text-[1.4rem] leading-[2.375rem] font-extrabold whitespace-nowrap ${
        // What does not fit wraps to a second line, which is cut off. The padding is for the shadow.
        compact
          ? "-mx-2 -mb-3 h-[3.125rem] flex-wrap content-start gap-y-4 overflow-hidden px-2"
          : ""
      }`}
    >
      <span
        aria-hidden
        className="grid h-[2.375rem] w-[2.375rem] shrink-0 place-items-center rounded-[11px] bg-linear-135 from-primary-bright to-primary text-white shadow-[0_6px_14px_-4px_rgb(22_163_74/55%)]"
      >
        <svg viewBox="0 0 16 16" className="h-[1.1rem] w-[1.1rem] fill-current">
          <path d="M8 1.314C12.438-3.248 23.534 4.735 8 15-7.534 4.736 3.562-3.248 8 1.314" />
        </svg>
      </span>
      <span className="flex gap-2">
        Kinga <span className="text-primary-bright">Binti</span>
      </span>
    </span>
  );
}
