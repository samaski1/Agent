const express = require('express');
const router = express.Router();
const { Meeting, AuditLog, User, WorkspaceMember, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { accessibleWorkspaceIds, requireWorkspace } = require('../services/workspaceScope');
const { notifyWorkflow } = require('../services/workflowNotifications');

async function attendeeIds(workspaceId, attendees, transaction) {
  if (!Array.isArray(attendees) || !attendees.length) return [];
  const members = await WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'], transaction });
  const users = await User.findAll({ where: { id: members.map(item => item.user_id), status: 'active' }, attributes: ['id', 'name', 'email'], transaction });
  const names = new Map();
  for (const user of users) {
    for (const value of [user.name, user.email].filter(Boolean)) {
      const key = value.trim().toLowerCase();
      names.set(key, names.has(key) && names.get(key) !== user.id ? null : user.id);
    }
  }
  return [...new Set(attendees.map(item => names.get(String(item).trim().toLowerCase())).filter(Boolean))];
}

async function notifyAttendees(meeting, ids, title, actor, transaction) {
  await notifyWorkflow({ eventKey: `meeting:${meeting.id}:${title}:${meeting.updatedAt?.getTime?.() || meeting.createdAt?.getTime?.()}`,
    type: 'meeting', category: 'update', title, message: `${meeting.subject} · ${meeting.date}${meeting.startTime ? ` at ${meeting.startTime}` : ''}`,
    workspaceId: meeting.workspace_id, recipientIds: ids, sender: actor, entityType: 'meeting', entityId: meeting.id,
    navigateTo: `/calendar?month=${encodeURIComponent(meeting.date.slice(0, 7))}`, transaction });
}
router.use(verifyToken, async (req, res, next) => {
  try {
    req.workspaceIds = await accessibleWorkspaceIds(req.user);
    if (req.query.workspaceId) {
      await requireWorkspace(req.user, req.query.workspaceId);
      req.workspaceIds = [req.query.workspaceId];
    }
    const id = req.path.split('/').filter(Boolean)[0];
    if (id) {
      const meeting = await Meeting.findByPk(id);
      if (!meeting || !req.workspaceIds.includes(meeting.workspace_id)) return res.status(404).json({ error: 'Meeting not found in an accessible workspace.' });
      if (req.body.workspace_id && req.body.workspace_id !== meeting.workspace_id) return res.status(400).json({ error: 'A meeting cannot move to a different workspace.' });
    }
    if (req.method !== 'GET' && !['manager', 'pmo'].includes(req.user.role)) return res.status(403).json({ error: 'A Manager or PMO must change recorded meetings.' });
    if (req.method === 'POST') await requireWorkspace(req.user, req.body.workspace_id);
    for (const key of ['id', 'createdById', 'createdAt', 'updatedAt']) if (req.method === 'PUT') delete req.body[key];
    next();
  } catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Unable to verify meeting access.' }); }
});

router.get('/', verifyToken, async (req, res) => {
  try {
    const meetings = await Meeting.findAll({ where: { workspace_id: req.workspaceIds }, order: [['createdAt', 'DESC']] });
    res.json(meetings);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch meetings.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { id, subject, date, startTime, endTime, platform, organizer, attendees, description, link, synced, actionItems } = req.body;
  const meetingId = id || `m_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;
  const { validDate } = require('../services/pmoDates');
  if (typeof subject !== 'string' || !subject.trim() || !validDate(date)) return res.status(400).json({ error: 'Enter a meeting subject and valid date.' });
  if ((startTime && !/^\d{2}:\d{2}$/.test(startTime)) || (endTime && !/^\d{2}:\d{2}$/.test(endTime)) || (startTime && endTime && endTime <= startTime)) return res.status(400).json({ error: 'Enter valid start/end times, with the end after the start.' });

  try {
    const meeting = await sequelize.transaction(async transaction => {
      const record = await Meeting.create({
      id: meetingId,
      workspace_id: req.body.workspace_id,
      createdById: req.user.id,
      subject,
      date,
      startTime,
      endTime,
      platform: platform || 'In-app',
      organizer: organizer || req.user.name,
      attendees: attendees || [],
      description,
      link,
      synced: false,
      actionItems: actionItems || []
      }, { transaction });

      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'SCHEDULE_MEETING',
      entity: `Meeting (${meetingId})`,
      detail: `Scheduled meeting: "${subject}" on ${date}.`,
      ipAddress
      }, { transaction });
      await notifyAttendees(record, await attendeeIds(record.workspace_id, record.attendees, transaction), 'Meeting scheduled', req.user, transaction);
      return record;
    });

    res.status(201).json(meeting);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create meeting.' });
  }
});

router.put('/:id', verifyToken, async (req, res) => {
  const meetingId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;
  const { validDate } = require('../services/pmoDates');

  try {
    const meeting = await Meeting.findByPk(meetingId);
    if (!meeting) return res.status(404).json({ error: 'Meeting not found.' });
    const date = req.body.date === undefined ? meeting.date : req.body.date;
    const startTime = req.body.startTime === undefined ? meeting.startTime : req.body.startTime;
    const endTime = req.body.endTime === undefined ? meeting.endTime : req.body.endTime;
    if (!validDate(date) || (req.body.subject !== undefined && (typeof req.body.subject !== 'string' || !req.body.subject.trim())) ||
      (req.body.attendees !== undefined && !Array.isArray(req.body.attendees))) return res.status(400).json({ error: 'Enter a valid meeting subject, date and attendees.' });
    if ((startTime && !/^\d{2}:\d{2}$/.test(startTime)) || (endTime && !/^\d{2}:\d{2}$/.test(endTime)) ||
      (startTime && endTime && endTime <= startTime)) return res.status(400).json({ error: 'Enter valid start/end times, with the end after the start.' });

    const updated = await sequelize.transaction(async transaction => {
      const previous = await attendeeIds(meeting.workspace_id, meeting.attendees, transaction);
      const priorDate = meeting.date;
      const priorStartTime = meeting.startTime;
      const priorSubject = meeting.subject;
      await meeting.update(req.body, { transaction });
      const current = await attendeeIds(meeting.workspace_id, meeting.attendees, transaction);
      const changed = priorDate !== meeting.date || priorStartTime !== meeting.startTime || priorSubject !== meeting.subject;
      const added = current.filter(id => !previous.includes(id));
      const removed = previous.filter(id => !current.includes(id));
      if (added.length) await notifyAttendees(meeting, added, 'Meeting invitation', req.user, transaction);
      if (changed) await notifyAttendees(meeting, current.filter(id => previous.includes(id)), 'Meeting updated', req.user, transaction);
      if (removed.length) await notifyAttendees(meeting, removed, 'Meeting invitation withdrawn', req.user, transaction);

      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_MEETING',
      entity: `Meeting (${meetingId})`,
      detail: `Updated meeting: "${meeting.subject}".`,
      ipAddress
      }, { transaction });
      return meeting;
    });

    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update meeting.' });
  }
});

router.delete('/:id', verifyToken, async (req, res) => {
  const meetingId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const meeting = await Meeting.findByPk(meetingId);
    if (!meeting) return res.status(404).json({ error: 'Meeting not found.' });

    const subject = meeting.subject;
    await sequelize.transaction(async transaction => {
      const ids = await attendeeIds(meeting.workspace_id, meeting.attendees, transaction);
      await notifyAttendees(meeting, ids, 'Meeting cancelled', req.user, transaction);
      await meeting.destroy({ transaction });

      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_MEETING',
      entity: `Meeting (${meetingId})`,
      detail: `Deleted meeting: "${subject}".`,
      ipAddress
      }, { transaction });
    });

    res.json({ success: true, message: 'Meeting deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete meeting.' });
  }
});

module.exports = router;
