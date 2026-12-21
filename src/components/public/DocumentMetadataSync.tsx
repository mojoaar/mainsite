'use client';

import { useEffect } from 'react';

// Next's nested not-found metadata boundary resets document title and
// description to layout defaults during hydration. Reapply after mount and
// once more on the next animation frame to win that race.
export function DocumentMetadataSync({
  title,
  description,
}: {
  title: string;
  description: string;
}): null {
  useEffect(() => {
    const apply = () => {
      document.title = title;
      document
        .querySelector('meta[name="description"]')
        ?.setAttribute('content', description);
    };
    apply();
    const frame = requestAnimationFrame(apply);
    return () => cancelAnimationFrame(frame);
  }, [title, description]);

  return null;
}
