import React, { useRef, useState } from 'react';
import { Database, Plus, Smartphone, Trash2, Upload } from 'lucide-react';
import type {
  Business,
  BusinessSettings,
  InvoiceTemplateType,
  RoleName,
  WorkspaceData,
} from '../types/billing.ts';
import {
  formatDateIN,
  GST_RATES,
  INDIAN_STATES,
  ROLE_DEFINITIONS,
} from '../utils/gst.ts';
import { Button, ConfirmDialog, Field, inputClass, StatusLabel } from './ui.tsx';

interface SettingsViewProps {
  workspace: WorkspaceData;
  isPreview: boolean;
  onSaveSettings: (business: Partial<Business>, settings: Partial<BusinessSettings>) => Promise<void>;
  onInviteMember: (email: string, displayName: string, roleName: RoleName) => Promise<void>;
  onRemoveMember: (id: number) => Promise<void>;
  onSeedSample: () => Promise<void>;
  onClearSample: () => Promise<void>;
  onCreateBusiness: (name: string, state: string, gstin: string) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  workspace,
  isPreview,
  onSaveSettings,
  onInviteMember,
  onRemoveMember,
  onSeedSample,
  onClearSample,
  onCreateBusiness,
}) => {
  const [tab, setTab] = useState<'business' | 'billing' | 'team' | 'data' | 'android'>('business');
  const [biz, setBiz] = useState(workspace.business);
  const [cfg, setCfg] = useState(workspace.settings);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const logoRef = useRef<HTMLInputElement | null>(null);

  // Team invite
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<RoleName>('Billing Staff');

  // New business
  const [nbName, setNbName] = useState('');
  const [nbState, setNbState] = useState('Maharashtra');
  const [nbGstin, setNbGstin] = useState('');

  React.useEffect(() => {
    setBiz(workspace.business);
    setCfg(workspace.settings);
  }, [workspace.business, workspace.settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      await onSaveSettings(biz, cfg);
      setMsg('Settings saved successfully.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/') || file.size > 1_500_000) return;
    const reader = new FileReader();
    reader.onload = () => setBiz((prev) => ({ ...prev, logoUrl: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Business Settings &amp; Administration</h1>
        <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
          Configure company identity, GSTIN, bank/UPI details, invoice numbering, team roles, sample data, and Android APK packaging.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-0.5 w-fit">
        {[
          { key: 'business', label: 'Business Profile' },
          { key: 'billing', label: 'Billing & Bank / UPI' },
          { key: 'team', label: 'Users & Roles' },
          { key: 'data', label: 'Data & Audit Logs' },
          { key: 'android', label: 'Android APK Setup' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
              tab === t.key
                ? 'bg-black text-white dark:bg-white dark:text-black'
                : 'text-[#555555] dark:text-neutral-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {msg}
        </div>
      ) : null}

      {(tab === 'business' || tab === 'billing') && (
        <form onSubmit={handleSave} className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-6 space-y-5">
          {tab === 'business' ? (
            <>
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 rounded-md border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-center overflow-hidden bg-neutral-50 dark:bg-neutral-950">
                  {biz.logoUrl ? (
                    <img src={biz.logoUrl} alt="Business logo" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-[11px] font-bold">ILAHI</span>
                  )}
                </div>
                <div>
                  <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                  <Button type="button" variant="outline" size="sm" onClick={() => logoRef.current?.click()}>
                    <Upload className="h-3.5 w-3.5" />
                    Upload Logo
                  </Button>
                  <p className="mt-1 text-[11px] text-[#777777]">PNG/JPG under 1.5 MB. Appears on A4 invoices and PDFs.</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Business Name *">
                  <input type="text" value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} className={inputClass} required />
                </Field>
                <Field label="Legal Entity Name">
                  <input type="text" value={biz.legalName} onChange={(e) => setBiz({ ...biz, legalName: e.target.value })} className={inputClass} />
                </Field>
                <Field label="GSTIN">
                  <input type="text" value={biz.gstin} onChange={(e) => setBiz({ ...biz, gstin: e.target.value.toUpperCase() })} placeholder="27AAACI4829K1Z5" className={`${inputClass} font-mono`} />
                </Field>
                <Field label="Business State (Determines CGST/SGST vs IGST)">
                  <select value={biz.state} onChange={(e) => setBiz({ ...biz, state: e.target.value })} className={inputClass}>
                    {INDIAN_STATES.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.code})</option>)}
                  </select>
                </Field>
                <Field label="Phone Number">
                  <input type="text" value={biz.phone} onChange={(e) => setBiz({ ...biz, phone: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Email">
                  <input type="email" value={biz.email} onChange={(e) => setBiz({ ...biz, email: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Street Address" className="sm:col-span-2">
                  <input type="text" value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} className={inputClass} />
                </Field>
                <Field label="City">
                  <input type="text" value={biz.city} onChange={(e) => setBiz({ ...biz, city: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Pincode">
                  <input type="text" value={biz.pincode} onChange={(e) => setBiz({ ...biz, pincode: e.target.value })} className={`${inputClass} font-mono`} />
                </Field>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Field label="Invoice Prefix">
                <input type="text" value={cfg.invoicePrefix} onChange={(e) => setCfg({ ...cfg, invoicePrefix: e.target.value.toUpperCase() })} className={`${inputClass} font-mono`} />
              </Field>
              <Field label="Next Invoice Number">
                <input type="number" min="1" value={cfg.nextInvoiceNumber} onChange={(e) => setCfg({ ...cfg, nextInvoiceNumber: Number(e.target.value) })} className={`${inputClass} font-mono`} />
              </Field>
              <Field label="Default GST Rate">
                <select value={cfg.defaultTaxRate} onChange={(e) => setCfg({ ...cfg, defaultTaxRate: Number(e.target.value) })} className={inputClass}>
                  {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                </select>
              </Field>
              <Field label="Financial Year">
                <input type="text" value={cfg.financialYear} onChange={(e) => setCfg({ ...cfg, financialYear: e.target.value })} className={`${inputClass} font-mono`} />
              </Field>
              <Field label="Currency">
                <input type="text" value={`${cfg.currency} (${cfg.currencySymbol})`} readOnly className={inputClass} />
              </Field>
              <Field label="Default Invoice Template">
                <select value={cfg.defaultTemplate} onChange={(e) => setCfg({ ...cfg, defaultTemplate: e.target.value as InvoiceTemplateType })} className={inputClass}>
                  <option value="gst_tax">GST Tax Invoice</option>
                  <option value="standard">Standard Invoice</option>
                  <option value="retail">Retail Bill</option>
                  <option value="proforma">Proforma Invoice</option>
                </select>
              </Field>
              <Field label="Bank Name">
                <input type="text" value={cfg.bankName} onChange={(e) => setCfg({ ...cfg, bankName: e.target.value })} className={inputClass} />
              </Field>
              <Field label="Bank Account Number">
                <input type="text" value={cfg.bankAccount} onChange={(e) => setCfg({ ...cfg, bankAccount: e.target.value })} className={`${inputClass} font-mono`} />
              </Field>
              <Field label="IFSC Code">
                <input type="text" value={cfg.ifsc} onChange={(e) => setCfg({ ...cfg, ifsc: e.target.value.toUpperCase() })} className={`${inputClass} font-mono`} />
              </Field>
              <Field label="UPI ID (Powers Invoice QR Code)" className="sm:col-span-2">
                <input type="text" value={cfg.upiId} onChange={(e) => setCfg({ ...cfg, upiId: e.target.value })} placeholder="yourbusiness@hdfcbank" className={`${inputClass} font-mono`} />
              </Field>
              <Field label="Signature Title">
                <input type="text" value={cfg.signatureName} onChange={(e) => setCfg({ ...cfg, signatureName: e.target.value })} className={inputClass} />
              </Field>
              <Field label="Invoice Footer" className="sm:col-span-3">
                <input type="text" value={cfg.invoiceFooter} onChange={(e) => setCfg({ ...cfg, invoiceFooter: e.target.value })} className={inputClass} />
              </Field>
              <Field label="Terms & Conditions" className="sm:col-span-3">
                <textarea rows={3} value={cfg.termsAndConditions} onChange={(e) => setCfg({ ...cfg, termsAndConditions: e.target.value })} className={inputClass} />
              </Field>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save Settings'}
            </Button>
          </div>
        </form>
      )}

      {tab === 'team' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-6 space-y-4">
            <h2 className="text-sm font-semibold">Invite Team Member</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!invEmail.trim()) return;
                await onInviteMember(invEmail.trim(), invName.trim(), invRole);
                setInvEmail('');
                setInvName('');
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <Field label="Name">
                <input type="text" value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Staff name" className={inputClass} />
              </Field>
              <Field label="Email *">
                <input type="email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="staff@company.in" className={inputClass} required />
              </Field>
              <Field label="Role">
                <select value={invRole} onChange={(e) => setInvRole(e.target.value as RoleName)} className={inputClass}>
                  {ROLE_DEFINITIONS.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                </select>
              </Field>
              <Button type="submit">
                <Plus className="h-3.5 w-3.5" />
                Add User
              </Button>
            </form>

            <div className="border-t border-[#E5E5E5] dark:border-neutral-800 pt-4 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[#777777] border-b border-[#E5E5E5] dark:border-neutral-800">
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Email</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace.team.map((m) => (
                    <tr key={m.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                      <td className="py-2.5 pr-4 font-medium">{m.displayName || '—'}</td>
                      <td className="py-2.5 pr-4 font-mono">{m.invitedEmail}</td>
                      <td className="py-2.5 pr-4">{m.roleName}</td>
                      <td className="py-2.5 pr-4"><StatusLabel status={m.status === 'active' ? 'Active' : 'Invited'} /></td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          aria-label={`Remove ${m.invitedEmail}`}
                          onClick={() => onRemoveMember(m.id)}
                          className="rounded p-1 text-red-700 hover:bg-red-50 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-6 space-y-3">
            <h2 className="text-sm font-semibold">Role Permissions Matrix</h2>
            <div className="divide-y divide-[#E5E5E5] dark:divide-neutral-800 text-xs">
              {ROLE_DEFINITIONS.map((r) => (
                <div key={r.name} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="font-semibold">{r.name}</div>
                  <div className="text-[#777777] dark:text-neutral-400">{r.description}</div>
                </div>
              ))}
            </div>
          </div>

          {!isPreview ? (
            <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-6 space-y-4">
              <h2 className="text-sm font-semibold">Register Additional Business (Isolated Data)</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!nbName.trim()) return;
                  await onCreateBusiness(nbName.trim(), nbState, nbGstin.trim().toUpperCase());
                  setNbName('');
                  setNbGstin('');
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <Field label="Business Name *">
                  <input type="text" value={nbName} onChange={(e) => setNbName(e.target.value)} className={inputClass} required />
                </Field>
                <Field label="State">
                  <select value={nbState} onChange={(e) => setNbState(e.target.value)} className={inputClass}>
                    {INDIAN_STATES.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                  </select>
                </Field>
                <Field label="GSTIN">
                  <input type="text" value={nbGstin} onChange={(e) => setNbGstin(e.target.value)} className={`${inputClass} font-mono`} />
                </Field>
                <Button type="submit">Create Business</Button>
              </form>
            </div>
          ) : null}
        </div>
      )}

      {tab === 'data' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Database className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">Sample Data Controls</h2>
                <p className="text-xs text-[#777777] dark:text-neutral-400">
                  Load realistic Indian GST customers, products, invoices, purchases, and expenses for testing, or remove all sample records cleanly when going live.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" size="sm" onClick={onSeedSample}>
                Load Sample Data
              </Button>
              <Button variant="danger" size="sm" onClick={() => setConfirmClear(true)}>
                Remove Sample Data
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-6">
            <h2 className="text-sm font-semibold mb-3">Recent Audit Trail</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                    <th className="py-2 pr-4 font-medium">Date</th>
                    <th className="py-2 pr-4 font-medium">Action</th>
                    <th className="py-2 pr-4 font-medium">Entity</th>
                    <th className="py-2 pr-4 font-medium">User</th>
                    <th className="py-2 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace.auditLogs.length === 0 ? (
                    <tr><td colSpan={5} className="py-6 text-center text-[#777777]">No audit logs recorded yet.</td></tr>
                  ) : (
                    workspace.auditLogs.slice(0, 25).map((log) => (
                      <tr key={log.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                        <td className="py-2 pr-4 font-mono">{formatDateIN(log.createdAt)}</td>
                        <td className="py-2 pr-4 font-mono font-semibold">{log.action}</td>
                        <td className="py-2 pr-4">{log.entity}</td>
                        <td className="py-2 pr-4 font-mono text-[#777777]">{log.userEmail || '—'}</td>
                        <td className="py-2">{log.details}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'android' && (
        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Smartphone className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold">Capacitor Android APK Packaging</h2>
              <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
                This repository includes <code className="font-mono">capacitor.config.ts</code> and full APK build instructions in <code className="font-mono">docs/ANDROID_APK_BUILD.md</code> so the Android app shares the exact same backend API and PostgreSQL database.
              </p>
            </div>
          </div>
          <pre className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
{`npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/app @capacitor/filesystem @capacitor/share
npm run build
npx cap add android
npx cap sync android
npx cap open android

# Inside android/ directory (Debug APK):
./gradlew assembleDebug

# Signed Release APK (after configuring keystore):
./gradlew assembleRelease`}
          </pre>
          <p className="text-xs text-[#777777] dark:text-neutral-400">
            Note: In Android Studio, add <code className="font-mono">CAMERA</code> permission in <code className="font-mono">AndroidManifest.xml</code> for barcode scanning and point <code className="font-mono">server.url</code> (or API base URL) to your deployed HTTPS backend URL.
          </p>
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Remove Sample Data?"
        message="This permanently removes all sample customers, products, invoices, purchases, and expenses while preserving your real business records."
        confirmLabel="Remove Sample Data"
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          await onClearSample();
          setConfirmClear(false);
          setMsg('Sample data removed.');
        }}
      />
    </div>
  );
};
