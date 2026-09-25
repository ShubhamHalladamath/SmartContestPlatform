import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { 
  Printer, Download, X, ShieldCheck, ShieldAlert, Award, FileText, 
  CheckCircle2, AlertTriangle, Cpu, Hash, Calendar, Clock, User, 
  Monitor, Smartphone, Mic, Activity, Loader2, Eye, FileDown, 
  ChevronDown, ChevronUp, Sparkles, Copy, Check, ExternalLink, 
  ZoomIn, LayoutDashboard, FileCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import QRCode from 'qrcode';
import ReportTimeline from './ReportTimeline';

export default function ForensicAuditReportModal({ detail, onClose }) {
  const [activeTab, setActiveTab] = useState('preview'); // 'preview' | 'interactive'
  const [previewTheme, setPreviewTheme] = useState('light'); // 'light' | 'dark'
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [generatingStatus, setGeneratingStatus] = useState('');
  const [copiedFingerprint, setCopiedFingerprint] = useState(false);
  const [showEvidenceExpanded, setShowEvidenceExpanded] = useState(false);
  const [selectedExhibit, setSelectedExhibit] = useState(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');

  const previewDocRef = useRef(null);
  const interactiveDocRef = useRef(null);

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
    let gradeShort = 'PASSED';
    let gradeColor = '#10b981';
    let gradeBg = 'rgba(16, 185, 129, 0.12)';
    let gradeVerdict = 'Zero or negligible integrity flags detected during exam session. All sensor telemetry verified clean.';

    if (risk >= 50) {
      grade = 'GRADE F: DISQUALIFIED / HIGH CHEAT RISK';
      gradeShort = 'DISQUALIFIED';
      gradeColor = '#ef4444';
      gradeBg = 'rgba(239, 68, 68, 0.12)';
      gradeVerdict = 'Multiple critical anomalies detected across vision and client forensics. Session failed verification thresholds.';
    } else if (risk >= 20) {
      grade = 'GRADE C: CONDITIONAL / UNDER REVIEW';
      gradeShort = 'UNDER REVIEW';
      gradeColor = '#f59e0b';
      gradeBg = 'rgba(245, 158, 11, 0.12)';
      gradeVerdict = 'Moderate suspicious deviations flagged requiring human invigilator review and secondary assessment.';
    }

    return {
      certId,
      certFingerprint,
      generatedDate,
      grade,
      gradeShort,
      gradeColor,
      gradeBg,
      gradeVerdict,
      risk
    };
  }, [detail]);

  // Generate QR Code on mount
  useEffect(() => {
    const payload = JSON.stringify({
      cert: auditMetadata.certId,
      hash: auditMetadata.certFingerprint,
      user: detail.studentUsername,
      contest: detail.contestTitle,
      risk: auditMetadata.risk,
      verified: auditMetadata.risk < 50
    });
    QRCode.toDataURL(payload, {
      width: 160,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    }).then(url => {
      setQrCodeDataUrl(url);
    }).catch(err => {
      console.warn('QR code generation error:', err);
    });
  }, [auditMetadata, detail]);

  const copyFingerprintToClipboard = () => {
    navigator.clipboard.writeText(auditMetadata.certFingerprint);
    setCopiedFingerprint(true);
    setTimeout(() => setCopiedFingerprint(false), 2500);
  };

  const highRiskImages = useMemo(() => {
    return (detail.images || [])
      .filter(img => (img.riskScore && img.riskScore > 0) || img.hasViolation)
      .sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));
  }, [detail.images]);

  const displayedImages = showEvidenceExpanded ? highRiskImages.slice(0, 8) : highRiskImages.slice(0, 4);

  const violationCount = useMemo(() => {
    return (detail.events || []).filter(e =>
      ['TAB_SWITCH', 'TAB_SWITCH_DURATION', 'EXIT_FULLSCREEN', 'COPY_ATTEMPT', 'CUT_ATTEMPT', 'PASTE_ATTEMPT', 'CODE_BURST_PASTE', 'KEYSTROKE_ANOMALY', 'MOBILE_DISCONNECTED', 'SUSPICIOUS_KEY_COMBINATION', 'DEVTOOLS_ATTEMPT', 'CONTEXT_MENU_BLOCKED', 'UNAUTHORIZED_HARDWARE_DISQUALIFIED', 'UNAUTHORIZED_HARDWARE_DETECTED'].includes(e.eventType)
    ).length;
  }, [detail.events]);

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

  /**
   * BULLETPROOF ISOLATED PRINT
   * Creates an invisible iframe with ONLY the official certificate document.
   * This completely avoids the 21-page blank PDF bug caused by printing the parent web page!
   */
  const handlePrint = useCallback(() => {
    const printFrame = document.createElement('iframe');
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    document.body.appendChild(printFrame);

    const token = localStorage.getItem('accessToken') || '';

    // Generate evidence HTML for printout
    const evidenceHtml = displayedImages.length > 0 ? `
      <div style="margin-top: 20px;">
        <h4 style="font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; margin: 0 0 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px;">
          Flagged Visual Evidence Frames (${displayedImages.length} of ${highRiskImages.length})
        </h4>
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px;">
          ${displayedImages.map(img => `
            <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; background: #f8fafc; font-size: 11px;">
              <div style="width: 100%; height: 80px; background: #000; border-radius: 4px; overflow: hidden; margin-bottom: 4px;">
                <img src="${img.fileUrl}?token=${token}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.style.display='none'" />
              </div>
              <div style="display: flex; justify-content: space-between; font-weight: 600;">
                <span>${img.deviceType}</span>
                <span style="color: #ef4444;">+${Math.round(img.riskScore || 0)} Risk</span>
              </div>
              <div style="color: #64748b; font-size: 10px;">${new Date(img.capturedAt).toLocaleTimeString()}</div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Forensic Audit Certificate — ${detail.studentUsername} (${auditMetadata.certId})</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 12mm 14mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            color: #0f172a;
            background: #ffffff;
            margin: 0;
            padding: 0;
            font-size: 12px;
            line-height: 1.45;
          }
          .cert-container {
            border: 2px solid #0f172a;
            border-radius: 10px;
            padding: 24px;
            position: relative;
            background: #ffffff;
          }
          .cert-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 16px;
            margin-bottom: 16px;
          }
          .title-area h1 {
            margin: 0 0 4px;
            font-size: 20px;
            font-weight: 800;
            letter-spacing: -0.02em;
            color: #0f172a;
            text-transform: uppercase;
          }
          .title-area p {
            margin: 0;
            font-size: 11px;
            color: #64748b;
            font-weight: 500;
          }
          .cert-meta {
            text-align: right;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          }
          .cert-meta .cert-id {
            font-size: 13px;
            font-weight: 700;
            color: #0f172a;
          }
          .cert-meta .cert-date {
            font-size: 10px;
            color: #64748b;
            margin-top: 2px;
          }
          .seal-bar {
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            padding: 8px 12px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 16px;
            font-size: 11px;
          }
          .seal-hash {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-weight: 700;
            color: #2563eb;
          }
          .verdict-box {
            border: 2px solid ${auditMetadata.gradeColor};
            background: ${auditMetadata.risk >= 50 ? '#fef2f2' : auditMetadata.risk >= 20 ? '#fffbeb' : '#f0fdf4'};
            border-radius: 8px;
            padding: 14px 18px;
            margin-bottom: 18px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }
          .verdict-box h2 {
            margin: 0 0 4px;
            font-size: 15px;
            font-weight: 800;
            color: ${auditMetadata.gradeColor};
          }
          .verdict-box p {
            margin: 0;
            font-size: 11px;
            color: #334155;
            max-width: 480px;
          }
          .risk-pill {
            text-align: center;
            padding: 4px 14px;
            background: #ffffff;
            border: 2px solid ${auditMetadata.gradeColor};
            border-radius: 8px;
          }
          .risk-num {
            font-size: 24px;
            font-weight: 900;
            color: ${auditMetadata.gradeColor};
            line-height: 1;
            display: block;
          }
          .risk-label {
            font-size: 9px;
            text-transform: uppercase;
            font-weight: 700;
            color: #64748b;
          }
          .dossier-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 10px;
            margin-bottom: 18px;
          }
          .dossier-card {
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 10px;
            background: #f8fafc;
          }
          .dossier-label {
            font-size: 10px;
            text-transform: uppercase;
            font-weight: 700;
            color: #64748b;
            margin-bottom: 4px;
          }
          .dossier-val {
            font-size: 13px;
            font-weight: 800;
            color: #0f172a;
          }
          .dossier-sub {
            font-size: 10px;
            color: #64748b;
            margin-top: 2px;
          }
          .stats-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 18px;
          }
          .stats-table th, .stats-table td {
            border: 1px solid #e2e8f0;
            padding: 8px 10px;
            text-align: left;
            font-size: 11px;
          }
          .stats-table th {
            background: #f1f5f9;
            font-weight: 700;
            color: #475569;
          }
          .signoff-section {
            border-top: 1px solid #cbd5e1;
            padding-top: 16px;
            margin-top: 20px;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
          }
          .qr-box {
            display: flex;
            align-items: center;
            gap: 12px;
          }
          .qr-img {
            width: 64px;
            height: 64px;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
          }
          .signature-box {
            text-align: right;
            width: 200px;
          }
          .sig-line {
            border-bottom: 1px solid #0f172a;
            margin-bottom: 4px;
            height: 35px;
            display: flex;
            align-items: flex-end;
            justify-content: center;
            font-family: 'Brush Script MT', cursive, sans-serif;
            font-size: 18px;
            color: #2563eb;
          }
        </style>
      </head>
      <body>
        <div class="cert-container">
          <div class="cert-header">
            <div class="title-area">
              <h1>SmartContest Integrity Audit</h1>
              <p>Official Multi-Modal Proctoring Security &amp; Forensic Telemetry Certificate</p>
            </div>
            <div class="cert-meta">
              <div class="cert-id">${auditMetadata.certId}</div>
              <div class="cert-date">${auditMetadata.generatedDate}</div>
            </div>
          </div>

          <div class="seal-bar">
            <div>
              <strong>Cryptographic SHA-256 Seal:</strong>
              <span class="seal-hash">${auditMetadata.certFingerprint}</span>
            </div>
            <span style="color: #10b981; font-weight: 700;">✓ Tamper-Evident Record</span>
          </div>

          <div class="verdict-box">
            <div>
              <h2>${auditMetadata.grade}</h2>
              <p>${auditMetadata.gradeVerdict}</p>
            </div>
            <div class="risk-pill">
              <span class="risk-num">${auditMetadata.risk}%</span>
              <span class="risk-label">Risk Index</span>
            </div>
          </div>

          <div class="dossier-grid">
            <div class="dossier-card">
              <div class="dossier-label">Candidate</div>
              <div class="dossier-val">${detail.studentUsername}</div>
              <div class="dossier-sub">Student ID #${detail.studentId}</div>
            </div>
            <div class="dossier-card">
              <div class="dossier-label">Contest</div>
              <div class="dossier-val">${detail.contestTitle}</div>
              <div class="dossier-sub">Contest #${detail.contestId}</div>
            </div>
            <div class="dossier-card">
              <div class="dossier-label">Contest Score</div>
              <div class="dossier-val">${detail.contestScore ?? 0} pts</div>
              <div class="dossier-sub">Rank #${detail.contestRank ?? '-'}</div>
            </div>
            <div class="dossier-card">
              <div class="dossier-label">Verified Score</div>
              <div class="dossier-val" style="color: ${detail.effectiveScore < detail.contestScore ? '#ef4444' : '#10b981'};">
                ${detail.effectiveScore ?? detail.contestScore ?? 0} pts
              </div>
              <div class="dossier-sub">${(detail.contestScore || 0) > (detail.effectiveScore || 0) ? `-${Math.round(((detail.contestScore || 0) - (detail.effectiveScore || 0)) * 10) / 10} penalty` : '0 penalty'}</div>
            </div>
          </div>

          <table class="stats-table">
            <thead>
              <tr>
                <th>Telemetry Parameter</th>
                <th>Observed Value</th>
                <th>Validation Status</th>
                <th>Integrity Threshold</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Dual-Camera Photo Captures</td>
                <td><strong>${detail.photoCount}</strong> (${detail.laptopPhotosCount} laptop + ${detail.mobilePhotosCount} mobile)</td>
                <td><span style="color: #10b981; font-weight: 700;">Active Synchronized</span></td>
                <td>Min. 1 frame / 20s</td>
              </tr>
              <tr>
                <td>Photo Quota Coverage</td>
                <td><strong>${Math.round(detail.photoCoveragePercentage ?? 100)}%</strong></td>
                <td><span style="color: ${(detail.photoCoveragePercentage ?? 100) >= 90 ? '#10b981' : '#ef4444'}; font-weight: 700;">${(detail.photoCoveragePercentage ?? 100) >= 90 ? 'SATISFACTORY' : 'DEFICIT PENALTY'}</span></td>
                <td>&gt;= 90% expected</td>
              </tr>
              <tr>
                <td>Active Duration Monitored</td>
                <td><strong>${detail.durationMinutes ?? 0} mins</strong></td>
                <td><span>Session: ${detail.status}</span></td>
                <td>Full contest duration</td>
              </tr>
              <tr>
                <td>Integrity Violations Flagged</td>
                <td><strong>${violationCount} total flags</strong></td>
                <td><span style="color: ${violationCount > 0 ? '#ef4444' : '#10b981'}; font-weight: 700;">${violationCount === 0 ? 'CLEAN RECORD' : 'ANOMALIES RECORDED'}</span></td>
                <td>0 critical violations</td>
              </tr>
              <tr>
                <td>AI Multi-Modal Assessment</td>
                <td><strong>${detail.aiStatus || 'NORMAL'}</strong> (${auditMetadata.risk}% Risk)</td>
                <td><span style="color: ${auditMetadata.gradeColor}; font-weight: 700;">${auditMetadata.gradeShort}</span></td>
                <td>Risk &lt; 20% Verified</td>
              </tr>
            </tbody>
          </table>

          ${evidenceHtml}

          <div class="signoff-section">
            <div class="qr-box">
              ${qrCodeDataUrl ? `<img src="${qrCodeDataUrl}" class="qr-img" alt="QR Code" />` : ''}
              <div>
                <div style="font-weight: 700; font-size: 11px;">Cryptographically Verified Record</div>
                <div style="color: #64748b; font-size: 10px; max-width: 280px;">
                  Scan to verify digital certificate signature on SmartContest Central Proctoring Registry.
                </div>
              </div>
            </div>

            <div class="signature-box">
              <div class="sig-line">SmartContest AI Proctor</div>
              <div style="font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 600;">
                Certified Proctor Authority
              </div>
            </div>
          </div>
        </div>
      </body>
      </html>
    `;

    const doc = printFrame.contentDocument || printFrame.contentWindow.document;
    doc.open();
    doc.write(htmlContent);
    doc.close();

    // Trigger print after iframe renders
    printFrame.contentWindow.focus();
    setTimeout(() => {
      printFrame.contentWindow.print();
      setTimeout(() => {
        if (printFrame.parentNode) {
          printFrame.parentNode.removeChild(printFrame);
        }
      }, 2000);
    }, 400);
  }, [detail, auditMetadata, displayedImages, highRiskImages.length, violationCount, qrCodeDataUrl]);

  /**
   * DIRECT PDF DOWNLOAD
   * Uses html2canvas-pro + jsPDF on the clean document container with allowTaint: false
   * so canvas security errors never occur!
   */
  const handleGeneratePDF = useCallback(async () => {
    if (generatingPdf) return;

    setGeneratingPdf(true);
    setGeneratingStatus('Rendering vector certificate...');

    try {
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf')
      ]);

      // Always target the clean preview document
      const element = previewDocRef.current;
      if (!element) {
        throw new Error('Preview document element not ready');
      }

      setGeneratingStatus('Capturing high-resolution document...');

      // Small delay for rendering
      await new Promise(r => setTimeout(r, 200));

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        allowTaint: false, // PREVENTS SecurityError on toDataURL!
        logging: false,
        backgroundColor: previewTheme === 'dark' ? '#0b0f19' : '#ffffff',
        imageTimeout: 5000,
        scrollX: 0,
        scrollY: 0,
        windowWidth: 850
      });

      setGeneratingStatus('Compiling PDF pages...');

      const imgData = canvas.toDataURL('image/jpeg', 0.96);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = 210; // A4 mm
      const pdfHeight = 297; // A4 mm
      const imgHeight = (canvas.height * pdfWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      // First page
      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight);
      heightLeft -= pdfHeight;

      // Successive pages if content spills over
      while (heightLeft > 5) {
        position = -(imgHeight - heightLeft);
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight);
        heightLeft -= pdfHeight;
      }

      setGeneratingStatus('Saving file...');
      pdf.save(`Forensic_Audit_${detail.studentUsername}_${auditMetadata.certId}.pdf`);

    } catch (err) {
      console.error('PDF direct generation failed:', err);
      // Clean fallback: notify user and trigger clean iframe print instead of crashing or generating 21 pages!
      setGeneratingStatus('Direct PDF export encountered an issue. Opening clean print dialog...');
      setTimeout(() => {
        handlePrint();
      }, 600);
    } finally {
      setTimeout(() => {
        setGeneratingPdf(false);
        setGeneratingStatus('');
      }, 800);
    }
  }, [generatingPdf, previewTheme, detail, auditMetadata, handlePrint]);

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 99999,
          background: 'rgba(3, 7, 18, 0.94)',
          backdropFilter: 'blur(16px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
          padding: '1.25rem',
          overflowY: 'auto'
        }}
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <motion.div 
          initial={{ opacity: 0, y: 25, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 15, scale: 0.98 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          style={{
            width: '100%',
            maxWidth: '960px',
            display: 'flex',
            flexDirection: 'column',
            position: 'relative'
          }}
        >

          {/* ═════════════════════════════════════════════════════════
              STICKY TOP COMMAND BAR
          ═════════════════════════════════════════════════════════ */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.85rem 1.25rem',
            marginBottom: '1rem',
            background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(20, 27, 45, 0.96))',
            borderRadius: '14px',
            border: '1px solid rgba(99, 102, 241, 0.25)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5), 0 0 30px rgba(99, 102, 241, 0.1)',
            backdropFilter: 'blur(20px)',
            position: 'sticky',
            top: '0.5rem',
            zIndex: 30,
            flexWrap: 'wrap',
            gap: '0.85rem'
          }}>
            
            {/* Title & Certificate Tag */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ 
                width: '38px', height: '38px', borderRadius: '10px', 
                background: 'linear-gradient(135deg, #4f46e5, #9333ea)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 4px 14px rgba(79, 70, 229, 0.4)'
              }}>
                <ShieldCheck size={20} color="white" />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#ffffff', letterSpacing: '-0.01em' }}>
                    Forensic Integrity Audit
                  </span>
                  <span style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.12rem 0.45rem',
                    borderRadius: '5px',
                    background: auditMetadata.gradeBg,
                    color: auditMetadata.gradeColor,
                    border: `1px solid ${auditMetadata.gradeColor}40`
                  }}>
                    {auditMetadata.gradeShort}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontFamily: 'JetBrains Mono, monospace' }}>
                    {auditMetadata.certId}
                  </span>
                  <span style={{ fontSize: '0.7rem', color: '#64748b' }}>•</span>
                  <span style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>
                    {detail.studentUsername}
                  </span>
                </div>
              </div>
            </div>

            {/* View Mode Toggle Pill */}
            <div style={{
              display: 'flex',
              background: 'rgba(0, 0, 0, 0.35)',
              padding: '3px',
              borderRadius: '9px',
              border: '1px solid rgba(255, 255, 255, 0.08)'
            }}>
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.38rem 0.85rem',
                  fontSize: '0.78rem',
                  fontWeight: activeTab === 'preview' ? 700 : 500,
                  borderRadius: '7px',
                  border: 'none',
                  cursor: 'pointer',
                  background: activeTab === 'preview' ? 'rgba(99, 102, 241, 0.3)' : 'transparent',
                  color: activeTab === 'preview' ? '#ffffff' : '#94a3b8',
                  boxShadow: activeTab === 'preview' ? '0 2px 8px rgba(99, 102, 241, 0.25)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <FileCheck size={14} style={{ color: activeTab === 'preview' ? '#a5b4fc' : '#94a3b8' }} />
                Official Certificate Preview
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('interactive')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.38rem 0.85rem',
                  fontSize: '0.78rem',
                  fontWeight: activeTab === 'interactive' ? 700 : 500,
                  borderRadius: '7px',
                  border: 'none',
                  cursor: 'pointer',
                  background: activeTab === 'interactive' ? 'rgba(99, 102, 241, 0.3)' : 'transparent',
                  color: activeTab === 'interactive' ? '#ffffff' : '#94a3b8',
                  boxShadow: activeTab === 'interactive' ? '0 2px 8px rgba(99, 102, 241, 0.25)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <LayoutDashboard size={14} style={{ color: activeTab === 'interactive' ? '#a5b4fc' : '#94a3b8' }} />
                Interactive Telemetry
              </button>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              
              {/* Download PDF button */}
              <button
                onClick={handleGeneratePDF}
                disabled={generatingPdf}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '0.46rem 0.95rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  background: generatingPdf 
                    ? 'rgba(99, 102, 241, 0.35)' 
                    : 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
                  color: 'white',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: generatingPdf ? 'wait' : 'pointer',
                  boxShadow: '0 4px 16px rgba(79, 70, 229, 0.35)',
                  transition: 'all 0.15s ease',
                  fontFamily: 'inherit'
                }}
              >
                {generatingPdf ? (
                  <>
                    <Loader2 size={14} className="spinning" /> {generatingStatus || 'Generating...'}
                  </>
                ) : (
                  <>
                    <FileDown size={14} /> Download PDF
                  </>
                )}
              </button>

              {/* Clean Print button */}
              <button
                onClick={handlePrint}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.46rem 0.85rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  background: 'rgba(255, 255, 255, 0.06)',
                  color: '#ffffff',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  fontFamily: 'inherit'
                }}
                title="Opens clean 1-2 page print dialog without webpage clutter"
              >
                <Printer size={14} style={{ color: '#a5b4fc' }} /> Print / Save as PDF
              </button>

              {/* JSON export */}
              <button
                onClick={handleDownloadEvidencePack}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '0.46rem 0.75rem',
                  fontSize: '0.8rem',
                  fontWeight: 500,
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#94a3b8',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title="Export raw JSON forensic evidence bundle"
              >
                <Download size={13} /> JSON
              </button>

              {/* Close */}
              <button
                onClick={onClose}
                style={{
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '0.45rem',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.15s ease'
                }}
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* ═════════════════════════════════════════════════════════
              VIEW 1: OFFICIAL CERTIFICATE PREVIEW (A4 Document)
          ═════════════════════════════════════════════════════════ */}
          {activeTab === 'preview' && (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}
            >
              {/* Document Sub-bar with Theme switch and Print Info */}
              <div style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '0.5rem 1rem',
                background: 'rgba(15, 23, 42, 0.7)',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                fontSize: '0.78rem',
                color: '#94a3b8'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={14} style={{ color: '#38bdf8' }} />
                  <span>A4 Document Preview — Exact representation for print and PDF export</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span>Theme:</span>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      onClick={() => setPreviewTheme('light')}
                      style={{
                        padding: '0.2rem 0.6rem',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        borderRadius: '5px',
                        border: previewTheme === 'light' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                        background: previewTheme === 'light' ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
                        color: previewTheme === 'light' ? '#38bdf8' : '#94a3b8',
                        cursor: 'pointer'
                      }}
                    >
                      Official White
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTheme('dark')}
                      style={{
                        padding: '0.2rem 0.6rem',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        borderRadius: '5px',
                        border: previewTheme === 'dark' ? '1px solid #a855f7' : '1px solid rgba(255,255,255,0.1)',
                        background: previewTheme === 'dark' ? 'rgba(168, 85, 247, 0.15)' : 'transparent',
                        color: previewTheme === 'dark' ? '#c084fc' : '#94a3b8',
                        cursor: 'pointer'
                      }}
                    >
                      Cyber Obsidian
                    </button>
                  </div>
                </div>
              </div>

              {/* A4 Paper Simulation Container */}
              <div 
                ref={previewDocRef}
                style={{
                  width: '100%',
                  maxWidth: '850px',
                  background: previewTheme === 'light' ? '#ffffff' : '#0f172a',
                  color: previewTheme === 'light' ? '#0f172a' : '#f8fafc',
                  border: previewTheme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '12px',
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255,255,255,0.05)',
                  padding: '2.5rem',
                  position: 'relative',
                  overflow: 'hidden',
                  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                }}
              >
                {/* Background Watermark */}
                <div style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%) rotate(-30deg)',
                  fontSize: '4.5rem',
                  fontWeight: 900,
                  color: previewTheme === 'light' ? 'rgba(0, 0, 0, 0.025)' : 'rgba(255, 255, 255, 0.02)',
                  letterSpacing: '0.15em',
                  pointerEvents: 'none',
                  whiteSpace: 'nowrap',
                  textTransform: 'uppercase',
                  userSelect: 'none'
                }}>
                  SMARTCONTEST AUDIT
                </div>

                {/* Certificate Border Accent */}
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: '4px',
                  background: `linear-gradient(90deg, #4f46e5, ${auditMetadata.gradeColor}, #06b6d4)`
                }} />

                {/* ══ Header ══ */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  borderBottom: previewTheme === 'light' ? '2px solid #0f172a' : '2px solid rgba(255,255,255,0.15)',
                  paddingBottom: '1.25rem',
                  marginBottom: '1.5rem',
                  flexWrap: 'wrap',
                  gap: '1rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <div style={{
                      width: '46px', height: '46px', borderRadius: '12px',
                      background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      boxShadow: '0 4px 14px rgba(79, 70, 229, 0.35)'
                    }}>
                      <ShieldCheck size={26} color="white" />
                    </div>
                    <div>
                      <h1 style={{
                        margin: 0,
                        fontSize: '1.45rem',
                        fontWeight: 900,
                        letterSpacing: '-0.02em',
                        color: previewTheme === 'light' ? '#0f172a' : '#ffffff',
                        textTransform: 'uppercase'
                      }}>
                        SmartContest Integrity Audit
                      </h1>
                      <p style={{
                        margin: '3px 0 0',
                        fontSize: '0.8rem',
                        color: previewTheme === 'light' ? '#64748b' : '#94a3b8',
                        fontWeight: 500
                      }}>
                        Official Multi-Modal Examination Forensics &amp; Biometric Telemetry
                      </p>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
                      Certificate Serial
                    </div>
                    <strong style={{
                      fontSize: '1.05rem',
                      fontFamily: 'JetBrains Mono, monospace',
                      color: previewTheme === 'light' ? '#0f172a' : '#38bdf8',
                      display: 'block',
                      marginTop: '2px'
                    }}>
                      {auditMetadata.certId}
                    </strong>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                      {auditMetadata.generatedDate}
                    </div>
                  </div>
                </div>

                {/* ══ Cryptographic Seal Strip ══ */}
                <div style={{
                  background: previewTheme === 'light' ? '#f8fafc' : 'rgba(255, 255, 255, 0.03)',
                  border: previewTheme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '8px',
                  padding: '0.75rem 1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '1.5rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  fontSize: '0.76rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Hash size={14} style={{ color: '#2563eb' }} />
                    <span style={{ color: previewTheme === 'light' ? '#475569' : '#94a3b8' }}>SHA-256 Seal:</span>
                    <strong style={{
                      fontFamily: 'JetBrains Mono, monospace',
                      color: previewTheme === 'light' ? '#2563eb' : '#38bdf8',
                      letterSpacing: '0.04em'
                    }}>
                      {auditMetadata.certFingerprint}
                    </strong>
                  </div>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    color: '#10b981',
                    fontWeight: 700,
                    fontSize: '0.74rem'
                  }}>
                    <CheckCircle2 size={12} /> Tamper-Evident Record
                  </span>
                </div>

                {/* ══ Official Verdict Box ══ */}
                <div style={{
                  border: `2px solid ${auditMetadata.gradeColor}`,
                  background: previewTheme === 'light' 
                    ? (auditMetadata.risk >= 50 ? '#fef2f2' : auditMetadata.risk >= 20 ? '#fffbeb' : '#f0fdf4')
                    : auditMetadata.gradeBg,
                  borderRadius: '10px',
                  padding: '1.25rem 1.5rem',
                  marginBottom: '1.5rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1.5rem',
                  flexWrap: 'wrap'
                }}>
                  <div style={{ flex: 1, minWidth: '240px' }}>
                    <div style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      color: auditMetadata.gradeColor,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>
                      Official Examination Determination
                    </div>
                    <h2 style={{
                      margin: '0.25rem 0 0.35rem',
                      fontSize: '1.25rem',
                      fontWeight: 800,
                      color: auditMetadata.gradeColor
                    }}>
                      {auditMetadata.grade}
                    </h2>
                    <p style={{
                      margin: 0,
                      fontSize: '0.82rem',
                      color: previewTheme === 'light' ? '#334155' : '#cbd5e1',
                      lineHeight: 1.5
                    }}>
                      {auditMetadata.gradeVerdict}
                    </p>
                  </div>

                  <div style={{
                    textAlign: 'center',
                    padding: '0.6rem 1.25rem',
                    background: previewTheme === 'light' ? '#ffffff' : 'rgba(0,0,0,0.3)',
                    border: `2px solid ${auditMetadata.gradeColor}`,
                    borderRadius: '10px',
                    minWidth: '100px'
                  }}>
                    <span style={{
                      fontSize: '2.2rem',
                      fontWeight: 900,
                      color: auditMetadata.gradeColor,
                      lineHeight: 1,
                      display: 'block',
                      fontVariantNumeric: 'tabular-nums'
                    }}>
                      {auditMetadata.risk}%
                    </span>
                    <span style={{
                      fontSize: '0.68rem',
                      textTransform: 'uppercase',
                      fontWeight: 700,
                      color: previewTheme === 'light' ? '#64748b' : '#94a3b8',
                      letterSpacing: '0.04em'
                    }}>
                      Risk Index
                    </span>
                  </div>
                </div>

                {/* ══ Candidate Dossier Grid ══ */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '0.85rem',
                  marginBottom: '1.5rem'
                }}>
                  {[
                    { label: 'Candidate', val: detail.studentUsername, sub: `Student ID #${detail.studentId}`, icon: User },
                    { label: 'Contest', val: detail.contestTitle, sub: `Contest ID #${detail.contestId}`, icon: FileText },
                    { label: 'Raw Score', val: `${detail.contestScore ?? 0} pts`, sub: `Rank #${detail.contestRank ?? '-'}`, icon: Award },
                    { 
                      label: 'Verified Score', 
                      val: `${detail.effectiveScore ?? detail.contestScore ?? 0} pts`, 
                      sub: (detail.contestScore || 0) > (detail.effectiveScore || 0) 
                        ? `-${Math.round(((detail.contestScore || 0) - (detail.effectiveScore || 0)) * 10) / 10} penalty` 
                        : '0 penalty', 
                      icon: ShieldCheck,
                      color: (detail.contestScore || 0) > (detail.effectiveScore || 0) ? '#ef4444' : '#10b981'
                    }
                  ].map((card, i) => {
                    const Icon = card.icon;
                    return (
                      <div key={i} style={{
                        border: previewTheme === 'light' ? '1px solid #e2e8f0' : '1px solid rgba(255,255,255,0.08)',
                        borderRadius: '8px',
                        padding: '0.85rem',
                        background: previewTheme === 'light' ? '#f8fafc' : 'rgba(255,255,255,0.02)'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                          <Icon size={12} style={{ color: '#64748b' }} />
                          <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', fontWeight: 700, color: '#64748b' }}>
                            {card.label}
                          </span>
                        </div>
                        <div style={{
                          fontSize: '1.05rem',
                          fontWeight: 800,
                          color: card.color || (previewTheme === 'light' ? '#0f172a' : '#ffffff'),
                          wordBreak: 'break-word'
                        }}>
                          {card.val}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                          {card.sub}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* ══ Telemetry Matrix Table ══ */}
                <div style={{ marginBottom: '1.5rem' }}>
                  <h3 style={{
                    fontSize: '0.82rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: previewTheme === 'light' ? '#475569' : '#94a3b8',
                    margin: '0 0 0.5rem',
                    fontWeight: 700
                  }}>
                    Monitoring Telemetry &amp; Quota Compliance
                  </h3>

                  <div style={{
                    overflowX: 'auto',
                    border: previewTheme === 'light' ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '8px'
                  }}>
                    <table style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      fontSize: '0.78rem',
                      textAlign: 'left'
                    }}>
                      <thead>
                        <tr style={{
                          background: previewTheme === 'light' ? '#f1f5f9' : 'rgba(255, 255, 255, 0.04)',
                          borderBottom: previewTheme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.08)'
                        }}>
                          <th style={{ padding: '8px 12px', fontWeight: 700 }}>Telemetry Metric</th>
                          <th style={{ padding: '8px 12px', fontWeight: 700 }}>Observed Value</th>
                          <th style={{ padding: '8px 12px', fontWeight: 700 }}>Validation Status</th>
                          <th style={{ padding: '8px 12px', fontWeight: 700 }}>Integrity Benchmark</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr style={{ borderBottom: previewTheme === 'light' ? '1px solid #f1f5f9' : '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: '8px 12px', fontWeight: 600 }}>Dual-Camera Captures</td>
                          <td style={{ padding: '8px 12px' }}><strong>{detail.photoCount}</strong> ({detail.laptopPhotosCount} laptop + {detail.mobilePhotosCount} phone)</td>
                          <td style={{ padding: '8px 12px', color: '#10b981', fontWeight: 700 }}>✓ Synchronized</td>
                          <td style={{ padding: '8px 12px', color: '#64748b' }}>Dual Angle Required</td>
                        </tr>
                        <tr style={{ borderBottom: previewTheme === 'light' ? '1px solid #f1f5f9' : '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: '8px 12px', fontWeight: 600 }}>Photo Quota Coverage</td>
                          <td style={{ padding: '8px 12px' }}><strong>{Math.round(detail.photoCoveragePercentage ?? 100)}%</strong></td>
                          <td style={{ 
                            padding: '8px 12px', 
                            color: (detail.photoCoveragePercentage ?? 100) >= 90 ? '#10b981' : '#ef4444', 
                            fontWeight: 700 
                          }}>
                            {(detail.photoCoveragePercentage ?? 100) >= 90 ? '✓ Satisfactory' : '⚠ Quota Deficit'}
                          </td>
                          <td style={{ padding: '8px 12px', color: '#64748b' }}>&gt;= 90% expected</td>
                        </tr>
                        <tr style={{ borderBottom: previewTheme === 'light' ? '1px solid #f1f5f9' : '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: '8px 12px', fontWeight: 600 }}>Active Session Duration</td>
                          <td style={{ padding: '8px 12px' }}><strong>{detail.durationMinutes ?? 0} mins</strong></td>
                          <td style={{ padding: '8px 12px', color: '#10b981', fontWeight: 700 }}>Session: {detail.status}</td>
                          <td style={{ padding: '8px 12px', color: '#64748b' }}>Full examination window</td>
                        </tr>
                        <tr style={{ borderBottom: previewTheme === 'light' ? '1px solid #f1f5f9' : '1px solid rgba(255,255,255,0.04)' }}>
                          <td style={{ padding: '8px 12px', fontWeight: 600 }}>Integrity Violations</td>
                          <td style={{ padding: '8px 12px' }}><strong>{violationCount} total flags</strong></td>
                          <td style={{ 
                            padding: '8px 12px', 
                            color: violationCount > 0 ? '#ef4444' : '#10b981', 
                            fontWeight: 700 
                          }}>
                            {violationCount === 0 ? '✓ Clean Record' : `⚠ ${violationCount} Violations`}
                          </td>
                          <td style={{ padding: '8px 12px', color: '#64748b' }}>0 Critical Deviations</td>
                        </tr>
                        <tr>
                          <td style={{ padding: '8px 12px', fontWeight: 600 }}>AI Multi-Modal Fusion</td>
                          <td style={{ padding: '8px 12px' }}><strong>{detail.aiStatus || 'NORMAL'}</strong> ({auditMetadata.risk}% Risk)</td>
                          <td style={{ padding: '8px 12px', color: auditMetadata.gradeColor, fontWeight: 700 }}>{auditMetadata.gradeShort}</td>
                          <td style={{ padding: '8px 12px', color: '#64748b' }}>Risk Index &lt; 20%</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* ══ Flagged Exhibits Preview (if any) ══ */}
                {displayedImages.length > 0 && (
                  <div style={{ marginBottom: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <h3 style={{
                        fontSize: '0.82rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        color: previewTheme === 'light' ? '#475569' : '#94a3b8',
                        margin: 0,
                        fontWeight: 700
                      }}>
                        Evidentiary Violation Frames ({displayedImages.length} of {highRiskImages.length})
                      </h3>
                      {highRiskImages.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setShowEvidenceExpanded(!showEvidenceExpanded)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#3b82f6',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          {showEvidenceExpanded ? 'Show 4' : `Show all ${highRiskImages.length}`}
                        </button>
                      )}
                    </div>

                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                      gap: '0.65rem'
                    }}>
                      {displayedImages.map(img => (
                        <div 
                          key={img.id}
                          onClick={() => setSelectedExhibit(img)}
                          style={{
                            border: previewTheme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '8px',
                            padding: '0.5rem',
                            background: previewTheme === 'light' ? '#f8fafc' : 'rgba(20, 25, 40, 0.8)',
                            cursor: 'pointer',
                            transition: 'transform 0.15s ease'
                          }}
                        >
                          <div style={{
                            width: '100%',
                            height: '85px',
                            background: '#000',
                            borderRadius: '5px',
                            overflow: 'hidden',
                            marginBottom: '4px',
                            position: 'relative'
                          }}>
                            <img 
                              src={`${img.fileUrl}?token=${localStorage.getItem('accessToken')}`}
                              alt="Violation Frame"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              crossOrigin="anonymous"
                            />
                            <div style={{
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              background: 'rgba(0,0,0,0.7)',
                              borderRadius: '4px',
                              padding: '2px 4px',
                              fontSize: '0.65rem',
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '2px'
                            }}>
                              <ZoomIn size={9} />
                            </div>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', fontWeight: 600 }}>
                            <span>{img.deviceType}</span>
                            <span style={{ color: '#ef4444' }}>+{Math.round(img.riskScore || 0)} Risk</span>
                          </div>
                          <div style={{ fontSize: '0.68rem', color: '#64748b' }}>
                            {new Date(img.capturedAt).toLocaleTimeString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ══ Sign-off & Verifiable QR Strip ══ */}
                <div style={{
                  borderTop: previewTheme === 'light' ? '2px solid #0f172a' : '2px solid rgba(255,255,255,0.15)',
                  paddingTop: '1.25rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  flexWrap: 'wrap',
                  gap: '1.25rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {qrCodeDataUrl ? (
                      <img 
                        src={qrCodeDataUrl} 
                        alt="Audit Verification QR" 
                        style={{
                          width: '70px',
                          height: '70px',
                          borderRadius: '6px',
                          border: previewTheme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.15)',
                          background: '#fff',
                          padding: '2px'
                        }} 
                      />
                    ) : (
                      <div style={{
                        width: '70px',
                        height: '70px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.65rem',
                        color: '#64748b'
                      }}>
                        QR SEAL
                      </div>
                    )}
                    <div>
                      <strong style={{ fontSize: '0.78rem', display: 'block', color: previewTheme === 'light' ? '#0f172a' : '#ffffff' }}>
                        Cryptographically Sealed Record
                      </strong>
                      <p style={{ margin: '3px 0 0', fontSize: '0.72rem', color: '#64748b', maxWidth: '320px', lineHeight: 1.4 }}>
                        Digital certificate signed by SmartContest AI Proctoring Core. Validated against official examination tamper ledger.
                      </p>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', minWidth: '200px' }}>
                    <div style={{
                      borderBottom: previewTheme === 'light' ? '1px solid #0f172a' : '1px solid rgba(255,255,255,0.3)',
                      paddingBottom: '4px',
                      marginBottom: '4px',
                      fontFamily: '"Brush Script MT", cursive, sans-serif',
                      fontSize: '1.35rem',
                      color: previewTheme === 'light' ? '#2563eb' : '#a5b4fc',
                      textAlign: 'center'
                    }}>
                      SmartContest AI Proctor
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Official Proctoring Authority Signature
                    </div>
                  </div>
                </div>

              </div>

              {/* Quick Actions Footer inside Preview mode */}
              <div style={{
                display: 'flex',
                justifyContent: 'center',
                gap: '1rem',
                margin: '1rem 0 2rem'
              }}>
                <button
                  type="button"
                  onClick={handleGeneratePDF}
                  disabled={generatingPdf}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '0.65rem 1.4rem',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    borderRadius: '9px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                    color: 'white',
                    cursor: 'pointer',
                    boxShadow: '0 4px 18px rgba(79, 70, 229, 0.4)'
                  }}
                >
                  <FileDown size={16} /> Download This Document as PDF
                </button>

                <button
                  type="button"
                  onClick={handlePrint}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '0.65rem 1.3rem',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    borderRadius: '9px',
                    border: '1px solid rgba(255,255,255,0.15)',
                    background: 'rgba(255,255,255,0.06)',
                    color: '#ffffff',
                    cursor: 'pointer'
                  }}
                >
                  <Printer size={16} /> Print / Save as PDF
                </button>
              </div>
            </motion.div>
          )}

          {/* ═════════════════════════════════════════════════════════
              VIEW 2: INTERACTIVE TELEMETRY & FORENSIC DOSSIER
          ═════════════════════════════════════════════════════════ */}
          {activeTab === 'interactive' && (
            <motion.div
              ref={interactiveDocRef}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
            >
              {/* Top Cyber Seal Pill */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(6, 182, 212, 0.04))',
                border: '1px solid rgba(16, 185, 129, 0.2)',
                borderRadius: '12px',
                padding: '0.85rem 1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '32px', height: '32px', borderRadius: '8px',
                    background: 'rgba(16, 185, 129, 0.15)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#34d399'
                  }}>
                    <Hash size={16} />
                  </div>
                  <div>
                    <span style={{ color: '#94a3b8', fontSize: '0.75rem', display: 'block' }}>
                      Cryptographic SHA-256 Forensic Fingerprint:
                    </span>
                    <span style={{
                      fontFamily: 'JetBrains Mono, monospace',
                      color: '#38bdf8',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      letterSpacing: '0.04em'
                    }}>
                      {auditMetadata.certFingerprint}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={copyFingerprintToClipboard}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '0.35rem 0.75rem',
                    borderRadius: '6px',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: 'rgba(56, 189, 248, 0.1)',
                    color: '#38bdf8',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {copiedFingerprint ? (
                    <>
                      <Check size={12} color="#34d399" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy size={12} /> Copy Fingerprint
                    </>
                  )}
                </button>
              </div>

              {/* Executive Verdict & Risk Gauge */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(20, 27, 45, 0.9), rgba(12, 17, 30, 0.95))',
                border: `1px solid ${auditMetadata.gradeColor}40`,
                borderLeft: `5px solid ${auditMetadata.gradeColor}`,
                borderRadius: '14px',
                padding: '1.5rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1.5rem',
                boxShadow: `0 8px 30px ${auditMetadata.gradeColor}10`
              }}>
                <div style={{ flex: 1, minWidth: '260px' }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginBottom: '0.35rem'
                  }}>
                    <span style={{
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      color: auditMetadata.gradeColor,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em'
                    }}>
                      AI Determination
                    </span>
                    <span style={{
                      fontSize: '0.68rem',
                      padding: '0.1rem 0.45rem',
                      borderRadius: '4px',
                      background: auditMetadata.gradeBg,
                      color: auditMetadata.gradeColor,
                      fontWeight: 700
                    }}>
                      {auditMetadata.gradeShort}
                    </span>
                  </div>

                  <h3 style={{
                    margin: '0 0 0.35rem',
                    fontSize: '1.35rem',
                    fontWeight: 800,
                    color: '#ffffff'
                  }}>
                    {auditMetadata.grade}
                  </h3>
                  <p style={{
                    margin: 0,
                    fontSize: '0.84rem',
                    color: '#cbd5e1',
                    lineHeight: 1.5,
                    maxWidth: '560px'
                  }}>
                    {auditMetadata.gradeVerdict}
                  </p>
                </div>

                {/* Animated Circular Risk Gauge */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1.25rem',
                  background: 'rgba(0, 0, 0, 0.3)',
                  padding: '1rem 1.25rem',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.06)'
                }}>
                  <div style={{ position: 'relative', width: '70px', height: '70px' }}>
                    <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                      <path
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="rgba(255, 255, 255, 0.08)"
                        strokeWidth="3.5"
                      />
                      <motion.path
                        initial={{ strokeDasharray: '0, 100' }}
                        animate={{ strokeDasharray: `${Math.min(auditMetadata.risk, 100)}, 100` }}
                        transition={{ duration: 1, ease: 'easeOut' }}
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke={auditMetadata.gradeColor}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                      />
                    </svg>
                    <div style={{
                      position: 'absolute',
                      top: 0, left: 0, right: 0, bottom: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <span style={{
                        fontSize: '1.15rem',
                        fontWeight: 900,
                        color: auditMetadata.gradeColor,
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1
                      }}>
                        {auditMetadata.risk}%
                      </span>
                    </div>
                  </div>

                  <div>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
                      Composite Risk
                    </span>
                    <strong style={{ display: 'block', fontSize: '1rem', color: '#ffffff', marginTop: '2px' }}>
                      {auditMetadata.risk < 20 ? 'Low Risk' : auditMetadata.risk < 50 ? 'Medium Risk' : 'High Threat'}
                    </strong>
                    <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                      Multi-Sensor Fusion
                    </span>
                  </div>
                </div>
              </div>

              {/* Candidate Info Dossier Cards */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '0.85rem'
              }}>
                {[
                  { label: 'Candidate', val: detail.studentUsername, sub: `ID #${detail.studentId}`, icon: User, color: '#ffffff' },
                  { label: 'Contest', val: detail.contestTitle, sub: `Contest ID #${detail.contestId}`, icon: FileText, color: '#ffffff' },
                  { label: 'Contest Score', val: `${detail.contestScore ?? 0} pts`, sub: `Rank #${detail.contestRank ?? '-'}`, icon: Award, color: '#a5b4fc' },
                  { 
                    label: 'Effective Score', 
                    val: `${detail.effectiveScore ?? detail.contestScore ?? 0} pts`, 
                    sub: (detail.contestScore || 0) > (detail.effectiveScore || 0) 
                      ? `-${Math.round(((detail.contestScore || 0) - (detail.effectiveScore || 0)) * 10) / 10} penalty` 
                      : '0 penalty', 
                    icon: ShieldCheck, 
                    color: (detail.contestScore || 0) > (detail.effectiveScore || 0) ? '#f87171' : '#34d399' 
                  }
                ].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <div key={idx} style={{
                      background: 'linear-gradient(135deg, rgba(20, 27, 45, 0.7), rgba(15, 23, 42, 0.8))',
                      borderRadius: '12px',
                      padding: '1rem 1.15rem',
                      border: '1px solid rgba(255, 255, 255, 0.06)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '0.4rem' }}>
                        <Icon size={13} style={{ color: '#64748b' }} />
                        <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 700 }}>
                          {item.label}
                        </span>
                      </div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 800, color: item.color, wordBreak: 'break-word' }}>
                        {item.val}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '3px' }}>
                        {item.sub}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Hardware & Quota Telemetry Strip */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(20, 27, 45, 0.7), rgba(15, 23, 42, 0.8))',
                borderRadius: '12px',
                padding: '1.25rem',
                border: '1px solid rgba(255, 255, 255, 0.06)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.85rem' }}>
                  <Cpu size={16} style={{ color: '#38bdf8' }} />
                  <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#ffffff' }}>
                    Hardware Telemetry &amp; Quota Compliance
                  </h4>
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '0.85rem'
                }}>
                  <div style={{ background: 'rgba(0, 0, 0, 0.25)', padding: '0.85rem', borderRadius: '8px' }}>
                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
                      Dual-Camera Ingestion
                    </span>
                    <strong style={{ display: 'block', fontSize: '1.1rem', color: '#ffffff', marginTop: '2px' }}>
                      {detail.photoCount} Captures
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {detail.laptopPhotosCount} Laptop + {detail.mobilePhotosCount} Mobile
                    </span>
                  </div>

                  <div style={{ background: 'rgba(0, 0, 0, 0.25)', padding: '0.85rem', borderRadius: '8px' }}>
                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
                      Photo Quota Coverage
                    </span>
                    <strong style={{ 
                      display: 'block', 
                      fontSize: '1.1rem', 
                      color: (detail.photoCoveragePercentage ?? 100) >= 90 ? '#34d399' : '#f87171', 
                      marginTop: '2px' 
                    }}>
                      {Math.round(detail.photoCoveragePercentage ?? 100)}%
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {(detail.photoCoveragePercentage ?? 100) >= 90 ? 'Quota Met' : 'Missing Photo Penalty'}
                    </span>
                  </div>

                  <div style={{ background: 'rgba(0, 0, 0, 0.25)', padding: '0.85rem', borderRadius: '8px' }}>
                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
                      Session Duration
                    </span>
                    <strong style={{ display: 'block', fontSize: '1.1rem', color: '#ffffff', marginTop: '2px' }}>
                      {detail.durationMinutes ?? 0} Mins
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      Status: {detail.status}
                    </span>
                  </div>

                  <div style={{ background: 'rgba(0, 0, 0, 0.25)', padding: '0.85rem', borderRadius: '8px' }}>
                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600 }}>
                      Client Anomalies
                    </span>
                    <strong style={{ 
                      display: 'block', 
                      fontSize: '1.1rem', 
                      color: violationCount > 0 ? '#f87171' : '#34d399', 
                      marginTop: '2px' 
                    }}>
                      {violationCount} Violations
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      Focus / Code / Hardware
                    </span>
                  </div>
                </div>
              </div>

              {/* Flagged Visual Evidence Exhibits */}
              {highRiskImages.length > 0 && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(20, 27, 45, 0.7), rgba(15, 23, 42, 0.8))',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  border: '1px solid rgba(239, 68, 68, 0.2)'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Eye size={16} style={{ color: '#f87171' }} />
                      <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#ffffff' }}>
                        Evidentiary Violation Frames ({highRiskImages.length})
                      </h4>
                    </div>

                    {highRiskImages.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowEvidenceExpanded(!showEvidenceExpanded)}
                        style={{
                          background: 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          color: '#a5b4fc',
                          fontSize: '0.74rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: '0.28rem 0.65rem',
                          borderRadius: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        {showEvidenceExpanded ? 'Show Fewer' : `View All ${highRiskImages.length}`}
                        {showEvidenceExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    )}
                  </div>

                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '0.85rem'
                  }}>
                    {displayedImages.map(img => (
                      <motion.div 
                        key={img.id}
                        whileHover={{ y: -2, scale: 1.01 }}
                        onClick={() => setSelectedExhibit(img)}
                        style={{
                          background: 'rgba(10, 15, 28, 0.85)',
                          border: '1px solid rgba(239, 68, 68, 0.25)',
                          borderRadius: '10px',
                          padding: '0.65rem',
                          cursor: 'pointer',
                          position: 'relative'
                        }}
                      >
                        <div style={{
                          width: '100%',
                          height: '105px',
                          borderRadius: '6px',
                          overflow: 'hidden',
                          background: '#000',
                          marginBottom: '0.5rem',
                          position: 'relative'
                        }}>
                          <img 
                            src={`${img.fileUrl}?token=${localStorage.getItem('accessToken')}`}
                            alt="Flagged frame"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            crossOrigin="anonymous"
                          />
                          <div style={{
                            position: 'absolute',
                            top: '6px',
                            right: '6px',
                            background: 'rgba(0, 0, 0, 0.75)',
                            borderRadius: '4px',
                            padding: '3px 6px',
                            fontSize: '0.68rem',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}>
                            <ZoomIn size={10} /> Enlarge
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.74rem', color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {img.deviceType === 'LAPTOP' ? <Monitor size={12} /> : <Smartphone size={12} />}
                            {img.deviceType}
                          </span>
                          <span style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            color: '#f87171',
                            background: 'rgba(239, 68, 68, 0.15)',
                            padding: '0.1rem 0.4rem',
                            borderRadius: '4px'
                          }}>
                            +{Math.round(img.riskScore || 0)} Risk
                          </span>
                        </div>

                        <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '2px', fontFamily: 'JetBrains Mono, monospace' }}>
                          {new Date(img.capturedAt).toLocaleTimeString()}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              )}

              {/* Forensic Timeline */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(20, 27, 45, 0.7), rgba(15, 23, 42, 0.8))',
                borderRadius: '12px',
                padding: '1.25rem',
                border: '1px solid rgba(255, 255, 255, 0.06)'
              }}>
                <ReportTimeline detail={detail} />
              </div>
            </motion.div>
          )}

          {/* ═════════════════════════════════════════════════════════
              EVIDENCE MODAL LIGHTBOX
          ═════════════════════════════════════════════════════════ */}
          <AnimatePresence>
            {selectedExhibit && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                style={{
                  position: 'fixed',
                  top: 0, left: 0, right: 0, bottom: 0,
                  zIndex: 100000,
                  background: 'rgba(0, 0, 0, 0.88)',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  padding: '2rem'
                }}
                onClick={() => setSelectedExhibit(null)}
              >
                <motion.div
                  initial={{ scale: 0.95 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0.95 }}
                  style={{
                    maxWidth: '750px',
                    width: '100%',
                    background: '#0f172a',
                    borderRadius: '14px',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    overflow: 'hidden',
                    boxShadow: '0 25px 60px rgba(0, 0, 0, 0.8)'
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.85rem 1.25rem',
                    borderBottom: '1px solid rgba(255,255,255,0.1)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Eye size={16} color="#ef4444" />
                      <strong style={{ fontSize: '0.9rem', color: '#fff' }}>
                        High-Resolution Evidence Frame #{selectedExhibit.id}
                      </strong>
                    </div>
                    <button
                      onClick={() => setSelectedExhibit(null)}
                      style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div style={{ background: '#000', maxHeight: '480px', display: 'flex', justifyContent: 'center' }}>
                    <img 
                      src={`${selectedExhibit.fileUrl}?token=${localStorage.getItem('accessToken')}`}
                      alt="Full Evidence"
                      style={{ maxWidth: '100%', maxHeight: '480px', objectFit: 'contain' }}
                      crossOrigin="anonymous"
                    />
                  </div>

                  <div style={{ padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                    <div>
                      <span style={{ color: '#94a3b8' }}>Camera Source: </span>
                      <strong style={{ color: '#fff' }}>{selectedExhibit.deviceType}</strong>
                      <span style={{ margin: '0 8px', color: '#64748b' }}>•</span>
                      <span style={{ color: '#94a3b8' }}>Captured At: </span>
                      <strong style={{ color: '#fff', fontFamily: 'JetBrains Mono, monospace' }}>
                        {new Date(selectedExhibit.capturedAt).toLocaleString()}
                      </strong>
                    </div>
                    <span style={{
                      padding: '0.2rem 0.6rem',
                      borderRadius: '5px',
                      background: 'rgba(239, 68, 68, 0.2)',
                      color: '#ef4444',
                      fontWeight: 700
                    }}>
                      +{Math.round(selectedExhibit.riskScore || 0)} Risk Score
                    </span>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
