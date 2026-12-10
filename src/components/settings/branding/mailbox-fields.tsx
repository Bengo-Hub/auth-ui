'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Inbox } from 'lucide-react';

// Dedicated mailboxes (auth-api, 10 December 2026). Support lives in metadata.support with the
// support phone and WhatsApp; sales, legal and billing live in metadata.mailboxes. Each one left
// empty falls back to the Main Email in every app: lead alerts go to sales, invoices to billing,
// privacy and legal notices to legal, customer help to support.
const MAILBOXES = [
  { kind: 'support', label: 'Support Email', hint: 'Customer help, tickets and chat hand-overs.' },
  { kind: 'sales', label: 'Sales Email', hint: 'New lead and booking alerts, sales replies.' },
  { kind: 'billing', label: 'Billing Email', hint: 'Invoices, receipts and payment notices.' },
  { kind: 'legal', label: 'Legal Email', hint: 'Privacy requests and legal notices.' },
] as const;

type Kind = (typeof MAILBOXES)[number]['kind'];

export function MailboxFields({
  tenantData,
  updateMetadata,
}: {
  tenantData: any;
  updateMetadata: (key: string, value: any) => void;
}) {
  const meta = tenantData?.metadata ?? {};
  const support = (meta.support ?? {}) as Record<string, string>;
  const mailboxes = (meta.mailboxes ?? {}) as Record<string, string>;

  const valueOf = (kind: Kind) => (kind === 'support' ? support.email : mailboxes[kind]) ?? '';
  const setValue = (kind: Kind, value: string) => {
    if (kind === 'support') {
      // The support contact is saved as a whole; keep its phone and WhatsApp.
      updateMetadata('support', { ...support, email: value });
    } else {
      updateMetadata('mailboxes', { ...mailboxes, [kind]: value });
    }
  };

  return (
    <div className="space-y-4 sm:col-span-2">
      <div>
        <Label className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
          <Inbox className="h-3.5 w-3.5 text-primary" />
          Dedicated mailboxes
        </Label>
        <p className="text-xs text-slate-400 font-medium mt-1">
          Optional. Any mailbox left empty uses the Main Email above.
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {MAILBOXES.map(({ kind, label, hint }) => (
          <div key={kind} className="space-y-1.5">
            <Label htmlFor={`mailbox-${kind}`} className="text-xs font-bold text-slate-500">
              {label}
            </Label>
            <Input
              id={`mailbox-${kind}`}
              type="email"
              autoComplete="off"
              maxLength={254}
              value={valueOf(kind)}
              placeholder={tenantData?.contact_email || 'Uses the Main Email'}
              onChange={(e) => setValue(kind, e.target.value)}
              className="rounded-xl h-11 bg-slate-50 dark:bg-slate-800 border-none font-bold"
            />
            <p className="text-xs text-slate-400">{hint}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
