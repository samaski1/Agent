const express = require('express');
const router = express.Router();
const { Meeting, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { accessibleWorkspaceIds, requireWorkspace } = require('../services/workspaceScope');
router.use(verifyToken, async (req, res, next) => {
  try {
    req.workspaceIds = await accessibleWorkspaceIds(req.user);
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
    const meeting = await Meeting.create({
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
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'SCHEDULE_MEETING',
      entity: `Meeting (${meetingId})`,
      detail: `Scheduled meeting: "${subject}" on ${date}.`,
      ipAddress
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

  try {
    const meeting = await Meeting.findByPk(meetingId);
    if (!meeting) return res.status(404).json({ error: 'Meeting not found.' });

    await meeting.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_MEETING',
      entity: `Meeting (${meetingId})`,
      detail: `Updated meeting: "${meeting.subject}".`,
      ipAddress
    });

    res.json(meeting);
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
    await meeting.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_MEETING',
      entity: `Meeting (${meetingId})`,
      detail: `Deleted meeting: "${subject}".`,
      ipAddress
    });

    res.json({ success: true, message: 'Meeting deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete meeting.' });
  }
});

module.exports = router;
