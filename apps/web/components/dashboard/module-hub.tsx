"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { useModuleSettings } from "@/contexts/module-settings-context";
import { useProject } from "@/components/dashboard/project-context";
import { createClient } from "@/lib/supabase/client";
import { HUB_MODULES } from "@/lib/modules/registry";
import { getProfileById } from "@/lib/dashboard/dashboard-queries";
import type { ModuleManifest } from "@/lib/modules/types";

/** Modules this user may open, in hub order, and the link for each. Shared by every hub view. */
export function useHubModules(): {
  loading: boolean;
  modules: ModuleManifest[];
  hrefFor: (manifest: ModuleManifest) => string;
} {
  const { isModuleVisible, loading: modulesLoading } = useModuleSettings();
  const { selectedProject } = useProject();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      getProfileById(data.user.id, "role")
        .then(({ data: profile }) => {
          if (profile) setIsAdmin(profile.role === "admin");
        });
    });
  }, []);

  const isPrecontract = selectedProject?.project_type === "tender";

  const modules = HUB_MODULES.filter((manifest) => {
    if (!isModuleVisible(manifest.key)) return false;
    if (manifest.hub.adminOnly && !isAdmin) return false;
    return true;
  });
  const hrefFor = (manifest: ModuleManifest) =>
    isPrecontract && manifest.hub.precontractHref ? manifest.hub.precontractHref : manifest.hub.href;

  return { loading: modulesLoading, modules, hrefFor };
}

export function HubLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

export function ModuleHub() {
  const { loading, modules: visibleModules, hrefFor } = useHubModules();
  if (loading) return <HubLoading />;

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {visibleModules.map((manifest) => {
        const card = manifest.hub;
        const href = hrefFor(manifest);
        const Icon = card.icon;
        return (
          <Link
            key={manifest.key}
            href={href}
            className="group relative flex flex-col overflow-hidden rounded-lg border border-line-hairline bg-surface-card p-5 shadow-ds-1 transition-shadow duration-[90ms] hover:shadow-ds-2"
          >
            {/* Modules are categories, not status: one neutral tile, monochrome icon. */}
            <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-md ${card.gradient}`}>
              <Icon className="h-5 w-5 text-text-body" />
            </div>
            <h3 className="font-display text-base font-semibold text-text-strong">{card.title}</h3>
            <p className="mt-1.5 flex-1 text-sm leading-relaxed text-text-muted">
              {card.description}
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-text-link group-hover:text-text-link-hover">
              Open module
              <ArrowRight className="h-4 w-4" />
            </span>
          </Link>
        );
      })}
    </div>
  );
}
