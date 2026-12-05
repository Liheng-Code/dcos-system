import { NextRequest, NextResponse } from "next/server";
import { createUserClient } from "@/lib/supabase/server";
import { auditEventsQuerySchema } from "@/lib/audit/audit-events";
import { canViewAuditEvents, listAuditEvents } from "@/lib/audit/audit-events-service";

// GET /api/admin/audit-events: the WP1 central audit log, newest first, filtered and paged.
// Read with the user's own client, so row-level security on audit_events applies as well as the check below.
export async function GET(request: NextRequest) {
  const client = await createUserClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const parsed = auditEventsQuerySchema.safeParse(Object.fromEntries(searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid filter", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    if (!(await canViewAuditEvents(client))) {
      return NextResponse.json({ error: "You do not have permission to view the audit log.", code: "AUDIT_FORBIDDEN" }, { status: 403 });
    }
    const page = await listAuditEvents(client, parsed.data);
    return NextResponse.json(page, { status: 200 });
  } catch (err) {
    console.error("[admin/audit-events] unexpected error:", err);
    return NextResponse.json({ error: "Could not load the audit log." }, { status: 500 });
  }
}
