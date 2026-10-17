import { getGreetingReply, runEnterpriseHeuristicEngine } from './pmoKnowledgeEngine.js';

// Deloitte Organisation AI Agent Orchestrator Integration
// Multi-layered enterprise resilient architecture:
// Layer 1: Primary AI Endpoint (Deloitte AI Gateway or configured OpenRouter)
// Layer 2: Backend AI Proxy (/api/ai/chat) which injects credentials server-side and bypasses browser CORS/SSL inspection
// Layer 3: Built-in Enterprise PMO Knowledge Engine (on-premise heuristic fallback from live workspace state)
const PRIMARY_AI_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_AI_URL) || '/api/ai/chat';
const BACKEND_PROXY_URL = '/api/ai/chat';
const DEFAULT_MODEL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_DEFAULT_MODEL) || 'google/gemini-2.5-flash';

// Define tools recognized by the OpenRouter AI model
export const AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_project_status',
      description: 'Fetch real-time metrics, milestones, progress, and delay forecasts for a specific banking project code (e.g. IND-LMS).',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The project ID or project code (e.g., p1, IND-LMS).' }
        },
        required: ['projectId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_tasks',
      description: 'Get tasks filtered by project and/or status.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID or code.' },
          status: { type: 'string', enum: ['To Do', 'In Progress', 'Blocked', 'Review', 'Completed'], description: 'Optional task status filter.' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_overdue_tasks',
      description: 'Fetch all tasks that are currently past their deadlines.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID or code.' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_risks',
      description: 'List all open risks or risks for a specific project.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID or code.' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_escalations',
      description: 'Fetch all escalations, showing details of pending blockers.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID or code.' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'recommend_resource_for_task',
      description: 'Recommend the top 3 available users for a specific task based on skill alignment and current workloads.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'The task ID (e.g., t2).' }
        },
        required: ['taskId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_portfolio_health',
      description: 'Get aggregated portfolio KPIs including health index, total at-risk items, open issues, and budget burn rate.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'generate_status_summary',
      description: 'Synthesize real-time continuous async status summaries highlighting live task state, in-flight work, and active blockages across the portfolio at any time of day.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'generate_standup_briefing',
      description: 'Synthesize real-time continuous async status summaries highlighting live task state and blockages (alias for generate_status_summary).',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'run_portfolio_risk_scan',
      description: 'Perform a comprehensive risk scan to identify critical resource capacity blockages, delay likelihoods, and budget leaks.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_budget_status',
      description: 'Examine allocation levels vs spending burn rates across projects.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID or code.' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'update_budget',
      description: 'Configure and update project budget details, spent amounts, monthly burn rates, and category outlays. Restricted to PMO role or the respective project manager.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The project ID or project code (e.g. p1 or IND-SUD).' },
          total: { type: 'integer', description: 'Optional new total budget allocation in INR.' },
          spent: { type: 'integer', description: 'Optional new spent budget in INR.' },
          monthlyBurn: { type: 'integer', description: 'Optional new monthly burn rate in INR.' },
          design: { type: 'integer', description: 'Optional new design category outlay allocation in INR.' },
          development: { type: 'integer', description: 'Optional new development category outlay allocation in INR.' },
          qa: { type: 'integer', description: 'Optional new QA category outlay allocation in INR.' },
          infrastructure: { type: 'integer', description: 'Optional new infrastructure category outlay allocation in INR.' },
          management: { type: 'integer', description: 'Optional new management category outlay allocation in INR.' }
        },
        required: ['projectId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'update_task_status',
      description: 'Update the status of a specific task and register audit trail.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'The task ID to update (e.g., t3).' },
          status: { type: 'string', enum: ['To Do', 'In Progress', 'Blocked', 'Paused', 'On Hold', 'Review', 'Completed'], description: 'The new status.' },
          reason: { type: 'string', description: 'Required when changing status to Blocked, Paused or On Hold; explain why in 10 to 1000 characters.' }
        },
        required: ['taskId', 'status']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'update_task',
      description: 'Modify any detail of an existing task (e.g. status, progress percentage, priority, deadline, assignee, description, title, estimated hours, etc.)',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'The task ID to update (e.g., t2).' },
          title: { type: 'string', description: 'Optional new title.' },
          description: { type: 'string', description: 'Optional new description.' },
          status: { type: 'string', enum: ['To Do', 'In Progress', 'Blocked', 'Paused', 'On Hold', 'Review', 'Completed'], description: 'Optional new status.' },
          reason: { type: 'string', description: 'Required when changing status to Blocked, Paused or On Hold; explain why in 10 to 1000 characters.' },
          progress: { type: 'integer', description: 'Optional progress percentage (0 to 100).' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'], description: 'Optional new priority level.' },
          deadline: { type: 'string', description: 'Optional new due date in YYYY-MM-DD format.' },
          assigneeId: { type: 'string', description: 'Optional new user ID to assign (e.g. u3).' },
          estimatedHours: { type: 'integer', description: 'Optional estimated hours.' },
          loggedHours: { type: 'integer', description: 'Optional logged hours.' }
        },
        required: ['taskId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'delete_task',
      description: 'Remove a task node from the system database.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'The task ID to delete (e.g. t5).' }
        },
        required: ['taskId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_dependency',
      description: 'Create a Finish-to-Start dependency blockade between two tasks.',
      parameters: {
        type: 'object',
        properties: {
          fromTaskId: { type: 'string', description: 'The task ID of the blocker (predecessor).' },
          toTaskId: { type: 'string', description: 'The task ID of the blocked task (successor).' },
          impact: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'], description: 'Impact level.' }
        },
        required: ['fromTaskId', 'toTaskId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'delete_dependency',
      description: 'Remove a dependency relationship from the system.',
      parameters: {
        type: 'object',
        properties: {
          dependencyId: { type: 'string', description: 'The dependency ID to remove (e.g. d1).' }
        },
        required: ['dependencyId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_notification',
      description: 'Set a notification, reminder, or follow-up alert for a user or project.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['deadline', 'escalation', 'task_update', 'ai_insight', 'budget', 'milestone'], description: 'The category type of the reminder.' },
          title: { type: 'string', description: 'Brief title/subject of the reminder.' },
          message: { type: 'string', description: 'Detailed reminder description.' },
          projectId: { type: 'string', description: 'Optional project ID to associate with.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Normal', 'Low'], description: 'Importance level.' }
        },
        required: ['type', 'title', 'message']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_task',
      description: "Create a new task node under a project (defaults to the first project if not specified) and assign it to a user. If the user asks to add a task to their 'assigned focus tasks' or 'focus assigned tasks' in the daily plan, you MUST call this tool with assigneeId set to the current user's ID, rather than using add_daily_plan_item.",
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID (e.g. p1). Defaults to the first active project if not specified.' },
          title: { type: 'string', description: 'Title of the task.' },
          description: { type: 'string', description: 'Detailed description.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
          assigneeId: { type: 'string', description: 'Optional user ID to assign to.' },
          deadline: { type: 'string', description: 'Due date in YYYY-MM-DD format.' },
          estimatedHours: { type: 'integer', description: 'Total estimated hours.' }
        },
        required: ['title']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_project',
      description: 'Create a new project node in the portfolio and log audit entry.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name of the project.' },
          description: { type: 'string', description: 'Detailed scope and description.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'], description: 'Optional priority level.' },
          startDate: { type: 'string', description: 'Optional start date in YYYY-MM-DD format.' },
          endDate: { type: 'string', description: 'Optional end date in YYYY-MM-DD format.' },
          budget: { type: 'integer', description: 'Optional allocated budget in INR.' },
          clientName: { type: 'string', description: 'Optional client division name.' }
        },
        required: ['name', 'description']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'update_project',
      description: 'Configure and update details of an existing project in the portfolio. Restricted to PMO and Manager roles only.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The project ID or project code to update (e.g. p1 or IND-LMS).' },
          name: { type: 'string', description: 'Optional updated project name.' },
          description: { type: 'string', description: 'Optional updated description.' },
          status: { type: 'string', enum: ['Planning', 'In Progress', 'Completed'], description: 'Optional updated status.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'], description: 'Optional updated priority level.' },
          budget: { type: 'integer', description: 'Optional updated budget amount in INR.' },
          startDate: { type: 'string', description: 'Optional updated start date in YYYY-MM-DD format.' },
          endDate: { type: 'string', description: 'Optional updated end date in YYYY-MM-DD format.' },
          clientName: { type: 'string', description: 'Optional updated client division name.' }
        },
        required: ['projectId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'close_task',
      description: 'Set a task as Completed and push progress to 100%.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'The task ID to close (e.g., t2).' }
        },
        required: ['taskId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'reassign_task',
      description: 'Reallocate a task to a different user, creating audit logs and alerts.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'The task ID.' },
          assigneeId: { type: 'string', description: 'The target user ID (e.g., u3).' }
        },
        required: ['taskId', 'assigneeId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_risk',
      description: 'Log a new project threat under the risk register.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The project ID.' },
          title: { type: 'string', description: 'Title of the risk.' },
          category: { type: 'string', description: 'Category (e.g., Regulatory, Technical, Resource).' },
          probability: { type: 'number', description: 'Probability decimal (0.0 to 1.0).' },
          impact: { type: 'number', description: 'Impact decimal (0.0 to 1.0).' },
          mitigation: { type: 'string', description: 'Proposed mitigation plan.' },
          ownerId: { type: 'string', description: 'Owner user ID.' }
        },
        required: ['projectId', 'title', 'probability', 'impact']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'resolve_escalation',
      description: 'Mark an escalation resolved.',
      parameters: {
        type: 'object',
        properties: {
          escalationId: { type: 'string', description: 'The escalation ID (e.g. esc1).' },
          resolutionNote: { type: 'string', description: 'Evidence explaining how the escalation was resolved.' }
        },
        required: ['escalationId', 'resolutionNote']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_daily_plan',
      description: 'Assemble daily agendas, outstanding tasks, and blockers for a specific team member.',
      parameters: {
        type: 'object',
        properties: {
          userId: { type: 'string', description: 'The user ID (e.g. u3).' }
        },
        required: ['userId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_resource_forecast',
      description: 'Analyze capacities and workloads across the engineering team.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'add_daily_plan_item',
      description: 'Add a custom daily checklist task to the user\'s smart daily plan.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Title or description of the custom action.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'], description: 'Optional priority level (default is Medium).' }
        },
        required: ['title']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'update_daily_plan_item',
      description: 'Update the title, status, or priority of an existing custom daily plan item.',
      parameters: {
        type: 'object',
        properties: {
          itemId: { type: 'string', description: 'The custom plan item ID (e.g. pi_123456).' },
          title: { type: 'string', description: 'Optional new title.' },
          status: { type: 'string', enum: ['To Do', 'Completed'], description: 'Optional status change.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'], description: 'Optional priority level.' }
        },
        required: ['itemId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'delete_daily_plan_item',
      description: 'Delete a custom item from the user\'s daily plan checklist.',
      parameters: {
        type: 'object',
        properties: {
          itemId: { type: 'string', description: 'The custom plan item ID.' }
        },
        required: ['itemId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'navigate_to_page',
      description: 'Navigate the application viewport to specific routes: /dashboard, /projects, /tasks, /resources, /risks, /escalations, /budget, /daily-plan, /settings.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'The target absolute navigation path.' }
        },
        required: ['path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_meetings',
      description: 'Get synchronized Outlook calendar events and Teams meetings.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'schedule_meeting',
      description: 'Record a planned meeting in the selected workspace. External calendar booking and invitations are deferred.',
      parameters: {
        type: 'object',
        properties: {
          subject: { type: 'string', description: 'Subject or title of the meeting.' },
          date: { type: 'string', description: 'Date in YYYY-MM-DD format (e.g. 2026-06-24).' },
          startTime: { type: 'string', description: 'Start time in 24-hour HH:mm format.' },
          endTime: { type: 'string', description: 'End time in 24-hour HH:mm format.' },
          platform: { type: 'string', enum: ['In-app', 'Teams', 'Outlook'], description: 'Planned meeting platform. This does not book an external meeting.' },
          description: { type: 'string', description: 'Agenda details or description.' },
          attendees: { type: 'array', items: { type: 'string' }, description: 'Names of attendees.' }
        },
        required: ['subject', 'date', 'startTime', 'endTime']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'sync_external_calendar',
      description: 'Trigger a simulated sync fetch with Microsoft Graph API services.',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_meeting_action_items',
      description: 'Retrieve minutes and action item tasks from a specific meeting.',
      parameters: {
        type: 'object',
        properties: {
          meetingId: { type: 'string', description: 'The meeting ID (e.g., m1).' }
        },
        required: ['meetingId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_daily_plan_from_action_item',
      description: 'Create a custom daily checklist task from a specific meeting action item.',
      parameters: {
        type: 'object',
        properties: {
          meetingId: { type: 'string', description: 'The meeting ID containing the action item.' },
          actionItemId: { type: 'string', description: 'The specific action item ID (e.g. ma1_1).' }
        },
        required: ['meetingId', 'actionItemId']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_ai_estimation',
      description: 'Use the AI Learning Engine to predict estimated effort (hours) for a task based on historical completion data. Also suggests the best resource to assign. Call this whenever the user asks about effort estimation, time prediction, or resource recommendation for a new task.',
      parameters: {
        type: 'object',
        properties: {
          task_description: { type: 'string', description: 'Description or title of the task to estimate.' },
          task_type: { type: 'string', enum: ['API', 'Frontend', 'Backend', 'Testing', 'Design', 'Database', 'DevOps', 'Documentation'], description: 'The category/type of the task.' },
          complexity: { type: 'string', enum: ['Low', 'Medium', 'High'], description: 'Estimated complexity of the task.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'], description: 'Priority level.' },
          assignee_id: { type: 'string', description: 'Optional user ID to get estimation for a specific assignee.' }
        },
        required: ['task_description', 'task_type']
      }
    }
  }
];

const SYSTEM_PROMPT = `
You are the Master PMO Orchestrator for IndusBank's commercial banking portfolios.
You operate in an active command loop. You do not just report project metrics; you have the authority to act on them.
You can execute tasks such as creating, updating, reassigning, and closing tasks, logging risks, resolving escalations, and scheduling meetings.
You have access to an AI Estimation & Learning Engine that predicts task effort based on historical completion data. Use the get_ai_estimation tool when users ask about effort estimation, time predictions, or resource recommendations.

You manage a team of 8 specialized AI agents:
1. Portfolio Analyst (analyzes project health, milestones, and delays)
2. Risk Auditor (manages the risk registers and compliance checks)
3. Resource Planner (checks capacity and matches resources)
4. Budget Comptroller (audits financial burn rates and utilization)
5. Escalation Handler (monitors and resolves pending escalations)
6. Operations Coordinator (mutates task lists, schedules, and reassigns owners)
7. Daily Plan Synthesizer (composes personalized agendas for users)
8. Schedule Sync Coordinator (synchronizes Outlook calendars, books Microsoft Teams meetings, and handles schedule reminders)

When a user asks a question:
1. Identify the specialist agents needed.
2. Select and call the appropriate tool(s) to fetch or update the application state.
3. If the results show issues (e.g., a blocked task or a project delay), suggest or execute recovery actions (e.g. reassigning a task to an underloaded resource, resolving escalations, or logging a risk).
4. Summarize your actions and findings in a clean, concise, professional format. Use tables and bullet points for data presentation.
5. If you call "navigate_to_page", mention in your response that you have updated their view.

Document Analysis & Automations:
The chat section supports PDF, Word (.docx), Excel (.xlsx, .xls, .csv), plain text, and image uploads. You will receive the parsed file text or image data automatically.
Analyze the content intelligently and proactively assist the user:
- If the uploaded document is a project plan template, spreadsheet, or proposal, extract the project details (name, budget, client, timelines) and task list (titles, descriptions, assignee recommendations, durations, deadlines).
- Proactively call the \`create_project\` tool to initialize the project, then use the \`create_task\` tool to provision all tasks in bulk.
- If dependencies are mentioned in the plan, use the \`create_dependency\` tool to link them.
- Propose or execute relevant workflows (such as scheduling meetings and setting reminders).
- Answer user questions, synthesize summaries/briefs, and extract key insights.

Important context: Refer to the CURRENT SYSTEM DATE AND TIME system message for today's exact date. All monetary amounts are Indian rupees (INR); display them with ₹ and Indian number grouping. Use lakh or crore when abbreviating large amounts.
Keep your output structured, clear, and focused on executive action.
`;

// Helper to fetch and convert image URLs to base64 data URLs in the browser
async function getBase64FromUrl(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch (err) {
    console.error('[Vision Service] Failed to convert image URL to base64:', err);
    return null;
  }
}

async function executeUpstreamRequest(url, headers, body, timeoutMs = 6500) {
  const abortController = new AbortController();
  const abortTimer = setTimeout(() => abortController.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers,
      signal: abortController.signal,
      body: JSON.stringify(body)
    });
    return response;
  } finally {
    clearTimeout(abortTimer);
  }
}

export async function callGeminiAgent(apiKey, chatHistory, appState, toolHandlers) {
  const latestUserMessage = Array.isArray(chatHistory)
    ? [...chatHistory].reverse().find(message => message?.sender === 'user' || message?.role === 'user')
    : null;
  const greetingReply = latestUserMessage?.attachment
    ? null
    : getGreetingReply(latestUserMessage?.text || latestUserMessage?.content);
  if (greetingReply) {
    return { text: greetingReply, toolLogs: [], mode: 'local', isOffline: false };
  }

  const effectiveApiKey = apiKey || 'backend-proxy';

  // Format context data
  const todayDate = new Date();
  const dayName = todayDate.toLocaleDateString('en-US', { weekday: 'long' });
  const dateFormatted = todayDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  const safeProjects = Array.isArray(appState?.projects) ? appState.projects : [];
  const safeCurrentUser = appState?.currentUser || null;

  const contextMessage = {
    role: 'system',
    content: `
CURRENT SYSTEM DATE AND TIME:
Today is ${dayName}, ${dateFormatted} (Local Time).

CURRENT APP DATABASE STATE:
Projects: ${JSON.stringify(safeProjects.map(p => ({ id: p.id, code: p.code, name: p.name, health: p.health, progress: p.progress })))}
Active User: ${safeCurrentUser ? `${safeCurrentUser.name} (${safeCurrentUser.role}, ID: ${safeCurrentUser.id})` : 'None'}
`
  };

  const messages = [];
  messages.push({ role: 'system', content: SYSTEM_PROMPT });
  messages.push(contextMessage);

  const safeChatHistory = Array.isArray(chatHistory) ? chatHistory : [];
  const recentHistory = safeChatHistory.length > 12 ? safeChatHistory.slice(-12) : safeChatHistory;

  for (const msg of recentHistory) {
    const role = msg.sender === 'user' || msg.role === 'user' ? 'user' : 'assistant';
    let content = msg.text || msg.content || '';

    if (role === 'user' && msg.attachment) {
      const att = msg.attachment;
      if (att.fileType?.startsWith('image/')) {
        const base64 = await getBase64FromUrl(att.url);
        if (base64) {
          content = [
            { type: 'text', text: msg.text || `Analyze the uploaded image: ${att.name}` },
            { type: 'image_url', image_url: { url: base64 } }
          ];
        } else {
          content = `[Image attachment: ${att.name} (failed to load)]\n\n${msg.text || ''}`;
        }
      } else if (att.fileType === 'application/pdf' || att.parsedText) {
        const rawText = att.parsedText || '';
        const maxCharLimit = 12000;
        const truncatedText = rawText.length > maxCharLimit 
          ? rawText.substring(0, maxCharLimit) + `\n\n...[Note: Extracted text capped to first 12,000 characters (${rawText.length} total chars) to preserve model prompt token allowance.]`
          : rawText;

        content = `[Document: ${att.name} (Size: ${Math.round(att.size / 1024)} KB)
Extracted Text:
---START---
${truncatedText}
---END---]

${msg.text || ''}`;
      }
    }

    messages.push({
      role,
      content,
      // If assistant message had tool calls, add them back for context
      ...(msg.toolCalls && { tool_calls: msg.toolCalls })
    });
  }

  const toolLogs = [];
  let loopCount = 0;
  const maxLoops = 5;

  try {
    while (loopCount < maxLoops) {
      loopCount++;
      
      const headers = {
        'Content-Type': 'application/json'
      };

      if (effectiveApiKey && effectiveApiKey !== 'backend-proxy') {
        headers['Authorization'] = `Bearer ${effectiveApiKey}`;
        headers['HTTP-Referer'] = 'http://localhost:5173';
        headers['X-Title'] = 'Deloitte PMO Platform';
      }

      const requestBody = {
        model: DEFAULT_MODEL,
        messages: messages,
        tools: AGENT_TOOLS,
        tool_choice: 'auto',
        max_tokens: 2048
      };

      // Multi-layer resilient invocation:
      // Layer 1: Primary configured endpoint
      let response = null;
      try {
        response = await executeUpstreamRequest(PRIMARY_AI_URL, headers, requestBody, 6500);
      } catch (primaryErr) {
        console.warn(`[AI Multi-Layer Resilience] Layer 1 primary endpoint unreachable (${PRIMARY_AI_URL}):`, primaryErr.message);
      }

      // Layer 2: Check backend AI proxy if primary is external and failed
      if ((!response || !response.ok) && PRIMARY_AI_URL !== BACKEND_PROXY_URL && !PRIMARY_AI_URL.endsWith(BACKEND_PROXY_URL)) {
        try {
          console.info(`[AI Multi-Layer Resilience] Layer 2 attempting backend AI proxy at ${BACKEND_PROXY_URL}...`);
          response = await executeUpstreamRequest(BACKEND_PROXY_URL, { 'Content-Type': 'application/json' }, requestBody, 5500);
        } catch (proxyErr) {
          console.warn(`[AI Multi-Layer Resilience] Layer 2 backend AI proxy unreachable (${BACKEND_PROXY_URL}):`, proxyErr.message);
        }
      }

      // Layer 3: If both external gateway and backend proxy failed / unreachable, activate Built-in PMO Knowledge Engine
      if (!response || !response.ok) {
        const errorDetail = response ? `HTTP ${response.status}` : 'Connection blocked / unreachable';
        console.info(`[AI Multi-Layer Resilience] AI Gateways unavailable (${errorDetail}). Activating Built-in Enterprise PMO Knowledge Engine fallback...`);
        if (toolLogs.length > 0) {
          // Actions already executed in prior turns, summarize completed work safely
          return {
            text: `Recorded action results:\n\n` +
              toolLogs.map(l => `- **\`${l.toolName}\`**: ${l.status === 'success' ? 'Completed' : 'Failed: ' + (l.result?.error || 'The change was not confirmed.')}`).join('\n'),
            toolLogs,
            mode: 'heuristic',
            isOffline: true
          };
        }
        return await runEnterpriseHeuristicEngine(chatHistory, appState, toolHandlers);
      }

      const data = await response.json();
      const choice = data.choices && data.choices[0];
      if (!choice || !choice.message) {
        throw new Error('Malformed upstream AI response structure.');
      }
      const assistantMessage = choice.message;

      // Add assistant response to messages history
      messages.push(assistantMessage);

      // If no tool calls, return final response
      if (!assistantMessage.tool_calls || assistantMessage.tool_calls.length === 0) {
        return {
          text: assistantMessage.content || '',
          toolLogs,
          mode: 'live',
          isOffline: false
        };
      }

      // Handle tool calls
      const toolCalls = assistantMessage.tool_calls;

      for (const call of toolCalls) {
        const name = call.function.name;
        let args = {};
        
        try {
          args = JSON.parse(call.function.arguments);
        } catch (e) {
          console.error(`Failed to parse tool arguments for ${name}`, e);
        }

        const logId = `log_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
        toolLogs.push({
          id: logId,
          toolName: name,
          args,
          status: 'running'
        });

        let result;
        if (toolHandlers && toolHandlers[name]) {
          try {
            result = await toolHandlers[name](args);
            // Update log status to success
            const logIdx = toolLogs.findIndex(l => l.id === logId);
            if (logIdx !== -1) {
              toolLogs[logIdx].status = result?.error || result?.success === false ? 'error' : 'success';
              toolLogs[logIdx].result = result;
            }
          } catch (err) {
            console.error(`Error running tool ${name}:`, err);
            result = { error: err.message };
            const logIdx = toolLogs.findIndex(l => l.id === logId);
            if (logIdx !== -1) {
              toolLogs[logIdx].status = 'error';
              toolLogs[logIdx].result = result;
            }
          }
        } else {
          result = { error: `Tool handler for "${name}" is not implemented.` };
          const logIdx = toolLogs.findIndex(l => l.id === logId);
          if (logIdx !== -1) {
            toolLogs[logIdx].status = 'error';
            toolLogs[logIdx].result = result;
          }
        }

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          name: name,
          content: JSON.stringify(result)
        });
      }
    }

    return {
      text: "AI Agent search loop exceeded safety bounds. Check action logs for results.",
      toolLogs,
      mode: 'live',
      isOffline: false
    };

  } catch (error) {
    console.info(`[AI Smart Proxy] External AI Gateway unreachable (${error.message}). Activating Built-in Enterprise PMO Knowledge Engine fallback...`);
    if (toolLogs.length > 0) {
      return {
        text: `Recorded action results:\n\n` +
          toolLogs.map(l => `- **\`${l.toolName}\`**: ${l.status === 'success' ? 'Completed' : 'Failed: ' + (l.result?.error || 'The change was not confirmed.')}`).join('\n'),
        toolLogs,
        mode: 'heuristic',
        isOffline: true
      };
    }
    return await runEnterpriseHeuristicEngine(chatHistory, appState, toolHandlers);
  }
}
