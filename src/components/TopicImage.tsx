"use client";

import { useEffect, useState } from "react";
import { findImage, type WikipediaImage } from "@/lib/client/wikipedia";

/**
 * A real picture of the concept, from Wikipedia. It is an extra, so if nothing is found
 * or Wikipedia can't be reached, it shows nothing. Give it a `key` of the search phrase.
 */
export function TopicImage({ search }: { search: string }) {
  const [image, setImage] = useState<WikipediaImage | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    findImage(search, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setImage(found);
      })
      .catch((err) => {
        if (!controller.signal.aborted) console.warn("Could not look up a picture", err);
      });
    return () => controller.abort();
  }, [search]);

  if (!image) return null;
  return (
    <figure data-testid="topic-image">
      {/* Wikipedia already sends a small version, so Next's image resizing would add nothing. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.src}
        width={image.width}
        height={image.height}
        alt={image.title}
        onError={() => setImage(null)}
        className="h-auto max-h-[360px] w-full rounded-[10px] border border-line bg-white object-contain"
      />
      <figcaption className="mt-1 text-[11px] text-mute">
        Picture from Wikipedia:{" "}
        <a href={image.pageUrl} target="_blank" rel="noreferrer" className="underline hover:text-ink">
          {image.title}
        </a>
      </figcaption>
    </figure>
  );
}
