interface PageHeadProps {
  eyebrow: React.ReactNode;
  title: React.ReactNode;
  desc?: React.ReactNode;
  right?: React.ReactNode;
  /** 2 for a part of a page. */
  level?: 1 | 2;
}

export function PageHead({ eyebrow, title, desc, right, level = 1 }: PageHeadProps) {
  const Heading = `h${level}` as const;
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
        <Heading className={level === 1 ? "mt-1 text-3xl sm:text-4xl" : "mt-1 text-2xl"}>
          {title}
        </Heading>
        {desc && <p className="mt-2 max-w-2xl text-muted-foreground">{desc}</p>}
      </div>
      {right}
    </div>
  );
}
