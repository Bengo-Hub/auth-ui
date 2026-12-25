import { describe, expect, it } from 'vitest';
import { brandFormFrom, brandFromForm, brandProblem, emptyBrandForm, hasOwnBrand } from './outlet-brand';

describe('outlet brand', () => {
  it('reads a stored brand into the form', () => {
    const f = brandFormFrom({ brand: { name: 'The Nook', colors: { primary: '#123456' }, sender: 'own' }, contact_email: 'branch@x.co' });
    expect(f.name).toBe('The Nook');
    expect(f.primary).toBe('#123456');
    expect(f.sender).toBe('own');
    expect(f.contact_email).toBe('');
  });
  it('starts empty and inheriting for a branch without one', () => {
    expect(brandFormFrom({})).toEqual(emptyBrandForm);
    expect(brandFormFrom(undefined)).toEqual(emptyBrandForm);
  });
  it('saves only what is set', () => {
    expect(brandFromForm({ ...emptyBrandForm, name: ' The Nook ', accent: '#abc' })).toEqual({ name: 'The Nook', colors: { accent: '#abc' } });
    expect(brandFromForm({ ...emptyBrandForm, sender: 'own' })).toEqual({ sender: 'own' });
  });
  it('clears a brand left empty', () => {
    expect(brandFromForm(emptyBrandForm)).toBeNull();
    expect(hasOwnBrand({ brand: {} })).toBe(false);
    expect(hasOwnBrand({ brand: { sender: 'own' } })).toBe(true);
  });
  it('words what the server would refuse', () => {
    expect(brandProblem({ ...emptyBrandForm, primary: 'blue' })).toMatch(/primary/);
    expect(brandProblem({ ...emptyBrandForm, website: 'thenook.co.ke' })).toMatch(/https/);
    expect(brandProblem({ ...emptyBrandForm, contact_email: 'nope' })).toMatch(/email/);
    expect(brandProblem({ ...emptyBrandForm, contact_phone: 'call us' })).toMatch(/phone/);
    expect(brandProblem({ ...emptyBrandForm, contact_phone: '+254 712 345678' })).toBeNull();
    expect(brandProblem({ ...emptyBrandForm, website: 'https://thenook.co.ke', primary: '#0a0B0c' })).toBeNull();
  });
});
