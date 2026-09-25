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
  LAPTOP: { label: 'Laptop Camera', icon: Monitor, color: 'var(--color-primary)' },
  MOBILE_FRONT: { label: 'Phone (Selfie)', icon: Smartphone, color: 'var(--color-accent)' },
  MOBILE_BACK: { label: 'Phone (Room)', icon: Smartphone, color: 'var(--color-accent)' },
  MOBILE: { label: 'Phone', icon: Smartphone, color: 'var(--color-accent)' },
};

const RISK_LEVEL_COLORS = {
  CLEAR: 'var(--color-success)',
  SUSPICIOUS: 'var(--color-warning)',
  HIGH_RISK: 'var(--color-danger)',
  PENDING: 'var(--text-secondary)',
};

const analysisCellStyle = {
  textAlign: 'left',
  padding: '0.35rem 0.5rem',
  borderBottom: '1px solid var(--border-color)',
  verticalAlign: 'top',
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
      case 'ACTIVE': return 'var(--color-success)';
      case 'ENDED': return 'var(--text-secondary)';
      case 'MOBILE_CONNECTED': return 'var(--color-primary)';
      case 'CREATED': return 'var(--color-warning)';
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
        <span style={chipStyle('var(--text-secondary)')}>
          <AlertTriangle size={12} /> AI unavailable
        </span>
      );
    }
    if (img.analysisStatus === 'PENDING' || img.analysisStatus === 'PROCESSING') {
      return (
        <span style={chipStyle('var(--text-secondary)')}>
          <RefreshCw size={12} style={{ animation: 'spin 1.5s linear infinite' }} /> Analyzing…
        </span>
      );
    }
    if (img.hasViolation || (img.riskScore && img.riskScore > 0)) {
      return (
        <span style={chipStyle('var(--color-danger)')}>
          <ShieldAlert size={12} /> Risk: +{Math.round(img.riskScore ?? 0)}
        </span>
      );
    }
    return (
      <span style={chipStyle('var(--color-success)')}>
        <CheckCircle size={12} /> Clean (0 Risk)
      </span>
    );
  };

  const chipStyle = (color) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    background: `${color}1a`,
    border: `1px solid ${color}`,
    color,
    borderRadius: '4px',
    padding: '0.2rem 0.5rem',
    fontWeight: 700,
    fontSize: '0.78rem',
  });

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '200px', color: 'var(--text-secondary)' }}>
        <RefreshCw className="spinner" style={{ animation: 'spin 1.5s linear infinite', marginRight: '0.5rem' }} />
        Loading proctoring timeline...
      </div>
    );
  }

  if (error) {
    return (
      <div className="glass-card" style={{ padding: '2rem', textAlign: 'center' }}>
        <div style={{ color: 'var(--color-danger)', marginBottom: '1rem' }}>{error}</div>
        <button className="btn btn-secondary" onClick={handleBack}><ArrowLeft size={14} /> Back</button>
      </div>
    );
  }

  const violations = (detail.events || []).filter(e =>
    ['TAB_SWITCH', 'TAB_SWITCH_DURATION', 'EXIT_FULLSCREEN', 'COPY_ATTEMPT', 'CUT_ATTEMPT', 'PASTE_ATTEMPT', 'CODE_BURST_PASTE', 'KEYSTROKE_ANOMALY', 'MOBILE_DISCONNECTED', 'SUSPICIOUS_KEY_COMBINATION', 'DEVTOOLS_ATTEMPT', 'CONTEXT_MENU_BLOCKED', 'UNAUTHORIZED_HARDWARE_DISQUALIFIED', 'UNAUTHORIZED_HARDWARE_DETECTED'].includes(e.eventType)
  );
  const riskColor = RISK_LEVEL_COLORS[detail.aiStatus] || 'var(--text-secondary)';

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
    >

      {/* Header */}
      <div className="glass-card" style={{ padding: '1.25rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', borderRadius: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button className="btn btn-secondary" onClick={handleBack} style={{ padding: '0.45rem 0.85rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}>
            <ArrowLeft size={16} /> Back to Rankings
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: 'white', letterSpacing: '-0.01em' }}>
                Audit Feed: {detail.studentUsername}
              </h3>
              {detail.compositeRank && (
                <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.4)', fontWeight: 800, fontSize: '0.8rem', padding: '0.2rem 0.6rem', borderRadius: '12px' }}>
                  Rank #{detail.compositeRank} Composite
                </span>
              )}
              {detail.integrityStage && (
                <span className="badge" style={{
                  background: detail.integrityStage === 'VERIFIED' ? 'rgba(16, 185, 129, 0.18)' : detail.integrityStage === 'UNDER_REVIEW' ? 'rgba(245, 158, 11, 0.18)' : 'rgba(239, 68, 68, 0.18)',
                  color: detail.integrityStage === 'VERIFIED' ? '#34d399' : detail.integrityStage === 'UNDER_REVIEW' ? '#fbbf24' : '#f87171',
                  border: `1px solid ${detail.integrityStage === 'VERIFIED' ? '#10b981' : detail.integrityStage === 'UNDER_REVIEW' ? '#f59e0b' : '#ef4444'}`,
                  fontWeight: 800,
                  fontSize: '0.8rem',
                  padding: '0.2rem 0.6rem',
                  borderRadius: '12px'
                }}>
                  {detail.integrityStage === 'VERIFIED' ? '🟢 Stage 1: Verified' : detail.integrityStage === 'UNDER_REVIEW' ? '🟡 Stage 2: Under Review' : '🔴 Stage 3: High Risk'}
                </span>
              )}
            </div>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Contest: <strong>{detail.contestTitle}</strong></span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button 
            className="btn btn-primary" 
            onClick={() => setShowAuditReport(true)} 
            style={{ 
              display: 'inline-flex', 
              alignItems: 'center', 
              gap: '6px', 
              padding: '0.45rem 0.85rem',
              background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
              fontWeight: 600,
              fontSize: '0.82rem',
              borderRadius: '8px'
            }}
          >
            <FileText size={14} /> Official Audit Report
          </button>
          <button className="btn btn-secondary" onClick={retryIncompleteAnalyses} disabled={retrying} style={{ padding: '0.45rem 0.85rem', borderRadius: '8px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <RefreshCw size={13} style={retrying ? { animation: 'spin 1.5s linear infinite' } : {}} />
            {retrying ? 'Retrying...' : 'Retry Incomplete'}
          </button>
          <button className="btn btn-secondary" onClick={() => fetchSessionDetails(true)} style={{ padding: '0.45rem 0.85rem', borderRadius: '8px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <RefreshCw size={13} style={refreshing ? { animation: 'spin 1.5s linear infinite' } : {}} /> Refresh
          </button>
          <span className="badge" style={{ backgroundColor: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)', color: getStatusColor(detail.status), fontWeight: 800, padding: '0.35rem 0.75rem', borderRadius: '8px', fontSize: '0.82rem' }}>
            {detail.status}
          </span>
        </div>
      </div>

      {/* Triple Score & Performance Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.25rem' }}>
        
        {/* Contest Score Card */}
        <motion.div 
          className="glass-card" 
          whileHover={{ y: -3 }}
          transition={{ duration: 0.2 }}
          style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderRadius: '12px', border: '1px solid rgba(6, 182, 212, 0.3)', background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.08) 0%, rgba(13, 16, 26, 0.8) 100%)' }}
        >
          <div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
              <Trophy size={15} style={{ color: 'var(--color-primary)' }} /> RAW CONTEST SCORE
            </div>
            <div style={{ fontSize: '2.2rem', fontWeight: 900, color: 'var(--color-primary)', lineHeight: 1 }}>
              {detail.contestScore ?? 0} <span style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)' }}>pts</span>
            </div>
          </div>
          <div style={{ marginTop: '0.85rem', fontSize: '0.82rem', color: 'var(--text-secondary)', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '0.65rem' }}>
            <strong style={{ color: 'white' }}>{detail.problemsSolved ?? 0}</strong> solved • Contest Rank <strong style={{ color: 'white' }}>#{detail.contestRank ?? '-'}</strong>
          </div>
        </motion.div>

        {/* Risk Score Card */}
        <motion.div 
          className="glass-card" 
          whileHover={{ y: -3 }}
          transition={{ duration: 0.2 }}
          style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', border: `1px solid ${riskColor}`, borderRadius: '12px', background: `linear-gradient(135deg, ${riskColor}12 0%, rgba(13, 16, 26, 0.8) 100%)`, boxShadow: `0 0 20px ${riskColor}20` }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>AI PROCTORING RISK</span>
              <span style={{ ...chipStyle(riskColor), fontSize: '0.72rem', padding: '0.15rem 0.5rem', borderRadius: '12px' }}>
                {(detail.aiStatus || 'PENDING').replace('_', ' ')}
              </span>
            </div>
            <div style={{ fontSize: '2.2rem', fontWeight: 900, color: riskColor, lineHeight: 1 }}>
              {Math.round(detail.finalRiskScore ?? 0)}
            </div>
          </div>
          <div style={{ marginTop: '0.85rem', fontSize: '0.82rem', color: 'var(--text-secondary)', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '0.65rem' }}>
            Audited from <strong style={{ color: 'white' }}>{detail.photoCount ?? 0}</strong> frames + telemetry flags
          </div>
        </motion.div>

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
            <motion.div 
              className="glass-card" 
              whileHover={{ y: -3 }}
              transition={{ duration: 0.2 }}
              style={{ 
                padding: '1.35rem', 
                display: 'flex', 
                flexDirection: 'column', 
                justifyContent: 'space-between',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(13, 16, 26, 0.8) 100%)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: '12px'
              }}
            >
              <div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                  <ShieldCheck size={15} style={{ color: '#34d399' }} /> EFFECTIVE VERIFIED SCORE
                </div>
                <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#34d399', lineHeight: 1 }}>
                  {effectiveScore} <span style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)' }}>pts</span>
                </div>
              </div>
              <div style={{ marginTop: '0.85rem', fontSize: '0.82rem', color: penalty > 0 ? 'var(--color-danger)' : '#34d399', fontWeight: 700, borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '0.65rem' }}>
                {penalty > 0 
                  ? `-${Math.round(penalty * 10) / 10} pts integrity deduction`
                  : '✓ 100% Full Integrity (0 pts penalty)'}
              </div>
            </motion.div>
          );
        })()}

      </div>

      {/* Photo Quota & Duration Integrity Audit */}
      <motion.div 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.3 }}
        className="glass-card" 
        style={{ 
          padding: '1.35rem 1.5rem',
          borderRadius: '12px',
          border: (detail.missingPhotoPenalty || 0) > 0 ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(16, 185, 129, 0.35)',
          background: (detail.missingPhotoPenalty || 0) > 0 
            ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(13, 16, 26, 0.8) 100%)'
            : 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(13, 16, 26, 0.8) 100%)',
          boxShadow: (detail.missingPhotoPenalty || 0) > 0 ? '0 0 20px rgba(239, 68, 68, 0.15)' : 'none'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Monitor size={18} style={{ color: (detail.missingPhotoPenalty || 0) > 0 ? 'var(--color-danger)' : 'var(--color-success)' }} />
            <h4 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'white' }}>
              Photo Quota &amp; Test Duration Integrity Audit
            </h4>
          </div>
          {(detail.missingPhotoPenalty || 0) > 0 ? (
            <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.4)', fontWeight: 800, fontSize: '0.8rem', padding: '0.25rem 0.65rem', borderRadius: '12px' }}>
              🚨 +{Math.round(detail.missingPhotoPenalty)} Risk Penalty Applied
            </span>
          ) : (
            <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.4)', fontWeight: 800, fontSize: '0.8rem', padding: '0.25rem 0.65rem', borderRadius: '12px' }}>
              ✓ 100% Full Quota Satisfied
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '0.5rem' }}>
          <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>Active Duration</div>
            <strong style={{ fontSize: '1.3rem', color: 'white', fontWeight: 800 }}>{detail.durationMinutes ?? 0} mins</strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>Based on start to end time</div>
          </div>

          <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>Expected Photos (@ 5s)</div>
            <strong style={{ fontSize: '1.3rem', color: 'var(--color-primary)', fontWeight: 800 }}>{detail.expectedPhotoCount ?? 0} total</strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {detail.expectedLaptopPhotos ?? 0} laptop + {detail.expectedMobilePhotos ?? 0} mobile
            </div>
          </div>

          <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>Received Photos</div>
            <strong style={{ fontSize: '1.3rem', color: 'white', fontWeight: 800 }}>{detail.photoCount ?? 0} uploads</strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {detail.laptopPhotosCount ?? 0} laptop + {detail.mobilePhotosCount ?? 0} mobile
            </div>
          </div>

          <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>Quota Coverage Rate</div>
            <strong style={{ fontSize: '1.3rem', color: (detail.photoCoveragePercentage ?? 100) >= 90 ? '#34d399' : (detail.photoCoveragePercentage ?? 100) >= 70 ? '#fbbf24' : '#f87171', fontWeight: 800 }}>
              {Math.round(detail.photoCoveragePercentage ?? 100)}%
            </strong>
            <div style={{ fontSize: '0.72rem', color: (detail.missingPhotoPenalty || 0) > 0 ? '#f87171' : '#34d399', marginTop: '2px' }}>
              {(detail.missingPhotoPenalty || 0) > 0 
                ? `${Math.round(100 - (detail.photoCoveragePercentage ?? 100))}% deficit (+100 risk / 10%)`
                : 'Zero photo gaps recorded'}
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', marginTop: '1.25rem', overflow: 'hidden' }}>
          <div style={{ 
            width: `${Math.min(100, Math.max(0, detail.photoCoveragePercentage ?? 100))}%`, 
            height: '100%', 
            background: (detail.photoCoveragePercentage ?? 100) >= 90 
              ? 'linear-gradient(90deg, #06b6d4, #10b981)' 
              : (detail.photoCoveragePercentage ?? 100) >= 70 
                ? 'linear-gradient(90deg, #10b981, #f59e0b)' 
                : 'linear-gradient(90deg, #f59e0b, #ef4444)',
            transition: 'width 0.4s ease',
            borderRadius: '4px'
          }} />
        </div>
      </motion.div>

      {/* Interactive Telemetry & Risk Analytics Graphs (Collapsible Above) */}
      <motion.div 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.3 }}
        className="glass-card" 
        style={{
          padding: '1.25rem 1.5rem',
          borderRadius: '12px',
          border: showAnalytics ? '1px solid rgba(99, 102, 241, 0.45)' : '1px solid rgba(255, 255, 255, 0.1)',
          background: showAnalytics 
            ? 'linear-gradient(135deg, rgba(20, 26, 45, 0.95) 0%, rgba(15, 20, 35, 0.95) 100%)'
            : 'linear-gradient(135deg, rgba(18, 22, 34, 0.85) 0%, rgba(13, 16, 26, 0.85) 100%)',
          boxShadow: showAnalytics ? '0 10px 30px rgba(0,0,0,0.5)' : 'none',
          transition: 'all 0.3s ease'
        }}
      >
        <div 
          onClick={() => setShowAnalytics(!showAnalytics)}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            cursor: 'pointer',
            userSelect: 'none',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)'
            }}>
              <BarChart3 size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h4 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#ffffff' }}>
                  Student Telemetry &amp; Risk Analytics Graphs
                </h4>
                {/* <span className="badge" style={{
                  background: showAnalytics ? 'rgba(99, 102, 241, 0.25)' : 'rgba(255, 255, 255, 0.08)',
                  color: showAnalytics ? '#a5b4fc' : '#cbd5e1',
                  fontSize: '0.72rem',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '10px',
                  fontWeight: 600,
                  border: showAnalytics ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid rgba(255, 255, 255, 0.12)'
                }}>
                  {showAnalytics ? 'Expanded' : 'Collapsible'}
                </span> */}
              </div>
              <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                Risk score curve over time, violation category breakdown, and multi-device telemetry charts.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 1rem',
              fontSize: '0.82rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: showAnalytics ? 'rgba(99, 102, 241, 0.25)' : 'rgba(255, 255, 255, 0.06)',
              borderColor: showAnalytics ? 'rgba(99, 102, 241, 0.55)' : 'rgba(255, 255, 255, 0.18)',
              color: '#ffffff',
              borderRadius: '8px'
            }}
          >
            {showAnalytics ? 'Collapse Graphs' : 'View Visual Graphs'}
            {showAnalytics ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>

        {showAnalytics && (
          <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}>
            <IndividualAnalytics sessionId={sessionId} detail={detail} />
          </div>
        )}
      </motion.div>

      {/* Feature 5: Explainable AI (XAI) Cheat Risk Decomposition Matrix */}
      <ExplainableAiRiskMatrix detail={detail} />

      {/* Grid Summaries */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.2fr', gap: '1.5rem' }}>

        {/* Session Stats Card */}
        <div className="glass-card" style={{ padding: '1.25rem' }}>
          <h4 style={{ marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem', fontSize: '0.95rem' }}>Session Details</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.9rem' }}>
            <div>
              <span style={{ color: 'var(--text-secondary)' }}>Started:</span>{' '}
              <strong>{detail.startedAt ? new Date(detail.startedAt).toLocaleString() : 'N/A'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-secondary)' }}>Ended:</span>{' '}
              <strong>{detail.endedAt ? new Date(detail.endedAt).toLocaleString() : 'N/A'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-secondary)' }}>Mobile Paired:</span>{' '}
              <strong>{detail.mobileConnectedAt ? new Date(detail.mobileConnectedAt).toLocaleString() : 'N/A'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-secondary)' }}>Total Photos:</span>{' '}
              <strong>{detail.photoCount} ({detail.laptopPhotosCount} laptop, {detail.mobilePhotosCount} mobile)</strong>
            </div>
          </div>
        </div>

        {/* Violations Tally Card */}
        <div className="glass-card" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem', color: violations.length > 0 ? 'var(--color-danger)' : 'var(--text-primary)' }}>
              Browser Violations: {violations.length}
            </h4>
            {violations.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllViolations(!showAllViolations)}
                style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '0.78rem', cursor: 'pointer', padding: 0, fontWeight: 600 }}
              >
                {showAllViolations ? 'Show Less' : `View All (${violations.length})`}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.85rem' }}>
            {violations.length === 0 ? (
              <div style={{ color: 'var(--color-success)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <CheckCircle size={14} /> Clear (No browser or connectivity violations)
              </div>
            ) : (
              (showAllViolations ? violations : violations.slice(0, 3)).map((v, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', color: 'var(--color-danger)', background: 'rgba(239, 68, 68, 0.05)', padding: '0.45rem 0.65rem', borderRadius: '4px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                  <ShieldAlert size={14} style={{ marginTop: '2px', flexShrink: 0 }} />
                  <div style={{ wordBreak: 'break-word', fontSize: '0.82rem', flex: 1 }}>
                    <strong style={{ display: 'block', color: '#f87171' }}>{v.eventType}</strong>
                    <span style={{ color: 'var(--text-secondary)' }}>{v.metadata}</span>
                  </div>
                </div>
              ))
            )}
            {!showAllViolations && violations.length > 3 && (
              <div
                onClick={() => setShowAllViolations(true)}
                style={{ color: 'var(--color-primary)', fontSize: '0.8rem', cursor: 'pointer', textDecoration: 'underline' }}
              >
                + {violations.length - 3} more violations (click to expand and read all)
              </div>
            )}
          </div>
        </div>

        {/* Event Logs Timeline Card */}
        <div className="glass-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
            <h4 style={{ margin: 0, fontSize: '0.95rem' }}>System Logs ({detail.events.length})</h4>
            {detail.events.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllLogs(!showAllLogs)}
                style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontSize: '0.78rem', cursor: 'pointer', padding: 0, fontWeight: 600 }}
              >
                {showAllLogs ? 'Collapse View' : `Expand All (${detail.events.length})`}
              </button>
            )}
          </div>
          <div style={{ flex: 1, overflowY: 'auto', maxHeight: showAllLogs ? '380px' : '150px', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.8rem' }}>
            {(showAllLogs ? detail.events : detail.events.slice(0, 5)).map((e, idx) => (
              <div key={idx} style={{ display: 'flex', flexDirection: showAllLogs ? 'column' : 'row', justifyContent: 'space-between', borderBottom: '1px dashed rgba(255,255,255,0.06)', paddingBottom: '0.35rem', gap: '0.35rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>{new Date(e.eventTime).toLocaleTimeString()}</span>
                  <strong style={{ color: e.eventType.includes('CHEATING') ? 'var(--color-danger)' : e.eventType.includes('PASSED') ? 'var(--color-success)' : 'white' }}>{e.eventType}</strong>
                </div>
                <span style={{ wordBreak: 'break-word', color: 'var(--text-secondary)', fontSize: '0.78rem', whiteSpace: showAllLogs ? 'normal' : 'nowrap', overflow: showAllLogs ? 'visible' : 'hidden', textOverflow: showAllLogs ? 'clip' : 'ellipsis', maxWidth: showAllLogs ? '100%' : '140px' }} title={e.metadata}>
                  {e.metadata}
                </span>
              </div>
            ))}
            {!showAllLogs && detail.events.length > 5 && (
              <div
                onClick={() => setShowAllLogs(true)}
                style={{ color: 'var(--color-primary)', fontSize: '0.8rem', cursor: 'pointer', textDecoration: 'underline', marginTop: '0.25rem' }}
              >
                + {detail.events.length - 5} more logs (click to read all completely)
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Audio & Speech AI Cheating Analysis Card */}
      {detail.events.some(e => e.eventType.startsWith('VOICE_')) && (() => {
        const voiceEvents = detail.events.filter(e => e.eventType.startsWith('VOICE_'));
        const visibleEvents = showAllTranscripts ? voiceEvents : voiceEvents.slice(0, 4);

        return (
          <div className="glass-card" style={{ padding: '1.5rem', border: '1px solid ' + (voiceEvents.some(e => e.eventType === 'VOICE_DSA_CHEATING') ? 'var(--color-danger)' : 'var(--color-primary)'), background: voiceEvents.some(e => e.eventType === 'VOICE_DSA_CHEATING') ? 'rgba(239, 68, 68, 0.04)' : 'rgba(59, 130, 246, 0.04)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: voiceEvents.some(e => e.eventType === 'VOICE_DSA_CHEATING') ? 'rgba(239, 68, 68, 0.15)' : 'rgba(59, 130, 246, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: voiceEvents.some(e => e.eventType === 'VOICE_DSA_CHEATING') ? 'var(--color-danger)' : 'var(--color-primary)' }}>
                  <ShieldAlert size={20} />
                </div>
                <div>
                  <h4 style={{ fontSize: '1.1rem', fontWeight: 700, color: voiceEvents.some(e => e.eventType === 'VOICE_DSA_CHEATING') ? 'var(--color-danger)' : 'var(--text-primary)', margin: 0 }}>
                    {voiceEvents.some(e => e.eventType === 'VOICE_DSA_CHEATING') ? '🚨 Voice & DSA Cheating Flags Detected' : '🎙️ Candidate Speech & Voice Transcript Log'}
                  </h4>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Ollama LLM evaluates candidate speech in real time against contest problem statements to detect solution discussions.</span>
                </div>
              </div>

              {voiceEvents.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllTranscripts(!showAllTranscripts)}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
                >
                  {showAllTranscripts ? 'Show Recent (4)' : `Show All (${voiceEvents.length} Transcripts)`}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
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
                  <div key={idx} style={{ background: 'var(--bg-secondary)', border: '1px solid ' + (isCheating ? 'rgba(239, 68, 68, 0.4)' : 'rgba(255, 255, 255, 0.1)'), borderRadius: 'var(--radius-sm)', padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem', fontSize: '0.8rem', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ color: isCheating ? 'var(--color-danger)' : 'var(--color-success)', fontWeight: 700 }}>
                          {isCheating ? '🚨 Suspicious DSA Cheating Flag' : '🎙️ Spoken Transcript (Clean)'}
                        </span>
                        {intent && (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '1px 6px', borderRadius: '4px', background: isCheating ? 'rgba(239, 68, 68, 0.2)' : 'rgba(34, 197, 94, 0.15)', color: isCheating ? '#ef4444' : '#22c55e', border: isCheating ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid rgba(34, 197, 94, 0.3)' }}>
                            {intent}
                          </span>
                        )}
                      </div>
                      <span style={{ color: 'var(--text-secondary)' }}>{new Date(evt.eventTime).toLocaleTimeString()}</span>
                    </div>

                    {isCheating && reason && (
                      <div style={{ marginBottom: '0.4rem', fontSize: '0.8rem', color: '#fca5a5' }}>
                        <strong>AI Detection Reason:</strong> {reason}
                      </div>
                    )}

                    <div style={{
                      background: isCheating ? 'rgba(239, 68, 68, 0.08)' : 'rgba(0,0,0,0.2)',
                      padding: '0.55rem 0.85rem',
                      borderRadius: '4px',
                      borderLeft: `3px solid ${isCheating ? 'var(--color-danger)' : 'var(--color-success)'}`
                    }}>
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem', display: 'block', marginBottom: '0.2rem' }}>
                        {isCheating ? 'Flagged Spoken Text (Red Highlight):' : 'Spoken Speech:'}
                      </span>
                      <p style={{ margin: 0, fontSize: '0.85rem', fontStyle: 'italic', color: 'var(--text-primary)' }}>
                        "{isCheating ? (
                          <mark style={{
                            background: 'rgba(239, 68, 68, 0.35)',
                            color: '#ff8080',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '3px',
                            border: '1px solid rgba(239, 68, 68, 0.6)'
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
                  style={{ textAlign: 'center', color: 'var(--color-primary)', fontSize: '0.8rem', cursor: 'pointer', textDecoration: 'underline', marginTop: '0.25rem' }}
                >
                  + {voiceEvents.length - 4} more spoken transcripts (click to expand all)
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Per-image analysis grouped by capture second for synchronized review. */}
      <div className="glass-card" style={{ padding: '1.5rem', borderRadius: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'white', letterSpacing: '-0.01em' }}>
              Synchronized Multi-Angle Captured Frames
            </h4>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Camera frames are grouped by capture timestamp to allow instant side-by-side verification between laptop (60° FOV) and mobile companion (90° room FOV).
            </span>
          </div>
          <span className="badge" style={{ background: 'rgba(99, 102, 241, 0.15)', color: '#818cf8', border: '1px solid rgba(99, 102, 241, 0.3)', fontWeight: 700, fontSize: '0.75rem' }}>
            Sorted: Highest Risk First
          </span>
        </div>

        {(!detail.images || detail.images.length === 0) ? (
          <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '3rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📷</div>
            <div style={{ fontWeight: 600, color: 'white' }}>No Images Uploaded Yet</div>
            <div style={{ fontSize: '0.85rem' }}>Dual camera snapshots will populate here once candidate starts contest.</div>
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
                  const deviceInfo = DEVICE_LABELS[img.deviceType] || { label: img.deviceType, icon: Monitor, color: 'var(--color-primary)' };
                  const Icon = deviceInfo.icon;
                  const analysis = parseAnalysis(img.analysisResult);
                  const isExpanded = expandedId === img.id;
                  const insights = getImageInsights(img, analysis);

                  const peopleBadgeColor = insights.peopleCount === 1 ? 'var(--color-success)' : 'var(--color-danger)';
                  const deviceBadgeColor = (insights.phoneCount === 0 && insights.tvCount === 0) ? 'var(--color-success)' : 'var(--color-danger)';
                  const laptopBadgeColor = insights.laptopCount > 1 ? 'var(--color-danger)' : 'var(--color-success)';

                  return (
                    <motion.div 
                      key={img.id} 
                      whileHover={{ y: -2 }}
                      transition={{ duration: 0.2 }}
                      style={{ 
                        display: 'flex', 
                        flexDirection: 'column', 
                        gap: '0.85rem', 
                        background: 'rgba(15, 23, 42, 0.65)', 
                        border: '1px solid ' + (insights.isDanger ? 'rgba(239, 68, 68, 0.5)' : insights.isWarning ? 'rgba(245, 158, 11, 0.4)' : 'rgba(255, 255, 255, 0.08)'), 
                        borderRadius: '10px', 
                        padding: '1.1rem', 
                        minWidth: 0,
                        boxShadow: insights.isDanger ? '0 0 15px rgba(239, 68, 68, 0.12)' : 'none',
                        position: 'relative'
                      }}
                    >
                      
                      {/* Top Header Row */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.65rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <div style={{ width: '28px', height: '28px', borderRadius: '6px', background: `${deviceInfo.color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Icon size={16} style={{ color: deviceInfo.color }} />
                          </div>
                          <div>
                            <strong style={{ color: 'white', fontSize: '0.92rem' }}>{deviceInfo.label}</strong>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'JetBrains Mono, monospace' }}>
                              {new Date(img.capturedAt).toLocaleTimeString()}
                            </div>
                          </div>
                        </div>
                        {renderResultChip(img)}
                      </div>

                      {/* Middle: Photo + Key Metric Summary Badges */}
                      <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                        <div style={{ width: '160px', height: '120px', flexShrink: 0, borderRadius: '8px', overflow: 'hidden', background: '#000', border: '1px solid var(--border-color)', position: 'relative' }}>
                          <img
                            src={`${img.fileUrl}?token=${localStorage.getItem('accessToken')}`}
                            alt={deviceInfo.label}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                          <div style={{ position: 'absolute', bottom: '4px', right: '4px', background: 'rgba(0,0,0,0.7)', padding: '2px 5px', borderRadius: '4px', fontSize: '0.65rem', color: '#06b6d4', fontFamily: 'JetBrains Mono, monospace' }}>
                            {img.deviceType}
                          </div>
                        </div>

                        {/* Metric Highlights */}
                        <div style={{ flex: 1, minWidth: '180px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.78rem' }}>
                            {/* People Count Badge */}
                            <span style={{ padding: '0.25rem 0.6rem', borderRadius: '6px', background: `${peopleBadgeColor}15`, border: `1px solid ${peopleBadgeColor}`, color: peopleBadgeColor, fontWeight: 700 }}>
                              👤 People: {insights.peopleCount} {insights.peopleCount === 1 ? '(Normal)' : '(Violation)'}
                            </span>

                            {/* Electronic Device Count Badge */}
                            <span style={{ padding: '0.25rem 0.6rem', borderRadius: '6px', background: `${deviceBadgeColor}15`, border: `1px solid ${deviceBadgeColor}`, color: deviceBadgeColor, fontWeight: 700 }}>
                              📱 Phones: {insights.phoneCount} {insights.phoneCount === 0 ? '(Clean)' : '(Violation)'}
                            </span>

                            {/* Room Laptop Count Badge */}
                            {insights.isPhoneRoom && (
                              <span style={{ padding: '0.25rem 0.6rem', borderRadius: '6px', background: `${laptopBadgeColor}15`, border: `1px solid ${laptopBadgeColor}`, color: laptopBadgeColor, fontWeight: 700 }}>
                                💻 Laptops: {insights.laptopCount} {insights.laptopCount > 1 ? '(Violation: >1 Laptops)' : '(OK)'}
                              </span>
                            )}

                            {/* Front Camera Gaze Badge */}
                            {insights.isLaptop && insights.headPos && (
                              <span style={{ padding: '0.25rem 0.6rem', borderRadius: '6px', background: insights.headPos.looking_away ? 'rgba(234, 179, 8, 0.15)' : 'rgba(34, 197, 94, 0.15)', border: `1px solid ${insights.headPos.looking_away ? '#eab308' : '#22c55e'}`, color: insights.headPos.looking_away ? '#fde047' : '#86efac', fontWeight: 700 }}>
                                {insights.headPos.looking_away ? '👀 Looking Away' : '👀 Focused on Screen'}
                              </span>
                            )}

                            {/* Face Match Badge */}
                            {insights.isLaptop && insights.faceMatch && (
                              <span style={{ padding: '0.25rem 0.6rem', borderRadius: '6px', background: insights.faceMatch.matched ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)', border: `1px solid ${insights.faceMatch.matched ? '#22c55e' : '#ef4444'}`, color: insights.faceMatch.matched ? '#86efac' : '#f87171', fontWeight: 700 }}>
                                {insights.faceMatch.matched ? `✅ Match (${Math.round((insights.faceMatch.similarity || 1) * 100)}%)` : '❌ Face Mismatch'}
                              </span>
                            )}
                          </div>

                          {/* Final Interpretation Box */}
                          <div style={{
                            background: insights.isDanger ? 'rgba(239, 68, 68, 0.1)' : insights.isWarning ? 'rgba(234, 179, 8, 0.1)' : 'rgba(34, 197, 94, 0.08)',
                            borderLeft: `3px solid ${insights.isDanger ? 'var(--color-danger)' : insights.isWarning ? 'var(--color-warning)' : 'var(--color-success)'}`,
                            padding: '0.55rem 0.85rem',
                            borderRadius: '6px',
                            fontSize: '0.82rem',
                            color: 'var(--text-primary)',
                            marginTop: '0.2rem'
                          }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Final AI Interpretation:
                            </span>
                            <span style={{ fontWeight: (insights.isDanger || insights.isWarning) ? 800 : 600, color: insights.isDanger ? '#fca5a5' : insights.isWarning ? '#fde047' : '#86efac' }}>
                              {insights.verdict}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Expandable Breakdown Button */}
                      {analysis && (
                        <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <button
                            onClick={() => setExpandedId(isExpanded ? null : img.id)}
                            className="btn btn-secondary"
                            style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px', borderRadius: '6px' }}
                          >
                            {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />} {isExpanded ? 'Hide Technical Details' : 'View Detailed Breakdown'}
                          </button>
                        </div>
                      )}

                      {/* Detailed Breakdown Card (Simplified) */}
                      {isExpanded && analysis && (
                        <div style={{ background: 'rgba(0,0,0,0.35)', borderRadius: '6px', padding: '0.85rem', border: '1px solid rgba(255,255,255,0.08)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', fontSize: '0.78rem' }}>
                          <div>
                            <strong style={{ color: 'var(--color-primary)', display: 'block', marginBottom: '0.25rem', fontWeight: 700 }}>Detection Summary:</strong>
                            <div style={{ color: 'var(--text-secondary)' }}>• People Count: <strong style={{ color: 'white' }}>{insights.peopleCount}</strong></div>
                            <div style={{ color: 'var(--text-secondary)' }}>• Phones Detected: <strong style={{ color: 'white' }}>{insights.phoneCount}</strong></div>
                            <div style={{ color: 'var(--text-secondary)' }}>• Laptops in View: <strong style={{ color: 'white' }}>{insights.laptopCount}</strong></div>
                            {insights.tvCount > 0 && <div style={{ color: 'var(--text-secondary)' }}>• Screens/TV: <strong style={{ color: 'white' }}>{insights.tvCount}</strong></div>}
                          </div>

                          {insights.isLaptop && (
                            <div>
                              <strong style={{ color: 'var(--color-primary)', display: 'block', marginBottom: '0.25rem', fontWeight: 700 }}>Biometric & Gaze:</strong>
                              <div style={{ color: 'var(--text-secondary)' }}>• Match Similarity: <strong style={{ color: 'white' }}>{insights.faceMatch?.similarity != null ? `${(insights.faceMatch.similarity * 100).toFixed(1)}%` : 'N/A'}</strong></div>
                              <div style={{ color: 'var(--text-secondary)' }}>• Gaze Status: <strong style={{ color: 'white' }}>{insights.headPos?.looking_away ? 'Looking Away' : 'Normal'}</strong></div>
                              <div style={{ color: 'var(--text-secondary)' }}>• Liveness Check: <strong style={{ color: 'white' }}>{insights.liveness?.static_photo_spoof ? '🚨 Static Spoof' : '✅ Live'}</strong></div>
                            </div>
                          )}

                          {insights.isPhoneRoom && (
                            <div>
                              <strong style={{ color: 'var(--color-primary)', display: 'block', marginBottom: '0.25rem', fontWeight: 700 }}>Room Environment:</strong>
                              <div style={{ color: 'var(--text-secondary)' }}>• Workstation Setup: <strong style={{ color: 'white' }}>{insights.laptopCount > 1 ? 'Multiple Laptops Violation' : 'Clean'}</strong></div>
                              <div style={{ color: 'var(--text-secondary)' }}>• Posture: <strong style={{ color: 'white' }}>{insights.posture?.posture || 'Seated'}</strong></div>
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Feature 2: Official Forensic Proctoring Audit Report Modal */}
      {showAuditReport && (
        <ForensicAuditReportModal detail={detail} onClose={() => setShowAuditReport(false)} />
      )}

    </motion.div>
  );
}
