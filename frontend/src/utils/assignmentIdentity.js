export function assignmentLabel(person, identity = null) {
  const record = identity || person;
  const name = person?.name || record?.name || 'Unknown person';
  if (record?.employee_id) return `${name} · Employee ID ${record.employee_id}`;
  if (record?.id && Object.hasOwn(record, 'employee_id')) return `${name} · ID not verified${record.email ? ` · ${record.email}` : ''}`;
  return `${name} · ID unavailable${person?.email ? ` · ${person.email}` : ''}`;
}
