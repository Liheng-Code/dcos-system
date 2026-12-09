import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const { alerts } = vi.hoisted(() => ({ alerts: vi.fn() }));
vi.mock("@/lib/task-alerts", () => ({ createTaskAlert: alerts }));

import {
  canMonitorTeam,
  canPlanTeam,
  canViewDepartmentTasks,
  resolveViewer,
  type TaskViewer,
} from "../task-scope";
import { assignTaskToProfile } from "../project/tasks/assign-task";

type Op = [string, unknown[]];
type Resp = { data: unknown; error: { message: string } | null };
type Ops = Op[];

interface Handlers {
  user?: { id: string } | null;
  rpc?: Record<string, (args: unknown) => Resp>;
  table?: Record<string, (ops: Ops) => Resp>;
}

function makeSupabase(handlers: Handlers) {
  const calls: { table?: string; rpc?: string; ops: Ops }[] = [];

  function chain(table: string) {
    const ops: Ops = [];
    const call = { table, ops };
    calls.push(call);
    const self: Record<string, unknown> = {};
    for (const op of [
      "select", "eq", "neq", "in", "order", "limit", "range",
      "update", "insert", "upsert", "delete", "or", "not", "gte",
    ]) {
      self[op] = (...a: unknown[]) => {
        ops.push([op, a]);
        return self;
      };
    }
    const resolve = (): Resp => handlers.table?.[table]?.(ops) ?? { data: null, error: null };
    self.maybeSingle = () => Promise.resolve(resolve());
    self.single = () => Promise.resolve(resolve());
    self.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve(resolve()).then(res, rej);
    return self;
  }

  const db = {
    auth: {
      getUser: async () => ({ data: { user: handlers.user ?? null }, error: null }),
    },
    rpc: (name: string, args: unknown) => {
      calls.push({ rpc: name, ops: [] });
      return Promise.resolve(handlers.rpc?.[name]?.(args) ?? { data: null, error: null });
    },
    from: (table: string) => chain(table),
  };

  return { db: db as unknown as SupabaseClient, calls };
}

const hasEq = (ops: Ops, field: string) =>
  ops.some(([op, a]) => op === "eq" && a[0] === field);
const selectOf = (ops: Ops) =>
  (ops.find(([op]) => op === "select")?.[1][0] as string | undefined) ?? "";

// L4 (Department Manager) task_management permissions, as seeded in the DB:
// plan_team.edit, view_department.view, update_progress.edit — but no approve_task.
const L4_TASK_PERMISSIONS = [
  { role_code: "L4", module: "task_management", action: "plan_team", view: false, edit: true, approve: false, reject: false },
  { role_code: "L4", module: "task_management", action: "view_department", view: true, edit: false, approve: false, reject: false },
  { role_code: "L4", module: "task_management", action: "update_progress", view: false, edit: true, approve: false, reject: false },
];

function permissionStubs() {
  return {
    rpc: { my_role_codes: () => ({ data: ["L4"], error: null }) },
    table: {
      roles: () => ({ data: [{ code: "L4", name: "Department Manager" }], error: null }),
      role_permissions: () => ({ data: L4_TASK_PERMISSIONS, error: null }),
    },
  };
}

function viewer(overrides: Partial<TaskViewer> = {}): TaskViewer {
  const permissions = new Map(
    L4_TASK_PERMISSIONS.map((p) => [`${p.module}__${p.action}`, p]),
  ) as unknown as TaskViewer["permissions"]["permissions"];
  return {
    userId: "u-tangkea",
    fullName: "Tangkea",
    departmentId: "con",
    departmentName: "Construction",
    isDeptHead: true,
    managedDepartmentIds: ["con", "con-child"],
    permissions: {
      roles: [{ code: "L4", name: "Department Manager" }],
      permissions,
    } as unknown as TaskViewer["permissions"],
    ...overrides,
  };
}

beforeEach(() => alerts.mockClear());

describe("Tangkea as Structural (CON) department manager", () => {
  it("sees and can manage the team when linked to a department and set as its head", () => {
    const tangkea = viewer();
    expect(canPlanTeam(tangkea)).toBe(true);
    expect(canViewDepartmentTasks(tangkea)).toBe(true);
    expect(canMonitorTeam(tangkea)).toBe(true);
  });

  it("hides the Team tab when the profile has no department and is not a head", () => {
    const unlinked = viewer({ departmentId: null, departmentName: null, isDeptHead: false, managedDepartmentIds: [] });
    expect(canPlanTeam(unlinked)).toBe(true); // L4 still has plan_team.edit...
    expect(canViewDepartmentTasks(unlinked)).toBe(false); // ...but no department to scope to
    expect(canMonitorTeam(unlinked)).toBe(false);
  });

  it("cannot plan the team when the role lacks plan_team.edit", () => {
    const noPlan = viewer({
      permissions: { roles: [], permissions: new Map() } as unknown as TaskViewer["permissions"],
    });
    expect(canPlanTeam(noPlan)).toBe(false);
    expect(canMonitorTeam(noPlan)).toBe(false);
  });
});

describe("resolveViewer", () => {
  it("marks Tangkea as dept head, names the department and expands child departments", async () => {
    const { db } = makeSupabase({
      user: { id: "u-tangkea" },
      rpc: permissionStubs().rpc,
      table: {
        ...permissionStubs().table,
        profiles: () => ({ data: { id: "u-tangkea", full_name: "Tangkea", department_id: "con" }, error: null }),
        departments: (ops) => {
          if (selectOf(ops).includes("department_name")) return { data: { department_name: "Construction" }, error: null };
          if (hasEq(ops, "department_head")) return { data: [{ id: "con", parent_id: null }], error: null };
          return { data: [{ id: "con", parent_id: null }, { id: "con-child", parent_id: "con" }], error: null };
        },
      },
    });

    const result = await resolveViewer(db);
    expect(result).not.toBeNull();
    expect(result).toMatchObject({
      userId: "u-tangkea",
      fullName: "Tangkea",
      departmentId: "con",
      departmentName: "Construction",
      isDeptHead: true,
    });
    expect([...(result?.managedDepartmentIds ?? [])].sort()).toEqual(["con", "con-child"]);
    expect(canMonitorTeam(result)).toBe(true);
  });

  it("returns no capabilities when the user is unlinked and not a head", async () => {
    const { db } = makeSupabase({
      user: { id: "u-tangkea" },
      rpc: permissionStubs().rpc,
      table: {
        ...permissionStubs().table,
        profiles: () => ({ data: { id: "u-tangkea", full_name: "Tangkea", department_id: null }, error: null }),
        departments: () => ({ data: [], error: null }),
      },
    });

    const result = await resolveViewer(db);
    expect(result).toMatchObject({ departmentId: null, departmentName: null, isDeptHead: false, managedDepartmentIds: [] });
    expect(canViewDepartmentTasks(result)).toBe(false);
    expect(canMonitorTeam(result)).toBe(false);
  });
});

describe("assignTaskToProfile", () => {
  const kosal = { id: "u-kosal", full_name: "Kosal" };
  const actor = { id: "u-tangkea", name: "Tangkea" };
  const dates = { start: "2026-11-03", end: "2026-11-07" };

  function makeAssignSupabase() {
    let auditSeq = 0;
    return makeSupabase({
      table: {
        wbs_tasks: (ops) => {
          if (ops[0]?.[0] === "update") return { data: null, error: null };
          return { data: { task_code: "TEST-TKG-001", task_name: "Structural - Column Reinforcement" }, error: null };
        },
        wbs_audit_log: () => ({ data: { id: `audit-${++auditSeq}` }, error: null }),
      },
    });
  }

  it("assigns an unassigned task to Kosal and raises a task_assigned alert", async () => {
    const { db, calls } = makeAssignSupabase();
    await assignTaskToProfile(
      db,
      { id: "t1", project_id: "p1", wbs_node_id: "n1", owner_id: null, owner_name: null, start_date: null, end_date: null },
      kosal,
      actor,
      dates,
    );

    const update = calls.find((c) => c.table === "wbs_tasks" && c.ops[0]?.[0] === "update");
    const payload = update?.ops[0]?.[1]?.[0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      owner_id: "u-kosal",
      owner_name: "Kosal",
      status: "assigned",
      assigned_by: "u-tangkea",
      start_date: "2026-11-03",
      end_date: "2026-11-07",
    });
    expect(typeof payload.assigned_at).toBe("string");

    expect(alerts).toHaveBeenCalledTimes(1);
    expect(alerts.mock.calls[0][1]).toMatchObject({
      recipientId: "u-kosal",
      actorId: "u-tangkea",
      alertType: "task_assigned",
      title: "Task assigned to you",
    });
  });

  it("raises a task_reassigned alert when the task already had an owner", async () => {
    const { db } = makeAssignSupabase();
    await assignTaskToProfile(
      db,
      { id: "t2", project_id: "p1", wbs_node_id: "n1", owner_id: "u-dara", owner_name: "Dara", start_date: null, end_date: null },
      kosal,
      actor,
      dates,
    );
    expect(alerts.mock.calls[0][1]).toMatchObject({ alertType: "task_reassigned", title: "Task reassigned to you" });
  });

  it("does not re-flag status or alert when assigning to the same owner", async () => {
    const { db, calls } = makeAssignSupabase();
    await assignTaskToProfile(
      db,
      { id: "t3", project_id: "p1", wbs_node_id: "n1", owner_id: "u-kosal", owner_name: "Kosal", start_date: "2026-11-03", end_date: "2026-11-07" },
      kosal,
      actor,
      dates,
    );
    const update = calls.find((c) => c.table === "wbs_tasks" && c.ops[0]?.[0] === "update");
    const payload = update?.ops[0]?.[1]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("status");
    expect(payload).not.toHaveProperty("assigned_by");
    expect(alerts).not.toHaveBeenCalled();
  });
});
