import type { LucideIcon } from "lucide-react";

const TONE = {
  brand: "gradient-brand shadow-button",
  accent: "bg-accent text-accent-foreground",
  soft: "bg-primary-soft text-primary",
  /** On the dark footer. */
  dark: "bg-primary-bright/15 text-primary-bright",
};
const SIZE = {
  sm: "h-10 w-10 rounded-lg [&>svg]:h-5 [&>svg]:w-5",
  lg: "h-14 w-14 rounded-2xl [&>svg]:h-6 [&>svg]:w-6",
};

/** An icon on a coloured square. It only repeats what the text beside it says. */
export function IconTile({
  icon: Icon,
  tone = "soft",
  size = "sm",
}: {
  icon: LucideIcon;
  tone?: keyof typeof TONE;
  size?: keyof typeof SIZE;
}) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center ${TONE[tone]} ${SIZE[size]}`}>
      <Icon />
    </span>
  );
}
