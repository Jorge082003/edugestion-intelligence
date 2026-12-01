CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'ADMIN', 'COORDINATOR', 'TUTOR', 'VIEWER');
CREATE TYPE "AlertPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');
CREATE TYPE "InterventionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'CANCELLED');

CREATE TABLE "Institution" (
  "id" UUID NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL,
  "country" TEXT NOT NULL DEFAULT 'CO', "timezone" TEXT NOT NULL DEFAULT 'America/Bogota',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Institution_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "User" (
  "id" UUID NOT NULL, "email" TEXT NOT NULL, "name" TEXT NOT NULL, "passwordHash" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Membership" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "userId" UUID NOT NULL,
  "role" "MembershipRole" NOT NULL DEFAULT 'TUTOR', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Student" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "externalCode" TEXT, "fullName" TEXT NOT NULL,
  "email" TEXT, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "Student_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "LearningActivity" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "studentId" UUID NOT NULL,
  "title" TEXT NOT NULL, "dueAt" TIMESTAMP(3), "submittedAt" TIMESTAMP(3), "grade" DECIMAL(4,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LearningActivity_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AcademicPeriod" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "name" TEXT NOT NULL, "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3), "isCurrent" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AcademicPeriod_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Course" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "name" TEXT NOT NULL, "code" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AcademicGroup" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "courseId" UUID NOT NULL, "name" TEXT NOT NULL,
  "tutorUserId" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AcademicGroup_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Enrollment" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "studentId" UUID NOT NULL, "groupId" UUID NOT NULL,
  "periodId" UUID NOT NULL, "averageGrade" DECIMAL(4,2), "attendancePct" DECIMAL(5,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AlertRule" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "key" TEXT NOT NULL, "label" TEXT NOT NULL,
  "threshold" DECIMAL(7,2) NOT NULL, "enabled" BOOLEAN NOT NULL DEFAULT true,
  "priority" "AlertPriority" NOT NULL DEFAULT 'MEDIUM',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AcademicAlert" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "studentId" UUID NOT NULL, "ruleKey" TEXT NOT NULL,
  "reason" TEXT NOT NULL, "explanation" TEXT NOT NULL, "priority" "AlertPriority" NOT NULL DEFAULT 'MEDIUM',
  "status" "AlertStatus" NOT NULL DEFAULT 'OPEN', "assignedToId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  "closedAt" TIMESTAMP(3), CONSTRAINT "AcademicAlert_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Intervention" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "studentId" UUID NOT NULL, "alertId" UUID,
  "ownerUserId" UUID NOT NULL, "action" TEXT NOT NULL, "notes" TEXT, "followUpAt" TIMESTAMP(3),
  "outcome" TEXT, "status" "InterventionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Intervention_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AuditLog" (
  "id" UUID NOT NULL, "institutionId" UUID NOT NULL, "actorUserId" UUID, "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL, "entityId" TEXT, "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Institution_slug_key" ON "Institution"("slug");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Membership_institutionId_userId_key" ON "Membership"("institutionId", "userId");
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");
CREATE INDEX "Membership_institutionId_role_idx" ON "Membership"("institutionId", "role");
CREATE UNIQUE INDEX "Student_institutionId_externalCode_key" ON "Student"("institutionId", "externalCode");
CREATE INDEX "Student_institutionId_fullName_idx" ON "Student"("institutionId", "fullName");
CREATE INDEX "Student_institutionId_email_idx" ON "Student"("institutionId", "email");
CREATE UNIQUE INDEX "Student_institutionId_id_key" ON "Student"("institutionId", "id");
CREATE INDEX "LearningActivity_institutionId_studentId_submittedAt_dueAt_idx" ON "LearningActivity"("institutionId", "studentId", "submittedAt", "dueAt");
CREATE UNIQUE INDEX "LearningActivity_institutionId_id_key" ON "LearningActivity"("institutionId", "id");
CREATE UNIQUE INDEX "AcademicPeriod_institutionId_name_key" ON "AcademicPeriod"("institutionId", "name");
CREATE INDEX "AcademicPeriod_institutionId_isCurrent_idx" ON "AcademicPeriod"("institutionId", "isCurrent");
CREATE UNIQUE INDEX "AcademicPeriod_institutionId_id_key" ON "AcademicPeriod"("institutionId", "id");
CREATE UNIQUE INDEX "Course_institutionId_code_key" ON "Course"("institutionId", "code");
CREATE INDEX "Course_institutionId_name_idx" ON "Course"("institutionId", "name");
CREATE UNIQUE INDEX "Course_institutionId_id_key" ON "Course"("institutionId", "id");
CREATE UNIQUE INDEX "AcademicGroup_institutionId_courseId_name_key" ON "AcademicGroup"("institutionId", "courseId", "name");
CREATE INDEX "AcademicGroup_institutionId_tutorUserId_idx" ON "AcademicGroup"("institutionId", "tutorUserId");
CREATE UNIQUE INDEX "AcademicGroup_institutionId_id_key" ON "AcademicGroup"("institutionId", "id");
CREATE UNIQUE INDEX "Enrollment_institutionId_studentId_groupId_periodId_key" ON "Enrollment"("institutionId", "studentId", "groupId", "periodId");
CREATE INDEX "Enrollment_institutionId_periodId_averageGrade_idx" ON "Enrollment"("institutionId", "periodId", "averageGrade");
CREATE INDEX "Enrollment_institutionId_groupId_idx" ON "Enrollment"("institutionId", "groupId");
CREATE UNIQUE INDEX "AcademicAlert_institutionId_id_key" ON "AcademicAlert"("institutionId", "id");
CREATE UNIQUE INDEX "AlertRule_institutionId_key_key" ON "AlertRule"("institutionId", "key");
CREATE INDEX "AcademicAlert_institutionId_status_priority_createdAt_idx" ON "AcademicAlert"("institutionId", "status", "priority", "createdAt");
CREATE INDEX "AcademicAlert_institutionId_studentId_idx" ON "AcademicAlert"("institutionId", "studentId");
CREATE INDEX "Intervention_institutionId_status_followUpAt_idx" ON "Intervention"("institutionId", "status", "followUpAt");
CREATE INDEX "Intervention_institutionId_studentId_createdAt_idx" ON "Intervention"("institutionId", "studentId", "createdAt");
CREATE INDEX "AuditLog_institutionId_createdAt_idx" ON "AuditLog"("institutionId", "createdAt");
CREATE INDEX "AuditLog_institutionId_entityType_entityId_idx" ON "AuditLog"("institutionId", "entityType", "entityId");

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Student" ADD CONSTRAINT "Student_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LearningActivity" ADD CONSTRAINT "LearningActivity_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LearningActivity" ADD CONSTRAINT "LearningActivity_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicPeriod" ADD CONSTRAINT "AcademicPeriod_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Course" ADD CONSTRAINT "Course_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicGroup" ADD CONSTRAINT "AcademicGroup_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicGroup" ADD CONSTRAINT "AcademicGroup_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicGroup" ADD CONSTRAINT "AcademicGroup_tenant_course_fkey" FOREIGN KEY ("institutionId", "courseId") REFERENCES "Course"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LearningActivity" ADD CONSTRAINT "LearningActivity_tenant_student_fkey" FOREIGN KEY ("institutionId", "studentId") REFERENCES "Student"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "AcademicGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "AcademicPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_tenant_student_fkey" FOREIGN KEY ("institutionId", "studentId") REFERENCES "Student"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_tenant_group_fkey" FOREIGN KEY ("institutionId", "groupId") REFERENCES "AcademicGroup"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_tenant_period_fkey" FOREIGN KEY ("institutionId", "periodId") REFERENCES "AcademicPeriod"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicAlert" ADD CONSTRAINT "AcademicAlert_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicAlert" ADD CONSTRAINT "AcademicAlert_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicAlert" ADD CONSTRAINT "AcademicAlert_tenant_student_fkey" FOREIGN KEY ("institutionId", "studentId") REFERENCES "Student"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "AcademicAlert"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_tenant_student_fkey" FOREIGN KEY ("institutionId", "studentId") REFERENCES "Student"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_tenant_alert_fkey" FOREIGN KEY ("institutionId", "alertId") REFERENCES "AcademicAlert"("institutionId", "id") ON UPDATE CASCADE;
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
