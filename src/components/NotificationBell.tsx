import React, { useState, useEffect, useRef } from 'react';
import { Bell, CheckCheck, Award, FileCheck2, UserCheck, Info } from 'lucide-react';
import {
  PlatformNotification,
  subscribeToNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '../services/notificationService';

interface NotificationBellProps {
  userUid: string;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ userUid }) => {
  const [notifications, setNotifications] = useState<PlatformNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userUid) return;
    const unsub = subscribeToNotifications(userUid, setNotifications);
    return () => unsub();
  }, [userUid]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const getIcon = (type: PlatformNotification['type']) => {
    switch (type) {
      case 'enrollment':
        return <UserCheck size={16} color="#10b981" />;
      case 'grading':
        return <FileCheck2 size={16} color="#3b82f6" />;
      case 'certificate':
        return <Award size={16} color="#f59e0b" />;
      default:
        return <Info size={16} color="var(--primary-600)" />;
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="btn btn-ghost"
        style={{
          padding: '0.45rem',
          borderRadius: 'var(--radius-full)',
          position: 'relative',
        }}
        title="الإشعارات الأكاديمية"
        aria-label="الإشعارات الأكاديمية"
        id="navbar-notifications-btn"
      >
        <Bell size={19} color={unreadCount > 0 ? 'var(--primary-600)' : 'var(--text-main)'} />
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '2px',
              right: '2px',
              minWidth: '17px',
              height: '17px',
              borderRadius: '9999px',
              background: '#ef4444',
              color: '#fff',
              fontSize: '0.65rem',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 4px',
              lineHeight: 1,
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            left: 0,
            width: 'min(340px, 88vw)',
            maxHeight: '420px',
            overflowY: 'auto',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-lg)',
            zIndex: 1300,
            padding: '0.75rem',
          }}
        >
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingBottom: '0.6rem',
            marginBottom: '0.6rem',
            borderBottom: '1px solid var(--border-color)',
          }}>
            <strong style={{ fontSize: '0.9rem', color: 'var(--text-main)' }}>
              الإشعارات الأكاديمية {unreadCount > 0 ? `(${unreadCount})` : ''}
            </strong>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllNotificationsAsRead(userUid, notifications)}
                className="btn btn-ghost"
                style={{ fontSize: '0.74rem', padding: '0.2rem 0.5rem', color: 'var(--primary-600)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
              >
                <CheckCheck size={14} />
                <span>تحديد الكل كمقروء</span>
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div style={{ padding: '1.75rem 0.75rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
              لا توجد إشعارات جديدة حالياً.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.read) markNotificationAsRead(n.id, userUid);
                  }}
                  style={{
                    textAlign: 'right',
                    width: '100%',
                    padding: '0.65rem 0.75rem',
                    borderRadius: 'var(--radius-sm)',
                    border: n.read ? '1px solid var(--border-color)' : '1px solid rgba(37, 99, 235, 0.35)',
                    background: n.read ? 'var(--bg-main)' : 'rgba(37, 99, 235, 0.08)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.55rem',
                  }}
                >
                  <div style={{ marginTop: '2px', flexShrink: 0 }}>{getIcon(n.type)}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.82rem', color: 'var(--text-main)' }}>{n.title}</strong>
                      {!n.read && (
                        <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--primary-600)', flexShrink: 0 }} />
                      )}
                    </div>
                    <p style={{ margin: '0.2rem 0', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {n.message}
                    </p>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-subtle)' }}>
                      {new Date(n.createdAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
