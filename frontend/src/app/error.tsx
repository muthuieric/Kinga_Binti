"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="card-soft mx-auto my-16 max-w-md p-8 text-center">
      <h1 className="text-2xl">This page didn't load</h1>
      <p className="mt-2 text-muted-foreground">
        Something went wrong. You can try again or go back home.
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <button
          onClick={reset}
          className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground"
        >
          Try again
        </button>
        <Link href="/" className="rounded-full border px-5 py-2 text-sm">
          Go home
        </Link>
      </div>
    </div>
  );
}
