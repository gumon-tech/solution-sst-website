"use client";

import { ErrorFallback } from "@/components/ErrorFallback";

/** A page failed; the header, footer and booking bar stay. */
export default function PageError({ error }: { error: Error }) {
  return <ErrorFallback error={error} />;
}
