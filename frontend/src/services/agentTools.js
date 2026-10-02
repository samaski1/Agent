import { 
  getProjectHealthScore, 
  predictProjectDelay, 
  recommendResource, 
  generateAIInsights, 
  generateStandupBriefing,
  generateAsyncStatusSummary, 
  getPortfolioMetrics 
} from '../utils/aiEngine';
import { generateDailyPlan } from '../data/mockData';
import { predictETA, getResourceProfiles, getExecutiveInsights } from '../utils/learningEngine';

// Factory to bind current context state, dispatch, and navigate to LLM tools
export function buildToolHandlers(state, dispatch, navigate) {
  const todayStr = new Date().toISOString().substring(0, 10);

  return {
    async get_project_status({ projectId }) {
      const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
      if (!proj) return { error: `Project not found with identifier: ${projectId}` };
      
      const projectTasks = state.tasks.filter(t => t.projectId === proj.id);
      const healthScore = getProjectHealthScore(proj, projectTasks);
      const delayProb = predictProjectDelay(proj, projectTasks);

      return {
        project: {
          id: proj.id,
          code: proj.code,
          name: proj.name,
          health: proj.health,
          progress: `${proj.progress}%`,
          startDate: proj.startDate,
          endDate: proj.endDate,
          budget: `INR ${proj.budget / 100000} Lakhs`,
          spent: `INR ${proj.spent / 100000} Lakhs`,
          healthScore,
          delayProbability: `${delayProb}%`
        },
        taskBreakdown: {
          total: projectTasks.length,
          completed: projectTasks.filter(t => t.status === 'Completed').length,
          blocked: projectTasks.filter(t => t.status === 'Blocked').length,
          inProgress: projectTasks.filter(t => t.status === 'In Progress').length,
          todo: projectTasks.filter(t => t.status === 'To Do').length
        }
      };
    },

    async list_tasks({ projectId, status }) {
      let filtered = state.tasks;
      if (projectId) {
        const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
        if (proj) filtered = filtered.filter(t => t.projectId === proj.id);
      }
      if (status) {
        filtered = filtered.filter(t => t.status.toLowerCase() === status.toLowerCase());
      }
      
      return filtered.map(t => {
        const proj = state.projects.find(p => p.id === t.projectId);
        const assignee = state.users.find(u => u.id === t.assigneeId);
        return {
          id: t.id,
          projectCode: proj ? proj.code : 'IND',
          title: t.title,
          status: t.status,
          priority: t.priority,
          assignee: assignee ? assignee.name : 'Unassigned',
          deadline: t.deadline,
          progress: `${t.progress}%`
        };
      });
    },

    async get_overdue_tasks({ projectId }) {
      let filtered = state.tasks.filter(t => {
        return t.status !== 'Completed' && new Date(t.deadline) < new Date(todayStr);
      });
      
      if (projectId) {
        const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
        if (proj) filtered = filtered.filter(t => t.projectId === proj.id);
      }

      return filtered.map(t => {
        const proj = state.projects.find(p => p.id === t.projectId);
        const assignee = state.users.find(u => u.id === t.assigneeId);
        return {
          id: t.id,
          projectCode: proj ? proj.code : 'IND',
          title: t.title,
          deadline: t.deadline,
          assignee: assignee ? assignee.name : 'Unassigned',
          delayDays: Math.round((new Date(todayStr) - new Date(t.deadline)) / (1000 * 60 * 60 * 24))
        };
      });
    },

    async list_risks({ projectId }) {
      let filtered = state.risks;
      if (projectId) {
        const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
        if (proj) filtered = filtered.filter(r => r.projectId === proj.id);
      }
      return filtered.map(r => {
        const proj = state.projects.find(p => p.id === r.projectId);
        const owner = state.users.find(u => u.id === r.ownerId);
        return {
          id: r.id,
          projectCode: proj ? proj.code : 'GLOBAL',
          title: r.title,
          category: r.category,
          score: r.score,
          status: r.status,
          owner: owner ? owner.name : 'Unassigned',
          mitigation: r.mitigation
        };
      });
    },

    async list_escalations({ projectId }) {
      let filtered = state.escalations;
      if (projectId) {
        const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
        if (proj) filtered = filtered.filter(e => e.projectId === proj.id);
      }
      return filtered.map(e => {
        const proj = state.projects.find(p => p.id === e.projectId);
        const raisedBy = state.users.find(u => u.id === e.raisedById);
        const assignedTo = state.users.find(u => u.id === e.assignedToId);
        return {
          id: e.id,
          projectCode: proj ? proj.code : 'GLOBAL',
          title: e.title,
          priority: e.priority,
          level: e.level,
          status: e.status,
          raisedBy: raisedBy ? raisedBy.name : 'Unknown',
          assignedTo: assignedTo ? assignedTo.name : 'Unassigned'
        };
      });
    },

    async recommend_resource_for_task({ taskId }) {
      const task = state.tasks.find(t => t.id === taskId);
      if (!task) return { error: `Task not found: ${taskId}` };
      
      const recommendations = recommendResource(task, state.users);
      return {
        task: { id: task.id, title: task.title, tags: task.tags },
        recommendations: recommendations.map(rec => ({
          id: rec.id,
          name: rec.name,
          role: rec.role,
          workload: `${rec.workload}%`,
          department: rec.department,
          matchScore: rec.matchScore,
          skills: rec.skills
        }))
      };
    },

    async get_portfolio_health() {
      const metrics = getPortfolioMetrics(state.projects, state.tasks, state.risks, state.escalations, state.users);
      return {
        overallHealthScore: `${metrics.avgHealth}/100`,
        activeProjects: metrics.totalProjects,
        projectsAtRisk: metrics.atRisk,
        openEscalationsCount: metrics.openEsc,
        highUnresolvedRisksCount: metrics.highRisks,
        overloadedResourcesCount: metrics.overloaded,
        portfolioBudgetUtilization: `${metrics.budgetPct}%`,
        overdueTasksCount: metrics.overdueTasks,
        blockedTasksCount: metrics.blockedTasks
      };
    },

    async generate_status_summary() {
      const briefing = generateAsyncStatusSummary(state.projects, state.tasks, state.escalations);
      return briefing;
    },

    async generate_standup_briefing() {
      return this.generate_status_summary();
    },

    async run_portfolio_risk_scan() {
      const insights = generateAIInsights(state.projects, state.tasks, state.risks, state.escalations, state.users);
      return {
        scanTime: timestamp(),
        criticalThreatsCount: insights.filter(i => i.priority === 'Critical').length,
        highThreatsCount: insights.filter(i => i.priority === 'High').length,
        flaggedInsights: insights.map(ins => ({
          id: ins.id,
          priority: ins.priority,
          title: ins.title,
          detail: ins.detail,
          suggestedAction: ins.action,
          actionType: ins.actionType,
          taskId: ins.taskId,
          projectId: ins.projectId,
          riskId: ins.riskId
        }))
      };
    },

    async get_budget_status({ projectId }) {
      if (projectId) {
        const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
        if (!proj) return { error: `Project not found: ${projectId}` };
        const budget = state.budgetData[proj.id];
        if (!budget) return { error: `No budget data for project ID: ${proj.id}` };
        
        return {
          projectId: proj.id,
          projectCode: proj.code,
          allocated: `INR ${budget.total / 100000} Lakhs`,
          spent: `INR ${budget.spent / 100000} Lakhs`,
          utilization: `${Math.round((budget.spent / budget.total) * 100)}%`,
          monthlyBurn: `INR ${budget.monthlyBurn / 100000} Lakhs`,
          monthsRemaining: budget.monthsRemaining,
          categories: budget.categories
        };
      }
      
      return Object.keys(state.budgetData).map(pId => {
        const proj = state.projects.find(p => p.id === pId);
        const budget = state.budgetData[pId];
        return {
          projectCode: proj ? proj.code : pId,
          allocated: `INR ${budget.total / 100000} Lakhs`,
          spent: `INR ${budget.spent / 100000} Lakhs`,
          utilization: `${Math.round((budget.spent / budget.total) * 100)}%`
        };
      });
    },

    async update_budget({ projectId, total, spent, monthlyBurn, design, development, qa, infrastructure, management }) {
      const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
      if (!proj) return { error: `Project not found: ${projectId}` };

      const isPMO = state.currentUser?.role === 'PMO';
      const isManagerOfProject = state.currentUser?.id === proj.managerId;

      if (!isPMO && !isManagerOfProject) {
        return { error: 'Unauthorized: Only the PMO role or the project manager is permitted to modify or configure budget allocations.' };
      }

      const budget = state.budgetData[proj.id];
      if (!budget) return { error: `No budget data for project ID: ${proj.id}` };

      const updates = {};
      if (total !== undefined) updates.total = parseFloat(total);
      if (spent !== undefined) updates.spent = parseFloat(spent);
      if (monthlyBurn !== undefined) updates.monthlyBurn = parseFloat(monthlyBurn);
      
      const newCategories = { ...budget.categories };
      let hasCategoryUpdates = false;
      if (design !== undefined) { newCategories.design = parseFloat(design); hasCategoryUpdates = true; }
      if (development !== undefined) { newCategories.development = parseFloat(development); hasCategoryUpdates = true; }
      if (qa !== undefined) { newCategories.qa = parseFloat(qa); hasCategoryUpdates = true; }
      if (infrastructure !== undefined) { newCategories.infrastructure = parseFloat(infrastructure); hasCategoryUpdates = true; }
      if (management !== undefined) { newCategories.management = parseFloat(management); hasCategoryUpdates = true; }

      if (hasCategoryUpdates) {
        updates.categories = newCategories;
      }

      dispatch({
        type: 'UPDATE_BUDGET',
        payload: {
          projectId: proj.id,
          updates
        }
      });

      const changes = Object.keys(updates).map(k => {
        if (k === 'categories') {
          return `categories={${Object.keys(newCategories).map(catKey => `${catKey}: ${newCategories[catKey]}`).join(', ')}}`;
        }
        return `${k}=${updates[k]}`;
      }).join(', ');

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'UPDATE_BUDGET',
          entity: `Budget (${proj.code})`,
          detail: `AI updated budget metrics: ${changes}.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { 
        success: true, 
        message: `Budget allocations for project "${proj.name}" (${proj.code}) successfully updated.`, 
        budget: { ...budget, ...updates }
      };
    },

    async update_task_status({ taskId, status }) {
      const task = state.tasks.find(t => t.id === taskId);
      if (!task) return { error: `Task not found: ${taskId}` };

      dispatch({
        type: 'UPDATE_TASK_STATUS',
        payload: { id: taskId, status }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'UPDATE_TASK_STATUS',
          entity: `Task (${taskId})`,
          detail: `AI updated status to "${status}".`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Task "${task.title}" (${taskId}) status updated to "${status}".` };
    },

    async update_task({ taskId, title, description, status, progress, priority, deadline, assigneeId, estimatedHours, loggedHours }) {
      const task = state.tasks.find(t => t.id === taskId);
      if (!task) return { error: `Task not found: ${taskId}` };

      const updates = {};
      if (title !== undefined) updates.title = title;
      if (description !== undefined) updates.description = description;
      if (status !== undefined) updates.status = status;
      if (progress !== undefined) {
        const val = parseInt(progress);
        updates.progress = isNaN(val) ? task.progress : val;
        // If progress is set to 100, auto-set status to Completed
        if (updates.progress === 100 && status === undefined) {
          updates.status = 'Completed';
        }
      }
      if (status === 'Completed' && progress === undefined) {
        updates.progress = 100;
      }
      if (priority !== undefined) updates.priority = priority;
      if (deadline !== undefined) updates.deadline = deadline;
      if (assigneeId !== undefined) updates.assigneeId = assigneeId;
      if (estimatedHours !== undefined) updates.estimatedHours = parseInt(estimatedHours);
      if (loggedHours !== undefined) updates.loggedHours = parseInt(loggedHours);

      const updatedTask = {
        ...task,
        ...updates
      };

      dispatch({
        type: 'UPDATE_TASK',
        payload: updatedTask
      });

      const changes = Object.keys(updates).map(k => `${k}="${updates[k]}"`).join(', ');

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'UPDATE_TASK',
          entity: `Task (${taskId})`,
          detail: `AI updated task details: ${changes}.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      if (assigneeId !== undefined && assigneeId !== task.assigneeId && assigneeId !== '') {
        const newAssignee = state.users.find(u => u.id === assigneeId);
        dispatch({
          type: 'ADD_NOTIFICATION',
          payload: {
            id: `n_${Date.now()}`,
            type: 'task_update',
            title: 'Task Assigned',
            message: `Task "${updatedTask.title}" has been assigned to you by AI Orchestrator.`,
            projectId: task.projectId,
            timestamp: new Date().toISOString(),
            priority: 'Normal',
            read: false,
            recipientId: assigneeId,
            navigateTo: '/tasks'
          }
        });
      }

      return { success: true, message: `Task "${updatedTask.title}" (${taskId}) updated successfully.`, task: updatedTask };
    },

    async delete_task({ taskId }) {
      const task = state.tasks.find(t => t.id === taskId);
      if (!task) return { error: `Task not found: ${taskId}` };

      dispatch({
        type: 'DELETE_TASK',
        payload: taskId
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'DELETE_TASK',
          entity: `Task (${taskId})`,
          detail: `AI deleted task: "${task.title}".`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Task "${task.title}" (${taskId}) was deleted successfully.` };
    },

    async create_dependency({ fromTaskId, toTaskId, impact }) {
      const fromTask = state.tasks.find(t => t.id === fromTaskId);
      const toTask = state.tasks.find(t => t.id === toTaskId);
      
      if (!fromTask) return { error: `Blocker task not found: ${fromTaskId}` };
      if (!toTask) return { error: `Blocked task not found: ${toTaskId}` };

      const depId = `d_${Date.now()}`;
      const dependencyObj = {
        id: depId,
        fromTaskId,
        toTaskId,
        type: 'Finish-to-Start',
        impact: impact || 'High',
        status: 'Active'
      };

      dispatch({
        type: 'ADD_DEPENDENCY',
        payload: dependencyObj
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'CREATE_DEPENDENCY',
          entity: `Dependency (${depId})`,
          detail: `AI blocked task "${toTask.title}" by "${fromTask.title}" (Impact: ${impact || 'High'}).`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Dependency created: Task "${toTask.title}" is now blocked by "${fromTask.title}".`, dependency: dependencyObj };
    },

    async delete_dependency({ dependencyId }) {
      const dep = state.dependencies.find(d => d.id === dependencyId);
      if (!dep) return { error: `Dependency not found: ${dependencyId}` };

      dispatch({
        type: 'DELETE_DEPENDENCY',
        payload: dependencyId
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'DELETE_DEPENDENCY',
          entity: `Dependency (${dependencyId})`,
          detail: `AI removed dependency blockage linking ${dep.fromTaskId} and ${dep.toTaskId}.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Dependency relationship (${dependencyId}) removed successfully.` };
    },

    async create_notification({ type, title, message, projectId, priority }) {
      const notifId = `n_${Date.now()}`;
      const notifObj = {
        id: notifId,
        type: type || 'ai_insight',
        title,
        message,
        projectId: projectId || '',
        timestamp: new Date().toISOString(),
        priority: priority || 'Normal',
        read: false,
        navigateTo: '/notifications'
      };

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: notifObj
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'CREATE_NOTIFICATION',
          entity: `Notification (${notifId})`,
          detail: `AI set alert/reminder: "${title}".`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Notification/Reminder alert "${title}" created successfully.`, notification: notifObj };
    },

    async create_task({ projectId, title, description, priority, assigneeId, deadline, estimatedHours }) {
      let targetProjId = projectId;
      if (!targetProjId && state.projects && state.projects.length > 0) {
        targetProjId = state.projects[0].id;
      }
      const proj = state.projects.find(p => p.id === targetProjId || p.code === targetProjId);
      if (!proj) return { error: `Project not found: ${projectId || 'default'}` };
      
      const newTaskId = `t_${Date.now()}`;
      const isManagerOrPMO = ['Manager', 'PMO'].includes(state.currentUser?.role);
      const finalAssigneeId = assigneeId || (state.currentUser ? state.currentUser.id : '');
      const taskObj = {
        id: newTaskId,
        projectId: proj.id,
        title,
        description: description || '',
        status: 'To Do',
        priority: priority || 'Medium',
        assigneeId: finalAssigneeId,
        deadline: deadline || todayStr,
        progress: 0,
        estimatedHours: parseInt(estimatedHours) || 20,
        loggedHours: 0,
        tags: [],
        approvalStatus: isManagerOrPMO ? 'Approved' : 'Pending'
      };

      dispatch({
        type: 'ADD_TASK',
        payload: taskObj
      });

      if (!isManagerOrPMO) {
        // Also create an Activity Request so it appears in the manager's Activity Requests page
        const activityRequestId = `ar_${Date.now()}`;
        dispatch({
          type: 'ADD_ACTIVITY_REQUEST',
          payload: {
            id: activityRequestId,
            title: title,
            description: description || `Sub-task requested via AI Orchestrator under project "${proj.name}"`,
            category: 'Small Enhancement',
            relatedTaskId: null,
            relatedTaskTitle: null,
            projectId: proj.id,
            estimatedHours: parseInt(estimatedHours) || 20,
            requestedBy: state.currentUser?.id || finalAssigneeId,
            requestedByName: state.currentUser?.name || 'Team Member',
            requestedAt: new Date().toISOString(),
            status: 'Pending',
            reviewedBy: null,
            reviewedByName: null,
            reviewedAt: null,
            rejectReason: null,
            convertedTaskId: newTaskId
          }
        });

        const managers = (state.users || []).filter(u => u.role === 'Manager' || u.role === 'PMO');
        managers.forEach(mgr => {
          dispatch({
            type: 'ADD_NOTIFICATION',
            payload: {
              id: `n_${Date.now()}_${mgr.id}`,
              type: 'task_update',
              priority: 'Normal',
              title: 'Focus Task Approval Required',
              message: `${state.currentUser?.name || 'A team member'} requested focus task: "${title}"`,
              timestamp: new Date().toISOString(),
              read: false,
              recipientId: mgr.id,
              projectId: proj.id,
              navigateTo: '/activity-requests'
            }
          });
        });
      }

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'CREATE_TASK',
          entity: `Task (${newTaskId})`,
          detail: `AI created task: "${title}" under project "${proj.name}".`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      if (finalAssigneeId) {
        dispatch({
          type: 'ADD_NOTIFICATION',
          payload: {
            id: `n_${Date.now()}`,
            type: 'task_update',
            title: 'New Task Assigned',
            message: `You have been assigned to task: "${title}".`,
            projectId: proj.id,
            timestamp: new Date().toISOString(),
            priority: 'Normal',
            read: false,
            recipientId: finalAssigneeId,
            navigateTo: '/daily-plan'
          }
        });
      }

      return { success: true, message: `Task "${title}" created successfully with ID ${newTaskId}.`, task: taskObj };
    },

    async create_project({ name, description, priority, startDate, endDate, budget, clientName }) {
      if (state.currentUser?.role !== 'PMO' && state.currentUser?.role !== 'Manager') {
        return { error: 'Unauthorized: Only PMO and Manager roles are permitted to configure or create projects.' };
      }

      if (!name) return { error: 'Project name is required.' };
      
      const newId = `p_${Date.now()}`;
      
      // Generate project code from name
      const words = name.split(' ');
      const codePrefix = words.map(w => w[0] || '').join('').toUpperCase().substring(0, 3);
      const code = `IND-${codePrefix || 'PRJ'}`;
      
      const projectObj = {
        id: newId,
        name,
        code,
        description: description || '',
        status: 'Planning',
        health: 'On Track',
        priority: priority || 'Medium',
        progress: 0,
        budget: parseFloat(budget) || 1000000,
        spent: 0,
        startDate: startDate || todayStr,
        endDate: endDate || '2026-12-31',
        managerId: 'u2', // Default assignee manager
        pmoId: 'u1',
        clientName: clientName || 'IndusBank Portfolio Group',
        tags: ['New Project', 'AI Created'],
        milestones: [
          { id: `m_${newId}_1`, title: 'Kickoff and Scoping', dueDate: startDate || todayStr, status: 'In Progress' }
        ],
        teamIds: ['u2', 'u3']
      };

      dispatch({
        type: 'ADD_PROJECT',
        payload: projectObj
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'CREATE_PROJECT',
          entity: `Project (${newId})`,
          detail: `AI created project: "${name}" (Code: ${code}).`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_proj_${Date.now()}`,
          type: 'milestone',
          title: 'New Project Provisioned',
          message: `Project "${name}" (${code}) has been initialized by AI Orchestrator.`,
          projectId: newId,
          timestamp: new Date().toISOString(),
          priority: 'High',
          read: false,
          navigateTo: '/projects'
        }
      });

      return { 
        success: true, 
        message: `Project "${name}" created successfully with Code ${code} (ID: ${newId}).`, 
        project: projectObj 
      };
    },

    async update_project({ projectId, name, description, status, priority, budget, startDate, endDate, clientName }) {
      if (state.currentUser?.role !== 'PMO' && state.currentUser?.role !== 'Manager') {
        return { error: 'Unauthorized: Only PMO and Manager roles are permitted to configure or update projects.' };
      }

      const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
      if (!proj) return { error: `Project not found with identifier: ${projectId}` };

      const updatedProject = {
        ...proj,
        ...(name && { name }),
        ...(description && { description }),
        ...(status && { status }),
        ...(priority && { priority }),
        ...(budget && { budget: parseFloat(budget) }),
        ...(startDate && { startDate }),
        ...(endDate && { endDate }),
        ...(clientName && { clientName })
      };

      dispatch({
        type: 'UPDATE_PROJECT',
        payload: updatedProject
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'UPDATE_PROJECT',
          entity: `Project (${proj.id})`,
          detail: `AI updated project configurations for "${updatedProject.name}".`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { 
        success: true, 
        message: `Project "${updatedProject.name}" (${proj.code}) successfully updated.`, 
        project: updatedProject 
      };
    },

    async close_task({ taskId }) {
      const task = state.tasks.find(t => t.id === taskId);
      if (!task) return { error: `Task not found: ${taskId}` };

      dispatch({
        type: 'CLOSE_TASK',
        payload: taskId
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'CLOSE_TASK',
          entity: `Task (${taskId})`,
          detail: `AI marked task "${task.title}" as Completed.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Task "${task.title}" (${taskId}) marked as Completed and progress set to 100%.` };
    },

    async reassign_task({ taskId, assigneeId }) {
      const task = state.tasks.find(t => t.id === taskId);
      if (!task) return { error: `Task not found: ${taskId}` };
      
      const newAssignee = state.users.find(u => u.id === assigneeId);
      if (!newAssignee) return { error: `Assignee not found: ${assigneeId}` };

      dispatch({
        type: 'REASSIGN_TASK',
        payload: { id: taskId, newAssigneeId: assigneeId }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'REASSIGN_TASK',
          entity: `Task (${taskId})`,
          detail: `AI reassigned task "${task.title}" to ${newAssignee.name}.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}`,
          type: 'task_update',
          title: 'Task Reassigned',
          message: `Task "${task.title}" has been reassigned to ${newAssignee.name} by AI advisor.`,
          projectId: task.projectId,
          timestamp: new Date().toISOString(),
          priority: 'Normal',
          read: false,
          recipientId: assigneeId,
          navigateTo: '/tasks'
        }
      });

      return { success: true, message: `Task "${task.title}" reassigned to ${newAssignee.name}.` };
    },

    async create_risk({ projectId, title, category, probability, impact, mitigation, ownerId }) {
      const proj = state.projects.find(p => p.id === projectId || p.code === projectId);
      if (!proj) return { error: `Project not found: ${projectId}` };
      
      const prob = parseFloat(probability) || 0.5;
      const imp = parseFloat(impact) || 0.5;
      const score = Math.round(prob * imp * 20 * 10) / 10; // score metric (max 20)

      const riskId = `r_${Date.now()}`;
      const riskObj = {
        id: riskId,
        projectId: proj.id,
        title,
        category: category || 'Technical',
        probability: prob,
        impact: imp,
        score,
        status: 'Open',
        mitigation: mitigation || 'Continuous monitoring.',
        ownerId: ownerId || state.currentUser?.id || 'u1'
      };

      dispatch({
        type: 'ADD_RISK',
        payload: riskObj
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'CREATE_RISK',
          entity: `Risk (${riskId})`,
          detail: `AI logged risk: "${title}" under project "${proj.name}" (Score: ${score}).`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Risk "${title}" successfully logged under project "${proj.name}".`, risk: riskObj };
    },

    async resolve_escalation({ escalationId }) {
      const esc = state.escalations.find(e => e.id === escalationId);
      if (!esc) return { error: `Escalation not found: ${escalationId}` };

      dispatch({
        type: 'RESOLVE_ESCALATION',
        payload: escalationId
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'RESOLVE_ESCALATION',
          entity: `Escalation (${escalationId})`,
          detail: `AI resolved escalation: "${esc.title}".`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Escalation "${esc.title}" has been resolved.` };
    },

    async get_daily_plan({ userId }) {
      const plan = generateDailyPlan(userId, state.tasks, state.projects, state.escalations);
      if (!plan) return { error: `User not found: ${userId}` };
      
      const customItems = (state.dailyPlanItems || []).filter(item => item.userId === userId);
      return {
        ...plan,
        customPlanItems: customItems
      };
    },

    async add_daily_plan_item({ title, priority }) {
      if (!state.currentUser) return { error: 'No active user session found.' };
      
      const itemId = `pi_${Date.now()}`;
      const itemObj = {
        id: itemId,
        userId: state.currentUser.id,
        title,
        priority: priority || 'Medium',
        status: 'To Do'
      };

      dispatch({
        type: 'ADD_PLAN_ITEM',
        payload: itemObj
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'ADD_PLAN_ITEM',
          entity: `DailyPlanItem (${itemId})`,
          detail: `AI added daily plan item: "${title}" (Priority: ${priority || 'Medium'}).`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Added "${title}" to your daily plan.`, item: itemObj };
    },

    async update_daily_plan_item({ itemId, title, status, priority }) {
      const item = (state.dailyPlanItems || []).find(i => i.id === itemId);
      if (!item) return { error: `Daily plan item not found: ${itemId}` };

      const updates = {};
      if (title !== undefined) updates.title = title;
      if (status !== undefined) updates.status = status;
      if (priority !== undefined) updates.priority = priority;

      dispatch({
        type: 'UPDATE_PLAN_ITEM',
        payload: { id: itemId, ...updates }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'UPDATE_PLAN_ITEM',
          entity: `DailyPlanItem (${itemId})`,
          detail: `AI updated daily plan item ${itemId}: ${Object.keys(updates).map(k => `${k}="${updates[k]}"`).join(', ')}.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Daily plan item updated successfully.`, updates };
    },

    async delete_daily_plan_item({ itemId }) {
      const item = (state.dailyPlanItems || []).find(i => i.id === itemId);
      if (!item) return { error: `Daily plan item not found: ${itemId}` };

      dispatch({
        type: 'DELETE_PLAN_ITEM',
        payload: itemId
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'DELETE_PLAN_ITEM',
          entity: `DailyPlanItem (${itemId})`,
          detail: `AI deleted daily plan item: "${item.title}".`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Deleted daily plan item: "${item.title}".` };
    },

    async get_resource_forecast() {
      // Analyze capacities across active tasks
      const list = state.users.map(u => {
        const active = state.tasks.filter(t => t.assigneeId === u.id && t.status !== 'Completed');
        const estHoursRemaining = active.reduce((sum, t) => sum + Math.max(t.estimatedHours - t.loggedHours, 0), 0);
        return {
          id: u.id,
          name: u.name,
          role: u.role,
          workload: `${u.workload}%`,
          activeTasksCount: active.length,
          estHoursRemaining,
          status: u.workload > 85 ? 'Overloaded' : u.workload > 60 ? 'Close to Capacity' : 'Available'
        };
      });
      return {
        scanTime: timestamp(),
        resourceReport: list
      };
    },

    async navigate_to_page({ path }) {
      if (navigate) {
        navigate(path);
        return { success: true, message: `Navigated UI viewport to path: "${path}"` };
      }
      return { error: 'Navigation callbacks are not wired.' };
    },

    async list_meetings() {
      if (!state.currentUser) return { error: 'No active user session found.' };
      
      const { outlookConnected, teamsConnected } = state.integrations || {};
      if (!outlookConnected && !teamsConnected) {
        return { error: 'Microsoft integration is offline. Connect Outlook or Teams under Settings first.' };
      }

      const list = (state.meetings || []).filter(m => {
        return m.attendees?.includes(state.currentUser.name) || m.organizer === state.currentUser.name;
      });

      return {
        connectedState: state.integrations,
        lastSync: state.lastSyncTime,
        meetings: list
      };
    },

    async schedule_meeting({ subject, date, startTime, endTime, platform = 'Teams', description = '', attendees = [] }) {
      if (!state.currentUser) return { error: 'No active user session found.' };
      
      const isTeams = platform === 'Teams';
      const connectionFlag = isTeams ? state.integrations?.teamsConnected : state.integrations?.outlookConnected;
      
      if (!connectionFlag) {
        return { error: `Microsoft ${platform} integration is not connected. Please enable it in Settings or on your Daily Plan.` };
      }

      const meetId = `m_${Date.now()}`;
      const joinLink = isTeams ? `https://teams.microsoft.com/l/meetup-join/meet_${Math.random().toString(36).substr(2, 9)}` : '';
      
      const meetingObj = {
        id: meetId,
        subject,
        date,
        startTime,
        endTime,
        platform,
        organizer: state.currentUser.name,
        attendees: [state.currentUser.name, ...attendees],
        description,
        link: joinLink,
        synced: true,
        actionItems: []
      };

      dispatch({
        type: 'SCHEDULE_MEETING',
        payload: meetingObj
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'SCHEDULE_MEETING',
          entity: `Meeting (${meetId})`,
          detail: `AI scheduled a Microsoft ${platform} meeting: "${subject}" on ${date} at ${startTime}.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `notif_${Date.now()}`,
          type: 'ai_insight',
          priority: 'Normal',
          title: `Scheduled: ${subject}`,
          message: `Your ${platform} meeting has been booked on ${date} at ${startTime}.`,
          timestamp: new Date().toISOString(),
          read: false,
          navigateTo: '/daily-plan'
        }
      });

      return { success: true, message: `Successfully scheduled ${platform} meeting "${subject}".`, meeting: meetingObj };
    },

    async sync_external_calendar() {
      dispatch({ type: 'SYNC_EXTERNAL_CALENDAR' });
      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'SYNC_INTEGRATION',
          entity: 'Calendar',
          detail: 'AI triggered manual Microsoft Graph API calendar synchronization.',
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });
      return { success: true, message: 'Microsoft Outlook and Teams calendars synchronized successfully.' };
    },

    async get_meeting_action_items({ meetingId }) {
      const meet = (state.meetings || []).find(m => m.id === meetingId);
      if (!meet) return { error: `Meeting not found: ${meetingId}` };

      return {
        meeting: meet.subject,
        actionItems: meet.actionItems || []
      };
    },

    async create_daily_plan_from_action_item({ meetingId, actionItemId }) {
      const meet = (state.meetings || []).find(m => m.id === meetingId);
      if (!meet) return { error: `Meeting not found: ${meetingId}` };

      const actionItem = (meet.actionItems || []).find(ai => ai.id === actionItemId);
      if (!actionItem) return { error: `Action item not found in meeting: ${actionItemId}` };

      dispatch({
        type: 'ADD_PLAN_ITEM',
        payload: {
          id: `pi_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          userId: state.currentUser.id,
          title: `[${meet.platform} Action] ${actionItem.title}`,
          priority: 'High',
          status: 'To Do'
        }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'IMPORT_MEETING_ACTION',
          entity: `DailyPlanItem`,
          detail: `AI imported action item "${actionItem.title}" from meeting "${meet.subject}" to daily checklist.`,
          ipAddress: '127.0.0.1 (Agentic AI)'
        }
      });

      return { success: true, message: `Successfully imported "${actionItem.title}" into your Custom Daily Checklist.` };
    },

    get_ai_estimation: async (args) => {
      try {
        const history = state.taskCompletionHistory || [];
        const taskInput = {
          taskType: args.task_type || 'Backend',
          complexity: args.complexity || 'Medium',
          priority: args.priority || 'Medium',
          assigneeId: args.assignee_id || null,
          title: args.task_description || 'New Task',
          description: args.task_description || '',
          tags: []
        };
        const prediction = predictETA(taskInput, history, state.users);
        const profiles = getResourceProfiles(history, state.users);
        
        // Find best resource if not specified
        let resourceSuggestion = null;
        if (!args.assignee_id && profiles.length > 0) {
          const bestProfile = profiles
            .filter(p => p.strengths[taskInput.taskType] === 'Excellent' || p.strengths[taskInput.taskType] === 'Good')
            .sort((a, b) => b.avgAccuracy - a.avgAccuracy)[0];
          if (bestProfile) {
            resourceSuggestion = { name: bestProfile.name, userId: bestProfile.userId, accuracy: bestProfile.avgAccuracy };
          }
        }
        
        return {
          success: true,
          prediction: {
            estimatedHours: prediction.predictedHours,
            confidence: prediction.confidence + '%',
            basedOnSimilarTasks: prediction.basedOn,
            adjustmentReason: prediction.adjustmentReason
          },
          suggestedResource: resourceSuggestion,
          historicalDataPoints: history.length
        };
      } catch (err) {
        return { success: false, error: 'AI estimation engine encountered an error: ' + err.message };
      }
    }
  };
}

function timestamp() {
  return new Date().toISOString();
}
