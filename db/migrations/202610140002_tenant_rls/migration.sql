-- Row level security is defense in depth on top of API tenant scoping.
-- Each tenant query runs inside a transaction setting app.current_tenant.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'Student','LearningActivity','AcademicPeriod','Course','AcademicGroup','Enrollment',
    'AlertRule','AcademicAlert','Intervention','AuditLog'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("institutionId" = nullif(current_setting(''app.current_tenant'', true), '''')::uuid) WITH CHECK ("institutionId" = nullif(current_setting(''app.current_tenant'', true), '''')::uuid)',
      table_name
    );
  END LOOP;
END $$;

ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Membership" FORCE ROW LEVEL SECURITY;
CREATE POLICY membership_scope ON "Membership"
  USING (
    "institutionId" = nullif(current_setting('app.current_tenant', true), '')::uuid
    OR "userId" = nullif(current_setting('app.current_user', true), '')::uuid
  )
  WITH CHECK (
    "institutionId" = nullif(current_setting('app.current_tenant', true), '')::uuid
    OR "userId" = nullif(current_setting('app.current_user', true), '')::uuid
  );
