import type { Metadata } from "next";

/** Page metadata whose social preview repeats the title and, by default, the description. */
export const pageMetadata = (
  title: string,
  description: string,
  ogDescription = description,
): Metadata => ({
  title,
  description,
  openGraph: { title, description: ogDescription },
});
