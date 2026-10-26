const { randomUUID } = require('crypto');
const { Document, DocumentVersion, Upload, AuditLog, Project } = require('../models/index');
const { transaction } = require('./transactions');
const { httpError } = require('./workspaceScope');
const { notifyWorkflow, resolveWorkflowActions } = require('./workflowNotifications');
async function saveDocument(user, body, id = null) {
  return transaction(async tx => {
    const existing = id ? await Document.findByPk(id, { transaction: tx, lock: tx.LOCK.UPDATE }) : null;
    if (id && !existing) throw httpError(404, 'Document not found.');
    const projectId = existing?.projectId || body.projectId;
    const match = /^\/uploads\/([^/]+)$/.exec(body.filePath || '');
    const upload = match ? await Upload.findByPk(match[1], { transaction: tx, lock: tx.LOCK.UPDATE }) : null;
    if (!upload || (upload.ownerId !== user.id && upload.projectId !== projectId) || (upload.projectId && upload.projectId !== projectId)) throw httpError(400, 'Upload a file that belongs to this project before recording a document.');
    if (!existing && (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 200)) throw httpError(400, 'Enter a document name.');
    if (body.status && !['Draft','Under Review','Approved'].includes(body.status)) throw httpError(400, 'Invalid document status.');
    const previousStatus = existing?.status || null;
    const version = existing ? existing.version + 1 : 1;
    const record = existing ? await existing.update({ filePath: body.filePath, version, status: body.status || existing.status, uploadedBy: user.id }, { transaction: tx }) : await Document.create({ id: 'doc_' + randomUUID(), projectId, name: body.name.trim(), filePath: body.filePath, version, status: body.status || 'Draft', uploadedBy: user.id }, { transaction: tx });
    await upload.update({ projectId }, { transaction: tx });
    await DocumentVersion.create({ id: 'version_' + randomUUID(), documentId: record.id, version, filePath: body.filePath, uploadedBy: user.id, changeNote: body.changeNote || 'Version ' + version }, { transaction: tx });
    await AuditLog.create({ id: 'audit_' + randomUUID(), userId: user.id, timestamp: new Date().toISOString(), actionType: id ? 'ADD_DOCUMENT_VERSION' : 'ADD_DOCUMENT', entity: 'Document (' + record.id + ')', detail: 'Saved version ' + version + ': ' + record.name }, { transaction: tx });
    if (record.status === 'Under Review' && (previousStatus !== 'Under Review' || id)) {
      await resolveWorkflowActions({ entityType: 'document', entityId: record.id, transaction: tx });
      const project = await Project.findByPk(projectId, { attributes: ['managerId', 'pmoId', 'workspace_id'], transaction: tx });
      await notifyWorkflow({ eventKey: `document:${record.id}:review:${version}`, type: 'document', category: 'action',
        title: 'Document needs review', message: record.name, projectId, workspaceId: project?.workspace_id,
        recipientIds: [project?.managerId, project?.pmoId], sender: user, entityType: 'document', entityId: record.id,
        navigateTo: `/projects/${encodeURIComponent(projectId)}`, transaction: tx });
    }
    if (record.status === 'Approved' && previousStatus !== 'Approved') {
      await resolveWorkflowActions({ entityType: 'document', entityId: record.id, transaction: tx });
      await notifyWorkflow({ eventKey: `document:${record.id}:approved:${version}`, type: 'document', category: 'decision',
        title: 'Document approved', message: record.name, projectId, recipientIds: [existing?.uploadedBy],
        sender: user, entityType: 'document', entityId: record.id,
        navigateTo: `/projects/${encodeURIComponent(projectId)}`, transaction: tx });
    }
    return Document.findByPk(record.id, { include: [{ model: DocumentVersion, as: 'versions' }], transaction: tx });
  });
}
async function deleteDocument(id, user) {
  return transaction(async tx => {
    const record = await Document.findByPk(id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!record) throw httpError(404, 'Document not found.');
    await resolveWorkflowActions({ entityType: 'document', entityId: record.id, transaction: tx });
    await record.destroy({ transaction: tx });
    await AuditLog.create({ id: 'audit_' + randomUUID(), userId: user.id, timestamp: new Date().toISOString(), actionType: 'DELETE_DOCUMENT', entity: 'Document (' + id + ')', detail: record.name }, { transaction: tx });
  });
}
module.exports = { saveDocument, deleteDocument };
