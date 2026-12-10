-- Overtime is written only by the server, which checks who is asking and which step the
-- request is at. Signed-in users could write these tables directly: create a request already
-- approved, add OT records, and forge audit entries and notifications.

drop policy if exists "Employees can create their own OT requests" on public.overtime_requests;
drop policy if exists "Employees can update their own draft OT requests" on public.overtime_requests;
drop policy if exists "HR can update any OT request" on public.overtime_requests;
drop policy if exists "Approvers can update their own pending approvals" on public.overtime_approvals;
drop policy if exists "System can insert audit log entries" on public.overtime_audit_log;
drop policy if exists "System can insert notifications" on public.overtime_notifications;
drop policy if exists "Users can create own OT records" on public.overtime_records;
drop policy if exists "HR Manager can approve OT" on public.overtime_records;
