"use client";

import { useEffect, useState } from "react";
import { countMobileDeviceRegistrations, countMobileDeviceRegistrationsWithIsActive, countMobileSyncQueueWithStatusPending, countMobileSyncSessionsByStartedAtFrom } from "@/lib/mobile/mobile-queries";
import { Loader2, Smartphone, RefreshCw, CheckCircle, AlertTriangle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function MobileDashboardPage() {
  const [stats, setStats] = useState({ devices: 0, activeDevices: 0, pendingSync: 0, recentSessions: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      countMobileDeviceRegistrations(),
      countMobileDeviceRegistrationsWithIsActive(),
      countMobileSyncQueueWithStatusPending(),
      countMobileSyncSessionsByStartedAtFrom(new Date(Date.now() - 86400000).toISOString()),
    ]).then(([d, a, q, s]) => {
      setStats({
        devices: d.count ?? 0,
        activeDevices: a.count ?? 0,
        pendingSync: q.count ?? 0,
        recentSessions: s.count ?? 0,
      });
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Mobile field application</h1>
        <p className="text-sm text-muted-foreground">Device management, sync status, and offline infrastructure</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-info-soft text-text-link">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.devices}</p>
              <p className="text-xs text-muted-foreground">Registered devices</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-status-ontrack-bg text-status-ontrack-fg">
              <CheckCircle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.activeDevices}</p>
              <p className="text-xs text-muted-foreground">Active devices</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-status-atrisk-bg text-status-atrisk-fg">
              <RefreshCw className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.pendingSync}</p>
              <p className="text-xs text-muted-foreground">Pending sync items</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-trade-finishes/10 text-trade-finishes">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.recentSessions}</p>
              <p className="text-xs text-muted-foreground">Syncs (24h)</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="rounded-lg border border-border px-6 py-12 text-center text-sm text-muted-foreground">
        <Smartphone className="mx-auto h-12 w-12 mb-3 text-muted-foreground/50" />
        <p className="font-semibold mb-1">Mobile field app infrastructure ready</p>
        <p>Sync tables, device registration, and conflict resolution are set up.</p>
        <p className="text-xs mt-2">The mobile app client connects via the REST API using the sync queue protocol.</p>
      </div>
    </div>
  );
}
