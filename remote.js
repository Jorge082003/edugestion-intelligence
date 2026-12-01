// Connects the shared interface to the authenticated API when configured.
const remoteGate = document.getElementById('authGate');
const remoteForm = document.getElementById('authForm');
const remoteError = document.getElementById('authError');
const remoteState = document.getElementById('apiUrlInput');

if (apiBase) {
  document.querySelector('.app-shell').classList.add('hidden');
  remoteGate.classList.remove('hidden');
  remoteState.value = apiBase;
  startAuth();
}

document.getElementById('authMode').addEventListener('click', () => {
  authMode = authMode === 'login' ? 'register' : 'login';
  setAuthError('');
  renderAuthMode();
});

document.getElementById('saveApiUrl').addEventListener('click', async () => {
  const value = remoteState.value.trim().replace(/\/$/, '');
  if (!value) { setAuthError('Escribe la dirección de la API.'); return; }
  try {
    const parsed = new URL(value);
    if (!['https:', 'http:'].includes(parsed.protocol)) throw Error();
    if (parsed.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) throw Error();
  } catch { setAuthError('Usa una URL HTTPS válida (HTTP solo funciona en localhost).'); return; }
  apiBase = value;
  localStorage.setItem('edu_api_url', apiBase);
  apiToken = '';
  sessionStorage.removeItem('edu_token');
  setAuthError('Conexión guardada. Inicia sesión o crea tu institución.');
  renderAuthMode();
});

remoteForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!apiBase) { setAuthError('Configura primero la dirección de la API.'); return; }
  const form = new FormData(remoteForm);
  const values = Object.fromEntries(form.entries());
  const button = document.getElementById('authSubmit');
  button.disabled = true;
  setAuthError('');
  try {
    const path = authMode === 'register' ? '/auth/register' : '/auth/login';
    const result = await api(path, { method: 'POST', body: JSON.stringify(values) });
    apiToken = result.token;
    sessionStorage.setItem('edu_token', apiToken);
    apiUser = result.user;
    await startAuth();
    navigate('inicio');
  } catch (error) {
    setAuthError(error.message || 'No fue posible conectar con la institución.');
  } finally { button.disabled = false; }
});

function remoteManageCase(index) {
  const item = db.cases[index];
  if (!item) return;
  openModal(`<h2 id="modalTitle">Gestionar alerta</h2><p><strong>${esc(item.student)}</strong> · ${esc(item.reason)}</p><div class="import-summary">${esc(item.rule)}<br>Prioridad ${esc(item.priority)} · Estado ${esc(item.status)} · Se asignará a ${esc(apiUser.name)}</div><label>Nota de seguimiento</label><textarea id="remoteCaseNote" placeholder="Registrar una observación o acción…"></textarea><button class="button button-primary" id="remoteSaveCase">Guardar seguimiento</button> <button class="case-button" id="remoteCloseCase">Cerrar alerta</button>`);
  document.getElementById('remoteSaveCase').onclick = async () => {
    try {
      await api(`/alerts/${item.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'IN_PROGRESS', assignedToId: apiUser.id }) });
      const note = document.getElementById('remoteCaseNote').value.trim();
      if (note) await api('/interventions', { method: 'POST', body: JSON.stringify({ studentId: item.studentId, alertId: item.id, action: 'Seguimiento de alerta', notes: note }) });
      closeModal(); await refreshRemote(); navigate('alertas'); toast('Seguimiento guardado');
    } catch (error) { toast(error.message); }
  };
  document.getElementById('remoteCloseCase').onclick = async () => {
    try { await api(`/alerts/${item.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'CLOSED' }) }); closeModal(); await refreshRemote(); navigate('alertas'); toast('Alerta cerrada'); }
    catch (error) { toast(error.message); }
  };
}

async function loadRemoteRules() {
  try {
    const { items } = await api('/rules');
    const ids = { attendance_below: ['attendanceThreshold', 'attendancePriority'], grade_below: ['gradeThreshold', 'gradePriority'], pending_activities: ['pendingThreshold', null] };
    for (const rule of items) {
      const [numberId, priorityId] = ids[rule.key] || [];
      if (numberId && document.getElementById(numberId)) document.getElementById(numberId).value = Number(rule.threshold);
      if (priorityId && document.getElementById(priorityId)) document.getElementById(priorityId).value = rule.priority === 'HIGH' ? 'Alta' : rule.priority === 'MEDIUM' ? 'Media' : 'Baja';
    }
  } catch (error) { toast(error.message); }
}

window.addEventListener('hashchange', () => { if (remoteMode && location.hash === '#configuracion') setTimeout(loadRemoteRules, 30); });

document.addEventListener('click', async event => {
  if (!remoteMode) {
    if (event.target.closest('[data-action="account"]')) { event.preventDefault(); apiBase = localStorage.getItem('edu_api_url') || window.EDUGESTION_API_URL || ''; remoteState.value = apiBase; remoteGate.classList.remove('hidden'); startAuth(true); }
    return;
  }
  const importButton = event.target.closest('#confirmImport');
  if (importButton) {
    event.preventDefault(); event.stopImmediatePropagation(); importButton.disabled = true;
    try {
      const rows = JSON.parse(document.getElementById('importResult').dataset.importRows || '[]');
      const result = await api('/students', { method: 'POST', body: JSON.stringify({ students: rows.map(s => ({ name: s.name, email: s.email, group: s.group, grade: s.grade, attendance: s.attendance, externalCode: s.id })) }) });
      await refreshRemote();
      document.getElementById('importResult').innerHTML = `<div class="import-summary"><strong>✓ Importación completada</strong><br>Se importaron ${result.imported} estudiantes y se revisaron las reglas académicas.</div>`;
      toast(`Importación lista: ${result.imported} estudiantes`);
    } catch (error) { importButton.disabled = false; toast(error.message); }
    return;
  }
  if (event.target.closest('[data-action="save-rules"]')) {
    event.preventDefault(); event.stopImmediatePropagation();
    const priority = value => ({ Alta: 'HIGH', Media: 'MEDIUM', Baja: 'LOW' })[value];
    try {
      await api('/rules', { method: 'PUT', body: JSON.stringify({ thresholds: { attendance_below: document.getElementById('attendanceThreshold').value, grade_below: document.getElementById('gradeThreshold').value, pending_activities: document.getElementById('pendingThreshold').value }, priorities: { attendance_below: priority(document.getElementById('attendancePriority').value), grade_below: priority(document.getElementById('gradePriority').value) } }) });
      toast('Reglas institucionales guardadas.');
    } catch (error) { toast(error.message); }
    return;
  }
  const caseButton = event.target.closest('[data-case]');
  if (caseButton) { event.preventDefault(); event.stopImmediatePropagation(); remoteManageCase(Number(caseButton.dataset.case)); return; }
  if (event.target.closest('[data-action="account"]')) {
    event.preventDefault(); event.stopImmediatePropagation();
    openModal(`<h2 id="modalTitle">Tu cuenta</h2><p>${esc(apiUser.name)}<br>${esc(apiUser.email)} · ${esc(apiUser.role)}<br>${esc(apiUser.institutionName)}</p><button class="case-button" id="remoteLogout">Cerrar sesión</button>`);
    document.getElementById('remoteLogout').onclick = () => { closeModal(); apiToken = ''; apiUser = null; remoteMode = false; sessionStorage.removeItem('edu_token'); document.querySelector('.app-shell').classList.add('hidden'); remoteGate.classList.remove('hidden'); renderAuthMode(); };
  }
}, true);

document.addEventListener('submit', async event => {
  if (!remoteMode || event.target?.id !== 'interventionForm') return;
  event.preventDefault(); event.stopImmediatePropagation();
  const form = new FormData(event.target);
  const student = db.students.find(item => item.id === form.get('student'));
  const next = new Date(`${form.get('next')}T12:00:00`);
  try {
    await api('/interventions', { method: 'POST', body: JSON.stringify({ studentId: student.id, action: form.get('action'), notes: form.get('notes'), followUpAt: next.toISOString() }) });
    closeModal(); await refreshRemote(); navigate('intervenciones'); toast('Intervención registrada correctamente');
  } catch (error) { toast(error.message); }
}, true);
