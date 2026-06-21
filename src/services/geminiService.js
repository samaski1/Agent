// OpenRouter AI Agent Orchestrator Integration

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-4o-mini';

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
      name: 'generate_standup_briefing',
      description: 'Synthesize standard daily standup briefings highlighting tasks needing immediate attention.',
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
      name: 'update_task_status',
      description: 'Update the status of a specific task and register audit trail.',
      parameters: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'The task ID to update (e.g., t3).' },
          status: { type: 'string', enum: ['To Do', 'In Progress', 'Blocked', 'Review', 'Completed'], description: 'The new status.' }
        },
        required: ['taskId', 'status']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_task',
      description: 'Create a new task node under a project and log audit entry.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The project ID (e.g. p1).' },
          title: { type: 'string', description: 'Title of the task.' },
          description: { type: 'string', description: 'Detailed description.' },
          priority: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
          assigneeId: { type: 'string', description: 'Optional user ID to assign to.' },
          deadline: { type: 'string', description: 'Due date in YYYY-MM-DD format.' },
          estimatedHours: { type: 'integer', description: 'Total estimated hours.' }
        },
        required: ['projectId', 'title']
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
          escalationId: { type: 'string', description: 'The escalation ID (e.g. esc1).' }
        },
        required: ['escalationId']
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
      description: 'Schedule a new Microsoft Teams meeting or Outlook Calendar event.',
      parameters: {
        type: 'object',
        properties: {
          subject: { type: 'string', description: 'Subject or title of the meeting.' },
          date: { type: 'string', description: 'Date in YYYY-MM-DD format (e.g. 2026-06-21).' },
          startTime: { type: 'string', description: 'Start time (e.g. 11:30 AM).' },
          endTime: { type: 'string', description: 'End time (e.g. 12:30 PM).' },
          platform: { type: 'string', enum: ['Teams', 'Outlook'], description: 'The video/calendar platform (default is Teams).' },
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
  }
];

const SYSTEM_PROMPT = `
You are the Master PMO Orchestrator for IndusBank's commercial banking portfolios.
You operate in an active command loop. You do not just report project metrics; you have the authority to act on them.
You can execute tasks such as creating, updating, reassigning, and closing tasks, logging risks, resolving escalations, and scheduling meetings.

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

Important context: Today is Sunday, June 21, 2026. All operations happen in INR.
Keep your output structured, clear, and focused on executive action.
`;

export async function callGeminiAgent(apiKey, chatHistory, appState, toolHandlers) {
  if (!apiKey) {
    return {
      text: "OpenRouter API Key not configured. Please enter your `VITE_OPENROUTER_API_KEY` in the `.env` file at the project root to enable live agent features.",
      toolLogs: []
    };
  }

  // Format context data
  const contextMessage = {
    role: 'system',
    content: `
CURRENT APP DATABASE STATE:
Projects: ${JSON.stringify(appState.projects.map(p => ({ id: p.id, code: p.code, name: p.name, health: p.health, progress: p.progress })))}
Active User: ${appState.currentUser ? `${appState.currentUser.name} (${appState.currentUser.role}, ID: ${appState.currentUser.id})` : 'None'}
`
  };

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    contextMessage,
    ...chatHistory.map(msg => ({
      role: msg.sender === 'user' ? 'user' : 'assistant',
      content: msg.text,
      // If assistant message had tool calls, add them back for context
      ...(msg.toolCalls && { tool_calls: msg.toolCalls })
    }))
  ];

  const toolLogs = [];
  let loopCount = 0;
  const maxLoops = 5;

  try {
    while (loopCount < maxLoops) {
      loopCount++;
      
      const response = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': 'http://localhost:5173',
          'X-Title': 'Nexus PMO'
        },
        body: JSON.stringify({
          model: DEFAULT_MODEL,
          messages: messages,
          tools: AGENT_TOOLS,
          tool_choice: 'auto'
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`OpenRouter API request failed: ${response.status} - ${errorText}`);
      }

      const data = await response.json();
      const choice = data.choices[0];
      const assistantMessage = choice.message;

      // Add assistant response to messages history
      messages.push(assistantMessage);

      // If no tool calls, return final response
      if (!assistantMessage.tool_calls || assistantMessage.tool_calls.length === 0) {
        return {
          text: assistantMessage.content || '',
          toolLogs
        };
      }

      // Handle tool calls
      const toolCalls = assistantMessage.tool_calls;
      const toolResponses = [];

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
        if (toolHandlers[name]) {
          try {
            result = await toolHandlers[name](args);
            // Update log status to success
            const logIdx = toolLogs.findIndex(l => l.id === logId);
            if (logIdx !== -1) {
              toolLogs[logIdx].status = 'success';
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
      toolLogs
    };

  } catch (error) {
    console.error('API Error in callGeminiAgent:', error);
    return {
      text: `Failed to connect with OpenRouter. Technical reason: ${error.message}. Please verify your API key configuration.`,
      toolLogs
    };
  }
}
