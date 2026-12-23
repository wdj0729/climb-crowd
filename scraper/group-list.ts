/** Reads a groups.txt: one group link per line, with notes after `#`. `toUrl` gives the page to visit, or null. */
export function parseGroupList(text: string, toUrl: (link: string) => string | null): { urls: string[]; invalid: string[] } {
  const urls: string[] = [];
  const invalid: string[] = [];
  for (const line of text.split('\n')) {
    const link = line.replace(/(^|\s)#.*/, '').trim();
    if (!link) continue;
    const url = toUrl(link);
    if (url) urls.push(url);
    else invalid.push(link);
  }
  return { urls, invalid };
}
