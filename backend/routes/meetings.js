const express = require('express');
const router = express.Router();
const { Meeting, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

router.get('/', verifyToken, async (req, res) => {
  try {
    const meetings = await Meeting.findAll({ order: [['createdAt', 'DESC']] });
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

  try {
    const meeting = await Meeting.create({
      id: meetingId,
      subject,
      date,
      startTime,
      endTime,
      platform: platform || 'Teams',
      organizer: organizer || req.user.name,
      attendees: attendees || [],
      description,
      link,
      synced: synced || false,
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
