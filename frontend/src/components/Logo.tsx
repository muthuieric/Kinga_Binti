import { Heart } from "lucide-react";

/** The mark and the name. `compact` leaves only the mark on small screens. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 font-display text-xl font-extrabold whitespace-nowrap">
      <span
        aria-hidden
        className="gradient-brand grid h-10 w-10 shrink-0 place-items-center rounded-lg shadow-button"
      >
        <Heart className="h-5 w-5 fill-current" />
      </span>
      <span className={compact ? "hidden sm:block" : ""}>
        Kinga <span className="text-primary-bright">Binti</span>
      </span>
    </span>
  );
}
