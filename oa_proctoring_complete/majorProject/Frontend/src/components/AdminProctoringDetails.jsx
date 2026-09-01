import React, { useState, useEffect } from 'react';
import { ArrowLeft, ShieldAlert, Monitor, Smartphone, CheckCircle, RefreshCw, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import api from '../utils/api';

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

export default function AdminProctoringDetails({ sessionId, onBack }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [showAllViolations, setShowAllViolations] = useState(false);
  const [showAllTranscripts, setShowAllTranscripts] = useState(false);
  const [showAllLogs, setShowAllLogs] = useState(false);

  useEffect(() => {
    fetchSessionDetails();
  }, [sessionId]);

  const fetchSessionDetails = async (silent = false) => {
    try {
      if (silent) setRefreshing(true); else setLoading(true);
      const res = await api.get(`/api/proctoring/admin/session/${sessionId}`);
      setDetail(res.data);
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
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to retry image analysis');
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

  const flattenAnalysis = (value, prefix = '') => {
    if (value === null || value === undefined) return [];
    if (Array.isArray(value)) {
      return value.flatMap((item, index) => flattenAnalysis(item, `${prefix}[${index + 1}]`));
    }
    if (typeof value === 'object') {
      return Object.entries(value).flatMap(([key, item]) =>
        flattenAnalysis(item, prefix ? `${prefix}.${key}` : key)
      );
    }
    return [{ key: prefix, value: String(value) }];
  };

  const relevantAnalysisRows = (analysis) => {
    const rows = flattenAnalysis(analysis?.raw || analysis);
    const relevant = /status|face_count|occupant_count|matched|similarity|looking_away|extra_phone_detected|multiple_laptops|posture|violations|static_photo_spoof|eye_closed/i;
    return rows.filter(row => relevant.test(row.key));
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
    if (img.hasViolation) {
      return (
        <span style={chipStyle('var(--color-danger)')}>
          <ShieldAlert size={12} /> Risk: {Math.round(img.riskScore ?? 0)}
        </span>
      );
    }
    return (
      <span style={chipStyle('var(--color-success)')}>
        <CheckCircle size={12} /> Clear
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
        <button className="btn btn-secondary" onClick={onBack}><ArrowLeft size={14} /> Back</button>
      </div>
    );
  }

  const violations = detail.events.filter(e =>
    ['TAB_SWITCH', 'EXIT_FULLSCREEN', 'COPY_ATTEMPT', 'CUT_ATTEMPT', 'PASTE_ATTEMPT', 'MOBILE_DISCONNECTED'].includes(e.eventType)
  );
  const riskColor = RISK_LEVEL_COLORS[detail.aiStatus] || 'var(--text-secondary)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', animation: 'fadeIn 0.3s' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button className="btn btn-secondary" onClick={onBack} style={{ padding: '0.4rem 0.75rem' }}>
            <ArrowLeft size={16} /> Back
          </button>
          <div>
            <h3 style={{ fontSize: '1.3rem', fontWeight: 700 }}>Proctoring Audit: {detail.studentUsername}</h3>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Contest: {detail.contestTitle}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button className="btn btn-secondary" onClick={retryIncompleteAnalyses} disabled={retrying} style={{ padding: '0.4rem 0.75rem' }}>
            <RefreshCw size={14} style={retrying ? { animation: 'spin 1.5s linear infinite' } : {}} />
            {retrying ? 'Retrying...' : 'Retry incomplete'}
          </button>
          <button className="btn btn-secondary" onClick={() => fetchSessionDetails(true)} style={{ padding: '0.4rem 0.75rem' }}>
            <RefreshCw size={14} style={refreshing ? { animation: 'spin 1.5s linear infinite' } : {}} /> Refresh
          </button>
          <span className="badge" style={{ backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-color)', color: getStatusColor(detail.status), fontWeight: 700 }}>
            {detail.status}
          </span>
        </div>
      </div>

      {/* Final Risk Score */}
      <div className="glass-card" style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: `1px solid ${riskColor}` }}>
        <div>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Final Risk Score</div>
          <div style={{ fontSize: '2.2rem', fontWeight: 800, color: riskColor, lineHeight: 1 }}>
            {Math.round(detail.finalRiskScore ?? 0)}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span style={{ ...chipStyle(riskColor), fontSize: '0.95rem', padding: '0.4rem 0.9rem' }}>
            {(detail.aiStatus || 'PENDING').replace('_', ' ')}
          </span>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
            Combines AI image analysis + browser/connectivity violations
          </div>
        </div>
      </div>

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
      <div className="glass-card" style={{ padding: '1.5rem' }}>
        <h4 style={{ marginBottom: '0.35rem', fontSize: '1.15rem', fontWeight: 600 }}>Captured Images (highest risk first)</h4>
          <p style={{ marginBottom: '1.5rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          Regular camera frames are grouped by capture time so admins can compare laptop and phone views together.
        </p>

        {(!detail.images || detail.images.length === 0) ? (
          <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '2rem' }}>
            No images uploaded yet for this session.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {Object.values(detail.images.reduce((groups, img) => {
              const timestamp = new Date(img.capturedAt).toISOString().slice(0, 19);
              if (!groups[timestamp]) groups[timestamp] = [];
              groups[timestamp].push(img);
              return groups;
            }, {})).sort((a, b) => {
              const score = group => Math.max(...group.map(img => img.riskScore ?? -1));
              return score(b) - score(a);
            }).map((group) => (
              <div key={group[0].capturedAt} style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(group.length, 2)}, minmax(0, 1fr))`, gap: '0.85rem' }}>
                {group.map((img) => {
                  const deviceInfo = DEVICE_LABELS[img.deviceType] || { label: img.deviceType, icon: Monitor, color: 'var(--text-secondary)' };
                  const Icon = deviceInfo.icon;
                  const analysis = parseAnalysis(img.analysisResult);
                  const isExpanded = expandedId === img.id;
                  const rows = analysis ? relevantAnalysisRows(analysis) : [];

                  return (
                  <div key={img.id} style={{ display: 'flex', gap: '1rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '0.85rem', minWidth: 0 }}>
                  <div style={{ width: '140px', height: '105px', flexShrink: 0, borderRadius: '4px', overflow: 'hidden', background: '#000' }}>
                    <img
                      src={`${img.fileUrl}?token=${localStorage.getItem('accessToken')}`}
                      alt={deviceInfo.label}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Icon size={14} style={{ color: deviceInfo.color }} />
                        <strong style={{ color: 'white', fontSize: '0.9rem' }}>{deviceInfo.label}</strong>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          {new Date(img.capturedAt).toLocaleTimeString()}
                        </span>
                      </div>
                      {renderResultChip(img)}
                    </div>

                    {analysis && analysis.violations && analysis.violations.length > 0 ? (
                      <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--color-danger)' }}>
                        {analysis.violations.map((v, i) => <li key={i}>{v}</li>)}
                      </ul>
                    ) : img.analysisStatus === 'COMPLETED' ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                        No issues detected in this frame.
                      </div>
                    ) : null}

                    {analysis && (
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : img.id)}
                        className="btn btn-secondary"
                        style={{ marginTop: '0.5rem', padding: '0.2rem 0.5rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />} Complete analysis
                      </button>
                    )}
                    {isExpanded && analysis && (
                      <div style={{ marginTop: '0.65rem', overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: '4px' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                          <thead><tr><th style={analysisCellStyle}>Check</th><th style={analysisCellStyle}>Result</th></tr></thead>
                          <tbody>{rows.map(row => {
                            const important = /violation|looking|detected|match|status|count/i.test(row.key);
                            return <tr key={row.key} style={important ? { color: 'var(--color-warning)', fontWeight: 600 } : undefined}>
                              <td style={analysisCellStyle}>{row.key}</td><td style={analysisCellStyle}>{row.value}</td>
                            </tr>;
                          })}</tbody>
                        </table>
                      </div>
                    )}
                  </div>
                  </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
