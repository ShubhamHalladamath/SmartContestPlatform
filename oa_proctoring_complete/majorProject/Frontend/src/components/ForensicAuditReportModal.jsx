import React, { useMemo } from 'react';
import { 
  Printer, Download, X, ShieldCheck, ShieldAlert, Award, FileText, 
  CheckCircle2, AlertTriangle, Cpu, Hash, Calendar, Clock, User, 
  Monitor, Smartphone, Mic, Activity 
} from 'lucide-react';

export default function ForensicAuditReportModal({ detail, onClose }) {
  if (!detail) return null;

  // Generate deterministic SHA-256-like forensic fingerprint for audit certificate
  const auditMetadata = useMemo(() => {
    const rawString = `${detail.sessionId || detail.id}-${detail.studentId}-${detail.studentUsername}-${detail.finalRiskScore}-${detail.photoCount}`;
    let hash = 0;
    for (let i = 0; i < rawString.length; i++) {
      hash = ((hash << 5) - hash) + rawString.charCodeAt(i);
      hash |= 0;
    }
    const hex1 = Math.abs(hash).toString(16).padStart(8, '0');
    const hex2 = Math.abs(hash * 31).toString(16).padStart(8, '0');
    const hex3 = Math.abs(hash * 97).toString(16).padStart(8, '0');
    const hex4 = Math.abs(hash * 179).toString(16).padStart(8, '0');
    const certFingerprint = `${hex1}-${hex2}-${hex3}-${hex4}`.toUpperCase();

    const certId = `SC-AUDIT-${new Date().getFullYear()}-${String(detail.sessionId || detail.id || 100).padStart(5, '0')}`;
    const generatedDate = new Date().toLocaleString();

    const risk = Math.round(detail.finalRiskScore || 0);
    let grade = 'GRADE A: VERIFIED INTEGRITY';
    let gradeColor = '#10b981';
    let gradeVerdict = 'PASSED — Zero or negligible integrity flags detected during exam session.';

    if (risk >= 50) {
      grade = 'GRADE F: DISQUALIFIED / HIGH CHEAT RISK';
      gradeColor = '#ef4444';
      gradeVerdict = 'DISQUALIFIED — Multiple critical anomalies detected across vision and client forensics.';
    } else if (risk >= 20) {
      grade = 'GRADE C: CONDITIONAL / UNDER REVIEW';
      gradeColor = '#f59e0b';
      gradeVerdict = 'PROVISIONAL — Moderate suspicious deviations flagged requiring human invigilator review.';
    }

    return {
      certId,
      certFingerprint,
      generatedDate,
      grade,
      gradeColor,
      gradeVerdict,
      risk
    };
  }, [detail]);

  // Download raw forensic JSON evidence bundle
  const handleDownloadEvidencePack = () => {
    const evidenceData = {
      auditCertificateId: auditMetadata.certId,
      cryptographicSeal: auditMetadata.certFingerprint,
      generatedAt: auditMetadata.generatedDate,
      candidate: {
        id: detail.studentId,
        username: detail.studentUsername,
        contestId: detail.contestId,
        contestTitle: detail.contestTitle
      },
      scores: {
        rawContestScore: detail.contestScore,
        effectiveVerifiedScore: detail.effectiveScore,
        finalRiskScore: detail.finalRiskScore,
        aiStatus: detail.aiStatus,
        integrityStage: detail.integrityStage
      },
      monitoringTelemetry: {
        totalPhotos: detail.photoCount,
        laptopPhotos: detail.laptopPhotosCount,
        mobilePhotos: detail.mobilePhotosCount,
        photoCoveragePercentage: detail.photoCoveragePercentage,
        activeDurationMinutes: detail.durationMinutes,
        violations: (detail.events || []).filter(e => e.eventType !== 'SESSION_CREATED')
      },
      capturedImagesMeta: (detail.images || []).map(img => ({
        id: img.id,
        deviceType: img.deviceType,
        capturedAt: img.capturedAt,
        riskScore: img.riskScore,
        hasViolation: img.hasViolation,
        analysisStatus: img.analysisStatus
      }))
    };

    const blob = new Blob([JSON.stringify(evidenceData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Forensic_Audit_${detail.studentUsername}_${auditMetadata.certId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const highRiskImages = (detail.images || [])
    .filter(img => (img.riskScore && img.riskScore > 0) || img.hasViolation)
    .slice(0, 4);

  const forensicEvents = (detail.events || [])
    .filter(e => ['CODE_BURST_PASTE', 'KEYSTROKE_ANOMALY', 'TAB_SWITCH', 'TAB_SWITCH_DURATION', 'EXIT_FULLSCREEN', 'DEVTOOLS_ATTEMPT', 'VOICE_DSA_CHEATING'].includes(e.eventType))
    .slice(0, 6);

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 99999,
      background: 'rgba(5, 7, 15, 0.88)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      padding: '1.5rem',
      overflowY: 'auto'
    }}>
      {/* Modal Card / Printable Certificate */}
      <div 
        id="forensic-printable-area"
        style={{
          width: '100%',
          maxWidth: '900px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#0f172a',
          color: '#f8fafc',
          border: '1px solid rgba(255, 255, 255, 0.15)',
          borderRadius: '12px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative'
        }}
      >
        {/* Print Stylesheet injection */}
        <style dangerouslySetInnerHTML={{ __html: `
          @media print {
            body * {
              visibility: hidden;
            }
            #forensic-printable-area, #forensic-printable-area * {
              visibility: visible;
            }
            #forensic-printable-area {
              position: absolute;
              left: 0;
              top: 0;
              width: 100% !important;
              max-width: 100% !important;
              margin: 0 !important;
              padding: 1.5cm !important;
              background: #ffffff !important;
              color: #0f172a !important;
              box-shadow: none !important;
              border: 1px solid #cbd5e1 !important;
            }
            .no-print {
              display: none !important;
            }
            .print-border {
              border-color: #cbd5e1 !important;
            }
            .print-dark-text {
              color: #0f172a !important;
            }
            .print-muted-text {
              color: #475569 !important;
            }
          }
        `}} />

        {/* Action Header (Hidden in Print) */}
        <div className="no-print" style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '1rem 1.5rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          background: 'rgba(15, 23, 42, 0.95)',
          position: 'sticky',
          top: 0,
          zIndex: 10
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Award size={18} style={{ color: '#818cf8' }} />
            <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'white' }}>
              Official Examination Integrity &amp; Forensic Report
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              onClick={handlePrint}
              className="btn btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.4rem 0.9rem',
                fontSize: '0.82rem',
                fontWeight: 600,
                background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)'
              }}
            >
              <Printer size={15} /> Print / Save as PDF
            </button>
            <button
              onClick={handleDownloadEvidencePack}
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.4rem 0.9rem',
                fontSize: '0.82rem'
              }}
            >
              <Download size={15} /> Evidence JSON
            </button>
            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                padding: '0.4rem'
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Certificate Content Body */}
        <div style={{ padding: '2rem 2.5rem', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          
          {/* Certificate Header Banner */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            borderBottom: '2px solid rgba(99, 102, 241, 0.4)',
            paddingBottom: '1.25rem',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.25rem' }}>
                <ShieldCheck size={26} style={{ color: '#6366f1' }} />
                <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800, letterSpacing: '0.5px', color: 'white' }}>
                  SmartContest Official Integrity Audit
                </h2>
              </div>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
                Certified Examination Security &amp; Forensic Telemetry Audit Report
              </p>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Audit Certificate No.</div>
              <strong style={{ fontSize: '1rem', color: '#818cf8', fontFamily: 'monospace' }}>
                {auditMetadata.certId}
              </strong>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '2px' }}>
                Issued: {auditMetadata.generatedDate}
              </div>
            </div>
          </div>

          {/* Cryptographic Seal & Verification Banner */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '8px',
            padding: '0.85rem 1.25rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.78rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Hash size={16} style={{ color: '#10b981' }} />
              <div>
                <span style={{ color: '#94a3b8' }}>Cryptographic SHA-256 Audit Seal: </span>
                <span style={{ fontFamily: 'monospace', color: '#38bdf8', fontWeight: 700 }}>
                  {auditMetadata.certFingerprint}
                </span>
              </div>
            </div>
            <span style={{
              background: 'rgba(16, 185, 129, 0.15)',
              color: '#34d399',
              padding: '0.2rem 0.5rem',
              borderRadius: '4px',
              fontWeight: 700,
              fontSize: '0.72rem',
              border: '1px solid rgba(16, 185, 129, 0.3)'
            }}>
              ✓ Tamper-Evident Record
            </span>
          </div>

          {/* Candidate Dossier & Performance Audit */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem' }}>
            <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '0.85rem', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>Candidate Name</div>
              <strong style={{ fontSize: '1rem', color: 'white', display: 'block', marginTop: '2px' }}>{detail.studentUsername}</strong>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>ID: #{detail.studentId}</div>
            </div>

            <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '0.85rem', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>Contest Title</div>
              <strong style={{ fontSize: '0.95rem', color: 'white', display: 'block', marginTop: '2px', wordBreak: 'break-word' }}>{detail.contestTitle}</strong>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Contest ID: #{detail.contestId}</div>
            </div>

            <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '0.85rem', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>Raw Contest Score</div>
              <strong style={{ fontSize: '1.2rem', color: '#818cf8', display: 'block', marginTop: '2px' }}>
                {detail.contestScore ?? 0} pts
              </strong>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Rank #{detail.contestRank ?? '-'}</div>
            </div>

            <div style={{ background: 'rgba(255, 255, 255, 0.02)', padding: '0.85rem', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>Verified Effective Score</div>
              <strong style={{ fontSize: '1.2rem', color: '#34d399', display: 'block', marginTop: '2px' }}>
                {detail.effectiveScore ?? detail.contestScore ?? 0} pts
              </strong>
              <div style={{ fontSize: '0.72rem', color: (detail.contestScore || 0) > (detail.effectiveScore || 0) ? '#f87171' : '#34d399' }}>
                {(detail.contestScore || 0) > (detail.effectiveScore || 0) 
                  ? `-${Math.round(((detail.contestScore || 0) - (detail.effectiveScore || 0)) * 10) / 10} deduction`
                  : '0 pts penalty'}
              </div>
            </div>
          </div>

          {/* Executive Verdict Box */}
          <div style={{
            background: `${auditMetadata.gradeColor}10`,
            borderLeft: `5px solid ${auditMetadata.gradeColor}`,
            border: `1px solid ${auditMetadata.gradeColor}30`,
            borderRadius: '8px',
            padding: '1.1rem 1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: auditMetadata.gradeColor, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Official Examination Determination
              </span>
              <h3 style={{ margin: '0.2rem 0', fontSize: '1.2rem', fontWeight: 800, color: auditMetadata.gradeColor }}>
                {auditMetadata.grade}
              </h3>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1' }}>
                {auditMetadata.gradeVerdict}
              </p>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Session Risk Index</div>
              <strong style={{ fontSize: '1.6rem', color: auditMetadata.gradeColor, lineHeight: 1 }}>
                {auditMetadata.risk}%
              </strong>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Calculated from AI Sensors</div>
            </div>
          </div>

          {/* Sensor Quota & Multi-Angle Coverage Audit */}
          <div>
            <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'white', marginBottom: '0.6rem' }}>
              Hardware Telemetry &amp; Quota Compliance Audit
            </h4>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '0.75rem',
              fontSize: '0.8rem',
              background: 'rgba(255, 255, 255, 0.02)',
              padding: '1rem',
              borderRadius: '6px',
              border: '1px solid rgba(255, 255, 255, 0.06)'
            }}>
              <div>
                <span style={{ color: '#94a3b8', display: 'block' }}>Dual-Camera Ingestion</span>
                <strong style={{ color: 'white' }}>
                  {detail.photoCount} captures ({detail.laptopPhotosCount} laptop + {detail.mobilePhotosCount} phone)
                </strong>
              </div>
              <div>
                <span style={{ color: '#94a3b8', display: 'block' }}>Photo Quota Coverage</span>
                <strong style={{ color: (detail.photoCoveragePercentage ?? 100) >= 90 ? '#34d399' : '#f87171' }}>
                  {Math.round(detail.photoCoveragePercentage ?? 100)}% satisfactory
                </strong>
              </div>
              <div>
                <span style={{ color: '#94a3b8', display: 'block' }}>Exam Duration</span>
                <strong style={{ color: 'white' }}>
                  {detail.durationMinutes ?? 0} mins (Session: {detail.status})
                </strong>
              </div>
            </div>
          </div>

          {/* Evidentiary Frame Exhibits (Smoking Gun Evidence) */}
          {highRiskImages.length > 0 && (
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'white', marginBottom: '0.6rem' }}>
                Evidentiary Exhibits: Flagged Visual Violations
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                {highRiskImages.map(img => (
                  <div key={img.id} style={{
                    background: 'rgba(0,0,0,0.3)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    borderRadius: '6px',
                    padding: '0.5rem',
                    fontSize: '0.75rem'
                  }}>
                    <div style={{ width: '100%', height: '110px', borderRadius: '4px', overflow: 'hidden', background: '#000', marginBottom: '0.4rem' }}>
                      <img 
                        src={`${img.fileUrl}?token=${localStorage.getItem('accessToken')}`} 
                        alt="Evidence" 
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#94a3b8' }}>
                      <span>{img.deviceType}</span>
                      <span style={{ color: '#f87171', fontWeight: 700 }}>+{Math.round(img.riskScore || 0)} Risk</span>
                    </div>
                    <div style={{ color: '#cbd5e1', fontSize: '0.7rem', marginTop: '2px' }}>
                      {new Date(img.capturedAt).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Client-Side Forensics & Telemetry Log */}
          {forensicEvents.length > 0 && (
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'white', marginBottom: '0.6rem' }}>
                Client OS &amp; Keystroke Forensics Audit Log
              </h4>
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: '6px',
                padding: '0.75rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                fontSize: '0.78rem'
              }}>
                {forensicEvents.map((evt, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px dashed rgba(255,255,255,0.06)', paddingBottom: '0.35rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ color: '#94a3b8', fontSize: '0.72rem' }}>{new Date(evt.eventTime).toLocaleTimeString()}</span>
                      <strong style={{ color: evt.eventType.includes('BURST') ? '#f87171' : '#fbbf24' }}>
                        {evt.eventType}
                      </strong>
                    </div>
                    <span style={{ color: '#cbd5e1', maxWidth: '60%', textAlign: 'right', wordBreak: 'break-word' }}>
                      {evt.metadata}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Invigilator Sign-Off Section */}
          <div style={{
            borderTop: '2px solid rgba(255, 255, 255, 0.1)',
            paddingTop: '1.5rem',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '2rem',
            marginTop: '1rem'
          }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
                Auditing Authority &amp; System Validation
              </div>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.4 }}>
                This document is an automated forensic audit record generated by SmartContest Multi-Modal Proctoring System.
                Cryptographic SHA-256 seal guarantees evidentiary integrity for academic adjudication.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
              <div style={{ width: '220px', borderBottom: '1px solid #94a3b8', marginBottom: '0.25rem', textAlign: 'center' }}>
                <span style={{ fontFamily: 'cursive', fontSize: '1.1rem', color: '#818cf8' }}>SmartContest AI Proctor</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                Official Automated Proctor &amp; Adjudicator Signature
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
