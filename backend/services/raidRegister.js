const { dateKey, daysBetween, complete, validDate } = require('./pmoDates');

const closed = {
  risks: status => status === 'Closed',
  assumptions: status => ['Validated', 'Rejected'].includes(status),
  issues: status => status === 'Resolved',
  dependencies: status => status === 'Resolved'
};

function day(value, timezone) {
  if (!value) return null;
  return validDate(value) ? value : dateKey(value, timezone);
}

function decorateRegister(data, timezone = 'Asia/Kolkata', now = new Date()) {
  const today = dateKey(now, timezone);
  const tasks = new Map(data.tasks.map(task => [task.id, task]));
  const result = {};
  for (const type of ['risks', 'assumptions', 'issues', 'dependencies']) {
    result[type] = data[type].map(item => {
      const resolved = closed[type](item.status);
      const opened = day(type === 'issues' ? item.dateRaised || item.createdAt : item.createdAt, timezone);
      const resolvedDate = day(type === 'issues' ? item.dateResolved : item.resolvedAt, timezone);
      const until = resolved ? resolvedDate || day(item.updatedAt, timezone) : today;
      const predecessor = type === 'dependencies' ? tasks.get(item.fromTaskId) : null;
      const successor = type === 'dependencies' ? tasks.get(item.toTaskId) : null;
      const predecessorComplete = predecessor ? complete(predecessor.status) : false;
      return {
        ...item,
        ageDays: opened && until ? Math.max(0, daysBetween(opened, until)) : null,
        openedDate: opened,
        resolvedDate,
        ...(type === 'dependencies' ? {
          blocking: item.status === 'Active' && !predecessorComplete && Boolean(successor && !complete(successor.status)),
          dependencyState: item.status === 'Resolved' ? 'Resolved' : predecessorComplete ? 'Ready' : successor && complete(successor.status) ? 'Downstream complete' : 'Blocking',
          ownerId: item.ownerId || successor?.assigneeId || null
        } : {})
      };
    });
  }
  return { ...data, ...result, asOfDate: today, timezone };
}

module.exports = { decorateRegister };
