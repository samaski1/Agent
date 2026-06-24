'use client';

import * as React from 'react';
import { RotateCcw, ArrowUpRight, Bell, Zap, AlertTriangle, CheckCircle, DollarSign } from 'lucide-react';
import { motion } from 'motion/react';

const transition = {
  type: 'spring',
  stiffness: 260,
  damping: 24,
};

const getCardVariants = (i) => ({
  collapsed: {
    marginTop: i === 0 ? 0 : -36,
    paddingTop: i === 0 ? 10 : 4,
    paddingBottom: i === 0 ? 10 : 4,
    scaleX: 1 - i * 0.04,
    opacity: i === 0 ? 1 : 0.6 - i * 0.15,
  },
  expanded: {
    marginTop: i === 0 ? 0 : 8,
    paddingTop: 10,
    paddingBottom: 10,
    scaleX: 1,
    opacity: 1,
  },
});

const textSwitchTransition = {
  duration: 0.22,
  ease: 'easeInOut',
};

const notificationTextVariants = {
  collapsed: { opacity: 1, y: 0, pointerEvents: 'auto' },
  expanded: { opacity: 0, y: -16, pointerEvents: 'none' },
};

const viewAllTextVariants = {
  collapsed: { opacity: 0, y: 16, pointerEvents: 'none' },
  expanded: { opacity: 1, y: 0, pointerEvents: 'auto' },
};

const formatRelativeTime = (dateString) => {
  if (!dateString) return '';
  const now = new Date();
  const date = new Date(dateString);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
};

const getNotificationIcon = (type) => {
  switch (type) {
    case 'escalation': return <Zap size={13} style={{ color: 'var(--danger)' }} />;
    case 'deadline': return <AlertTriangle size={13} style={{ color: 'var(--warning)' }} />;
    case 'task_update': return <CheckCircle size={13} style={{ color: 'var(--success)' }} />;
    case 'budget': return <DollarSign size={13} style={{ color: 'var(--info)' }} />;
    default: return <Bell size={13} style={{ color: 'var(--text-secondary)' }} />;
  }
};

function NotificationList({ notifications = [], onNotificationClick, onViewAllClick }) {
  const [isHovered, setIsHovered] = React.useState(false);
  const displayNotifications = notifications.slice(0, 3);
  const totalCount = notifications.length;

  return (
    <motion.div
      className="p-3.5 rounded-2xl w-[320px] space-y-3.5 shadow-xl border border-[var(--border)] bg-[var(--bg-elevated)]"
      animate={isHovered ? "expanded" : "collapsed"}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{ zIndex: 1000 }}
    >
      <div style={{ position: 'relative' }}>
        {displayNotifications.length === 0 ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl px-4 py-6 text-center text-[var(--text-muted)] text-[12.5px]">
            <Bell className="size-5 mx-auto mb-2 text-[var(--text-muted)] opacity-60" />
            No notifications
          </div>
        ) : (
          displayNotifications.map((notification, i) => (
            <motion.div
              key={notification.id}
              layout
              className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl px-4 shadow-sm hover:shadow-lg transition-all duration-200 relative cursor-pointer overflow-hidden"
              variants={getCardVariants(i)}
              transition={transition}
              onClick={(e) => {
                e.stopPropagation();
                if (onNotificationClick) {
                  onNotificationClick(notification.id);
                }
              }}
              style={{
                zIndex: displayNotifications.length - i,
              }}
            >
              <div className="flex justify-between items-start gap-2">
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  {/* Icon */}
                  <motion.div 
                    variants={{
                      collapsed: { opacity: i === 0 ? 1 : 0, scale: i === 0 ? 1 : 0 },
                      expanded: { opacity: 1, scale: 1 }
                    }}
                    className="mt-0.5 p-1 rounded bg-[var(--bg-page)] border border-[var(--border)] flex items-center justify-center shrink-0"
                  >
                    {getNotificationIcon(notification.type)}
                  </motion.div>

                  <div className="min-w-0 flex-1">
                    {/* Title */}
                    <motion.h1 
                      variants={{
                        collapsed: { opacity: i === 0 ? 1 : 0 },
                        expanded: { opacity: 1 }
                      }}
                      className="text-[13px] font-semibold text-[var(--text-primary)] truncate"
                    >
                      {notification.title}
                    </motion.h1>

                    {/* Message */}
                    <motion.p 
                      variants={{
                        collapsed: { opacity: i === 0 ? 1 : 0, height: i === 0 ? 'auto' : 0 },
                        expanded: { opacity: 1, height: 'auto' }
                      }}
                      className="text-[11.5px] text-[var(--text-secondary)] leading-snug truncate mt-0.5 overflow-hidden"
                    >
                      {notification.message}
                    </motion.p>
                  </div>
                </div>

                {/* Unread indicator */}
                {!notification.read && (
                  <motion.span 
                    variants={{
                      collapsed: { opacity: i === 0 ? 1 : 0, scale: i === 0 ? 1 : 0 },
                      expanded: { opacity: 1, scale: 1 }
                    }}
                    className="size-1.5 rounded-full bg-[var(--accent)] shrink-0 mt-1.5" 
                  />
                )}
              </div>

              {/* Timestamp */}
              <motion.div 
                variants={{
                  collapsed: { opacity: i === 0 ? 1 : 0, height: i === 0 ? 'auto' : 0 },
                  expanded: { opacity: 1, height: 'auto' }
                }}
                className="text-[10px] text-[var(--text-muted)] font-medium mt-1.5 text-right overflow-hidden"
              >
                <span>{formatRelativeTime(notification.timestamp)}</span>
              </motion.div>
            </motion.div>
          ))
        )}
      </div>

      <div className="flex items-center gap-2.5 px-1 pt-1">
        <div
          className="size-5 rounded-full bg-[var(--accent)] text-white text-[10px] flex items-center justify-center font-bold shrink-0"
        >
          {totalCount}
        </div>
        <span className="grid flex-1">
          <motion.span
            className="text-[13.5px] font-semibold text-[var(--text-secondary)] row-start-1 col-start-1"
            variants={notificationTextVariants}
            transition={textSwitchTransition}
          >
            Notifications
          </motion.span>
          <motion.span
            className="text-[13.5px] font-semibold text-[var(--accent)] flex items-center gap-1 cursor-pointer select-none row-start-1 col-start-1"
            variants={viewAllTextVariants}
            transition={textSwitchTransition}
            onClick={(e) => {
              e.stopPropagation();
              if (onViewAllClick) {
                onViewAllClick();
              }
            }}
          >
            View all <ArrowUpRight className="size-3.5" />
          </motion.span>
        </span>
      </div>
    </motion.div>
  );
}

export { NotificationList };
