import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ShieldAlert, ShieldCheck, Monitor, Smartphone, CheckCircle, RefreshCw, AlertTriangle, ChevronDown, ChevronUp, Trophy, Star, BarChart3, FileText, Brain } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../utils/api';
import { IndividualAnalytics } from './ProctoringCharts';
import { toast } from '../context/ToastContext';
import ExplainableAiRiskMatrix from './ExplainableAiRiskMatrix';
import ForensicAuditReportModal from './ForensicAuditReportModal';

const DEVICE_LABELS = {
  LAPTOP: { label: 'Laptop Camera', icon: Monitor, color: '#38bdf8' },
  MOBILE_FRONT: { label: 'Phone (Selfie)', icon: Smartphone, color: '#c084fc' },
  MOBILE_BACK: { label: 'Phone (Room)', icon: Smartphone, color: '#c084fc' },
  MOBILE: { label: 'Phone', icon: Smartphone, color: '#c084fc' },
};

const RISK_LEVEL_COLORS = {
  CLEAR: '#34d399',
  SUSPICIOUS: '#fbbf24',
  HIGH_RISK: '#f87171',
  PENDING: 'var(--text-secondary)',
};

export default function AdminProctoringDetails({ sessionId: propSessionId, onBack: propOnBack }) {
  const navigate = useNavigate();
  const params = useParams();
  const sessionId = propSessionId || params.sessionId;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [showAllViolations, setShowAllViolations] = useState(false);
  const [showAllTranscripts, setShowAllTranscripts] = useState(false);
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showAuditReport, setShowAuditReport] = useState(false);

  const handleBack = () => {
    if (propOnBack) {
      propOnBack();
    } else if (params.contestId) {
      navigate(`/admin/proctoring/${params.contestId}`);
    } else if (detail?.contestId) {
      navigate(`/admin/proctoring/${detail.contestId}`);
    } else {
      navigate('/admin/proctoring');
    }
  };

  useEffect(() => {
    if (sessionId) {
      fetchSessionDetails();
    }
  }, [sessionId]);

  const fetchSessionDetails = async (silent = false) => {
    try {
      if (silent) setRefreshing(true); else setLoading(true);
      const res = await api.get(`/api/proctoring/admin/session/${sessionId}`);
      const data = res.data;
      if (data && Array.isArray(data.events)) {
        data.events = [...data.events].sort((a, b) => new Date(b.eventTime || 0) - new Date(a.eventTime || 0));
      }
      setDetail(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch proctoring details');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const retryIncompleteAnalyses = async () => {
    try {
      setRetrying(true);
      await api.post(`/api/proctoring/admin/session/${sessionId}/analysis/retry`);
      await fetchSessionDetails(true);
      toast.success('AI re-analysis completed and candidate timeline updated!');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to retry image analysis';
      setError(msg);
      toast.error(msg);
    } finally {
      setRetrying(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status?.toUpperCase()) {
      case 'ACTIVE': return '#34d399';
      case 'ENDED': return 'var(--text-secondary)';
      case 'MOBILE_CONNECTED': return '#a5b4fc';
      case 'CREATED': return '#fbbf24';
      default: return 'var(--text-secondary)';
    }
  };

  const parseAnalysis = (json) => {
    if (!json) return null;
    try {
      return JSON.parse(json);
    } catch (e) {
      return null;
    }
  };

  const getImageInsights = (img, analysis) => {
    const raw = analysis?.raw || {};
    const isLaptop = img.deviceType === 'LAPTOP';
    const isPhoneRoom = img.deviceType === 'MOBILE_BACK' || img.deviceType === 'MOBILE';
    const isPhoneSelfie = img.deviceType === 'MOBILE_FRONT';

    // 1. People count
    let peopleCount = 0;
    if (isLaptop) {
      peopleCount = raw.face_count?.face_count ?? (img.faceDetected ? (img.multipleFaces ? 2 : 1) : 0);
    } else if (isPhoneRoom) {
      peopleCount = raw.occupant_count?.occupant_count ?? (img.faceDetected ? (img.multipleFaces ? 2 : 1) : 0);
    } else if (isPhoneSelfie) {
      peopleCount = raw.face_count?.face_count ?? 0;
    }

    // 2. Devices (YOLO)
    const dev = raw.device_detection || {};
    const phoneCount = dev.cell_phone_count ?? (img.phoneDetected ? 1 : 0);
    const laptopCount = dev.laptop_count ?? (isPhoneRoom ? (raw.laptop_visible ? 1 : (raw.multiple_laptops ? 2 : 0)) : (isLaptop ? 1 : 0));
    const tvCount = dev.tv_count || 0;
    const extraDevices = phoneCount + tvCount + (isPhoneRoom && laptopCount > 1 ? (laptopCount - 1) : 0);

    // 3. Face Match & Gaze & Liveness
    const faceMatch = raw.face_match;
    const headPos = raw.head_position;
    const liveness = raw.liveness;
    const posture = raw.posture;

    // 4. Final interpretation verdict text
    let verdict = 'Normal (No violations detected in this frame)';
    let isWarning = false;
    let isDanger = false;

    if (img.hasViolation || (img.riskScore && img.riskScore > 0)) {
      isDanger = (img.riskScore || 0) >= 35;
      isWarning = !isDanger;
      if (analysis?.violations && analysis.violations.length > 0) {
        verdict = analysis.violations.join(' • ');
      } else {
        verdict = `Suspicious Activity Flagged (+${Math.round(img.riskScore)} Risk)`;
      }
    }

    return {
      peopleCount,
      phoneCount,
      laptopCount,
      tvCount,
      extraDevices,
      faceMatch,
      headPos,
      liveness,
      posture,
      verdict,
      isWarning,
      isDanger,
      isLaptop,
      isPhoneRoom,
      isPhoneSelfie,
      violations: analysis?.violations || []
    };
  };

  const renderResultChip = (img) => {
    if (img.analysisStatus === 'FAILED') {
      return (
        <span className="status-chip status-chip--muted">
          <AlertTriangle size={12} /> AI unavailable
        </span>
      );
    }
    if (img.analysisStatus === 'PENDING' || img.analysisStatus === 'PROCESSING') {
      return (
        <span className="status-chip status-chip--muted">
          <RefreshCw size={12} className="spinning" /> Analyzing…
        </span>
      );
    }
    if (img.hasViolation || (img.riskScore && img.riskScore > 0)) {
      return (
        <span className="status-chip status-chip--danger">
          <ShieldAlert size={12} /> Risk: +{Math.round(img.riskScore ?? 0)}
        </span>
      );
    }
    return (
      <span className="status-chip status-chip--success">
        <CheckCircle size={12} /> Clean (0 Risk)
      </span>
    );
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '200px', color: 'var(--text-secondary)', gap: '0.5rem' }}>
        <RefreshCw size={18} className="spinning" /> Loading proctoring timeline...
      </div>
    );
  }

  if (error) {
    return (
      <div className="detail-card" style={{ padding: '2rem', textAlign: 'center' }}>
        <div style={{ color: '#f87171', marginBottom: '1rem' }}>{error}</div>
        <button className="btn btn-secondary" onClick={handleBack}><ArrowLeft size={14} /> Back</button>
      </div>
    );
  }

  const violations = (detail.events || []).filter(e =>
    ['TAB_SWITCH', 'TAB_SWITCH_DURATION', 'EXIT_FULLSCREEN', 'COPY_ATTEMPT', 'CUT_ATTEMPT', 'PASTE_ATTEMPT', 'CODE_BURST_PASTE', 'KEYSTROKE_ANOMALY', 'MOBILE_DISCONNECTED', 'SUSPICIOUS_KEY_COMBINATION', 'DEVTOOLS_ATTEMPT', 'CONTEXT_MENU_BLOCKED', 'UNAUTHORIZED_HARDWARE_DISQUALIFIED', 'UNAUTHORIZED_HARDWARE_DETECTED'].includes(e.eventType)
  );
  const riskColor = RISK_LEVEL_COLORS[detail.aiStatus] || 'var(--text-secondary)';

  const getStageInfo = (stage) => {
    if (stage === 'VERIFIED') return { label: '🟢 Stage 1: Verified', color: '#34d399', bg: 'rgba(16, 185, 129, 0.12)', border: '#10b981' };
    if (stage === 'UNDER_REVIEW') return { label: '🟡 Stage 2: Under Review', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.12)', border: '#f59e0b' };
    return { label: '🔴 Stage 3: High Risk', color: '#f87171', bg: 'rgba(239, 68, 68, 0.12)', border: '#ef4444' };
  };

  const stageInfo = getStageInfo(detail.integrityStage);
  const hasMissingPhotoPenalty = (detail.missingPhotoPenalty || 0) > 0;
  const coveragePct = detail.photoCoveragePercentage ?? 100;

  const getQuotaBarGradient = () => {
    if (coveragePct >= 90) return 'linear-gradient(90deg, #06b6d4, #10b981)';
    if (coveragePct >= 70) return 'linear-gradient(90deg, #10b981, #f59e0b)';
    return 'linear-gradient(90deg, #f59e0b, #ef4444)';
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
    >

      {/* ═══ HEADER ═══ */}
      <div className="proctor-page-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button className="btn btn-secondary" onClick={handleBack} style={{ padding: '0.42rem 0.8rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
              <ArrowLeft size={15} /> Back to Rankings
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'white', letterSpacing: '-0.01em' }}>
                  Audit Feed: {detail.studentUsername}
                </h3>
                {detail.compositeRank && (
                  <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)', fontWeight: 800, fontSize: '0.76rem', padding: '0.18rem 0.55rem' }}>
                    Rank #{detail.compositeRank}
                  </span>
                )}
                {detail.integrityStage && (
                  <span className="badge" style={{
                    background: stageInfo.bg,
                    color: stageInfo.color,
                    border: `1px solid ${stageInfo.border}`,
                    fontWeight: 800,
                    fontSize: '0.76rem',
                    padding: '0.18rem 0.55rem'
                  }}>
                    {stageInfo.label}
                  </span>
                )}
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Contest: <strong style={{ color: 'var(--text-primary)' }}>{detail.contestTitle}</strong></span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button 
              className="btn btn-primary" 
              onClick={() => setShowAuditReport(true)} 
              style={{ 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '6px', 
                padding: '0.42rem 0.8rem',
                background: 'linear-gradient(135deg, #6366f1, #a855f7)',
                fontWeight: 600,
                fontSize: '0.8rem',
                borderRadius: '8px'
              }}
            >
              <FileText size={13} /> Audit Report
            </button>
            <button className="btn btn-secondary" onClick={retryIncompleteAnalyses} disabled={retrying} style={{ padding: '0.42rem 0.8rem', borderRadius: '8px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <RefreshCw size={12} className={retrying ? 'spinning' : ''} />
              {retrying ? 'Retrying...' : 'Retry Incomplete'}
            </button>
            <button className="btn btn-secondary" onClick={() => fetchSessionDetails(true)} style={{ padding: '0.42rem 0.8rem', borderRadius: '8px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <RefreshCw size={12} className={refreshing ? 'spinning' : ''} /> Refresh
            </button>
            <span className="badge" style={{ backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', color: getStatusColor(detail.status), fontWeight: 800, padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}>
              {detail.status}
            </span>
          </div>
        </div>
      </div>

      {/* ═══ TRIPLE SCORE CARDS ═══ */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.25rem' }}>
        
        {/* Contest Score Card */}
        <div className="score-card score-card--contest">
          <div>
            <div className="score-card__label">
              <Trophy size={14} style={{ color: '#38bdf8' }} /> Raw Contest Score
            </div>
            <div className="score-card__value" style={{ color: '#38bdf8' }}>
              {detail.contestScore ?? 0} <span>pts</span>
            </div>
          </div>
          <div className="score-card__footer">
            <strong style={{ color: 'white' }}>{detail.problemsSolved ?? 0}</strong> solved • Contest Rank <strong style={{ color: 'white' }}>#{detail.contestRank ?? '-'}</strong>
          </div>
        </div>

        {/* Risk Score Card */}
        <div className="score-card score-card--risk" style={{ borderColor: `${riskColor}40` }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <span className="score-card__label" style={{ marginBottom: 0 }}>AI Proctoring Risk</span>
              <span className={`status-chip ${detail.aiStatus === 'HIGH_RISK' ? 'status-chip--danger' : detail.aiStatus === 'SUSPICIOUS' ? 'status-chip--warning' : detail.aiStatus === 'CLEAR' ? 'status-chip--success' : 'status-chip--muted'}`}>
                {(detail.aiStatus || 'PENDING').replace('_', ' ')}
              </span>
            </div>
            <div className="score-card__value" style={{ color: riskColor }}>
              {Math.round(detail.finalRiskScore ?? 0)}
            </div>
          </div>
          <div className="score-card__footer">
            Audited from <strong style={{ color: 'white' }}>{detail.photoCount ?? 0}</strong> frames + telemetry flags
          </div>
        </div>

        {/* Effective / Verified Score Card */}
        {(() => {
          let customEff = detail.effectiveScore;
          try {
            const savedFormula = localStorage.getItem('smart_contest_custom_formula');
            if (savedFormula) {
              const cs = Number(detail.contestScore) || 0;
              const rs = Number(detail.finalRiskScore) || 0;
              const fn = new Function('contestScore', 'riskScore', 'Math', `
                try {
                  return (${savedFormula});
                } catch(e) {
                  return contestScore * Math.max(0, (1 - riskScore / 100));
                }
              `);
              const val = fn(cs, rs, Math);
              if (!isNaN(val) && val !== null && val !== undefined) {
                customEff = Math.max(0, Math.round(Number(val) * 10) / 10);
              }
            }
          } catch(e) {}

          const effectiveScore = customEff !== null && customEff !== undefined ? customEff : (detail.contestScore ?? 0);
          const penalty = (detail.contestScore || 0) - effectiveScore;

          return (
            <div className="score-card score-card--effective">
              <div>
                <div className="score-card__label">
                  <ShieldCheck size={14} style={{ color: '#34d399' }} /> Effective Verified Score
                </div>
                <div className="score-card__value" style={{ color: '#34d399' }}>
                  {effectiveScore} <span>pts</span>
                </div>
              </div>
              <div className="score-card__footer" style={{ color: penalty > 0 ? '#f87171' : '#34d399', fontWeight: 700 }}>
                {penalty > 0 
                  ? `-${Math.round(penalty * 10) / 10} pts integrity deduction`
                  : '✓ 100% Full Integrity (0 pts penalty)'}
              </div>
            </div>
          );
        })()}

      </div>

      {/* ═══ PHOTO QUOTA & DURATION INTEGRITY AUDIT ═══ */}
      <div className={`collapsible-panel ${hasMissingPhotoPenalty ? '' : ''}`} style={{
        borderColor: hasMissingPhotoPenalty ? 'rgba(239, 68, 68, 0.3)' : 'rgba(16, 185, 129, 0.2)'
      }}>
        <div style={{ padding: '1.35rem 1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Monitor size={17} style={{ color: hasMissingPhotoPenalty ? '#f87171' : '#34d399' }} />
              <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'white' }}>
                Photo Quota &amp; Test Duration Integrity Audit
              </h4>
            </div>
            {hasMissingPhotoPenalty ? (
              <span className="status-chip status-chip--danger" style={{ fontSize: '0.76rem' }}>
                🚨 +{Math.round(detail.missingPhotoPenalty)} Risk Penalty Applied
              </span>
            ) : (
              <span className="status-chip status-chip--success" style={{ fontSize: '0.76rem' }}>
                ✓ 100% Full Quota Satisfied
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            <div className="stat-block">
              <div className="stat-block__label">Active Duration</div>
              <div className="stat-block__value">{detail.durationMinutes ?? 0} mins</div>
              <div className="stat-block__note">Based on start to end time</div>
            </div>

            <div className="stat-block">
              <div className="stat-block__label">Expected Photos (@ 5s)</div>
              <div className="stat-block__value" style={{ color: '#38bdf8' }}>{detail.expectedPhotoCount ?? 0} total</div>
              <div className="stat-block__note">
                {detail.expectedLaptopPhotos ?? 0} laptop + {detail.expectedMobilePhotos ?? 0} mobile
              </div>
            </div>

            <div className="stat-block">
              <div className="stat-block__label">Received Photos</div>
              <div className="stat-block__value">{detail.photoCount ?? 0} uploads</div>
              <div className="stat-block__note">
                {detail.laptopPhotosCount ?? 0} laptop + {detail.mobilePhotosCount ?? 0} mobile
              </div>
            </div>

            <div className="stat-block">
              <div className="stat-block__label">Quota Coverage Rate</div>
              <div className="stat-block__value" style={{ color: coveragePct >= 90 ? '#34d399' : coveragePct >= 70 ? '#fbbf24' : '#f87171' }}>
                {Math.round(coveragePct)}%
              </div>
              <div className="stat-block__note" style={{ color: hasMissingPhotoPenalty ? '#f87171' : '#34d399' }}>
                {hasMissingPhotoPenalty 
                  ? `${Math.round(100 - coveragePct)}% deficit (+100 risk / 10%)`
                  : 'Zero photo gaps recorded'}
              </div>
            </div>
          </div>

          {/* Progress bar */}
          <div className="quota-bar" style={{ marginTop: '1.25rem' }}>
            <div className="quota-bar__fill" style={{ 
              width: `${Math.min(100, Math.max(0, coveragePct))}%`, 
              background: getQuotaBarGradient()
            }} />
          </div>
        </div>
      </div>

      {/* ═══ ANALYTICS GRAPHS (Collapsible) ═══ */}
      <div className={`collapsible-panel ${showAnalytics ? 'expanded' : ''}`}>
        <div 
          className="collapsible-panel__trigger"
          onClick={() => setShowAnalytics(!showAnalytics)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="collapsible-panel__icon" style={{ background: 'linear-gradient(135deg, #6366f1, #3b82f6)', boxShadow: '0 4px 12px rgba(99, 102, 241, 0.25)' }}>
              <BarChart3 size={18} />
            </div>
            <div>
              <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'white' }}>
                Student Telemetry &amp; Risk Analytics Graphs
              </h4>
              <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Risk score curve over time, violation category breakdown, and multi-device telemetry charts.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            style={{
              padding: '0.42rem 0.9rem',
              fontSize: '0.8rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              borderRadius: '8px',
              background: showAnalytics ? 'rgba(99, 102, 241, 0.15)' : undefined,
              borderColor: showAnalytics ? 'rgba(99, 102, 241, 0.35)' : undefined
            }}
          >
            {showAnalytics ? 'Collapse Graphs' : 'View Visual Graphs'}
            {showAnalytics ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {showAnalytics && (
          <div className="collapsible-panel__content" style={{ paddingTop: '1.25rem' }}>
            <IndividualAnalytics sessionId={sessionId} detail={detail} />
          </div>
        )}
      </div>

      {/* ═══ EXPLAINABLE AI RISK MATRIX ═══ */}
      <ExplainableAiRiskMatrix detail={detail} />

      {/* ═══ SESSION DETAILS / VIOLATIONS / LOGS GRID ═══ */}
      <div className="detail-grid">

        {/* Session Stats Card */}
        <div className="detail-card">
          <div className="detail-card__header">
            <h4 className="detail-card__title">Session Details</h4>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.88rem' }}>
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Started:</span>{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{detail.startedAt ? new Date(detail.startedAt).toLocaleString() : 'N/A'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Ended:</span>{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{detail.endedAt ? new Date(detail.endedAt).toLocaleString() : 'N/A'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Mobile Paired:</span>{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{detail.mobileConnectedAt ? new Date(detail.mobileConnectedAt).toLocaleString() : 'N/A'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Total Photos:</span>{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{detail.photoCount} ({detail.laptopPhotosCount} laptop, {detail.mobilePhotosCount} mobile)</strong>
            </div>
          </div>
        </div>

        {/* Violations Tally Card */}
        <div className="detail-card">
          <div className="detail-card__header">
            <h4 className="detail-card__title" style={{ color: violations.length > 0 ? '#f87171' : undefined }}>
              Browser Violations: {violations.length}
            </h4>
            {violations.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllViolations(!showAllViolations)}
                style={{ background: 'none', border: 'none', color: '#a5b4fc', fontSize: '0.76rem', cursor: 'pointer', padding: 0, fontWeight: 600 }}
              >
                {showAllViolations ? 'Show Less' : `View All (${violations.length})`}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.84rem' }}>
            {violations.length === 0 ? (
              <div style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <CheckCircle size={14} /> Clear (No browser or connectivity violations)
              </div>
            ) : (
              (showAllViolations ? violations : violations.slice(0, 3)).map((v, i) => (
                <div key={i} className="violation-item">
                  <ShieldAlert size={13} style={{ marginTop: '2px', flexShrink: 0 }} />
                  <div style={{ wordBreak: 'break-word', flex: 1 }}>
                    <span className="violation-item__type">{v.eventType}</span>
                    <span className="violation-item__meta">{v.metadata}</span>
                  </div>
                </div>
              ))
            )}
            {!showAllViolations && violations.length > 3 && (
              <div
                onClick={() => setShowAllViolations(true)}
                style={{ color: '#a5b4fc', fontSize: '0.78rem', cursor: 'pointer', fontWeight: 600 }}
              >
                + {violations.length - 3} more violations (click to expand)
              </div>
            )}
          </div>
        </div>

        {/* Event Logs Timeline Card */}
        <div className="detail-card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="detail-card__header">
            <h4 className="detail-card__title">System Logs ({detail.events.length})</h4>
            {detail.events.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllLogs(!showAllLogs)}
                style={{ background: 'none', border: 'none', color: '#a5b4fc', fontSize: '0.76rem', cursor: 'pointer', padding: 0, fontWeight: 600 }}
              >
                {showAllLogs ? 'Collapse' : `Expand All (${detail.events.length})`}
              </button>
            )}
          </div>
          <div style={{ flex: 1, overflowY: 'auto', maxHeight: showAllLogs ? '380px' : '150px', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {(showAllLogs ? detail.events : detail.events.slice(0, 5)).map((e, idx) => (
              <div key={idx} className="log-entry" style={{ flexDirection: showAllLogs ? 'column' : 'row' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="log-entry__time">{new Date(e.eventTime).toLocaleTimeString()}</span>
                  <strong style={{ color: e.eventType.includes('CHEATING') ? '#f87171' : e.eventType.includes('PASSED') ? '#34d399' : 'white', fontSize: '0.8rem' }}>{e.eventType}</strong>
                </div>
                <span style={{ wordBreak: 'break-word', color: 'var(--text-muted)', fontSize: '0.76rem', whiteSpace: showAllLogs ? 'normal' : 'nowrap', overflow: showAllLogs ? 'visible' : 'hidden', textOverflow: showAllLogs ? 'clip' : 'ellipsis', maxWidth: showAllLogs ? '100%' : '140px' }} title={e.metadata}>
                  {e.metadata}
                </span>
              </div>
            ))}
            {!showAllLogs && detail.events.length > 5 && (
              <div
                onClick={() => setShowAllLogs(true)}
                style={{ color: '#a5b4fc', fontSize: '0.78rem', cursor: 'pointer', fontWeight: 600, marginTop: '0.25rem' }}
              >
                + {detail.events.length - 5} more logs (click to read all)
              </div>
            )}
          </div>
        </div>

      </div>

      {/* ═══ AUDIO & SPEECH AI CHEATING ANALYSIS ═══ */}
      {detail.events.some(e => e.eventType.startsWith('VOICE_')) && (() => {
        const voiceEvents = detail.events.filter(e => e.eventType.startsWith('VOICE_'));
        const hasCheating = voiceEvents.some(e => e.eventType === 'VOICE_DSA_CHEATING');
        const visibleEvents = showAllTranscripts ? voiceEvents : voiceEvents.slice(0, 4);

        return (
          <div className="detail-card" style={{ 
            borderColor: hasCheating ? 'rgba(239, 68, 68, 0.25)' : 'rgba(99, 102, 241, 0.2)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: hasCheating ? 'rgba(239, 68, 68, 0.1)' : 'rgba(99, 102, 241, 0.1)', border: `1px solid ${hasCheating ? 'rgba(239, 68, 68, 0.2)' : 'rgba(99, 102, 241, 0.2)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: hasCheating ? '#f87171' : '#a5b4fc' }}>
                  <ShieldAlert size={18} />
                </div>
                <div>
                  <h4 style={{ fontSize: '1.05rem', fontWeight: 700, color: hasCheating ? '#f87171' : 'var(--text-primary)', margin: 0 }}>
                    {hasCheating ? '🚨 Voice & DSA Cheating Flags Detected' : '🎙️ Candidate Speech & Voice Transcript Log'}
                  </h4>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Ollama LLM evaluates candidate speech in real time against contest problem statements to detect solution discussions.</span>
                </div>
              </div>

              {voiceEvents.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllTranscripts(!showAllTranscripts)}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.76rem', padding: '0.35rem 0.75rem' }}
                >
                  {showAllTranscripts ? 'Show Recent (4)' : `Show All (${voiceEvents.length} Transcripts)`}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {visibleEvents.map((evt, idx) => {
                const isCheating = evt.eventType === 'VOICE_DSA_CHEATING';
                const rawMeta = evt.metadata || '';
                const intentMatch = rawMeta.match(/Intent:\s*([^,]+)/i);
                const reasonMatch = rawMeta.match(/Reason:\s*([^,]+)/i);
                const spokenMatch = rawMeta.match(/Spoken:\s*['"]?([^'"]+)['"]?/i);

                const intent = intentMatch ? intentMatch[1].trim() : null;
                const reason = reasonMatch ? reasonMatch[1].trim() : null;
                const spoken = spokenMatch ? spokenMatch[1].trim() : rawMeta;

                return (
                  <div key={idx} className={`transcript-card ${isCheating ? 'transcript-card--flagged' : ''}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem', fontSize: '0.78rem', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ color: isCheating ? '#f87171' : '#34d399', fontWeight: 700 }}>
                          {isCheating ? '🚨 Suspicious DSA Cheating Flag' : '🎙️ Spoken Transcript (Clean)'}
                        </span>
                        {intent && (
                          <span className={`insight-badge ${isCheating ? 'insight-badge--violation' : 'insight-badge--ok'}`} style={{ fontSize: '0.68rem' }}>
                            {intent}
                          </span>
                        )}
                      </div>
                      <span style={{ color: 'var(--text-muted)' }}>{new Date(evt.eventTime).toLocaleTimeString()}</span>
                    </div>

                    {isCheating && reason && (
                      <div style={{ marginBottom: '0.4rem', fontSize: '0.78rem', color: '#fca5a5' }}>
                        <strong>AI Detection Reason:</strong> {reason}
                      </div>
                    )}

                    <div className={`verdict-strip ${isCheating ? 'verdict-strip--danger' : 'verdict-strip--clean'}`}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', display: 'block', marginBottom: '0.15rem' }}>
                        {isCheating ? 'Flagged Spoken Text:' : 'Spoken Speech:'}
                      </span>
                      <p style={{ margin: 0, fontSize: '0.84rem', fontStyle: 'italic', color: 'var(--text-primary)' }}>
                        "{isCheating ? (
                          <mark style={{
                            background: 'rgba(239, 68, 68, 0.25)',
                            color: '#fca5a5',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '3px',
                            border: '1px solid rgba(239, 68, 68, 0.4)'
                          }}>
                            {spoken}
                          </mark>
                        ) : (
                          <span style={{ color: '#86efac' }}>{spoken}</span>
                        )}"
                      </p>
                    </div>
                  </div>
                );
              })}

              {!showAllTranscripts && voiceEvents.length > 4 && (
                <div
                  onClick={() => setShowAllTranscripts(true)}
                  style={{ textAlign: 'center', color: '#a5b4fc', fontSize: '0.78rem', cursor: 'pointer', fontWeight: 600, marginTop: '0.25rem' }}
                >
                  + {voiceEvents.length - 4} more spoken transcripts (click to expand all)
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ═══ PER-IMAGE ANALYSIS ═══ */}
      <div className="detail-card" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'white', letterSpacing: '-0.01em' }}>
              Synchronized Multi-Angle Captured Frames
            </h4>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Camera frames grouped by capture timestamp for side-by-side verification between laptop and mobile companion.
            </span>
          </div>
          <span className="badge" style={{ background: 'rgba(99, 102, 241, 0.1)', color: '#a5b4fc', border: '1px solid rgba(99, 102, 241, 0.2)', fontWeight: 700, fontSize: '0.72rem' }}>
            Sorted: Highest Risk First
          </span>
        </div>

        {(!detail.images || detail.images.length === 0) ? (
          <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '3rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📷</div>
            <div style={{ fontWeight: 700, color: 'white' }}>No Images Uploaded Yet</div>
            <div style={{ fontSize: '0.84rem' }}>Dual camera snapshots will populate here once candidate starts contest.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {Object.values(detail.images.reduce((groups, img) => {
              const timestamp = new Date(img.capturedAt).toISOString().slice(0, 19);
              if (!groups[timestamp]) groups[timestamp] = [];
              groups[timestamp].push(img);
              return groups;
            }, {})).sort((a, b) => {
              const score = group => Math.max(...group.map(img => img.riskScore ?? -1));
              return score(b) - score(a);
            }).map((group) => (
              <div key={group[0].capturedAt} style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(group.length, 2)}, minmax(0, 1fr))`, gap: '1rem' }}>
                {group.map((img) => {
                  const deviceInfo = DEVICE_LABELS[img.deviceType] || { label: img.deviceType, icon: Monitor, color: '#38bdf8' };
                  const Icon = deviceInfo.icon;
                  const analysis = parseAnalysis(img.analysisResult);
                  const isExpanded = expandedId === img.id;
                  const insights = getImageInsights(img, analysis);

                  return (
                    <div 
                      key={img.id} 
                      className={`frame-card ${insights.isDanger ? 'frame-card--danger' : insights.isWarning ? 'frame-card--warning' : ''}`}
                    >
                      
                      {/* Top Header Row */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '0.6rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <div style={{ width: '28px', height: '28px', borderRadius: '7px', background: `${deviceInfo.color}18`, border: `1px solid ${deviceInfo.color}30`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Icon size={15} style={{ color: deviceInfo.color }} />
                          </div>
                          <div>
                            <strong style={{ color: 'white', fontSize: '0.9rem' }}>{deviceInfo.label}</strong>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                              {new Date(img.capturedAt).toLocaleTimeString()}
                            </div>
                          </div>
                        </div>
                        {renderResultChip(img)}
                      </div>

                      {/* Middle: Photo + Key Metric Summary Badges */}
                      <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                        <div className="frame-thumbnail">
                          <img
                            src={`${img.fileUrl}?token=${localStorage.getItem('accessToken')}`}
                            alt={deviceInfo.label}
                          />
                          <div className="frame-thumbnail__label">
                            {img.deviceType}
                          </div>
                        </div>

                        {/* Metric Highlights */}
                        <div style={{ flex: 1, minWidth: '180px', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {/* People Count Badge */}
                            <span className={`insight-badge ${insights.peopleCount === 1 ? 'insight-badge--ok' : 'insight-badge--violation'}`}>
                              👤 People: {insights.peopleCount} {insights.peopleCount === 1 ? '(Normal)' : '(Violation)'}
                            </span>

                            {/* Electronic Device Count Badge */}
                            <span className={`insight-badge ${insights.phoneCount === 0 ? 'insight-badge--ok' : 'insight-badge--violation'}`}>
                              📱 Phones: {insights.phoneCount} {insights.phoneCount === 0 ? '(Clean)' : '(Violation)'}
                            </span>

                            {/* Room Laptop Count Badge */}
                            {insights.isPhoneRoom && (
                              <span className={`insight-badge ${insights.laptopCount > 1 ? 'insight-badge--violation' : 'insight-badge--ok'}`}>
                                💻 Laptops: {insights.laptopCount} {insights.laptopCount > 1 ? '(Violation: >1)' : '(OK)'}
                              </span>
                            )}

                            {/* Front Camera Gaze Badge */}
                            {insights.isLaptop && insights.headPos && (
                              <span className={`insight-badge ${insights.headPos.looking_away ? 'insight-badge--warn' : 'insight-badge--ok'}`}>
                                {insights.headPos.looking_away ? '👀 Looking Away' : '👀 Focused on Screen'}
                              </span>
                            )}

                            {/* Face Match Badge */}
                            {insights.isLaptop && insights.faceMatch && (
                              <span className={`insight-badge ${insights.faceMatch.matched ? 'insight-badge--ok' : 'insight-badge--violation'}`}>
                                {insights.faceMatch.matched ? `✅ Match (${Math.round((insights.faceMatch.similarity || 1) * 100)}%)` : '❌ Face Mismatch'}
                              </span>
                            )}
                          </div>

                          {/* Final Interpretation Box */}
                          <div className={`verdict-strip ${insights.isDanger ? 'verdict-strip--danger' : insights.isWarning ? 'verdict-strip--warn' : 'verdict-strip--clean'}`}>
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Final AI Interpretation:
                            </span>
                            <span style={{ fontWeight: (insights.isDanger || insights.isWarning) ? 800 : 600, color: insights.isDanger ? '#fca5a5' : insights.isWarning ? '#fde047' : '#86efac', fontSize: '0.8rem' }}>
                              {insights.verdict}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Expandable Breakdown Button */}
                      {analysis && (
                        <div style={{ borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <button
                            onClick={() => setExpandedId(isExpanded ? null : img.id)}
                            className="btn btn-secondary"
                            style={{ padding: '0.22rem 0.6rem', fontSize: '0.73rem', display: 'inline-flex', alignItems: 'center', gap: '4px', borderRadius: '6px' }}
                          >
                            {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />} {isExpanded ? 'Hide Technical Details' : 'View Detailed Breakdown'}
                          </button>
                        </div>
                      )}

                      {/* Detailed Breakdown Card */}
                      {isExpanded && analysis && (
                        <div className="breakdown-grid">
                          <div>
                            <strong className="breakdown-grid__section-title">Detection Summary:</strong>
                            <div className="breakdown-grid__item">• People Count: <strong>{insights.peopleCount}</strong></div>
                            <div className="breakdown-grid__item">• Phones Detected: <strong>{insights.phoneCount}</strong></div>
                            <div className="breakdown-grid__item">• Laptops in View: <strong>{insights.laptopCount}</strong></div>
                            {insights.tvCount > 0 && <div className="breakdown-grid__item">• Screens/TV: <strong>{insights.tvCount}</strong></div>}
                          </div>

                          {insights.isLaptop && (
                            <div>
                              <strong className="breakdown-grid__section-title">Biometric & Gaze:</strong>
                              <div className="breakdown-grid__item">• Match Similarity: <strong>{insights.faceMatch?.similarity != null ? `${(insights.faceMatch.similarity * 100).toFixed(1)}%` : 'N/A'}</strong></div>
                              <div className="breakdown-grid__item">• Gaze Status: <strong>{insights.headPos?.looking_away ? 'Looking Away' : 'Normal'}</strong></div>
                              <div className="breakdown-grid__item">• Liveness Check: <strong>{insights.liveness?.static_photo_spoof ? '🚨 Static Spoof' : '✅ Live'}</strong></div>
                            </div>
                          )}

                          {insights.isPhoneRoom && (
                            <div>
                              <strong className="breakdown-grid__section-title">Room Environment:</strong>
                              <div className="breakdown-grid__item">• Workstation Setup: <strong>{insights.laptopCount > 1 ? 'Multiple Laptops Violation' : 'Clean'}</strong></div>
                              <div className="breakdown-grid__item">• Posture: <strong>{insights.posture?.posture || 'Seated'}</strong></div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ═══ FORENSIC AUDIT REPORT MODAL ═══ */}
      {showAuditReport && (
        <ForensicAuditReportModal detail={detail} onClose={() => setShowAuditReport(false)} />
      )}

    </motion.div>
  );
}
