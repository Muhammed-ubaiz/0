import { useState } from 'react';
import { KeyRound, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/auth';
import AccountId from '../AccountId';
import EmailSettings from './EmailSettings';
import { toast } from '../../lib/alert';
import ImageManager from '../ImageManager';
import { dateTime } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Empty, ErrorNote, Input, PageHeader, Select, Skeleton, Table, TableSkeleton, Tabs, Textarea, Toggle, td } from '../ui';
import { useConfirm } from '../hooks';

const ROLE_NAMES = { admin: 'Admin', product_manager: 'Product Manager', order_manager: 'Order Manager' };

function StoreSettings() {
  const { call, can } = useSession();
  const { data, error, loading, reload } = useAdminData('/settings');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const form = draft ?? data;
  const writable = can('settings.write');

  if (loading || !form) return error ? <ErrorNote error={error} onRetry={reload} /> : <Skeleton className="h-96" />;
  const set = (patch) => setDraft({ ...form, ...patch });
  const bind = (key) => ({ value: form[key] ?? '', onChange: (event) => set({ [key]: event.target.value }) });
  const nested = (group, key) => ({ value: form[group]?.[key] ?? '', onChange: (event) => set({ [group]: { ...form[group], [key]: event.target.value } }) });

  const save = async () => {
    setSaving(true);
    try {
      await call('/settings', { method: 'PUT', body: form });
      toast('Settings saved. The store picks them up within a minute.');
      setDraft(null);
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <fieldset disabled={!writable} className="space-y-4">
      <Card title="Company">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Company name" required {...bind('companyName')} />
          <Input label="Email address" type="email" required {...bind('email')} />
          <Input label="Contact number" required {...bind('phone')} />
          <Input label="WhatsApp number" hint="Leave empty to hide the WhatsApp button." {...bind('whatsapp')} />
          <Input className="sm:col-span-2" label="Company address" {...bind('address')} />
          <Input className="sm:col-span-2" label="Business hours" maxLength={120} placeholder="Saturday to Thursday, 8:00 am – 6:00 pm" hint="Shown on the contact page and in the footer. Leave empty to hide." {...bind('businessHours')} />
        </div>
        <div className="mt-4">
          <ImageManager label="Website logo" hint="Leave empty to use the standard logo. PNG or WebP with a transparent background works best." max={1} folder="brand" value={form.logoUrl ? [form.logoUrl] : []} onChange={(list) => set({ logoUrl: list[0] ?? '' })} />
        </div>
      </Card>
      <Card title="Social media and footer">
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Instagram" placeholder="https://" {...nested('social', 'instagram')} />
          <Input label="Facebook" placeholder="https://" {...nested('social', 'facebook')} />
          <Input label="YouTube" placeholder="https://" {...nested('social', 'youtube')} />
        </div>
        <Textarea className="mt-3" label="Footer text" rows={2} maxLength={300} {...bind('footerText')} />
      </Card>
      <Card title="Delivery and tax">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input label="Currency" value="AED" disabled hint="Prices are in UAE dirhams." />
          <Input label="Delivery fee (AED)" type="number" min="0" step="0.01" {...nested('delivery', 'fee')} />
          <Input label="Free delivery from (AED)" type="number" min="0" step="0.01" {...nested('delivery', 'freeFrom')} />
          <Input label="VAT rate (%)" type="number" min="0" step="0.01" {...nested('tax', 'vatRate')} />
          <Input label="Minimum order (AED)" type="number" min="0" step="0.01" hint="Goods total before coupons and delivery. 0 = none." {...bind('minOrder')} />
        </div>
        <div className="mt-2"><Toggle label="Prices include VAT" description="Product prices on the store are shown with VAT included." checked={form.tax?.pricesInclude !== false} onChange={(pricesInclude) => set({ tax: { ...form.tax, pricesInclude } })} /></div>
        <p className="mt-2 text-[12.5px] text-ink/65">The server uses these values for every order total, so the store and checkout always agree.</p>
      </Card>
      <Card title="Payments">
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle label="Cash on delivery" description="Customers pay when the order arrives." checked={form.payments?.cashOnDelivery !== false} onChange={(cashOnDelivery) => set({ payments: { ...form.payments, cashOnDelivery } })} />
          <Toggle label="Bank transfer" description="Customers pay by transfer; record the reference on the order." checked={form.payments?.bankTransfer !== false} onChange={(bankTransfer) => set({ payments: { ...form.payments, bankTransfer } })} />
        </div>
        <Textarea className="mt-3" label="Bank details for transfers" rows={3} maxLength={500} hint="Account name, bank and IBAN, kept here for staff to send to customers who pay by transfer." value={form.payments?.bankDetails ?? ''} onChange={(event) => set({ payments: { ...form.payments, bankDetails: event.target.value } })} />
        <p className="mt-2 text-[12.5px] text-ink/65">Checkout only offers the methods switched on here. Online card payments need a payment provider account, which isn’t connected yet.</p>
      </Card>
      <Card title="Sales reports">
        <Input
          className="max-w-xs"
          label="Sales launch date"
          type="date"
          max="2100-12-31"
          hint="The day you started selling. The dashboard and reports count orders from this day on, so test orders placed before it are left out. They stay on the Orders page. Leave empty to count every order."
          {...bind('salesStartDate')}
        />
      </Card>
      <Card title="Search engines">
        <div className="space-y-3">
          <Input label="Default page title" maxLength={70} {...nested('seo', 'title')} />
          <Textarea label="Default meta description" rows={2} maxLength={160} {...nested('seo', 'description')} />
        </div>
      </Card>
      {writable && (
        <div className="sticky bottom-3 flex justify-end gap-2">
          {draft && <AButton variant="secondary" onClick={() => setDraft(null)}>Discard</AButton>}
          <AButton onClick={save} loading={saving} disabled={!draft}>Save settings</AButton>
        </div>
      )}
    </fieldset>
  );
}

function Team() {
  const { call, staff } = useSession();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAdminData('/team');
  const [form, setForm] = useState({ uid: '', email: '', role: 'product_manager' });
  const [busy, setBusy] = useState(false);

  const assign = async (uid, email, role) => {
    setBusy(true);
    try {
      await call('/team', { method: 'POST', body: { uid, email, role } });
      toast(role ? `${email || uid} is now ${ROLE_NAMES[role]}. It applies the next time they open the dashboard.` : `Removed admin access for ${email || uid}`);
      setForm({ uid: '', email: '', role: 'product_manager' });
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card title="Give someone admin access">
        <p className="mb-3 text-[13.5px] text-ink/65">The person signs in at /admin/login with their store account. The “no access” screen shows their account ID: enter it here with their email. You can also find the ID (User UID) in Firebase → Authentication → Users. There is no public admin sign-up.</p>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_200px_auto] sm:items-end">
          <Input label="Account ID (UID)" value={form.uid} onChange={(event) => setForm({ ...form, uid: event.target.value.trim() })} />
          <Input label="Email (for your reference)" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <Select label="Role" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
            {Object.entries(ROLE_NAMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <AButton onClick={() => assign(form.uid, form.email.trim(), form.role)} loading={busy} disabled={form.uid.length < 6}><UserPlus size={15} /> Give access</AButton>
        </div>
        <ul className="mt-4 grid gap-2 text-[12.5px] text-ink/65 sm:grid-cols-2">
          <li><strong className="text-ink">Admin:</strong> full access, including the team and the catalogue import.</li>
          <li><strong className="text-ink">Product Manager:</strong> products, categories, inventory, banners and homepage.</li>
          <li><strong className="text-ink">Order Manager:</strong> orders, customers and enquiries.</li>
        </ul>
      </Card>
      <ErrorNote error={error} onRetry={reload} />
      <Card title="Team" bodyClass="p-0">
        {loading ? (
          <TableSkeleton columns={3} rows={3} />
        ) : (
          <Table head={['Account', 'Role', 'Status', '']} minWidth={560}>
            {(data ?? []).map((member) => (
              <tr key={member.uid}>
                <td className={td}><span className="block font-semibold">{member.email || member.uid}</span><span className="block font-mono text-[11.5px] text-ink/65">{member.uid}</span></td>
                <td className={td}>
                  {member.uid === staff.uid ? <Badge tone="navy">{ROLE_NAMES[member.role]} (you)</Badge> : (
                    <select aria-label={`Role for ${member.email || member.uid}`} value={member.role} onChange={(event) => assign(member.uid, member.email, event.target.value)} className="h-8 rounded-md border border-line px-2 pr-7 text-[13px]">
                      {Object.entries(ROLE_NAMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  )}
                </td>
                <td className={td}>{member.disabled ? <Badge tone="red">Disabled</Badge> : <Badge tone="green">Active</Badge>}</td>
                <td className={`${td} text-right`}>
                  {member.uid !== staff.uid && (
                    <AButton variant="ghost" size="sm" className="text-red" onClick={async () => (await confirm({ title: 'Remove admin access?', message: `${member.email || member.uid} keeps their store account but can no longer open the dashboard.`, danger: true, confirmLabel: 'Remove access' })) && assign(member.uid, member.email, null)}>
                      <Trash2 size={14} /> Remove
                    </AButton>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}

function AuditLog() {
  const { data, error, loading, reload } = useAdminData('/audit');
  return (
    <Card title="Audit log" bodyClass="p-0" actions={<span className="text-[12px] text-ink/65">Latest 300 admin actions</span>}>
      <ErrorNote error={error} onRetry={reload} />
      {loading ? (
        <TableSkeleton columns={4} />
      ) : data?.length ? (
        <Table head={['When', 'Who', 'Action', 'Record']} minWidth={640}>
          {data.map((entry) => (
            <tr key={entry.id}>
              <td className={`${td} whitespace-nowrap text-ink/65`}>{dateTime(entry.at)}</td>
              <td className={td}>{entry.email}<span className="block text-[11.5px] text-ink/65">{ROLE_NAMES[entry.role] ?? entry.role}</span></td>
              <td className={`${td} font-mono text-[12.5px]`}>{entry.action}</td>
              <td className={`${td} max-w-xs truncate text-ink/70`}>{entry.target}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty icon={ShieldCheck} title="No admin actions recorded yet" />
      )}
    </Card>
  );
}

/** The signed-in admin's own account: who they are, their role, and a password reset. */
function Profile() {
  const { staff, user } = useSession();
  const { resetPassword } = useAuth();
  const [sending, setSending] = useState(false);
  const reset = async () => {
    setSending(true);
    try {
      await resetPassword(staff.email);
      toast(`A password reset link was sent to ${staff.email}.`);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="space-y-4">
      <Card title="Admin profile">
        <dl className="grid gap-4 text-[14px] sm:grid-cols-2">
          <div><dt className="text-[12.5px] text-ink/65">Email</dt><dd className="font-semibold">{staff?.email}</dd></div>
          <div><dt className="text-[12.5px] text-ink/65">Role</dt><dd><Badge tone="navy">{staff?.roleName}</Badge></dd></div>
          <div><dt className="text-[12.5px] text-ink/65">Last sign-in</dt><dd>{user?.metadata?.lastSignInTime ? dateTime(user.metadata.lastSignInTime) : '–'}</dd></div>
          <div><dt className="text-[12.5px] text-ink/65">Account created</dt><dd>{user?.metadata?.creationTime ? dateTime(user.metadata.creationTime) : '–'}</dd></div>
          <div className="sm:col-span-2"><dt className="text-[12.5px] text-ink/65">Account ID</dt><dd><AccountId uid={staff?.uid} /></dd></div>
        </dl>
      </Card>
      <Card title="Password and security">
        <p className="text-[13.5px] text-ink/70">
          Sign-in uses Firebase Authentication. The dashboard always asks for your password when it opens, and access is checked against your admin role on every request.
          To change your password, we email you a secure reset link: the password itself is never seen or stored by this dashboard.
        </p>
        <AButton className="mt-3" variant="secondary" onClick={reset} loading={sending}><KeyRound size={15} /> Email me a password reset link</AButton>
      </Card>
    </div>
  );
}

export default function Settings() {
  const { can } = useSession();
  const [tab, setTab] = useState(can('settings.read') ? 'store' : 'profile');
  const tabs = [can('settings.read') && ['store', 'Store settings'], can('settings.read') && ['emails', 'Emails & invoices'], ['profile', 'My profile'], can('team.manage') && ['team', 'Team and roles'], can('audit.read') && ['audit', 'Audit log']].filter(Boolean);
  return (
    <>
      <PageHeader title="Settings" description="Company details, payments, delivery, tax, emails and invoices, your profile, team access and the record of admin actions." />
      <div className="mb-4"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>
      {tab === 'profile' && <Profile />}
      {tab === 'store' && <StoreSettings />}
      {tab === 'emails' && <EmailSettings />}
      {tab === 'team' && <Team />}
      {tab === 'audit' && <AuditLog />}
    </>
  );
}
