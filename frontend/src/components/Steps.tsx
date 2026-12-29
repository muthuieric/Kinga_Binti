import { T, type Key } from "@/lib/i18n";

/** Numbered steps: in a row joined by a dashed line, below each other on small screens. */
export function Steps({ steps }: { steps: { title: Key; text?: Key }[] }) {
  return (
    <ol className="grid gap-6 lg:auto-cols-fr lg:grid-flow-col">
      {steps.map(({ title, text }, i) => (
        <li
          key={title}
          className="relative flex gap-4 before:absolute before:top-7 before:right-1/2 before:hidden before:w-full before:border-t-2 before:border-dashed before:border-muted-foreground/40 first:before:hidden lg:block lg:text-center lg:before:block lg:first:before:hidden"
        >
          <span
            aria-hidden
            className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-primary-soft bg-card font-display text-xl font-extrabold text-primary shadow-soft outline-1 outline-offset-4 outline-primary-bright/35 outline-dashed lg:mx-auto lg:mb-5"
          >
            {i + 1}
          </span>
          <div className={text ? "" : "self-center"}>
            <h3 className="type-card">
              <T k={title} />
            </h3>
            {text && (
              <p className="mt-2 text-muted-foreground">
                <T k={text} />
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
