import React, { useState, useEffect, useRef } from 'react';
import { Camera, CheckCircle2, AlertTriangle, Play, RefreshCw, Loader2, Smartphone, Shield, Video, Radio, Activity } from 'lucide-react';
import { motion } from 'framer-motion';
import api from '../utils/api';
import { toast } from '../context/ToastContext';

const CAPTURE_INTERVAL_MS = window.PROCTORING_CAPTURE_INTERVAL_MS || 5000;

export default function MobileProctoring() {
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessionInfo, setSessionInfo] = useState(null);
  const [paired, setPaired] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [cameraStatus, setCameraStatus] = useState('Pending permission'); // 'Ready' | 'Error' | ...
  const [proctoringState, setProctoringState] = useState('WAITING'); // 'WAITING' | 'ACTIVE' | 'ENDED'
  const [uploadStats, setUploadStats] = useState({ success: 0, failed: 0 });

  const tokenRef = useRef('');
  const proctoringStateRef = useRef('WAITING');
  const facingModeRef = useRef('environment');
  const streamRef = useRef(null);

  const updateProctoringState = (newState) => {
    setProctoringState(newState);
    proctoringStateRef.current = newState;
  };

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const statusIntervalRef = useRef(null);
  const captureTimeoutRef = useRef(null);
  const isCaptureActiveRef = useRef(false);
  const sessionInfoRef = useRef(null);

  // Helper: return local ISO timestamp string rounded to 5-second boundary grid (.000 ms)
  const getLocalISOString = (date = new Date()) => {
    const roundedMs = Math.round(date.getTime() / CAPTURE_INTERVAL_MS) * CAPTURE_INTERVAL_MS;
    const roundedDate = new Date(roundedMs);
    const tzOffset = roundedDate.getTimezoneOffset() * 60000;
    return new Date(roundedDate.getTime() - tzOffset).toISOString().slice(0, -1);
  };

  // Helper: compute ms until the next wall-clock boundary aligned to CAPTURE_INTERVAL_MS grid
  const msUntilNextBoundary = (intervalMs = CAPTURE_INTERVAL_MS) => {
    const now = Date.now();
    return intervalMs - (now % intervalMs);
  };

  // Buffer queue for network failures
  const pendingQueueRef = useRef([]);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const tokenParam = query.get('token');
    if (!tokenParam) {
      setError('Pairing token is missing in URL.');
      setLoading(false);
      return;
    }
    setToken(tokenParam);
    tokenRef.current = tokenParam;
    verifyToken(tokenParam);

    return () => {
      stopCaptureLoop();
      if (statusIntervalRef.current) clearInterval(statusIntervalRef.current);
    };
  }, []);

  const verifyToken = async (tok) => {
    try {
      setLoading(true);
      const res = await api.get(`/api/proctoring/pair?token=${tok}`);
      setSessionInfo(res.data);
      sessionInfoRef.current = res.data;
      if (res.data.status === 'MOBILE_CONNECTED' || res.data.status === 'READY' || res.data.status === 'ACTIVE') {
        setPaired(true);
        startCamera();
        startStatusPolling();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to verify pairing token');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPairing = async () => {
    try {
      setLoading(true);
      const res = await api.post(`/api/proctoring/pair/confirm?token=${token}`);
      setSessionInfo(res.data);
      sessionInfoRef.current = res.data;
      setPaired(true);
      startCamera();
      startStatusPolling();
      toast.success('Mobile camera linked successfully!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to pair device');
    } finally {
      setLoading(false);
    }
  };

  // Ensure video element always binds stream on rerender
  useEffect(() => {
    if (videoRef.current && cameraStream) {
      videoRef.current.srcObject = cameraStream;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraStream, proctoringState, paired]);

  const startCamera = async (facingMode = 'environment') => {
    try {
      setCameraStatus('Requesting access...');
      
      // Stop existing tracks first
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
      } catch (e) {
        // Fallback to ideal if exact is not supported (e.g. laptop or single camera device)
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
      }
      
      streamRef.current = stream;
      setCameraStream(stream);
      setCameraStatus('Ready');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      facingModeRef.current = facingMode;
    } catch (err) {
      setCameraStatus('Error');
      setError('Camera access denied. Please allow camera permissions and refresh.');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraStream(null);
  };

  const startStatusPolling = () => {
    if (statusIntervalRef.current) clearInterval(statusIntervalRef.current);
    statusIntervalRef.current = setInterval(async () => {
      try {
        const res = await api.get(`/api/proctoring/pair?token=${tokenRef.current}`);
        setSessionInfo(res.data);
        sessionInfoRef.current = res.data;

        if (res.data.status === 'ACTIVE' && proctoringStateRef.current !== 'ACTIVE') {
          updateProctoringState('ACTIVE');
          startCaptureLoop();
        } else if (res.data.status === 'ENDED' || res.data.status === 'EXPIRED') {
          updateProctoringState('ENDED');
          stopCaptureLoop(true);
        }
      } catch (err) {
        console.error('Failed to poll status:', err);
      }
    }, 2000);
  };

  const startCaptureLoop = async () => {
    if (captureTimeoutRef.current) {
      clearTimeout(captureTimeoutRef.current);
      captureTimeoutRef.current = null;
    }
    isCaptureActiveRef.current = true;
    if (!streamRef.current) {
      await startCamera('environment');
    }
    scheduleNextMobileCapture();
  };

  const stopCaptureLoop = (shouldStopCamera = false) => {
    isCaptureActiveRef.current = false;
    if (captureTimeoutRef.current) {
      clearTimeout(captureTimeoutRef.current);
      captureTimeoutRef.current = null;
    }
    if (shouldStopCamera) {
      stopCamera();
    }
  };

  const scheduleNextMobileCapture = () => {
    if (!isCaptureActiveRef.current) return;
    const delay = msUntilNextBoundary(CAPTURE_INTERVAL_MS);
    captureTimeoutRef.current = setTimeout(() => {
      captureAndUpload();
      scheduleNextMobileCapture();
    }, delay);
  };

  const captureAndUpload = async () => {
    if (!videoRef.current || !canvasRef.current || !sessionInfoRef.current) return;

    try {
      // 10% probability to take a front selfie check, 90% room back camera
      const shouldCaptureSelfie = Math.random() < 0.10;
      
      if (shouldCaptureSelfie && facingModeRef.current !== 'user') {
        try {
          await startCamera('user');
          // Allow camera sensor 300ms to initialize
          await new Promise(r => setTimeout(r, 300));
        } catch (e) {
          console.warn('[Mobile Companion] Front selfie toggle failed, falling back to current stream:', e);
        }
      }

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');

      // Set dimensions for high-fidelity YOLO detection
      canvas.width = 640;
      canvas.height = 480;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const base64Data = canvas.toDataURL('image/jpeg', 0.65); // Compress to 65% quality JPEG

      const startedAt = sessionInfoRef.current.startedAt;
      const elapsedMs = startedAt ? Date.now() - new Date(startedAt).getTime() : 0;
      const sequenceNumber = Math.max(1, Math.floor(elapsedMs / CAPTURE_INTERVAL_MS) + 1);

      const mobileDeviceType = facingModeRef.current === 'user' ? 'MOBILE_FRONT' : 'MOBILE_BACK';
      console.log(`[Mobile Companion] Captured ${mobileDeviceType} frame #${sequenceNumber}`);

      const payload = {
        pairingToken: tokenRef.current,
        deviceType: mobileDeviceType,
        sequenceNumber,
        capturedAt: getLocalISOString(),
        imageBase64: base64Data
      };

      enqueueUpload(payload);

      // If we switched to selfie camera for this capture, immediately switch back to back camera for room view
      if (facingModeRef.current === 'user') {
        setTimeout(async () => {
          if (isCaptureActiveRef.current) {
            await startCamera('environment');
          }
        }, 400);
      }
    } catch (err) {
      console.error('Capture failed:', err);
    }
  };

  const enqueueUpload = (payload) => {
    const queue = pendingQueueRef.current;
    if (queue.length >= 5) {
      // Drop oldest image if queue exceeds 5 elements
      queue.shift();
    }
    queue.push(payload);
    processQueue();
  };

  const processQueue = async () => {
    const queue = pendingQueueRef.current;
    if (queue.length === 0) return;

    const payload = queue[0];
    try {
      console.log(`[Mobile Companion] Uploading frame #${payload.sequenceNumber}...`);
      await api.post('/api/proctoring/photo', payload);
      console.log(`[Mobile Companion] Frame #${payload.sequenceNumber} uploaded successfully!`);
      setUploadStats(prev => ({ ...prev, success: prev.success + 1 }));
      queue.shift(); // Remove uploaded image
      if (queue.length > 0) {
        processQueue(); // Process next in queue
      }
    } catch (err) {
      console.error(`[Mobile Companion] Upload failed for frame #${payload.sequenceNumber}:`, err);
      setUploadStats(prev => ({ ...prev, failed: prev.failed + 1 }));
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '80vh', color: 'var(--text-secondary)' }}>
        <Loader2 className="spinner" size={44} style={{ animation: 'spin 1.5s linear infinite', marginBottom: '1rem', color: 'var(--color-primary)' }} />
        <p style={{ fontWeight: 600, color: 'white' }}>Establishing Secure Companion Handshake...</p>
      </div>
    );
  }

  return (
    <motion.div 
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      style={{ padding: '1.5rem 1rem', maxWidth: '480px', margin: '0 auto' }}
    >
      <div className="glass-card" style={{ padding: '1.75rem', textAlign: 'center', borderRadius: '16px', position: 'relative', overflow: 'hidden' }}>
        
        {/* Glow accent */}
        <div style={{ position: 'absolute', top: '-60px', left: '50%', transform: 'translateX(-50%)', width: '180px', height: '180px', background: 'radial-gradient(circle, rgba(6, 182, 212, 0.2), transparent 70%)', pointerEvents: 'none' }} />

        <div style={{ width: '56px', height: '56px', borderRadius: '14px', background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.2), rgba(99, 102, 241, 0.2))', border: '1px solid rgba(6, 182, 212, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.25rem' }}>
          <Smartphone size={28} style={{ color: 'var(--color-primary)' }} />
        </div>
        
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '0.25rem', color: 'white', letterSpacing: '-0.01em' }}>
          SmartContest Companion
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
          Dual-Camera Secondary FOV Streamer (90° Perpendicular / Side View)
        </p>

        {error && (
          <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid var(--color-danger)', color: '#f87171', borderRadius: '8px', padding: '0.75rem', marginBottom: '1.25rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px', textAlign: 'left' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {sessionInfo && (
          <div style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.85rem 1rem', marginBottom: '1.25rem', textAlign: 'left' }}>
            <div style={{ marginBottom: '0.35rem', fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Contest:</span> <strong style={{ color: 'white' }}>{sessionInfo.contestTitle}</strong>
            </div>
            <div style={{ fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Candidate:</span> <strong style={{ color: '#06b6d4' }}>{sessionInfo.studentUsername}</strong>
            </div>
          </div>
        )}

        {!paired ? (
          <button className="btn btn-primary" onClick={handleConfirmPairing} style={{ width: '100%', padding: '0.9rem', fontSize: '0.95rem', fontWeight: 700, borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <Radio size={18} /> Pair Device &amp; Activate Companion
          </button>
        ) : (
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.35)', color: '#34d399', fontWeight: 700, fontSize: '0.82rem', padding: '0.35rem 0.85rem', borderRadius: '20px', marginBottom: '1.25rem' }}>
              <CheckCircle2 size={16} />
              <span>Mobile Device Successfully Synchronized</span>
            </div>

            {/* Video Viewfinder with HUD Reticle */}
            <div className="hud-reticle-box" style={{ width: '100%', height: '240px', background: '#000', borderRadius: '12px', overflow: 'hidden', position: 'relative', marginBottom: '1.25rem', border: '1px solid rgba(6, 182, 212, 0.35)' }}>
              <div className="hud-corner-tl" />
              <div className="hud-corner-tr" />
              <div className="hud-corner-bl" />
              <div className="hud-corner-br" />

              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                muted 
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <canvas ref={canvasRef} style={{ display: 'none' }} />
              
              {/* HUD Reticle Overlay Badges */}
              <div style={{ position: 'absolute', top: '10px', left: '10px', display: 'flex', alignItems: 'center', gap: '6px', background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)', padding: '0.25rem 0.6rem', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.1)' }}>
                <span className="status-dot-emerald" />
                <span style={{ fontSize: '0.72rem', color: '#34d399', fontWeight: 700, letterSpacing: '0.04em' }}>LIVE 90° FOV</span>
              </div>

              <div style={{ position: 'absolute', top: '10px', right: '10px', background: 'rgba(0,0,0,0.65)', padding: '0.25rem 0.6rem', borderRadius: '4px', fontSize: '0.72rem', color: '#06b6d4', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>
                5s INTERVAL
              </div>

              <div style={{ position: 'absolute', bottom: '10px', left: '10px', right: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.7)', padding: '0.35rem 0.65rem', borderRadius: '6px', fontSize: '0.75rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Status: <strong style={{ color: '#34d399' }}>{cameraStatus}</strong></span>
                <span style={{ color: 'var(--text-secondary)' }}>Mode: <strong style={{ color: 'white' }}>Rear Environment</strong></span>
              </div>
            </div>

            {/* Telemetry and Guidance Card */}
            <div style={{ background: 'rgba(15, 23, 42, 0.75)', padding: '1rem', borderRadius: '10px', border: '1px solid var(--border-color)', textAlign: 'left' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Active Proctoring State:</span>
                <strong style={{ 
                  color: proctoringState === 'ACTIVE' ? '#34d399' : proctoringState === 'ENDED' ? '#f87171' : '#fbbf24',
                  fontSize: '0.85rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}>
                  {proctoringState === 'ACTIVE' && <span className="status-dot-emerald" />}
                  {proctoringState}
                </strong>
              </div>
              
              {proctoringState === 'ACTIVE' ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  <span>Uploaded: <strong style={{ color: '#34d399' }}>{uploadStats.success} frames</strong></span>
                  <span>Retried: <strong style={{ color: uploadStats.failed > 0 ? '#f87171' : 'var(--text-secondary)' }}>{uploadStats.failed}</strong></span>
                </div>
              ) : proctoringState === 'ENDED' ? (
                <div style={{ color: '#f87171', fontWeight: 600, fontSize: '0.85rem' }}>Contest session concluded. Proctoring telemetry disengaged.</div>
              ) : (
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', lineHeight: 1.5 }}>
                  📱 <strong>Placement Tip:</strong> Stand your phone 45° to the side or perpendicular to your laptop so both your keyboard, hands, and workstation are in frame. Waiting for you to begin contest workspace...
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
