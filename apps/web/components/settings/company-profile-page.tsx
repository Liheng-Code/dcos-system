"use client";

import { useEffect, useState, useMemo } from "react";
import { getCompany, updateCompanyById } from "@/lib/settings/settings-queries";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DATE_FORMAT_PRESETS, DEFAULT_DATE_FORMAT_ID } from "@/lib/date-format";
import {
  COMPANY_CURRENCIES,
  COMPANY_TIMEZONES,
  companyProfileSchema,
} from "@/lib/organization/reference-data";

interface Company {
  id: string;
  name: string;
  code: string;
  legal_name: string | null;
  trading_name: string | null;
  status: "active" | "inactive";
  base_currency: string;
  timezone: string;
  document_prefix: string | null;
  project_code_prefix: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  tax_id: string | null;
  description: string | null;
  date_format: string | null;
}

type FormData = {
  [K in Exclude<keyof Company, "id" | "status">]: string;
} & { status: "active" | "inactive" };

function toForm(c: Company): FormData {
  return {
    name: c.name,
    code: c.code,
    legal_name: c.legal_name ?? "",
    trading_name: c.trading_name ?? "",
    status: c.status ?? "active",
    base_currency: c.base_currency ?? "USD",
    timezone: c.timezone ?? "Asia/Phnom_Penh",
    document_prefix: c.document_prefix ?? "",
    project_code_prefix: c.project_code_prefix ?? "DCOS",
    logo_url: c.logo_url ?? "",
    address: c.address ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    website: c.website ?? "",
    tax_id: c.tax_id ?? "",
    description: c.description ?? "",
    date_format: c.date_format ?? DEFAULT_DATE_FORMAT_ID,
  };
}

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-hidden focus:border-primary";

export function CompanyProfilePage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [company, setCompany] = useState<Company | null>(null);
  const [form, setForm] = useState<FormData | null>(null);

  useEffect(() => {
    getCompany().then(({ data, error }) => {
      if (data) {
        setCompany(data as Company);
        setForm(toForm(data as Company));
      } else if (error?.code !== "PGRST116") {
        toast.error("Failed to load company profile");
      }
      setLoading(false);
    });
  }, []);

  const isDirty = useMemo(() => {
    if (!company || !form) return false;
    const saved = toForm(company);
    return (Object.keys(form) as (keyof FormData)[]).some((k) => form[k] !== saved[k]);
  }, [form, company]);

  function update<K extends keyof FormData>(field: K, value: FormData[K]) {
    setForm((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  async function handleSave() {
    if (!company || !form) return;
    const parsed = companyProfileSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the company profile");
      return;
    }
    setSaving(true);
    const payload = {
      ...parsed.data,
      logo_url: form.logo_url || null,
      address: form.address || null,
      phone: form.phone || null,
      email: form.email || null,
      website: form.website || null,
      date_format: form.date_format,
    };
    const { error } = await updateCompanyById(payload, company.id);
    if (error) {
      toast.error(error.message);
    } else {
      const next = { ...company, ...payload };
      setCompany(next);
      setForm(toForm(next));
      toast.success("Company profile updated");
    }
    setSaving(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!form) {
    return <p className="text-sm text-muted-foreground">No company record found.</p>;
  }

  return (
    <div className="max-w-2xl">
      <div className="rounded-lg border border-border">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold">Company information</h2>
          <Button onClick={handleSave} disabled={!isDirty || saving} size="sm">
            {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            <Save className="mr-1.5 h-3.5 w-3.5" />
            Save
          </Button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Company Name" required>
              <input value={form.name} onChange={(e) => update("name", e.target.value)} className={inputClass} />
            </Field>
            <Field label="Company code" required>
              <input
                value={form.code}
                onChange={(e) => update("code", e.target.value.toUpperCase())}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label="Legal name">
              <input
                value={form.legal_name}
                onChange={(e) => update("legal_name", e.target.value)}
                placeholder="As registered"
                className={inputClass}
              />
            </Field>
            <Field label="Trading Name">
              <input value={form.trading_name} onChange={(e) => update("trading_name", e.target.value)} className={inputClass} />
            </Field>
            <Field label="Tax ID / VAT TIN">
              <input value={form.tax_id} onChange={(e) => update("tax_id", e.target.value)} className={inputClass} />
            </Field>
            <Field label="Status" required>
              <select
                value={form.status}
                onChange={(e) => update("status", e.target.value as FormData["status"])}
                className={inputClass}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
          </div>
          <Field label="Description">
            <textarea
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
              rows={3}
              className={`${inputClass} resize-none`}
            />
          </Field>
          <div className="border-t border-border pt-4">
            <h3 className="text-sm font-medium text-muted-foreground mb-3">Numbering</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Document prefix">
                <input
                  value={form.document_prefix}
                  onChange={(e) => update("document_prefix", e.target.value.toUpperCase())}
                  placeholder="OPC"
                  className={`${inputClass} font-mono`}
                />
                <span className="mt-1 block text-xs text-muted-foreground">Starts company document codes, e.g. OPC-QS-TMP-001.</span>
              </Field>
              <Field label="Project ID prefix" required>
                <input
                  value={form.project_code_prefix}
                  onChange={(e) => update("project_code_prefix", e.target.value.toUpperCase())}
                  placeholder="DCOS"
                  className={`${inputClass} font-mono`}
                />
                <span className="mt-1 block text-xs text-muted-foreground">Starts project IDs, e.g. DCOS-2026-001.</span>
              </Field>
            </div>
          </div>
          <div className="border-t border-border pt-4">
            <h3 className="text-sm font-medium text-muted-foreground mb-3">Contact information</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Email">
                <input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} className={inputClass} />
              </Field>
              <Field label="Phone">
                <input value={form.phone} onChange={(e) => update("phone", e.target.value)} className={inputClass} />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Address">
                <textarea
                  value={form.address}
                  onChange={(e) => update("address", e.target.value)}
                  rows={2}
                  className={`${inputClass} resize-none`}
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Website">
                <input value={form.website} onChange={(e) => update("website", e.target.value)} className={inputClass} />
              </Field>
            </div>
          </div>
          <div className="border-t border-border pt-4">
            <Field label="Logo URL">
              <input
                value={form.logo_url}
                onChange={(e) => update("logo_url", e.target.value)}
                placeholder="https://example.com/logo.png"
                className={inputClass}
              />
            </Field>
          </div>
          <div className="border-t border-border pt-4">
            <h3 className="text-sm font-medium text-muted-foreground mb-3">Regional</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Base currency" required>
                <select value={form.base_currency} onChange={(e) => update("base_currency", e.target.value)} className={inputClass}>
                  {withCurrent(COMPANY_CURRENCIES, form.base_currency).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Time zone" required>
                <select value={form.timezone} onChange={(e) => update("timezone", e.target.value)} className={inputClass}>
                  {withCurrent(COMPANY_TIMEZONES, form.timezone).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Date format">
                <select value={form.date_format} onChange={(e) => update("date_format", e.target.value)} className={inputClass}>
                  {DATE_FORMAT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-muted-foreground">
                  Default date display across the app. Anyone can override this for themselves from the schedule&apos;s Columns menu.
                </span>
              </Field>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Keep a stored value selectable even when it is not in the short list. */
function withCurrent(options: readonly string[], current: string): string[] {
  return current && !options.includes(current) ? [current, ...options] : [...options];
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </span>
      {children}
    </label>
  );
}
