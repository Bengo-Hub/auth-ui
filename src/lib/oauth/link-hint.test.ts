import { describe, expect, it } from 'vitest';

import { isLastSignInMethod, type LinkedIdentity } from '@/components/settings/SignInMethodsSection';

import { isNotLinkedError, linkAfterSignInReturnTo, socialLinkHint } from './link-hint';

describe('socialLinkHint', () => {
  it('names the provider after an organisation refusal', () => {
    expect(socialLinkHint('you do not have access to this organisation', 'tiktok')).toBe(
      'Already have an account? Sign in with your email, then link TikTok in Account settings.',
    );
  });

  it('shows for an email the provider cannot vouch for', () => {
    expect(socialLinkHint('an account with this email already exists: sign in with your email, then link this provider in Account settings', 'microsoft')).toContain('link Microsoft');
  });

  it('explains an unlinked TikTok and offers to link it after sign-in', () => {
    const err = 'this TikTok account is not linked to a Codevertex account yet: TikTok shares no email, so sign in with your email or Google, then link TikTok';
    expect(isNotLinkedError(err)).toBe(true);
    expect(socialLinkHint(err, 'tiktok')).toContain('we link TikTok for you');
    const back = 'https://sso.codevertexafrica.com/api/v1/authorize?client_id=marketflow-ui';
    const rt = linkAfterSignInReturnTo('tiktok', back);
    expect(rt.startsWith('/dashboard/profile?')).toBe(true);
    const q = new URLSearchParams(rt.split('?')[1]);
    expect(q.get('tab')).toBe('security');
    expect(q.get('link')).toBe('tiktok');
    expect(q.get('next')).toBe(back);
  });

  it('stays quiet for other errors or without a provider', () => {
    expect(socialLinkHint('access_denied', 'google')).toBeNull();
    expect(socialLinkHint('you do not have access to this organisation', null)).toBeNull();
    expect(socialLinkHint(null, 'google')).toBeNull();
  });
});

describe('isLastSignInMethod', () => {
  const one = [{ id: '1', provider: 'google' } as LinkedIdentity];
  it('protects the only method of a password-less account', () => {
    expect(isLastSignInMethod(one, false)).toBe(true);
    expect(isLastSignInMethod([...one, { id: '2', provider: 'tiktok' } as LinkedIdentity], false)).toBe(false);
    expect(isLastSignInMethod(one, true)).toBe(false);
  });
});

describe('socialLinkHint names the provider account that tried', () => {
  it('says which TikTok account is signed in when it is not linked', () => {
    const err = 'the TikTok account "Eng.T" is not linked to a Codevertex account yet: TikTok shares no email';
    const hint = socialLinkHint(err, 'tiktok') ?? '';
    expect(isNotLinkedError(err)).toBe(true);
    expect(hint).toContain('"Eng.T"');
    expect(hint).toContain('sign out of TikTok');
  });
});
