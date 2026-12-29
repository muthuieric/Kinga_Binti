"use client";

import { useT } from "@/lib/i18n";

/** The word in capitals, NO in every language, is underlined by hand. */
export function HomeTitle() {
  const parts = useT()
    .t("homeTitle")
    .split(/(\p{Lu}{2,})/u);
  return (
    <h1 className="mt-5 text-4xl leading-[1.1] font-extrabold sm:text-5xl xl:text-[3.7rem]">
      {parts.map((part, i) =>
        i % 2 ? (
          <span key={i} className="relative inline-block text-primary">
            {part}
            <svg
              aria-hidden
              viewBox="0 0 200 14"
              preserveAspectRatio="none"
              className="absolute -bottom-1.5 left-0 h-3.5 w-full fill-none stroke-accent stroke-[5]"
            >
              <path d="M2 10Q50 2 100 8T198 6" strokeLinecap="round" />
            </svg>
          </span>
        ) : (
          part
        ),
      )}
    </h1>
  );
}
