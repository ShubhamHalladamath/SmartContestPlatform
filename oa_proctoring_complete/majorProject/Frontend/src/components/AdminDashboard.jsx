import React, { useState } from 'react';
import { useNavigate, useLocation, Routes, Route, Navigate } from 'react-router-dom';
import { CalendarRange, BookOpen, BarChart3, ShieldCheck, ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import AdminContestManager from './AdminContestManager';
import AdminProblemManager from './AdminProblemManager';
import AdminStats from './AdminStats';
import AdminProctoringDashboard from './AdminProctoringDashboard';
import AdminProctoringDetails from './AdminProctoringDetails';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem('admin_sidebar_collapsed') === 'true';
  });

  const toggleSidebar = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('admin_sidebar_collapsed', String(next));
      return next;
    });
  };

  const getActiveTab = () => {
    const path = location.pathname;
    if (path.includes('/admin/proctoring')) return 'proctoring';
    if (path.includes('/admin/problems')) return 'problems';
    if (path.includes('/admin/stats')) return 'stats';
    return 'contests';
  };

  const activeSubTab = getActiveTab();

  const navItems = [
    { key: 'contests', label: 'Manage Contests', icon: CalendarRange, path: '/admin/contests' },
    { key: 'problems', label: 'Problem Bank', icon: BookOpen, path: '/admin/problems' },
    { key: 'stats', label: 'Live Statistics', icon: BarChart3, path: '/admin/stats' },
    { key: 'proctoring', label: 'Contest Proctoring', icon: ShieldCheck, path: '/admin/proctoring' },
  ];

  return (
    <div className="main-content" style={{ display: 'flex', gap: isCollapsed ? '1rem' : '1.75rem', padding: '1.5rem 1rem', transition: 'gap 0.25s ease' }}>
      {/* Collapsible Admin Sidebar Navigation */}
      <motion.div 
        animate={{ width: isCollapsed ? 72 : 240 }}
        transition={{ duration: 0.25, ease: 'easeInOut' }}
        style={{ flexShrink: 0 }}
      >
        <div 
          className="glass-card" 
          style={{ 
            padding: isCollapsed ? '1rem 0.5rem' : '1.25rem', 
            height: 'fit-content', 
            position: 'sticky', 
            top: '80px',
            transition: 'padding 0.25s ease'
          }}
        >
          {/* Header & Toggle Button */}
          <div style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: isCollapsed ? 'center' : 'space-between', 
            marginBottom: '1.25rem', 
            borderBottom: '1px solid var(--border-color)', 
            paddingBottom: '0.85rem' 
          }}>
            {!isCollapsed && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                <ShieldCheck size={20} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, whiteSpace: 'nowrap' }}>Admin Portal</h3>
              </div>
            )}
            
            <button
              onClick={toggleSidebar}
              title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '30px',
                height: '30px',
                padding: 0,
                transition: 'all 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'white';
                e.currentTarget.style.borderColor = 'rgba(99, 102, 241, 0.5)';
                e.currentTarget.style.background = 'rgba(99, 102, 241, 0.15)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--text-secondary)';
                e.currentTarget.style.borderColor = 'var(--border-color)';
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
              }}
            >
              {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
          </div>
          
          {/* Navigation Links */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeSubTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => navigate(item.path)}
                  title={isCollapsed ? item.label : undefined}
                  className={`btn ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                  style={{
                    justifyContent: isCollapsed ? 'center' : 'flex-start',
                    border: isActive ? undefined : '1px solid transparent',
                    background: isActive ? undefined : 'transparent',
                    padding: isCollapsed ? '0.65rem 0' : '0.65rem 0.85rem',
                    width: '100%',
                    position: 'relative',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <Icon size={18} style={{ flexShrink: 0 }} />
                  {!isCollapsed && (
                    <motion.span 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.15 }}
                      style={{ fontSize: '0.9rem', fontWeight: isActive ? 700 : 500, whiteSpace: 'nowrap' }}
                    >
                      {item.label}
                    </motion.span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </motion.div>

      {/* Main Admin Panels */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <Routes>
          <Route index element={<Navigate to="contests" replace />} />
          <Route path="contests" element={<AdminContestManager />} />
          <Route path="contests/:contestId" element={<AdminContestManager />} />
          <Route path="problems" element={<AdminProblemManager />} />
          <Route path="problems/:problemId" element={<AdminProblemManager />} />
          <Route path="stats" element={<AdminStats />} />
          <Route path="stats/:contestId" element={<AdminStats />} />
          <Route path="proctoring" element={<AdminProctoringDashboard />} />
          <Route path="proctoring/:contestId" element={<AdminProctoringDashboard />} />
          <Route path="proctoring/session/:sessionId" element={<AdminProctoringDetails />} />
          <Route path="proctoring/:contestId/session/:sessionId" element={<AdminProctoringDetails />} />
          <Route path="*" element={<Navigate to="contests" replace />} />
        </Routes>
      </div>
    </div>
  );
}
