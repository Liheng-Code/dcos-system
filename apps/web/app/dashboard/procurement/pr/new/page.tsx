"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Loader2 } from "lucide-react";
import { PRForm } from "@/components/procurement/pr-form";

type Search = { [key: string]: string | string[] | undefined };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** ?project=&package=&task=&required= come from "Raise PR" on the Package Plan (core review G7). */
export default function NewPRPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = use(searchParams);
  const prefill = { projectId: one(sp.project), packageId: one(sp.package), taskId: one(sp.task), requiredDate: one(sp.required) };
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) { router.push("/"); return; }
      setChecking(false);
    });
  }, [router]);

  if (checking) return <div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return <PRForm prefill={prefill} />;
}
