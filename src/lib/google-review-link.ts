// googleProfileSearch opens Google with this business's own name, where a signed-in profile
// manager sees their Business Profile and its Ask for reviews button. The business profile
// home is the fallback when the tenant has no name yet.
export function googleProfileSearch(tenantData: any): string {
  const name: string = (tenantData?.metadata?.org_name || tenantData?.name || '').trim();
  if (!name) return 'https://business.google.com/';
  return `https://www.google.com/search?q=${encodeURIComponent(name)}`;
}

// reviewLinkToOpen turns the saved value into a link to test: a full https link as it is, a
// bare Place ID (the field accepts one) as Google's write-a-review link. Anything else, or an
// empty value, gives "" so no button shows.
export function reviewLinkToOpen(value: string | undefined): string {
  const v = (value || '').trim();
  if (!v) return '';
  if (/^https:\/\//i.test(v)) return v;
  if (/^[A-Za-z0-9_-]{20,}$/.test(v)) {
    return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(v)}`;
  }
  return '';
}
