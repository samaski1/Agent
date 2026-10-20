export const isWorkbook = item => /\.(xlsx|xls|csv)$/i.test(item?.name || '');

export const wantsKanbanImport = text => /\b(?:import|convert|transform|create|make|build|add|move)\b.{0,100}\b(?:kanban|sprint|tasks?|board|project)\b/i.test(text)
  || /\b(?:kanban|sprint|tasks?|board)\b.{0,100}\b(?:import|convert|transform|create|make|build|add|move)\b/i.test(text)
  || /\bexcel\s+to\s+kanban\b/i.test(text);
