import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, MembershipRole, AlertPriority, AlertStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const { Pool } = pg;
const required = ['DATABASE_URL', 'JWT_SECRET'];
for (const key of required) if (!process.env[key]) throw new Error(`${key} no está configurado.`);
if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET debe tener al menos 32 caracteres.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX || 10), ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
const app = express();
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:8080,http://localhost:8888,http://localhost:5173').split(',').map(x => x.trim());
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin(origin, cb) { if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) return cb(null, true); return cb(new Error('Origen no permitido')); }, credentials: false }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }));

const slugify = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'institucion';
const tokenFor = (user, membership) => jwt.sign({ sub: user.id, tenant: membership.institutionId, role: membership.role }, process.env.JWT_SECRET, { expiresIn: '12h', issuer: 'edugestion-api', audience: 'edugestion-app' });
const safeUser = (user, membership) => ({ id: user.id, name: user.name, email: user.email, role: membership.role, institutionId: membership.institutionId, institutionName: membership.institution.name });
const auth = (req, res, next) => {
  const value = req.get('authorization') || '';
  try {
    if (!value.startsWith('Bearer ')) return res.status(401).json({ error: 'Inicia sesión para continuar.' });
    const claims = jwt.verify(value.slice(7), process.env.JWT_SECRET, { issuer: 'edugestion-api', audience: 'edugestion-app' });
    if (typeof claims === 'string' || !claims.sub || !claims.tenant || !claims.role) throw new Error('invalid claims');
    req.user = { id: claims.sub, institutionId: claims.tenant, role: claims.role };
    next();
  } catch { res.status(401).json({ error: 'La sesión no es válida o expiró.' }); }
};
const roles = (...allowed) => (req, res, next) => allowed.includes(req.user.role) ? next() : res.status(403).json({ error: 'Tu rol no permite realizar esta acción.' });
const tenant = (req, fn) => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT set_config('app.current_tenant', ${req.user.institutionId}, true)`;
  await tx.$queryRaw`SELECT set_config('app.current_user', ${req.user.id}, true)`;
  return fn(tx);
}, { maxWait: 5000, timeout: 15000 });
const audit = (tx, req, action, entityType, entityId, metadata = undefined) => tx.auditLog.create({ data: { institutionId: req.user.institutionId, actorUserId: req.user.id, action, entityType, entityId, metadata } });
const validEmail = value => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
const own = (value, max = 160) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const asNumber = value => value === null || value === undefined || value === '' ? null : Number(value);

app.get('/api/health', async (_req, res) => {
  try { await prisma.$queryRaw`SELECT 1`; res.json({ status: 'ok', service: 'edugestion-api' }); }
  catch { res.status(503).json({ status: 'unavailable' }); }
});

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { institutionName, name, email, password } = req.body || {};
    if (!own(institutionName, 120) || !own(name, 120) || !validEmail(email) || typeof password !== 'string' || password.length < 12 || password.length > 128) return res.status(400).json({ error: 'Completa institución, nombre, correo y contraseña de mínimo 12 caracteres.' });
    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    const created = await prisma.$transaction(async tx => {
      const institution = await tx.institution.create({ data: { name: institutionName.trim(), slug: `${slugify(institutionName)}-${randomUUID().slice(0, 8)}` } });
      const user = await tx.user.create({ data: { email: normalizedEmail, name: name.trim(), passwordHash } });
      await tx.$queryRaw`SELECT set_config('app.current_user', ${user.id}, true)`;
      const membership = await tx.membership.create({ data: { institutionId: institution.id, userId: user.id, role: MembershipRole.OWNER }, include: { institution: true } });
      await tx.$queryRaw`SELECT set_config('app.current_tenant', ${institution.id}, true)`;
      await tx.academicPeriod.create({ data: { institutionId: institution.id, name: 'Periodo actual', isCurrent: true } });
      await tx.alertRule.createMany({ data: [
        { institutionId: institution.id, key: 'attendance_below', label: 'Inasistencia recurrente', threshold: 75, priority: AlertPriority.HIGH },
        { institutionId: institution.id, key: 'grade_below', label: 'Rendimiento bajo', threshold: 3, priority: AlertPriority.MEDIUM },
        { institutionId: institution.id, key: 'pending_activities', label: 'Actividades pendientes', threshold: 3, priority: AlertPriority.MEDIUM }
      ] });
      return { user, membership };
    });
    res.status(201).json({ token: tokenFor(created.user, created.membership), user: safeUser(created.user, created.membership) });
  } catch (error) { next(error); }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password, institutionId } = req.body || {};
    if (!validEmail(email) || typeof password !== 'string') return res.status(400).json({ error: 'Correo o contraseña inválidos.' });
    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user?.isActive || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    const memberships = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT set_config('app.current_user', ${user.id}, true)`;
      return tx.membership.findMany({ where: { userId: user.id }, include: { institution: true }, orderBy: { createdAt: 'asc' } });
    });
    const membership = institutionId ? memberships.find(x => x.institutionId === institutionId) : memberships[0];
    if (!membership) return res.status(403).json({ error: 'Esta cuenta no tiene acceso a esa institución.' });
    res.json({ token: tokenFor(user, membership), user: safeUser(user, membership) });
  } catch (error) { next(error); }
});

app.use('/api', auth);
app.get('/api/me', async (req, res, next) => { try {
  const data = await tenant(req, async tx => tx.membership.findFirst({ where: { userId: req.user.id, institutionId: req.user.institutionId }, include: { user: true, institution: true } }));
  if (!data) return res.status(403).json({ error: 'Membresía institucional no encontrada.' });
  res.json({ user: safeUser(data.user, data) });
} catch (e) { next(e); } });

app.get('/api/users', roles('OWNER', 'ADMIN', 'COORDINATOR'), async (req, res, next) => { try {
  const items = await tenant(req, async tx => {
    const memberships = await tx.membership.findMany({ where: { institutionId: req.user.institutionId }, include: { user: { select: { id: true, name: true, email: true, isActive: true } } }, orderBy: { createdAt: 'asc' } });
    return memberships.map(m => ({ ...m.user, role: m.role, membershipId: m.id }));
  });
  res.json({ items });
} catch (e) { next(e); } });
app.post('/api/users', roles('OWNER', 'ADMIN'), async (req, res, next) => { try {
  const { name, email, password, role = MembershipRole.TUTOR } = req.body || {};
  if (!own(name, 120) || !validEmail(email) || typeof password !== 'string' || password.length < 12 || password.length > 128 || !Object.values(MembershipRole).includes(role) || (req.user.role === 'ADMIN' && role === 'OWNER')) return res.status(400).json({ error: 'Verifica el nombre, correo, contraseña de 12 caracteres y rol asignado.' });
  const normalizedEmail = email.trim().toLowerCase();
  const data = await tenant(req, async tx => {
    let user = await tx.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) user = await tx.user.create({ data: { name: name.trim(), email: normalizedEmail, passwordHash: await bcrypt.hash(password, 12) } });
    const member = await tx.membership.create({ data: { institutionId: req.user.institutionId, userId: user.id, role } });
    await audit(tx, req, 'membership.create', 'Membership', member.id, { role });
    return { id: user.id, name: user.name, email: user.email, role: member.role, membershipId: member.id };
  });
  res.status(201).json({ user: data });
} catch (e) { next(e); } });

app.get('/api/students', async (req, res, next) => { try {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const where = req.query.q ? { institutionId: req.user.institutionId, fullName: { contains: String(req.query.q).slice(0, 100), mode: 'insensitive' } } : { institutionId: req.user.institutionId };
  const [items, total] = await tenant(req, async tx => Promise.all([
    tx.student.findMany({ where, orderBy: { fullName: 'asc' }, skip: (page - 1) * limit, take: limit, include: { enrollments: { where: { institutionId: req.user.institutionId }, orderBy: { updatedAt: 'desc' }, take: 1, include: { group: { include: { course: true } }, period: true } } } }),
    tx.student.count({ where })
  ]));
  res.json({ items, page, limit, total });
} catch (e) { next(e); } });

app.post('/api/students', roles('OWNER', 'ADMIN', 'COORDINATOR', 'TUTOR'), async (req, res, next) => { try {
  const rows = Array.isArray(req.body?.students) ? req.body.students : [req.body];
  if (!rows.length || rows.length > 500) return res.status(400).json({ error: 'La importación acepta entre 1 y 500 filas.' });
  const normalized = rows.map((s, i) => ({ row: i + 1, name: typeof s.name === 'string' ? s.name.trim() : '', group: typeof s.group === 'string' ? s.group.trim() : '', code: typeof s.externalCode === 'string' ? s.externalCode.trim() : null, email: typeof s.email === 'string' ? s.email.trim().toLowerCase() : null, grade: asNumber(s.grade), attendance: asNumber(s.attendance) }));
  const errors = normalized.flatMap(s => [!s.name ? `Fila ${s.row}: falta nombre` : null, !s.group ? `Fila ${s.row}: falta grupo` : null, s.grade !== null && (!Number.isFinite(s.grade) || s.grade < 0 || s.grade > 5) ? `Fila ${s.row}: promedio debe estar entre 0 y 5` : null, s.attendance !== null && (!Number.isFinite(s.attendance) || s.attendance < 0 || s.attendance > 100) ? `Fila ${s.row}: asistencia debe estar entre 0 y 100` : null].filter(Boolean));
  if (errors.length) return res.status(422).json({ error: 'Hay filas por corregir.', details: errors.slice(0, 30) });
  const result = await tenant(req, async tx => {
    const period = await tx.academicPeriod.findFirst({ where: { institutionId: req.user.institutionId, isCurrent: true } }) || await tx.academicPeriod.create({ data: { institutionId: req.user.institutionId, name: 'Periodo actual', isCurrent: true } });
    const created = [];
    for (const s of normalized) {
      let course = await tx.course.findFirst({ where: { institutionId: req.user.institutionId, name: s.group } });
      if (!course) course = await tx.course.create({ data: { institutionId: req.user.institutionId, name: s.group } });
      let group = await tx.academicGroup.findFirst({ where: { institutionId: req.user.institutionId, courseId: course.id, name: s.group } });
      if (!group) group = await tx.academicGroup.create({ data: { institutionId: req.user.institutionId, courseId: course.id, name: s.group } });
      const student = await tx.student.upsert({ where: { institutionId_externalCode: { institutionId: req.user.institutionId, externalCode: s.code || `import-${randomUUID()}` } }, create: { institutionId: req.user.institutionId, externalCode: s.code, fullName: s.name, email: s.email }, update: { fullName: s.name, email: s.email } });
      const enrollment = await tx.enrollment.upsert({ where: { institutionId_studentId_groupId_periodId: { institutionId: req.user.institutionId, studentId: student.id, groupId: group.id, periodId: period.id } }, create: { institutionId: req.user.institutionId, studentId: student.id, groupId: group.id, periodId: period.id, averageGrade: s.grade, attendancePct: s.attendance }, update: { averageGrade: s.grade, attendancePct: s.attendance } });
      await createRuleAlerts(tx, req.user.institutionId, student.id, s.grade, s.attendance);
      created.push({ student, enrollment });
    }
    await audit(tx, req, 'students.import', 'Student', undefined, { count: created.length });
    return created;
  });
  res.status(201).json({ imported: result.length, items: result });
} catch (e) { next(e); } });

async function createRuleAlerts(tx, institutionId, studentId, grade, attendance) {
  const rules = await tx.alertRule.findMany({ where: { institutionId, enabled: true } });
  for (const rule of rules) {
    const pendingCount = rule.key === 'pending_activities' ? await tx.learningActivity.count({ where: { institutionId, studentId, submittedAt: null, dueAt: { lte: new Date() } } }) : 0;
    const triggered = rule.key === 'attendance_below' && attendance !== null && attendance < Number(rule.threshold)
      || rule.key === 'grade_below' && grade !== null && grade < Number(rule.threshold)
      || rule.key === 'pending_activities' && pendingCount >= Number(rule.threshold);
    if (!triggered) continue;
    const actual = rule.key === 'attendance_below' ? `${attendance}%` : rule.key === 'grade_below' ? `${grade.toFixed(2)} / 5` : `${pendingCount} actividades vencidas`;
    const explanation = rule.key === 'attendance_below' ? `Asistencia actual ${actual}, inferior al umbral configurado de ${Number(rule.threshold)}%.` : rule.key === 'grade_below' ? `Promedio actual ${actual}, inferior al umbral configurado de ${Number(rule.threshold)}.` : `${actual}; umbral configurado: ${Number(rule.threshold)}.`;
    const existing = await tx.academicAlert.findFirst({ where: { institutionId, studentId, ruleKey: rule.key, status: { in: [AlertStatus.OPEN, AlertStatus.IN_PROGRESS] } } });
    if (!existing) await tx.academicAlert.create({ data: { institutionId, studentId, ruleKey: rule.key, reason: rule.label, explanation, priority: rule.priority } });
  }
}

app.get('/api/activities', async (req, res, next) => { try {
  const where = { institutionId: req.user.institutionId, ...(typeof req.query.studentId === 'string' ? { studentId: req.query.studentId } : {}) };
  const items = await tenant(req, tx => tx.learningActivity.findMany({ where, orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }], take: 500, include: { student: { select: { id: true, fullName: true, externalCode: true } } } }));
  res.json({ items });
} catch (e) { next(e); } });
app.post('/api/activities', roles('OWNER', 'ADMIN', 'COORDINATOR', 'TUTOR'), async (req, res, next) => { try {
  const { studentId, title, dueAt } = req.body || {};
  if (typeof studentId !== 'string' || !own(title, 240) || (dueAt && Number.isNaN(new Date(dueAt).getTime()))) return res.status(400).json({ error: 'Estudiante y nombre de actividad son obligatorios.' });
  const item = await tenant(req, async tx => {
    const student = await tx.student.findUnique({ where: { id: studentId } });
    if (!student) return null;
    const activity = await tx.learningActivity.create({ data: { institutionId: req.user.institutionId, studentId, title: title.trim(), dueAt: dueAt ? new Date(dueAt) : null } });
    await createRuleAlerts(tx, req.user.institutionId, studentId, null, null);
    await audit(tx, req, 'activity.create', 'LearningActivity', activity.id);
    return activity;
  });
  if (!item) return res.status(404).json({ error: 'Estudiante no encontrado en esta institución.' });
  res.status(201).json({ item });
} catch (e) { next(e); } });
app.patch('/api/activities/:id', roles('OWNER', 'ADMIN', 'COORDINATOR', 'TUTOR'), async (req, res, next) => { try {
  const { submitted, grade } = req.body || {};
  if (submitted !== undefined && typeof submitted !== 'boolean') return res.status(400).json({ error: 'El estado de entrega debe ser verdadero o falso.' });
  if (grade !== undefined && grade !== null && (!Number.isFinite(Number(grade)) || Number(grade) < 0 || Number(grade) > 5)) return res.status(400).json({ error: 'La calificación debe estar entre 0 y 5.' });
  const result = await tenant(req, async tx => {
    const current = await tx.learningActivity.findUnique({ where: { id: req.params.id } });
    if (!current) return null;
    const item = await tx.learningActivity.update({ where: { id: current.id }, data: { ...(submitted === undefined ? {} : { submittedAt: submitted ? new Date() : null }), ...(grade === undefined ? {} : { grade }) } });
    const pendingCount = await tx.learningActivity.count({ where: { institutionId: req.user.institutionId, studentId: current.studentId, submittedAt: null, dueAt: { lte: new Date() } } });
    const pendingRule = await tx.alertRule.findFirst({ where: { institutionId: req.user.institutionId, key: 'pending_activities', enabled: true } });
    if (pendingRule && pendingCount < Number(pendingRule.threshold)) await tx.academicAlert.updateMany({ where: { institutionId: req.user.institutionId, studentId: current.studentId, ruleKey: 'pending_activities', status: { in: [AlertStatus.OPEN, AlertStatus.IN_PROGRESS] } }, data: { status: AlertStatus.CLOSED, closedAt: new Date() } });
    await audit(tx, req, 'activity.update', 'LearningActivity', item.id);
    return item;
  });
  if (!result) return res.status(404).json({ error: 'Actividad no encontrada en esta institución.' });
  res.json({ item: result });
} catch (e) { next(e); } });

app.get('/api/rules', async (req, res, next) => { try {
  const items = await tenant(req, tx => tx.alertRule.findMany({ where: { institutionId: req.user.institutionId }, orderBy: { key: 'asc' } }));
  res.json({ items });
} catch (e) { next(e); } });
app.put('/api/rules', roles('OWNER', 'ADMIN', 'COORDINATOR'), async (req, res, next) => { try {
  const allowed = { attendance_below: [1, 100], grade_below: [1, 5], pending_activities: [1, 50] };
  const values = req.body?.thresholds;
  if (!values || typeof values !== 'object') return res.status(400).json({ error: 'Envía los umbrales configurados.' });
  for (const [key, limits] of Object.entries(allowed)) {
    if (values[key] === undefined) continue;
    const value = Number(values[key]);
    if (!Number.isFinite(value) || value < limits[0] || value > limits[1]) return res.status(400).json({ error: `Umbral inválido para ${key}.` });
  }
  const priorities = req.body?.priorities || {};
  for (const key of Object.keys(allowed)) if (priorities[key] !== undefined && !Object.values(AlertPriority).includes(priorities[key])) return res.status(400).json({ error: `Prioridad inválida para ${key}.` });
  const items = await tenant(req, async tx => {
    for (const key of Object.keys(allowed)) if (values[key] !== undefined || priorities[key] !== undefined) await tx.alertRule.updateMany({ where: { institutionId: req.user.institutionId, key }, data: { ...(values[key] === undefined ? {} : { threshold: Number(values[key]) }), ...(priorities[key] === undefined ? {} : { priority: priorities[key] }) } });
    await audit(tx, req, 'alertRules.update', 'AlertRule', undefined);
    return tx.alertRule.findMany({ where: { institutionId: req.user.institutionId }, orderBy: { key: 'asc' } });
  });
  res.json({ items });
} catch (e) { next(e); } });

app.get('/api/alerts', async (req, res, next) => { try {
  const where = { institutionId: req.user.institutionId, ...(req.query.status ? { status: String(req.query.status).toUpperCase() } : {}) };
  const items = await tenant(req, tx => tx.academicAlert.findMany({ where, orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }], take: 200, include: { student: true } }));
  res.json({ items });
} catch (e) { next(e); } });
app.patch('/api/alerts/:id', roles('OWNER', 'ADMIN', 'COORDINATOR', 'TUTOR'), async (req, res, next) => { try {
  const { status, assignedToId } = req.body || {};
  if (!Object.values(AlertStatus).includes(status)) return res.status(400).json({ error: 'Estado de alerta inválido.' });
  const item = await tenant(req, async tx => {
    const row = await tx.academicAlert.update({ where: { id: req.params.id }, data: { status, ...(assignedToId === undefined ? {} : { assignedToId }), ...(status === AlertStatus.CLOSED ? { closedAt: new Date() } : {}) } });
    await audit(tx, req, 'alert.update', 'AcademicAlert', row.id, { status }); return row;
  });
  res.json({ item });
} catch (e) { next(e); } });
app.get('/api/interventions', async (req, res, next) => { try {
  const items = await tenant(req, tx => tx.intervention.findMany({ where: { institutionId: req.user.institutionId }, orderBy: { createdAt: 'desc' }, take: 200, include: { student: true, owner: { select: { id: true, name: true, email: true } }, alert: true } }));
  res.json({ items });
} catch (e) { next(e); } });
app.post('/api/interventions', roles('OWNER', 'ADMIN', 'COORDINATOR', 'TUTOR'), async (req, res, next) => { try {
  const { studentId, alertId, action, notes, followUpAt } = req.body || {};
  if (typeof studentId !== 'string' || !own(action, 2000) || (notes !== undefined && typeof notes !== 'string')) return res.status(400).json({ error: 'Estudiante y acción son obligatorios.' });
  const item = await tenant(req, async tx => {
    const student = await tx.student.findUnique({ where: { id: studentId } });
    if (!student) return null;
    const result = await tx.intervention.create({ data: { institutionId: req.user.institutionId, studentId, alertId: alertId || null, ownerUserId: req.user.id, action: action.trim(), notes: notes?.trim() || null, followUpAt: followUpAt ? new Date(followUpAt) : null } });
    await audit(tx, req, 'intervention.create', 'Intervention', result.id);
    if (alertId) await tx.academicAlert.update({ where: { id: alertId }, data: { status: AlertStatus.IN_PROGRESS, assignedToId: req.user.id } });
    return result;
  });
  if (!item) return res.status(404).json({ error: 'Estudiante no encontrado en esta institución.' });
  res.status(201).json({ item });
} catch (e) { next(e); } });
app.patch('/api/interventions/:id', roles('OWNER', 'ADMIN', 'COORDINATOR', 'TUTOR'), async (req, res, next) => { try {
  const { status, outcome, followUpAt } = req.body || {};
  if (status !== undefined && !['IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(status)) return res.status(400).json({ error: 'Estado de intervención inválido.' });
  if (outcome !== undefined && (typeof outcome !== 'string' || outcome.length > 3000)) return res.status(400).json({ error: 'El resultado es demasiado extenso.' });
  const item = await tenant(req, async tx => {
    const row = await tx.intervention.update({ where: { id: req.params.id }, data: { ...(status === undefined ? {} : { status }), ...(outcome === undefined ? {} : { outcome: outcome.trim() }), ...(followUpAt === undefined ? {} : { followUpAt: followUpAt ? new Date(followUpAt) : null }) } });
    await audit(tx, req, 'intervention.update', 'Intervention', row.id, { status }); return row;
  });
  res.json({ item });
} catch (e) { next(e); } });

app.get('/api/reports/summary', async (req, res, next) => { try {
  const data = await tenant(req, async tx => {
    const [students, alerts, activeAlerts, interventions, avg] = await Promise.all([
      tx.student.count({ where: { institutionId: req.user.institutionId, status: 'ACTIVE' } }),
      tx.academicAlert.count({ where: { institutionId: req.user.institutionId } }),
      tx.academicAlert.count({ where: { institutionId: req.user.institutionId, status: { in: [AlertStatus.OPEN, AlertStatus.IN_PROGRESS] } } }),
      tx.intervention.count({ where: { institutionId: req.user.institutionId, status: 'IN_PROGRESS' } }),
      tx.enrollment.aggregate({ where: { institutionId: req.user.institutionId }, _avg: { averageGrade: true, attendancePct: true } })
    ]);
    return { students, alerts, activeAlerts, interventions, averageGrade: avg._avg.averageGrade, attendancePct: avg._avg.attendancePct };
  });
  res.json(data);
} catch (e) { next(e); } });

app.get('/api/reports/groups', async (req, res, next) => { try {
  const items = await tenant(req, async tx => {
    const groups = await tx.academicGroup.findMany({ where: { institutionId: req.user.institutionId }, include: { course: true, enrollments: { where: { institutionId: req.user.institutionId, period: { isCurrent: true } } } }, orderBy: { name: 'asc' } });
    return groups.map(group => {
      const enrolled = group.enrollments;
      const mean = key => { const values = enrolled.map(e => Number(e[key])).filter(Number.isFinite); return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null; };
      const grade = mean('averageGrade'), attendance = mean('attendancePct');
      return { id: group.id, name: group.name, course: group.course.name, count: enrolled.length, averageGrade: grade, attendancePct: attendance, status: attendance !== null && attendance < 80 ? 'AT_RISK' : grade !== null && grade < 3 ? 'ATTENTION' : 'GOOD' };
    });
  });
  res.json({ items });
} catch (e) { next(e); } });
app.get('/api/audit', roles('OWNER', 'ADMIN'), async (req, res, next) => { try {
  const items = await tenant(req, tx => tx.auditLog.findMany({ where: { institutionId: req.user.institutionId }, orderBy: { createdAt: 'desc' }, take: 200 }));
  res.json({ items });
} catch (e) { next(e); } });

app.use((error, _req, res, _next) => {
  if (error?.code === 'P2002') return res.status(409).json({ error: 'Ese registro ya existe.' });
  if (error?.code === 'P2025') return res.status(404).json({ error: 'No encontramos ese registro en tu institución.' });
  if (error?.message === 'Origen no permitido') return res.status(403).json({ error: 'Origen web no autorizado.' });
  console.error('API request failed:', error?.name || 'Error');
  res.status(500).json({ error: 'Ocurrió un error al procesar la solicitud.' });
});

const port = Number(process.env.PORT || 3001);
const server = app.listen(port, '0.0.0.0', () => console.log(`EduGestión API disponible en el puerto ${port}`));
async function shutdown() { server.close(); await prisma.$disconnect(); await pool.end(); process.exit(0); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
