"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ModuleSettingsProvider } from "@/contexts/module-settings-context";
import { ProjectProvider } from "@/components/dashboard/project-context";
import { TaskAlertsProvider } from "@/components/dashboard/task-alerts-provider";
import { ModuleHub } from "@/components/dashboard/module-hub";
import { ModuleWorkflow } from "@/components/dashboard/module-workflow";
import { ModuleMyWork } from "@/components/dashboard/module-my-work";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const HUB_VIEWS = ["all", "workflow", "mywork"] as const;
type HubView = (typeof HUB_VIEWS)[number];
import { UserMenu } from "@/components/dashboard/user-menu";

const WELCOME_TEXT = "Welcome to Digital Construction Operating System (DCOS)";
const TYPE_SPEED_MS = 32;
const IDLE_BEFORE_DELETE_MS = 6000;
const PAUSE_BEFORE_RETYPE_MS = 600;

type TypePhase = "typing" | "idle" | "deleting";

function TypewriterTitle() {
  const [count, setCount] = useState(0);
  const [phase, setPhase] = useState<TypePhase>("typing");
  const full = count >= WELCOME_TEXT.length;

  useEffect(() => {
    let t: number;
    if (phase === "typing") {
      if (full) {
        t = window.setTimeout(() => setPhase("idle"), 400);
      } else {
        t = window.setTimeout(() => setCount((c) => c + 1), TYPE_SPEED_MS);
      }
    } else if (phase === "idle") {
      t = window.setTimeout(() => setPhase("deleting"), IDLE_BEFORE_DELETE_MS);
    } else {
      if (count === 0) {
        t = window.setTimeout(() => setPhase("typing"), PAUSE_BEFORE_RETYPE_MS);
      } else {
        t = window.setTimeout(() => setCount((c) => c - 1), TYPE_SPEED_MS);
      }
    }
    return () => window.clearTimeout(t);
  }, [phase, count, full]);

  const textClass =
    "whitespace-nowrap font-display text-xl font-bold tracking-tight text-text-strong sm:text-2xl md:text-3xl";

  return (
    <div className="relative flex min-w-0 max-w-full justify-center overflow-hidden">
      <h1 className={`${textClass} invisible`}>{WELCOME_TEXT}</h1>
      <div className="absolute inset-0 flex items-center justify-center">
        <h1 className={textClass}>{WELCOME_TEXT.slice(0, count)}</h1>
        <span
          aria-hidden="true"
          className="ml-1 inline-block h-[1.1em] w-[3px] animate-pulse rounded-[1px] bg-action-primary"
        />
      </div>
    </div>
  );
}

export default function ModulesPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  // Always opens on "All modules"; the other tabs are one click away.
  const [view, setView] = useState<HubView>("all");
  const changeView = (next: unknown) => {
    if (typeof next !== "string" || !(HUB_VIEWS as readonly string[]).includes(next)) return;
    setView(next as HubView);
  };

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ error }) => {
      if (error) {
        router.push("/");
        return;
      }
      setChecking(false);
    });
  }, [router]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <ModuleSettingsProvider>
      <ProjectProvider>
        <TaskAlertsProvider>
          <div className="relative min-h-screen bg-background">
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div
                className="absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, var(--line-hairline) 1px, transparent 1px), linear-gradient(to bottom, var(--line-hairline) 1px, transparent 1px)",
                  backgroundSize: "48px 48px",
                }}
              />
            </div>

            <header className="relative z-10 grid h-24 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-border bg-card/85 px-6 backdrop-blur-sm sm:h-28 md:px-10">
              <div className="flex items-center gap-2">
                <img src="/dcos-mark.png" alt="" className="h-10 w-10 object-contain" />
                <span className="text-lg font-semibold tracking-tight text-text-strong">DCOS</span>
              </div>

              <div className="flex min-w-0 flex-col items-center justify-center self-stretch py-2">
                <TypewriterTitle />
              </div>

              <div className="flex items-center justify-end">
                <UserMenu />
              </div>
            </header>

            <div className="relative z-10 flex flex-col items-center px-6 pt-8 text-center md:px-10">
              <p className="max-w-2xl text-sm text-text-muted md:text-base">
                Select a module to open its workspace. The navigation panel appears once you enter
                a module.
              </p>
            </div>

            <main className="relative z-10 w-full px-6 pb-10 pt-6 md:px-10">
              <Tabs value={view} onValueChange={changeView} className="gap-6">
                <TabsList className="self-center">
                  <TabsTrigger value="all">All modules</TabsTrigger>
                  <TabsTrigger value="workflow">By workflow</TabsTrigger>
                <TabsTrigger value="mywork">My work</TabsTrigger>
                </TabsList>
                <TabsContent value="all">
                  <ModuleHub />
                </TabsContent>
                <TabsContent value="workflow">
                  <ModuleWorkflow />
                </TabsContent>
              <TabsContent value="mywork">
                {view === "mywork" && <ModuleMyWork />}
              </TabsContent>
              </Tabs>
            </main>
          </div>
        </TaskAlertsProvider>
      </ProjectProvider>
    </ModuleSettingsProvider>
  );
}
