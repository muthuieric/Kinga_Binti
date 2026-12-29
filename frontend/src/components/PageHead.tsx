import { Eyebrow } from "./Eyebrow";

interface PageHeadProps {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  desc?: React.ReactNode;
  right?: React.ReactNode;
}

export function PageHead({ eyebrow, title, desc, right }: PageHeadProps) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="max-w-2xl">
        {eyebrow && (
          <div className="mb-3">
            <Eyebrow>{eyebrow}</Eyebrow>
          </div>
        )}
        <h1 className="type-page">{title}</h1>
        {desc && <p className="mt-3 text-muted-foreground">{desc}</p>}
      </div>
      {right}
    </div>
  );
}
