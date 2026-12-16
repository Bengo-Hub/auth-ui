import { describe, expect, it } from 'vitest';
import { customServicesFor } from './tenant-api';
import { isValidReturnUrl } from './utils';

// Owner, 2026-12-16: after signing in, Hadia's staff were left on the accounts dashboard because
// hadiafrica.com was not trusted here while auth-api already trusted it.
describe('sign-in return address', () => {
  it.each([
    'https://hadiafrica.com/admin',
    'https://www.hadiafrica.com/app',
    'https://staging.hadiafrica.com/admin',
    'https://alphachinamarket.co.ke/alpha-china-market',
    'https://urbaneats.theurbanloftcafe.com/urban-loft',
    'https://maskaniapp.codevertexafrica.com/estate',
    'https://marketflow.codevertexafrica.com/hadia/dashboard',
    'https://sso.codevertexafrica.com/api/v1/authorize?client_id=hadia-ui',
  ])('returns to %s', (url) => {
    expect(isValidReturnUrl(url)).toBe(true);
  });

  it.each([
    'http://hadiafrica.com/admin',
    'https://hadiafrica.com.evil.example/admin',
    'https://evilhadiafrica.com/admin',
    'https://other.hadiafrica.com/admin',
    'https://codevertexafrica.com.evil.example/x',
    'https://evil.example/?a=/api/v1/authorize&b=codevertexafrica.com',
    'https://hadiafrica.com@evil.example/admin',
    '//hadiafrica.com/admin',
    'javascript:alert(1)',
  ])('refuses %s', (url) => {
    expect(isValidReturnUrl(url)).toBe(false);
  });
});

describe('custom services on the dashboard', () => {
  it("opens Hadia's console for staff and the owner app for registry owners", () => {
    expect(customServicesFor([{ slug: 'hadia', roles: ['hadia_support'] }])[0]).toMatchObject({ name: 'Hadia', href: 'https://hadiafrica.com/admin' });
    expect(customServicesFor([{ slug: 'hadia', roles: ['customer'] }])[0].href).toBe('https://hadiafrica.com/app');
  });
  it('shows nothing to other organisations', () => {
    expect(customServicesFor([{ slug: 'boi', roles: ['admin'] }])).toEqual([]);
    expect(customServicesFor([])).toEqual([]);
  });
});
