// Display names for Codevertex service tags (auth-api access rules, role scopes, subscription
// service tags, merge steps). One list for every page; an unknown tag shows capitalised.
const SERVICE_LABELS: Record<string, string> = {
  pos: 'POS',
  inventory: 'Inventory',
  treasury: 'Books',
  ordering: 'Online ordering',
  logistics: 'Logistics',
  hospital: 'Hospital',
  library: 'Library',
  maskani: 'Maskani',
  projects: 'Projects',
  erp: 'ERP',
  hadia: 'Hadia',
  digitika: 'Digitika',
  marketflow: 'MarketFlow',
  isp: 'ISP billing',
  truload: 'TruLoad',
};

/** The services a member's access can be limited to when the plan does not list them. */
export const STAFF_SERVICE_TAGS = ['pos', 'inventory', 'treasury', 'ordering', 'logistics', 'hospital', 'library', 'maskani', 'projects', 'erp'];

export const serviceLabel = (tag: string): string =>
  tag === '*' ? 'Every service' : SERVICE_LABELS[tag] ?? tag.charAt(0).toUpperCase() + tag.slice(1);
