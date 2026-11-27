'use client';
// A note on this page only. It stores nothing and sends nothing.
import React, { useState } from 'react';

export default function ReviewButton({ title }: { title: string }) {
  const [marked, setMarked] = useState(false);
  return (
    <div className="space-y-2">
      <button type="button" aria-pressed={marked} onClick={() => setMarked((v) => !v)}
        className="rounded-maa-control border border-maa-accent-strong px-4 py-2 text-sm font-semibold hover:border-maa-accent-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        Send for human review<span className="sr-only">: {title}</span>
      </button>
      <p role="status" className="text-xs text-maa-72">
        {marked
          ? 'Marked for review on this page only. Nothing was sent to anyone, and a reload clears the mark.'
          : 'This demo sends nothing: the button only marks the result on this page.'}
      </p>
    </div>
  );
}
