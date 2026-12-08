-- Migration: 20261208100000_plan_act_master_repoint_revoke_execute.sql
-- Remove the default EXECUTE grant on the trigger function plan_act_master_repoint_on_activate().
--
-- 20261104132926_core_activity_version_repoint.sql created it without revoking the default grant, so anon and
-- authenticated could execute it. A trigger function cannot be called directly (PostgreSQL raises "trigger
-- functions can only be called as triggers"), so there was no real exposure, but it failed the Planning release
-- check P0.6 (supabase/tests/planning_release_checks.test.sql: no Planning function executable by anon).
--
-- Triggers do not need EXECUTE for the user whose statement fires them: PostgreSQL checks EXECUTE only when the
-- trigger is created. trg_plan_act_master_repoint_on_activate on plan_act_masters keeps working unchanged.
--
-- Additive and idempotent: revoking a privilege that is already absent is a no-op.

revoke execute on function public.plan_act_master_repoint_on_activate() from public, anon, authenticated;
