"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Building2, Users, FileType } from "lucide-react";
import { NamingCompanyAbbreviations } from "./naming-company-abbreviations";
import { NamingStakeholderAbbreviations } from "./naming-stakeholder-abbreviations";
import { NamingDocumentTypesSync } from "./naming-document-types-sync";

type SubTab = "companies" | "stakeholders" | "doctypes";

const subTabs: { id: SubTab; label: string; icon: typeof Building2 }[] = [
  { id: "companies", label: "Company abbreviations", icon: Building2 },
  { id: "stakeholders", label: "Stakeholder abbreviations", icon: Users },
  { id: "doctypes", label: "Document type sync", icon: FileType },
];

export function NamingConventionAdminPage() {
  const [subTab, setSubTab] = useState<SubTab>("companies");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Naming convention</h2>
          <p className="text-sm text-muted-foreground">
            Configure reference data for the DCOS Standard Naming Convention (DCOS-NCS-001)
          </p>
        </div>
      </div>
      <div className="flex gap-1 border-b border-border">
        {subTabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors relative",
                subTab === t.id
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
              {subTab === t.id && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />
              )}
            </button>
          );
        })}
      </div>
      {subTab === "companies" && <NamingCompanyAbbreviations />}
      {subTab === "stakeholders" && <NamingStakeholderAbbreviations />}
      {subTab === "doctypes" && <NamingDocumentTypesSync />}
    </div>
  );
}
