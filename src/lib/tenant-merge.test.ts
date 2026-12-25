import { describe, expect, it } from 'vitest';
import {
  blockedReport,
  blocksNewMerge,
  canRetry,
  confirmMatches,
  defaultTicks,
  isMergeRunning,
  mergeErrorMessage,
  previewURL,
  stepRows,
  taxPINLine,
  tickedServices,
  type MergeReport,
  type TenantMerge,
} from './tenant-merge';

const merge = (over: Partial<TenantMerge>): TenantMerge => ({
  id: 'm1',
  source_tenant_id: 's',
  target_tenant_id: 't',
  status: 'waiting_services',
  created_at: '2026-12-25T00:00:00Z',
  updated_at: '2026-12-25T00:00:00Z',
  ...over,
});

const step = (status: 'pending' | 'running' | 'done' | 'failed') => ({ status, attempts: 1, updated_at: '' });

describe('previewURL', () => {
  it('sends the parent and leaves the services to the server when none are ticked', () => {
    expect(previewURL('s1', ' urban-loft ')).toBe('/api/v1/admin/tenants/s1/merge/preview?into=urban-loft');
  });
  it('lists the ticked services', () => {
    expect(previewURL('s1', 'urban-loft', ['treasury', 'marketflow'])).toBe(
      '/api/v1/admin/tenants/s1/merge/preview?into=urban-loft&services=treasury%2Cmarketflow',
    );
  });
});

describe('tickedServices', () => {
  it('keeps only ticked ones and copes with a null list', () => {
    const r = { services: [{ name: 'treasury', subscribed: true, ticked: true }, { name: 'pos', subscribed: false, ticked: false }] } as MergeReport;
    expect(tickedServices(r)).toEqual(['treasury']);
    expect(tickedServices({ services: null } as MergeReport)).toEqual([]);
  });
  it('ticks every service the source uses at first', () => {
    const r = { services: [{ name: 'treasury', subscribed: true, ticked: false }, { name: 'pos', subscribed: false, ticked: false }, { name: 'marketflow', subscribed: true, ticked: false }] } as MergeReport;
    expect(defaultTicks(r)).toEqual(['treasury', 'marketflow']);
  });
});

describe('confirmMatches', () => {
  it('matches the slug the way the server does', () => {
    expect(confirmMatches(' The-Nook ', 'the-nook')).toBe(true);
    expect(confirmMatches('the-noo', 'the-nook')).toBe(false);
    expect(confirmMatches('', '')).toBe(false);
  });
});

describe('merge state', () => {
  it('polls only while it moves', () => {
    expect(isMergeRunning(merge({ status: 'waiting_services' }))).toBe(true);
    expect(isMergeRunning(merge({ status: 'needs_attention' }))).toBe(false);
    expect(isMergeRunning(null)).toBe(false);
  });
  it('lets a new merge start only after a cancelled one', () => {
    expect(blocksNewMerge(merge({ status: 'cancelled' }))).toBe(false);
    expect(blocksNewMerge(merge({ status: 'completed' }))).toBe(true);
    expect(blocksNewMerge(undefined)).toBe(false);
  });
  it('retries a failed step only when the merge needs attention', () => {
    const m = merge({ status: 'needs_attention', steps: { treasury: step('failed'), marketflow: step('done') } });
    expect(canRetry(m, 'treasury')).toBe(true);
    expect(canRetry(m, 'marketflow')).toBe(false);
    expect(canRetry({ ...m, status: 'waiting_services' }, 'treasury')).toBe(false);
  });
  it('orders steps as the merge listed them, then the rest by name', () => {
    const m = merge({ services: ['treasury', 'marketflow'], steps: { subscriptions: step('done'), marketflow: step('running'), treasury: step('done'), auth: step('done') } });
    expect(stepRows(m).map((r) => r.service)).toEqual(['treasury', 'marketflow', 'auth', 'subscriptions']);
  });
});

describe('taxPINLine', () => {
  const names = { source: { id: 's', slug: 'the-nook', name: 'The Nook' }, target: { id: 't', slug: 'urban-loft', name: 'Urban Loft' } };
  it('names whoever has no PIN on file', () => {
    expect(taxPINLine({ ...names, tax_pin: { source: 'missing', target: 'on_file', match: false } })).toBe('none on file for The Nook.');
    expect(taxPINLine({ ...names, tax_pin: { source: 'missing', target: 'missing', match: false } })).toBe('none on file for The Nook and Urban Loft.');
  });
  it('says whether two PINs on file match', () => {
    expect(taxPINLine({ ...names, tax_pin: { source: 'on_file', target: 'on_file', match: true } })).toBe('both on file and the same.');
    expect(taxPINLine({ ...names, tax_pin: { source: 'on_file', target: 'on_file', match: false } })).toMatch(/different/);
  });
});

describe('errors', () => {
  const blocked = { response: { status: 409, data: { code: 'merge_blocked', error: 'x', details: { report: { can_merge: false } } } } };
  it('reads the report a refused start sent', () => {
    expect(blockedReport(blocked)).toEqual({ can_merge: false });
    expect(blockedReport({ response: { data: { code: 'confirm_mismatch' } } })).toBeNull();
    expect(blockedReport(new Error('network'))).toBeNull();
  });
  it('words each code and falls back to the server text', () => {
    expect(mergeErrorMessage({ response: { data: { code: 'confirm_mismatch' } } })).toMatch(/slug/);
    expect(mergeErrorMessage({ response: { data: { code: 'other', error: 'could not prepare the merge' } } })).toBe('could not prepare the merge');
    expect(mergeErrorMessage(undefined)).toBe('Something went wrong. Try again.');
  });
});
