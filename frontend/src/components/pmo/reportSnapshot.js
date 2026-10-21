export function reportWithSnapshot(selectedReport, detail, workspaceId) {
  if (!selectedReport) return null;
  if (detail?.workspaceId === workspaceId && detail.report?.id === selectedReport.id && detail.report.snapshot) return detail.report;
  return selectedReport.snapshot ? selectedReport : null;
}
