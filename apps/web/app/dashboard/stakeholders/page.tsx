"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { FileText, Loader2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { StakeholderListPage } from "@/components/project/stakeholders/stakeholder-list-page";
import { TemplateListPage } from "@/components/project/stakeholders/template-list-page";

type StakeholderTab = "directory" | "templates";

const TABS: { id: StakeholderTab; label: string; icon: typeof Users }[] = [
  { id: "directory", label: "Stakeholder directory", icon: Users },
  { id: "templates", label: "Stakeholder templates", icon: FileText },
];

function StakeholdersPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [checking, setChecking] = useState(true);
  const activeTab: StakeholderTab = searchParams.get("tab") === "templates" ? "templates" : "directory";

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.push("/");
      } else {
        setChecking(false);
      }
    });
  }, [router]);

  if (checking) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  function switchTab(tab: StakeholderTab) {
    router.replace(tab === "templates" ? "/dashboard/stakeholders?tab=templates" : "/dashboard/stakeholders");
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 pt-4">
        <div className="flex gap-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className={cn(
                  "relative flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors",
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {t.label}
                {active && <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === "directory" ? (
        <StakeholderListPage />
      ) : (
        <div className="flex flex-col gap-6 p-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Stakeholder templates</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Create reusable templates with company placeholders and teams for quick project setup.
            </p>
          </div>
          <TemplateListPage />
        </div>
      )}
    </div>
  );
}

export default function StakeholdersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <StakeholdersPageContent />
    </Suspense>
  );
}
