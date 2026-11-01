import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { AlertCircle, BellRing, CalendarDays, GripVertical } from 'lucide-react';
import { taskDueDate, taskDelayActionLabel } from '../utils/taskDelay';
import { taskSourceOwner } from '../utils/taskSourceOwner';
import { isInterruptedTask, taskBoardStage } from '../utils/taskBoardStage';
import './TaskKanbanBoard.css';

const dueFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC',
});

const keyboardCoordinates = (event, { currentCoordinates }) => {
  if (event.code === 'ArrowRight') return { ...currentCoordinates, x: currentCoordinates.x + 296 };
  if (event.code === 'ArrowLeft') return { ...currentCoordinates, x: currentCoordinates.x - 296 };
  if (event.code === 'ArrowDown') return { ...currentCoordinates, y: currentCoordinates.y + 80 };
  if (event.code === 'ArrowUp') return { ...currentCoordinates, y: currentCoordinates.y - 80 };
  return undefined;
};

function TaskCardContent({ task, project, user, blocker, overdue, delayAction, onDelayReport,
  canSendCompletionReminder, onCompletionReminder, remindingTaskId, remindedTaskIds, overlay = false }) {
  const sourceOwner = !user ? taskSourceOwner(task) : '';
  const owner = user?.name || sourceOwner || 'Unassigned';
  const due = taskDueDate(task);
  const progress = Math.max(0, Math.min(100, Number(task.progress) || 0));

  return <div className={`layro-task-card ${overlay ? 'layro-task-card-overlay' : ''}`}>
    <div className="layro-task-card-top">
      <span className="layro-task-card-project" title={project?.name || 'No project'}>{project?.code || 'No project'}</span>
      <span className="layro-task-card-priority" data-priority={task.priority || 'Medium'}>{task.priority || 'Medium'}</span>
    </div>
    <div className="layro-task-card-title">{task.title}</div>
    {isInterruptedTask(task) && <span className="layro-task-card-status" data-status={task.status}>{task.status}</span>}
    {blocker && <div className="layro-task-card-blocker" title={`Blocked by ${blocker.title}`}>
      <AlertCircle size={13} aria-hidden="true" /><span>Blocked by {blocker.title}</span>
    </div>}
    {progress > 0 && <div className="layro-task-card-progress" aria-label={`${progress}% complete`}>
      <span className="layro-task-card-progress-track"><span style={{ width: `${progress}%` }} /></span>
      <span>{progress}%</span>
    </div>}
    <div className="layro-task-card-footer">
      <span className="layro-task-card-owner" title={sourceOwner ? `Workbook Activity Owner: ${sourceOwner}; not assigned to a workspace member` : owner}>
        <span className="layro-task-card-avatar">{user?.avatar || owner[0]?.toUpperCase() || '?'}</span>
        <span className="layro-task-card-owner-name">{sourceOwner ? `${sourceOwner} (source)` : owner}</span>
      </span>
      <span className={`layro-task-card-date ${overdue ? 'is-overdue' : ''}`} title={due ? `${overdue ? 'Overdue' : 'Due'} ${due}` : 'No due date'}>
        {overdue ? <AlertCircle size={13} aria-hidden="true" /> : <CalendarDays size={13} aria-hidden="true" />}
        {due ? dueFormatter.format(new Date(`${due}T12:00:00Z`)) : 'No date'}
      </span>
    </div>
    {!overlay && delayAction && <button type="button" className="layro-task-card-action" onMouseDown={event => event.stopPropagation()} onTouchStart={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); onDelayReport(task); }}>
      {taskDelayActionLabel[delayAction]}
    </button>}
    {!overlay && canSendCompletionReminder?.(task) && <button type="button"
      className="layro-task-card-action layro-task-card-reminder"
      disabled={Boolean(remindingTaskId) || remindedTaskIds?.has(task.id)}
      onMouseDown={event => event.stopPropagation()} onTouchStart={event => event.stopPropagation()}
      onClick={event => { event.stopPropagation(); onCompletionReminder(task); }}>
      <BellRing size={13} aria-hidden="true" />
      {remindingTaskId === task.id ? 'Sending reminder…' : remindedTaskIds?.has(task.id) ? 'Reminder sent today' : 'Send completion reminder'}
    </button>}
  </div>;
}

function DraggableTaskCard({ task, project, user, blocker, overdue, delayAction, canDrag, onOpenTask, onDelayReport,
  canSendCompletionReminder, onCompletionReminder, remindingTaskId, remindedTaskIds, dragging }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: task.id, disabled: !canDrag });
  return <div
    ref={setNodeRef}
    className={`layro-task-card-shell ${canDrag ? 'can-drag' : ''} ${isDragging ? 'is-dragging' : ''}`}
    role="button"
    tabIndex={0}
    aria-label={`Open task: ${task.title}`}
    onClick={() => { if (!dragging) onOpenTask(task.id); }}
    onKeyDown={event => {
      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onOpenTask(task.id);
      }
    }}
  >
    <TaskCardContent {...{ task, project, user, blocker, overdue, delayAction, onDelayReport,
      canSendCompletionReminder, onCompletionReminder, remindingTaskId, remindedTaskIds }} />
    {canDrag && <button
      ref={setActivatorNodeRef}
      type="button"
      className="layro-task-card-grip"
      {...attributes}
      {...listeners}
      aria-label={`Drag ${task.title} to another status`}
      aria-describedby="kanban-drag-instructions"
      onClick={event => event.stopPropagation()}
    ><GripVertical size={15} aria-hidden="true" /></button>}
  </div>;
}

function KanbanColumn({ status, label, tasks, taskData, canDragTask, onOpenTask, onDelayReport,
  canSendCompletionReminder, onCompletionReminder, remindingTaskId, remindedTaskIds, activeId }) {
  const { isOver, setNodeRef } = useDroppable({ id: status });
  return <section ref={setNodeRef} data-kanban-status={status} className={`layro-kanban-column ${isOver ? 'is-over' : ''}`} aria-label={`${label}: ${tasks.length} tasks`}>
    <div className="layro-kanban-column-header">
      <div className="layro-kanban-column-heading">
        <span className="layro-kanban-column-accent" aria-hidden="true" />
        <h2>{label}</h2>
        <span className="layro-kanban-column-count">{tasks.length}</span>
      </div>
      <GripVertical size={15} aria-hidden="true" className="layro-kanban-column-grip" />
    </div>
    <div className="layro-kanban-column-list">
      {tasks.length === 0 && <div className="layro-kanban-empty">Drop tasks here</div>}
      {tasks.map(task => <DraggableTaskCard
        key={task.id}
        task={task}
        {...taskData(task)}
        canDrag={canDragTask(task)}
        onOpenTask={onOpenTask}
        onDelayReport={onDelayReport}
        canSendCompletionReminder={canSendCompletionReminder}
        onCompletionReminder={onCompletionReminder}
        remindingTaskId={remindingTaskId}
        remindedTaskIds={remindedTaskIds}
        dragging={activeId !== null}
      />)}
    </div>
  </section>;
}

export default function TaskKanbanBoard({ columns, tasks, projects, users, blockerByTask, canDragTask, isOverdue, delayActionFor,
  onOpenTask, onDelayReport, onMoveTask, canSendCompletionReminder, onCompletionReminder, remindingTaskId, remindedTaskIds }) {
  const [activeId, setActiveId] = useState(null);
  const lastDragEnd = useRef(0);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 7 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  );
  const taskData = task => ({
    project: projects.get(task.projectId),
    user: users.get(task.assigneeId),
    blocker: blockerByTask.get(task.id)?.[0],
    overdue: isOverdue(task),
    delayAction: delayActionFor(task),
  });
  const activeTask = tasks.find(task => task.id === activeId);

  return <DndContext
    sensors={sensors}
    collisionDetection={args => args.pointerCoordinates ? pointerWithin(args) : closestCorners(args)}
    onDragStart={event => setActiveId(event.active.id)}
    onDragCancel={() => { lastDragEnd.current = Date.now(); setActiveId(null); }}
    onDragEnd={event => {
      lastDragEnd.current = Date.now();
      setActiveId(null);
      if (event.over) onMoveTask(event.active.id, event.over.id);
    }}
  >
    <div className="layro-kanban-frame">
      <div className="layro-kanban-board" role="region" aria-label="Task Kanban board" tabIndex={0}>
        {columns.map(column => <KanbanColumn
          key={column.status}
          status={column.status}
          label={column.label}
          tasks={tasks.filter(task => taskBoardStage(task) === column.status)}
          taskData={taskData}
          canDragTask={canDragTask}
          onOpenTask={taskId => { if (Date.now() - lastDragEnd.current > 300) onOpenTask(taskId); }}
          onDelayReport={onDelayReport}
          canSendCompletionReminder={canSendCompletionReminder}
          onCompletionReminder={onCompletionReminder}
          remindingTaskId={remindingTaskId}
          remindedTaskIds={remindedTaskIds}
          activeId={activeId}
        />)}
      </div>
    </div>
    <span id="kanban-drag-instructions" className="layro-kanban-sr-only">Drag this handle to another column, or press Space then use arrow keys and press Space again. Click the card to open task details.</span>
    {typeof document !== 'undefined' && createPortal(<DragOverlay dropAnimation={{ duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
      {activeTask && <div className="layro-kanban-drag-preview"><TaskCardContent task={activeTask} {...taskData(activeTask)} overlay /></div>}
    </DragOverlay>, document.body)}
  </DndContext>;
}
