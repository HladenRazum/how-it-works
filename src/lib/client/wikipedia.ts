export interface WikipediaImage {
  src: string;
  width: number;
  height: number;
  /** The article the picture comes from. */
  title: string;
  pageUrl: string;
}

interface SearchReply {
  error?: { info: string };
  query?: {
    pages: { title: string; canonicalurl: string; thumbnail?: { source: string; width: number; height: number } }[];
  };
}

/** Answers from this visit, so going back to a node doesn't ask Wikipedia again. */
const remembered = new Map<string, WikipediaImage | null>();

/**
 * Finds the main picture of the Wikipedia article that best matches a phrase, or null if it has none.
 * Only the best match counts: pictures from lower matches are often about something else.
 */
export async function findImage(search: string, signal: AbortSignal): Promise<WikipediaImage | null> {
  const known = remembered.get(search);
  if (known !== undefined) return known;

  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*", // Wikipedia requires this to answer requests coming from another website.
    generator: "search",
    gsrsearch: search,
    gsrlimit: "1",
    prop: "pageimages|info",
    piprop: "thumbnail",
    pithumbsize: "640",
    inprop: "url",
  });
  const response = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { signal });
  if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
  const reply = (await response.json()) as SearchReply;
  if (reply.error) throw new Error(reply.error.info);

  const page = reply.query?.pages[0];
  const image = page?.thumbnail
    ? {
        src: page.thumbnail.source,
        width: page.thumbnail.width,
        height: page.thumbnail.height,
        title: page.title,
        pageUrl: page.canonicalurl,
      }
    : null;
  remembered.set(search, image);
  return image;
}
