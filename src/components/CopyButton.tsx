"use client";

// Copies a value (a payment link) without showing the raw URL on the page.

import { useState } from "react";

export default function CopyButton({
  value,
  label = "Copy link",
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          window.prompt("Copy this link:", value);
        }
      }}
      className={className}
    >
      {done ? "✓ Copied" : label}
    </button>
  );
}
