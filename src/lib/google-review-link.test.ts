import { describe, expect, it } from 'vitest';
import { googleProfileSearch, reviewLinkToOpen } from './google-review-link';

describe('googleProfileSearch', () => {
  it('searches Google for the business name, the org name first', () => {
    expect(googleProfileSearch({ name: 'Urban Loft', metadata: { org_name: 'Urban Loft Cafe & Co' } })).toBe(
      'https://www.google.com/search?q=Urban%20Loft%20Cafe%20%26%20Co',
    );
    expect(googleProfileSearch({ name: ' Hadia ' })).toBe('https://www.google.com/search?q=Hadia');
  });

  it('falls back to the Business Profile home without a name', () => {
    expect(googleProfileSearch({})).toBe('https://business.google.com/');
    expect(googleProfileSearch(undefined)).toBe('https://business.google.com/');
  });
});

describe('reviewLinkToOpen', () => {
  it('opens a full https link as it is', () => {
    expect(reviewLinkToOpen(' https://g.page/r/abc123/review ')).toBe('https://g.page/r/abc123/review');
  });

  it('turns a bare Place ID into the write-a-review link', () => {
    expect(reviewLinkToOpen('ChIJN1t_tDeuEmsRUsoyG83frY4')).toBe(
      'https://search.google.com/local/writereview?placeid=ChIJN1t_tDeuEmsRUsoyG83frY4',
    );
  });

  it('gives nothing for empty, plain http or odd values', () => {
    expect(reviewLinkToOpen('')).toBe('');
    expect(reviewLinkToOpen(undefined)).toBe('');
    expect(reviewLinkToOpen('http://g.page/r/abc/review')).toBe('');
    expect(reviewLinkToOpen('javascript:alert(1)')).toBe('');
    expect(reviewLinkToOpen('short')).toBe('');
  });
});
