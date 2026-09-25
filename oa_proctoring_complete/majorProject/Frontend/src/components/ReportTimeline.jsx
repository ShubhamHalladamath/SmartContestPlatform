import React, { useState, useMemo } from 'react';
import { 
  Clock, Play, CheckCircle2, AlertTriangle, Smartphone, 
  Monitor, Mic, Code, Copy, ShieldAlert, Flag, 
  ChevronDown, ChevronUp, Filter, Sparkles, Eye
} from 'lucide-react';

/**
 * ReportTimeline - A standalone forensic examination timeline component.
 * Synthesizes chronological milestones from session start, mobile synchronization,
 * client telemetry events, visual violation frames, and final submission.
 * 
 * Reversible: Simply remove <ReportTimeline detail={detail} /> from ForensicAuditReportModal.jsx.
 */
export default function ReportTimeline({ detail }) {
  const [filterType, setFilterType] = useState('ALL'); // 'ALL' | 'VIOLATIONS' | 'MILESTONES'
  const [isExpanded, setIsExpanded] = useState(false);

  // Compile unified chronological timeline items
  const timelineItems = useMemo(() => {
    if (!detail) return [];

    const items = [];

    // 1. Session Started milestone
    if (detail.startedAt) {
      items.push({
        id: 'start-event',
        time: new Date(detail.startedAt),
        title: 'Examination Commenced',
        category: 'MILESTONE',
        severity: 'INFO',
        icon: Play,
        color: '#10b981',
        description: `Candidate authenticated and unlocked proctoring workspace for ${detail.contestTitle || 'Contest'}.`,
        badge: 'Session Start'
      });
    }

    // 2. Mobile Auxiliary Camera connection
    if (detail.mobileConnectedAt) {
      items.push({
        id: 'mobile-conn-event',
        time: new Date(detail.mobileConnectedAt),
        title: 'Auxiliary Mobile Camera Synchronized',
        category: 'MILESTONE',
        severity: 'INFO',
        icon: Smartphone,
        color: '#6366f1',
        description: 'Secondary mobile video angle successfully linked and streaming dual-angle telemetry.',
        badge: 'Dual-Angle Paired'
      });
    }

    // 3. Client Events (tab switches, code burst pastes, hardware, voice)
    (detail.events || []).forEach((evt, idx) => {
      if (evt.eventType === 'SESSION_CREATED') return;

      const type = evt.eventType;
      let icon = AlertTriangle;
      let color = '#f59e0b';
      let severity = 'WARNING';
      let title = type.replace(/_/g, ' ');

      if (type.includes('BURST_PASTE')) {
        icon = Copy;
        color = '#ef4444';
        severity = 'CRITICAL';
        title = 'Unprompted Code Burst Injected';
      } else if (type.includes('KEYSTROKE')) {
        icon = Code;
        color = '#f97316';
        severity = 'WARNING';
        title = 'Keystroke Cadence Anomaly';
      } else if (type.includes('TAB_SWITCH')) {
        icon = Monitor;
        color = '#eab308';
        severity = 'WARNING';
        title = 'Browser Focus Deviation';
      } else if (type.includes('FULLSCREEN')) {
        icon = Monitor;
        color = '#f59e0b';
        severity = 'WARNING';
        title = 'Fullscreen Mode Exit Violation';
      } else if (type.includes('VOICE') || type.includes('AUDIO')) {
        icon = Mic;
        color = '#a855f7';
        severity = type.includes('CHEATING') ? 'CRITICAL' : 'INFO';
        title = 'Acoustic / Speech Telemetry Flag';
      } else if (type.includes('HARDWARE')) {
        icon = ShieldAlert;
        color = '#ef4444';
        severity = 'CRITICAL';
        title = 'Unauthorized Hardware Detected';
      }

      items.push({
        id: `evt-${idx}-${evt.id || idx}`,
        time: new Date(evt.eventTime || detail.startedAt || Date.now()),
        title,
        category: 'EVENT',
        severity,
        icon,
        color,
        description: evt.metadata || `Automated telemetry triggered: ${type}`,
        badge: type
      });
    });

    // 4. Flagged Visual Images (Critical AI frame violations)
    (detail.images || [])
      .filter(img => (img.riskScore && img.riskScore >= 25) || img.hasViolation)
      .slice(0, 8)
      .forEach((img, idx) => {
        let label = 'Visual Risk Flag';
        let detailDesc = `Suspicious frame audited on ${img.deviceType || 'LAPTOP'}. Risk weight: +${Math.round(img.riskScore || 0)}`;

        try {
          if (img.analysisResult) {
            const raw = JSON.parse(img.analysisResult)?.raw || {};
            if (raw.device_detection?.cell_phone_count > 0) label = 'Secondary Phone Detected in Camera';
            else if (raw.face_count?.face_count > 1) label = 'Multiple Faces in Webcam Field';
            else if (raw.face_count?.face_count === 0) label = 'Candidate Absent / Face Covered';
            else if (raw.face_match?.matched === false) label = 'Biometric Facial Discrepancy';
          }
        } catch (e) {}

        items.push({
          id: `img-viol-${img.id || idx}`,
          time: new Date(img.capturedAt),
          title: label,
          category: 'IMAGE',
          severity: (img.riskScore || 0) >= 50 ? 'CRITICAL' : 'WARNING',
          icon: Eye,
          color: (img.riskScore || 0) >= 50 ? '#ef4444' : '#f59e0b',
          description: detailDesc,
          badge: `${img.deviceType || 'CAMERA'} (+${Math.round(img.riskScore || 0)} pts)`
        });
      });

    // 5. Session Ended milestone
    if (detail.endedAt) {
      items.push({
        id: 'end-event',
        time: new Date(detail.endedAt),
        title: 'Examination Finalized & Submitted',
        category: 'MILESTONE',
        severity: 'INFO',
        icon: Flag,
        color: '#34d399',
        description: `Candidate completed submissions. Verified Score: ${detail.effectiveScore ?? detail.contestScore ?? 0} pts.`,
        badge: 'Session Concluded'
      });
    }

    // Sort chronologically (earliest to latest)
    items.sort((a, b) => a.time - b.time);

    return items;
  }, [detail]);

  // Filter items
  const filteredItems = useMemo(() => {
    if (filterType === 'VIOLATIONS') {
      return timelineItems.filter(i => i.severity === 'CRITICAL' || i.severity === 'WARNING');
    }
    if (filterType === 'MILESTONES') {
      return timelineItems.filter(i => i.category === 'MILESTONE');
    }
    return timelineItems;
  }, [timelineItems, filterType]);

  const visibleItems = isExpanded ? filteredItems : filteredItems.slice(0, 5);

  if (timelineItems.length === 0) return null;

  return (
    <div style={{
      background: 'rgba(30, 41, 59, 0.65)',
      border: '1px solid rgba(148, 163, 184, 0.22)',
      borderRadius: '10px',
      padding: '1.25rem 1.5rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '1rem'
    }}>
      {/* Timeline Section Header */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.75rem',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        paddingBottom: '0.75rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Clock size={18} style={{ color: '#818cf8' }} />
          <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#ffffff' }}>
            Examination Timeline &amp; Incident Trail
          </h4>
          <span className="badge" style={{
            background: 'rgba(99, 102, 241, 0.2)',
            color: '#a5b4fc',
            border: '1px solid rgba(99, 102, 241, 0.35)',
            fontSize: '0.72rem',
            padding: '0.15rem 0.5rem',
            borderRadius: '12px',
            fontWeight: 600
          }}>
            {timelineItems.length} Events Logged
          </span>
        </div>

        {/* Filter Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem' }}>
          <button
            type="button"
            onClick={() => setFilterType('ALL')}
            style={{
              padding: '0.25rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid',
              borderColor: filterType === 'ALL' ? '#818cf8' : 'rgba(255, 255, 255, 0.1)',
              background: filterType === 'ALL' ? 'rgba(99, 102, 241, 0.25)' : 'transparent',
              color: filterType === 'ALL' ? '#ffffff' : '#cbd5e1',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            All ({timelineItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('VIOLATIONS')}
            style={{
              padding: '0.25rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid',
              borderColor: filterType === 'VIOLATIONS' ? '#f87171' : 'rgba(255, 255, 255, 0.1)',
              background: filterType === 'VIOLATIONS' ? 'rgba(239, 68, 68, 0.25)' : 'transparent',
              color: filterType === 'VIOLATIONS' ? '#ffffff' : '#cbd5e1',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Violations Only
          </button>
          <button
            type="button"
            onClick={() => setFilterType('MILESTONES')}
            style={{
              padding: '0.25rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid',
              borderColor: filterType === 'MILESTONES' ? '#34d399' : 'rgba(255, 255, 255, 0.1)',
              background: filterType === 'MILESTONES' ? 'rgba(16, 185, 129, 0.25)' : 'transparent',
              color: filterType === 'MILESTONES' ? '#ffffff' : '#cbd5e1',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Milestones
          </button>
        </div>
      </div>

      {/* Visual Timeline Spine */}
      <div style={{
        position: 'relative',
        paddingLeft: '1.75rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.15rem',
        marginTop: '0.35rem'
      }}>
        {/* Continuous vertical timeline bar */}
        <div style={{
          position: 'absolute',
          left: '9px',
          top: '8px',
          bottom: '12px',
          width: '2px',
          background: 'linear-gradient(180deg, #10b981 0%, #6366f1 30%, #ef4444 70%, #34d399 100%)',
          borderRadius: '1px'
        }} />

        {visibleItems.map((item, idx) => {
          const Icon = item.icon;
          return (
            <div key={item.id} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {/* Timeline Node Dot */}
              <div style={{
                position: 'absolute',
                left: '-1.75rem',
                top: '2px',
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                background: '#0f172a',
                border: `2px solid ${item.color}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: item.color,
                boxShadow: `0 0 8px ${item.color}40`,
                zIndex: 2
              }}>
                <Icon size={10} />
              </div>

              {/* Header: Title + Timestamp */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <strong style={{ fontSize: '0.86rem', color: '#ffffff' }}>
                    {item.title}
                  </strong>
                  <span style={{
                    fontSize: '0.68rem',
                    padding: '0.1rem 0.45rem',
                    borderRadius: '4px',
                    fontWeight: 700,
                    background: `${item.color}20`,
                    color: item.color,
                    border: `1px solid ${item.color}40`
                  }}>
                    {item.badge}
                  </span>
                </div>

                <span style={{ fontSize: '0.74rem', color: '#cbd5e1', fontFamily: 'monospace', fontWeight: 600 }}>
                  {item.time.toLocaleTimeString()}
                </span>
              </div>

              {/* Description */}
              <div style={{ fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.4, marginTop: '2px' }}>
                {item.description}
              </div>
            </div>
          );
        })}
      </div>

      {/* Expand / Collapse Footer */}
      {filteredItems.length > 5 && (
        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '0.5rem', borderTop: '1px dashed rgba(255, 255, 255, 0.08)' }}>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#818cf8',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '0.25rem 0.75rem',
              borderRadius: '6px'
            }}
          >
            {isExpanded 
              ? 'Collapse Timeline' 
              : `View All Events (${filteredItems.length})`}
            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      )}
    </div>
  );
}
