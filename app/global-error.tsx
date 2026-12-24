"use client";

import { ErrorFallback } from "@/components/ErrorFallback";
import { SITE } from "@/lib/site";

/** Everything failed, the layout too, so this brings its own document. */
export default function GlobalError({ error }: { error: Error }) {
  return (
    <html lang="en-GB">
      <head>
        <title>{SITE.name}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body style={{ margin: 0, background: "#FDFCF0" }}>
        <ErrorFallback error={error} />
      </body>
    </html>
  );
}
