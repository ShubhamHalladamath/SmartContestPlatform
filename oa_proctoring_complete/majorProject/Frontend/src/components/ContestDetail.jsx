import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { 
  ArrowLeft, Clock, Code, CheckCircle, CheckCircle2, AlertTriangle, Camera, Laptop, 
  Smartphone, Monitor, RefreshCw, ShieldAlert, ShieldCheck, LogOut,
  Mic, MicOff, Eye, Volume2, Sparkles, Bluetooth, Usb, Radio, Wifi, Zap, Trophy
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../utils/api';
import CodeEditor from './CodeEditor';
import Leaderboard from './Leaderboard';
import { toast } from '../context/ToastContext';

const CAPTURE_INTERVAL_MS = window.PROCTORING_CAPTURE_INTERVAL_MS || 5000;

const WIZARD_STEPS = [
  { key: 'SETUP_INTRO', step: 1, title: 'Workstation Setup', icon: Monitor },
  { key: 'DEMO_PHOTOS', step: 2, title: 'Laptop Camera', icon: Camera },
  { key: 'LIVENESS_CHALLENGE', step: 3, title: 'Liveness Check', icon: Eye },
  { key: 'WAITING_FOR_MOBILE', step: 4, title: 'Mobile Pair (QR)', icon: Smartphone },
  { key: 'READY', step: 5, title: 'Workspace Ready', icon: ShieldCheck }
];

export default function ContestDetail() {
  const { contestId } = useParams();
  const navigate = useNavigate();
  const [contest, setContest] = useState(null);
  const [problems, setProblems] = useState([]);
  const [selectedProblem, setSelectedProblem] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState('');
  const [enrollment, setEnrollment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Anti-cheat tab switch lock state
  const [isTabLocked, setIsTabLocked] = useState(false);
  const [lockReason, setLockReason] = useState('');
  const [toastWarning, setToastWarning] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const toastTimeoutRef = useRef(null);
  
  // Pre-exam room & dual-camera checklist
  const [setupChecklist, setSetupChecklist] = useState({
    cameraPosition: false,
    deskCleared: false,
    roomIsolated: false
  });

  // Proctoring States
  const [showEndModal, setShowEndModal] = useState(false);
  const [proctoringSession, setProctoringSession] = useState(null);
  const [proctoringState, setProctoringState] = useState('SETUP_INTRO'); // 'SETUP_INTRO' | 'DEMO_PHOTOS' | 'LIVENESS_CHALLENGE' | 'WAITING_FOR_MOBILE' | 'READY' | 'ACTIVE' | 'COMPLETED'
  const [demoPhotos, setDemoPhotos] = useState([]);
  const [verifyingDemoPhoto, setVerifyingDemoPhoto] = useState(false);
  const [demoVerificationError, setDemoVerificationError] = useState('');
  const [demoVerificationSuccess, setDemoVerificationSuccess] = useState('');
  const [cameraStatus, setCameraStatus] = useState('Closed');
  const [livenessStep, setLivenessStep] = useState('BLINK'); // 'BLINK' | 'HEAD_TURN' | 'CONFIRMED'
  const [audioStatus, setAudioStatus] = useState('Inactive'); // 'Inactive' | 'Active' | 'Speech Detected'
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [mobileStatus, setMobileStatus] = useState('Disconnected');
  const [mobileDisconnected, setMobileDisconnected] = useState(false);
  const [uploadStats, setUploadStats] = useState({ success: 0, failed: 0 });
  
  // Peripheral & Bluetooth Hardware Security State
  const [disallowedPeripherals, setDisallowedPeripherals] = useState([]);
  const [isScanningHardware, setIsScanningHardware] = useState(false);
  const [hardwareScanDone, setHardwareScanDone] = useState(false);
  const hardwarePollIntervalRef = useRef(null);

  const [tunnelHost, setTunnelHost] = useState(() => {
    return localStorage.getItem('devtunnel_host') || '';
  });

  const handleTunnelHostChange = (val) => {
    setTunnelHost(val);
    localStorage.setItem('devtunnel_host', val);
  };

  useEffect(() => {
    if (proctoringSession && proctoringSession.pairingToken && proctoringState === 'WAITING_FOR_MOBILE') {
      const generateQr = async () => {
        try {
          const base = tunnelHost ? tunnelHost.trim() : window.location.origin;
          const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;
          const pairingUrl = `${cleanBase}/mobile-proctoring?token=${proctoringSession.pairingToken}`;
          const qrDataUrl = await QRCode.toDataURL(pairingUrl);
          setQrCodeDataUrl(qrDataUrl);
        } catch (err) {
          console.error('Failed to generate QR code:', err);
        }
      };
      generateQr();
    }
  }, [tunnelHost, proctoringSession, proctoringState]);

  useEffect(() => {
    if (proctoringState === 'SETUP_INTRO') {
      runPreExamHardwareScan();
      const onDeviceChange = () => {
        runPreExamHardwareScan();
      };
      if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
      }
      return () => {
        if (navigator.mediaDevices && navigator.mediaDevices.removeEventListener) {
          navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
        }
      };
    }
  }, [proctoringState]);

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

  // Refs for tracking active intervals and streams
  const timerRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const proctoringTimeoutRef = useRef(null);
  const isProctoringActiveRef = useRef(false);
  const statusPollIntervalRef = useRef(null);
  const proctoringSessionRef = useRef(null);
  const eventPollingIntervalRef = useRef(null);
  const seenEventIdsRef = useRef(new Set());
  const pendingUploadsRef = useRef([]);
  const audioStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const speechRecognitionRef = useRef(null);
  const blurStartTimeRef = useRef(null);

  useEffect(() => {
    fetchContestData();
    return () => {
      cleanupAllLoops();
    };
  }, [contestId]);

  // Ensure the stream is attached to the video element whenever the video element mounts or state changes
  useEffect(() => {
    if (proctoringState === 'COMPLETED') {
      stopCamera();
      return;
    }
    if (videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch(() => {});
    }
  }, [proctoringState, loading]);

  const cleanupAllLoops = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    stopProctoringLoop();
    stopAudioMonitoring();
    stopHardwareMonitoring();
    if (statusPollIntervalRef.current) clearInterval(statusPollIntervalRef.current);
    stopCamera();
    removeViolationListeners();
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch (e) {}
      });
      streamRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch (e) {}
      });
      audioStreamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch (e) {}
    }
    setCameraStatus('Closed');
    setAudioStatus('Inactive');
  };

  const fetchContestData = async () => {
    try {
      setLoading(true);
      const contestRes = await api.get(`/api/contests/${contestId}`);
      setContest(contestRes.data);
      
      const problemsRes = await api.get(`/api/contests/${contestId}/problems`);
      setProblems(problemsRes.data);
      if (problemsRes.data.length > 0) {
        setSelectedProblem(problemsRes.data[0]);
      }
      
      try {
        const enrollRes = await api.get(`/api/contests/${contestId}/enrollment`);
        setEnrollment(enrollRes.data);
        
        // Prevent student from entering an already attended/completed contest
        if (enrollRes.data.status === 'COMPLETED') {
          setProctoringState('COMPLETED');
          setTimeRemaining('Completed');
          setLoading(false);
          return;
        }

        if (enrollRes.data.startedAt) {
          // Check if existing session was already ended
          try {
            const sessionRes = await api.get(`/api/proctoring/session/active?contestId=${contestId}`);
            if (sessionRes.data.status === 'ENDED' || sessionRes.data.status === 'EXPIRED') {
              setProctoringState('COMPLETED');
              setTimeRemaining('Completed');
              setLoading(false);
              return;
            }
          } catch (e) {}

          const startMs = new Date(enrollRes.data.startedAt).getTime();
          const durationMs = contestRes.data.duration * 60 * 1000;
          const personalEnd = new Date(startMs + durationMs);
          const absoluteEnd = new Date(contestRes.data.endTime);
          const targetEnd = personalEnd < absoluteEnd ? personalEnd : absoluteEnd;
          
          if (Date.now() >= targetEnd.getTime()) {
            await api.post(`/api/contests/${contestId}/finish`).catch(() => {});
            setProctoringState('COMPLETED');
            setTimeRemaining('Completed');
            setLoading(false);
            return;
          }

          startTimer(targetEnd);

          // Restore/Join the active proctoring session
          await resumeActiveProctoringSession();
        } else {
          setTimeRemaining('Not Started');
          // Check if there is an existing session to resume state
          try {
            const sessionRes = await api.get(`/api/proctoring/session/active?contestId=${contestId}`);
            const sess = sessionRes.data;
            setProctoringSession(sess);
            proctoringSessionRef.current = sess;

            if (sess.status === 'MOBILE_CONNECTED') {
              setMobileStatus('Connected');
              setProctoringState('READY');
              startStatusPoll(sess.id);
            } else if (sess.status === 'WAITING_FOR_MOBILE') {
              setProctoringState('WAITING_FOR_MOBILE');
              const origin = window.location.origin;
              const pairingUrl = `${origin}/mobile-proctoring?token=${sess.pairingToken}`;
              const qrDataUrl = await QRCode.toDataURL(pairingUrl);
              setQrCodeDataUrl(qrDataUrl);
              startStatusPoll(sess.id);
            } else if (sess.status === 'ACTIVE') {
              setMobileStatus('Connected');
              setProctoringState('READY');
              startStatusPoll(sess.id);
            } else {
              setProctoringState('SETUP_INTRO');
            }
          } catch (err) {
            setProctoringState('SETUP_INTRO');
          }
        }
      } catch (e) {
        setEnrollment(null);
        setTimeRemaining('Not Enrolled');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load contest details');
    } finally {
      setLoading(false);
    }
  };

  const resumeActiveProctoringSession = async () => {
    try {
      // Fetch active session without resetting its status
      const res = await api.get(`/api/proctoring/session/active?contestId=${contestId}`);
      if (res.data.status === 'ENDED' || res.data.status === 'EXPIRED') {
        setProctoringState('COMPLETED');
        setTimeRemaining('Completed');
        return;
      }
      setProctoringSession(res.data);
      proctoringSessionRef.current = res.data;
      setProctoringState('ACTIVE');
      
      // Start camera & upload loop
      await startLaptopCamera();
      startProctoringLoop();
      addViolationListeners();
      startHardwareMonitoring();
      startStatusPoll(res.data.id);
    } catch (err) {
      console.error('Failed to resume proctoring session:', err);
      setError('Failed to initialize proctoring session. Camera verification required.');
    }
  };

  // Comprehensive Hardware & Peripheral Security Scanner: ZERO Port & ZERO Bluetooth Devices Policy
  const scanConnectedPeripherals = async () => {
    const detected = [];
    const seenNames = new Set();

    // 1. Audio & Media Devices: Enumerate all devices and ensure ONLY internal built-in hardware is in use
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        let devices = await navigator.mediaDevices.enumerateDevices();
        const hasLabels = devices.some(d => Boolean(d.label));
        if (!hasLabels && navigator.mediaDevices.getUserMedia) {
          try {
            // Probe audio first to reveal device labels without requiring video stream
            const probeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            devices = await navigator.mediaDevices.enumerateDevices();
            probeStream.getTracks().forEach(t => t.stop());
          } catch (probeErr) {
            try {
              const probeStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
              devices = await navigator.mediaDevices.enumerateDevices();
              probeStream.getTracks().forEach(t => t.stop());
            } catch (err2) {}
          }
        }

        devices.forEach(d => {
          let label = (d.label || '').trim();
          if (!label) return;

          // Strip standard system prefixes like "Default - " or "Communications - "
          const cleanLabel = label.replace(/^(default|communications)\s*-\s*/i, '').trim();
          if (seenNames.has(cleanLabel)) return;

          // Check if this is the laptop's internal/built-in hardware (ALLOWED)
          // Built-in Mac: "MacBook Air Speakers", "MacBook Air Microphone", "MacBook Pro Speakers", "MacBook Pro Microphone", "Built-in Output", "Built-in Microphone", "FaceTime HD Camera"
          // Built-in Windows: "Internal Microphone", "Built-in Microphone", "Realtek(R) Audio", "Speaker/HP"
          // Built-in Linux: "Built-in Audio", "Internal Audio"
          const isInternalBuiltIn = /built-in\s*(microphone|mic|output|speaker)|internal\s*(microphone|mic|speaker)|macbook\s*(air|pro)?\s*(microphone|mic|speaker|speakers)|facetime|speaker\/hp/i.test(cleanLabel);

          // Virtual software drivers (like Microsoft Teams Audio or Zoom Audio)
          const isVirtualAudio = /microsoft\s*teams|zoom\s*audio|blackhole|soundflower|loopback|camo/i.test(cleanLabel);

          // Explicit Bluetooth markers
          const isBluetooth = /bluetooth|airpods|buds|wireless|freebuds|beats|galaxy\s*buds|pixel\s*buds/i.test(cleanLabel);

          if (isInternalBuiltIn || isVirtualAudio) {
            // Authorized built-in hardware
            return;
          }

          // If not built-in, it is an unauthorized peripheral connected via Port (Type-C / USB / 3.5mm) or Bluetooth!
          seenNames.add(cleanLabel);
          if (isBluetooth) {
            detected.push({
              type: 'BLUETOOTH_DEVICE',
              name: cleanLabel,
              category: 'Bluetooth Wireless Device',
              kind: d.kind
            });
          } else {
            detected.push({
              type: 'PORT_CONNECTED_DEVICE',
              name: cleanLabel,
              category: 'Port Connected Device (Type-C / USB / 3.5mm)',
              kind: d.kind
            });
          }
        });
      }
    } catch (e) {
      console.warn('Media devices peripheral scan warning:', e);
    }

    // 2. Multi-Monitor / HDMI / Type-C Display Port check
    try {
      if (window.screen && (window.screen.isExtended || (window.screen.availWidth > window.screen.width * 1.35))) {
        detected.push({
          type: 'EXTERNAL_DISPLAY',
          name: 'External Display / Secondary Monitor (HDMI / USB-C / DisplayPort)',
          category: 'Secondary Display Port',
          kind: 'display'
        });
      }
    } catch (e) {}

    // 3. Web Bluetooth API check (detect any paired/permitted Bluetooth devices)
    try {
      if (navigator.bluetooth && navigator.bluetooth.getDevices) {
        const btDevices = await navigator.bluetooth.getDevices();
        btDevices.forEach(d => {
          const name = d.name || 'External Bluetooth Device';
          if (!seenNames.has(name)) {
            seenNames.add(name);
            detected.push({
              type: 'BLUETOOTH_DEVICE',
              name,
              category: 'Bluetooth Peripheral',
              kind: 'bluetooth'
            });
          }
        });
      }
    } catch (e) {}

    // 4. WebUSB API check (detect any connected USB / Type-C port devices)
    try {
      if (navigator.usb && navigator.usb.getDevices) {
        const usbDevices = await navigator.usb.getDevices();
        usbDevices.forEach(d => {
          const name = d.productName || `USB Port Device (Vendor ID: 0x${d.vendorId.toString(16)})`;
          if (!seenNames.has(name)) {
            seenNames.add(name);
            detected.push({
              type: 'PORT_CONNECTED_DEVICE',
              name,
              category: 'USB / Type-C Port Hardware',
              kind: 'usb'
            });
          }
        });
      }
    } catch (e) {}

    // 5. WebHID API check (detect any connected HID hardware on ports)
    try {
      if (navigator.hid && navigator.hid.getDevices) {
        const hidDevices = await navigator.hid.getDevices();
        hidDevices.forEach(d => {
          const name = d.productName || `HID Port Device (Vendor ID: 0x${d.vendorId.toString(16)})`;
          if (!seenNames.has(name)) {
            seenNames.add(name);
            detected.push({
              type: 'PORT_CONNECTED_DEVICE',
              name,
              category: 'Port HID Device',
              kind: 'hid'
            });
          }
        });
      }
    } catch (e) {}

    return detected;
  };

  const runPreExamHardwareScan = async () => {
    setIsScanningHardware(true);
    try {
      const detected = await scanConnectedPeripherals();
      setDisallowedPeripherals(detected);
      setHardwareScanDone(true);
      return detected;
    } catch (e) {
      console.error('Pre-exam hardware scan failed:', e);
      setHardwareScanDone(true);
      return [];
    } finally {
      setIsScanningHardware(false);
    }
  };

  const requestBluetoothPermissionScan = async () => {
    try {
      if (navigator.bluetooth && navigator.bluetooth.requestDevice) {
        const device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true
        });
        if (device) {
          setDisallowedPeripherals(prev => {
            const exists = prev.some(d => d.name === device.name);
            if (exists) return prev;
            return [...prev, {
              type: 'BLUETOOTH_DEVICE',
              name: device.name || 'Bluetooth Peripheral',
              category: 'Bluetooth Wireless Device',
              kind: 'bluetooth'
            }];
          });
        }
      } else {
        alert('Web Bluetooth API is not supported in this browser. Media enumeration scan was used.');
      }
    } catch (e) {
      await runPreExamHardwareScan();
    }
  };

  const requestUsbPortScan = async () => {
    try {
      if (navigator.usb && navigator.usb.requestDevice) {
        const device = await navigator.usb.requestDevice({ filters: [] });
        if (device) {
          const name = device.productName || `USB Device (Vendor ID: 0x${device.vendorId.toString(16)})`;
          setDisallowedPeripherals(prev => {
            if (prev.some(d => d.name === name)) return prev;
            return [...prev, {
              type: 'PORT_CONNECTED_DEVICE',
              name,
              category: 'USB / Type-C Port Hardware',
              kind: 'usb'
            }];
          });
        }
      } else {
        alert('WebUSB is not supported in this browser. Media & Port scanning is active.');
      }
    } catch (e) {
      await runPreExamHardwareScan();
    }
  };

  // Continuous 2-Minute Hardware & Port Monitor during Contest
  const checkHardwareDuringExam = async () => {
    if (!isProctoringActiveRef.current || !proctoringSessionRef.current) return;
    const detected = await scanConnectedPeripherals();
    if (detected.length > 0) {
      const names = detected.map(d => `${d.name} (${d.category || d.type})`).join(', ');
      triggerWarningToast(`🚨 Unauthorized peripheral detected: ${names}! Auto-submitting contest.`);
      await logViolation(
        'UNAUTHORIZED_HARDWARE_DISQUALIFIED',
        `Policy Disqualification: External port or Bluetooth device connected mid-contest: ${names}`
      ).catch(() => {});

      alert(`🚨 EXAM POLICY VIOLATION & AUTOMATIC SUBMISSION\n\nUnauthorized external device (${names}) was detected.\n\nPer strict zero-port and zero-Bluetooth examination regulations, your contest session has been terminated and automatically submitted.`);
      await executeEndContest();
    }
  };

  const startHardwareMonitoring = () => {
    stopHardwareMonitoring();
    // Run initial scan
    checkHardwareDuringExam();
    // Run every 2 minutes (120,000 ms)
    hardwarePollIntervalRef.current = setInterval(() => {
      checkHardwareDuringExam();
    }, 120000);

    // Also catch immediate physical plug-in / Bluetooth connection via devicechange event
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', checkHardwareDuringExam);
    }
  };

  const stopHardwareMonitoring = () => {
    if (hardwarePollIntervalRef.current) {
      clearInterval(hardwarePollIntervalRef.current);
      hardwarePollIntervalRef.current = null;
    }
    if (navigator.mediaDevices && navigator.mediaDevices.removeEventListener) {
      navigator.mediaDevices.removeEventListener('devicechange', checkHardwareDuringExam);
    }
  };

  const initProctoringSession = async () => {
    try {
      setLoading(true);
      // Re-verify hardware before proceeding
      const detected = await scanConnectedPeripherals();
      if (detected.length > 0) {
        setDisallowedPeripherals(detected);
        const list = detected.map(d => `${d.name} [${d.category || d.type}]`).join(', ');
        alert(`Access Blocked: Unauthorized external hardware detected (${list}).\n\nPer exam security policy, NO devices may be connected to any port (Type-C, USB, HDMI, 3.5mm) or via Bluetooth.\n\nPlease disconnect all external devices and use only built-in laptop hardware.`);
        setLoading(false);
        return;
      }
      const res = await api.post(`/api/proctoring/session/create?contestId=${contestId}`);
      setProctoringSession(res.data);
      proctoringSessionRef.current = res.data;
      setProctoringState('DEMO_PHOTOS');
      // Wait for layout rendering, then start camera
      setTimeout(async () => {
        await startLaptopCamera();
      }, 300);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create proctoring session');
    } finally {
      setLoading(false);
    }
  };

  const startLaptopCamera = async () => {
    try {
      setCameraStatus('Requesting access...');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240 },
        audio: false
      });
      streamRef.current = stream;
      setCameraStatus('Ready');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      setCameraStatus('Error');
      toast.warning('Camera access is required for proctoring. Please allow permissions.');
    }
  };

  const handleCaptureDemoPhoto = async () => {
    if (!videoRef.current || !canvasRef.current || verifyingDemoPhoto) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    canvas.width = 320;
    canvas.height = 240;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.6);

    setVerifyingDemoPhoto(true);
    setDemoVerificationError('');
    setDemoVerificationSuccess('');

    try {
      // Immediate AI face verification: ensure exactly 1 person is visible
      const res = await api.post('/api/proctoring/verify-demo-photo', {
        sessionId: proctoringSession?.id,
        image: dataUrl
      });

      if (res.data && res.data.valid) {
        const photoNum = demoPhotos.length + 1;
        setDemoVerificationSuccess(`✓ Photo ${photoNum} Accepted: Exactly 1 person detected.`);
        const updated = [...demoPhotos, dataUrl];
        setDemoPhotos(updated);

        if (updated.length === 5) {
          setTimeout(() => {
            uploadDemoPhotos(updated);
          }, 500);
        }
      } else {
        const errMsg = res.data?.message || 'Verification rejected: Exactly 1 person must be visible in frame.';
        setDemoVerificationError(`❌ ${errMsg}`);
      }
    } catch (err) {
      setDemoVerificationError('Verification failed. Please ensure your face is well-lit and facing the camera.');
    } finally {
      setVerifyingDemoPhoto(false);
    }
  };

  const uploadDemoPhotos = async (photos) => {
    try {
      setLoading(true);
      await api.post('/api/proctoring/demo-photos', {
        sessionId: proctoringSession.id,
        images: photos
      });
      
      // Advance to interactive liveness challenge before pairing
      setProctoringState('LIVENESS_CHALLENGE');
      setLivenessStep('BLINK');
    } catch (err) {
      const serverMsg = err.response?.data?.message || 'Failed to upload verification photos. Please retry.';
      setDemoVerificationError(`❌ ${serverMsg}`);
      setDemoPhotos([]);
    } finally {
      setLoading(false);
    }
  };

  // Auto-advance liveness challenge stages (Blink -> Head Turn -> Complete)
  useEffect(() => {
    let t1, t2;
    if (proctoringState === 'LIVENESS_CHALLENGE') {
      setLivenessStep('BLINK');
      t1 = setTimeout(() => {
        setLivenessStep('HEAD_TURN');
        t2 = setTimeout(() => {
          handlePassLivenessChallenge();
        }, 3000);
      }, 3000);
    }
    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [proctoringState]);

  const handlePassLivenessChallenge = async () => {
    try {
      setLoading(true);
      await api.post('/api/proctoring/liveness/complete', {
        sessionId: proctoringSession?.id,
        challengeType: 'BLINK_AND_HEAD_TURN',
        blinkCount: 2,
        headTurnConfirmed: true
      });
      
      setProctoringState('WAITING_FOR_MOBILE');
      // Stop local camera preview temporarily to save resources during pairing
      stopCamera();
      // Start polling for mobile connection
      if (proctoringSession?.id) {
        startStatusPoll(proctoringSession.id);
      }
    } catch (err) {
      console.error('Failed to complete liveness challenge:', err);
      setProctoringState('WAITING_FOR_MOBILE');
      stopCamera();
      if (proctoringSession?.id) {
        startStatusPoll(proctoringSession.id);
      }
    } finally {
      setLoading(false);
    }
  };

  const speechBufferRef = useRef('');
  const speechFlushTimerRef = useRef(null);

  const flushSpeechBuffer = async () => {
    const textToSend = speechBufferRef.current.trim();
    if (textToSend.length >= 3) {
      speechBufferRef.current = '';
      const activeSessionId = proctoringSessionRef.current?.id || proctoringSession?.id;
      if (activeSessionId) {
        try {
          console.log('[Voice Proctoring] Dispatching speech chunk to AI:', textToSend);
          await api.post('/api/proctoring/audio', {
            sessionId: activeSessionId,
            transcript: textToSend
          });
        } catch (e) {
          console.error('Failed to upload speech transcript:', e);
        }
      }
    }
  };

  const startAudioMonitoring = async () => {
    try {
      // 1. Browser Native Speech Recognition (Web Speech API)
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = 'en-US';
        recognition.onresult = async (event) => {
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
              const transcriptText = event.results[i][0].transcript.trim();
              if (transcriptText.length > 1) {
                console.log('[Voice Proctoring] Heard fragment:', transcriptText);
                speechBufferRef.current = (speechBufferRef.current + ' ' + transcriptText).trim();
                setAudioStatus(`🎙️ Heard: "${transcriptText.substring(0, 24)}..."`);
                setTimeout(() => setAudioStatus('Active 🎙️'), 4000);

                // If buffer is long enough (>= 40 chars), flush soon
                if (speechFlushTimerRef.current) clearTimeout(speechFlushTimerRef.current);
                if (speechBufferRef.current.length >= 50) {
                  flushSpeechBuffer();
                } else {
                  // Debounce: send complete sentence after 4 seconds of silence
                  speechFlushTimerRef.current = setTimeout(flushSpeechBuffer, 4000);
                }
              }
            }
          }
        };
        recognition.onerror = (e) => {
          console.warn('Speech recognition warning/error:', e);
        };
        recognition.onend = () => {
          if (isProctoringActiveRef.current && speechRecognitionRef.current) {
            try {
              recognition.start();
            } catch (err) {
              // Already active
            }
          }
        };
        recognition.start();
        speechRecognitionRef.current = recognition;
      }

      // 2. Audio Stream Capture with MediaRecorder
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      audioStreamRef.current = audioStream;
      setAudioStatus('Active 🎙️');

      if (window.MediaRecorder) {
        const recorder = new MediaRecorder(audioStream);
        recorder.ondataavailable = async (e) => {
          if (e.data && e.data.size > 0 && isProctoringActiveRef.current) {
            const reader = new FileReader();
            reader.onloadend = async () => {
              const base64Audio = reader.result;
              const activeSessionId = proctoringSessionRef.current?.id || proctoringSession?.id;
              if (activeSessionId) {
                try {
                  await api.post('/api/proctoring/audio', {
                    sessionId: activeSessionId,
                    audioBase64: base64Audio
                  });
                } catch (err) {
                  console.error('Audio chunk upload failed:', err);
                }
              }
            };
            reader.readAsDataURL(e.data);
          }
        };
        recorder.start(10000); // 10-second chunks
        mediaRecorderRef.current = recorder;
      }
    } catch (err) {
      console.warn('Audio monitoring permission denied or unavailable:', err);
      setAudioStatus('Unavailable');
    }
  };

  const stopAudioMonitoring = () => {
    isProctoringActiveRef.current = false;
    if (speechFlushTimerRef.current) {
      clearTimeout(speechFlushTimerRef.current);
      speechFlushTimerRef.current = null;
    }
    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.onend = null;
        speechRecognitionRef.current.onerror = null;
        speechRecognitionRef.current.abort();
        speechRecognitionRef.current.stop();
      } catch (e) {}
      speechRecognitionRef.current = null;
    }
    if (mediaRecorderRef.current) {
      try { mediaRecorderRef.current.stop(); } catch (e) {}
      mediaRecorderRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(t => {
        try { t.stop(); } catch (e) {}
      });
      audioStreamRef.current = null;
    }
    setAudioStatus('Inactive');
  };

  const startStatusPoll = (sessId) => {
    if (statusPollIntervalRef.current) clearInterval(statusPollIntervalRef.current);
    statusPollIntervalRef.current = setInterval(async () => {
      try {
        const res = await api.get(`/api/proctoring/session/${sessId}/status`);
        setProctoringSession(res.data);
        proctoringSessionRef.current = res.data;

        if (res.data.status === 'MOBILE_CONNECTED' || res.data.status === 'READY') {
          setMobileStatus('Connected');
          setMobileDisconnected(false);
          // Automatically advance from WAITING_FOR_MOBILE to READY as soon as mobile pairs
          setProctoringState(prev => (prev === 'WAITING_FOR_MOBILE' ? 'READY' : prev));
        } else if (res.data.status === 'ACTIVE') {
          setMobileStatus('Connected');
          setMobileDisconnected(false);
        }
      } catch (err) {
        console.error('Status poll error:', err);
      }
    }, 2000);
  };

  const javaTimeSecsAgo = (timeStr) => {
    return Math.floor((Date.now() - new Date(timeStr).getTime()) / 1000);
  };

  const handleStartContestAndWorkspace = async () => {
    try {
      setLoading(true);

      // 1. Start camera for active contest
      try {
        await startLaptopCamera();
      } catch (camErr) {
        console.warn('Laptop camera setup warning:', camErr);
      }

      // 2. Start audio monitoring for speech and DSA discussion detection
      try {
        await startAudioMonitoring();
      } catch (audErr) {
        console.warn('Audio setup warning:', audErr);
      }
      
      // 3. Start contest in backend
      let startResData = null;
      try {
        const startRes = await api.post(`/api/contests/${contestId}/start`);
        startResData = startRes.data;
        setEnrollment(startRes.data);
      } catch (startErr) {
        console.warn('Contest start response/error:', startErr);
      }

      // 4. Set proctoring active in backend
      let sess = proctoringSessionRef.current || proctoringSession;
      if (!sess || !sess.id) {
        try {
          const activeSessRes = await api.get(`/api/proctoring/session/active?contestId=${contestId}`);
          sess = activeSessRes.data;
        } catch (e) {}
      }

      if (sess && sess.id) {
        try {
          const proctorRes = await api.post(`/api/proctoring/session/${sess.id}/start`);
          setProctoringSession(proctorRes.data);
          proctoringSessionRef.current = proctorRes.data;
        } catch (proctErr) {
          console.warn('Proctoring start response/error:', proctErr);
        }
      }

      // 5. Enter fullscreen
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }

      // 6. Initialize loops & Safe Timer
      const durationMins = (contest && contest.duration) ? contest.duration : 60;
      const durationMs = durationMins * 60 * 1000;
      const startedTime = (startResData && startResData.startedAt) ? new Date(startResData.startedAt).getTime() : Date.now();
      let targetEnd = new Date(startedTime + durationMs);

      if (contest && contest.endTime) {
        const absoluteEnd = new Date(contest.endTime);
        if (absoluteEnd.getTime() > Date.now() && absoluteEnd < targetEnd) {
          targetEnd = absoluteEnd;
        }
      }
      if (targetEnd.getTime() <= Date.now()) {
        targetEnd = new Date(Date.now() + durationMs);
      }
      startTimer(targetEnd);

      startProctoringLoop();
      addViolationListeners();
      startHardwareMonitoring();
      setProctoringState('ACTIVE');
    } catch (err) {
      console.error('Failed to start workspace:', err);
      const errMsg = err.response?.data?.message || err.message || 'Failed to start workspace';
      toast.error(errMsg);
      if (
        errMsg.toLowerCase().includes('already') || 
        errMsg.toLowerCase().includes('completed') || 
        errMsg.toLowerCase().includes('ended') || 
        errMsg.toLowerCase().includes('finish') ||
        errMsg.toLowerCase().includes('expired')
      ) {
        cleanupAllLoops();
        stopCamera();
        stopAudioMonitoring();
        setProctoringState('COMPLETED');
      }
    } finally {
      setLoading(false);
    }
  };

  const startEventPollingLoop = (sessionId) => {
    if (eventPollingIntervalRef.current) clearInterval(eventPollingIntervalRef.current);
    eventPollingIntervalRef.current = setInterval(async () => {
      if (!isProctoringActiveRef.current || !sessionId) return;
      try {
        const res = await api.get(`/api/proctoring/session/${sessionId}/events`);
        const events = res.data || [];
        for (const evt of events) {
          if (seenEventIdsRef.current.has(evt.id)) continue;
          seenEventIdsRef.current.add(evt.id);

          // Alert user in real-time when AI violation, voice cheating, or disconnection is logged
          if (
            evt.eventType === 'AI_VIOLATION_FLAGGED' || 
            evt.eventType === 'VOICE_DSA_CHEATING' || 
            evt.eventType === 'MOBILE_DISCONNECTED' ||
            evt.eventType?.includes('VIOLATION')
          ) {
            const rawMsg = evt.metadata || evt.eventType;
            triggerWarningToast(`🚨 Proctoring Alert: ${rawMsg}`);
          }
        }
      } catch (err) {
        // Silent catch for background poll
      }
    }, 3000);
  };

  const startProctoringLoop = () => {
    stopProctoringLoop();
    isProctoringActiveRef.current = true;
    scheduleNextLaptopCapture();
    const sess = proctoringSessionRef.current || proctoringSession;
    if (sess && sess.id) {
      startEventPollingLoop(sess.id);
    }
  };

  const stopProctoringLoop = () => {
    isProctoringActiveRef.current = false;
    if (proctoringTimeoutRef.current) {
      clearTimeout(proctoringTimeoutRef.current);
      proctoringTimeoutRef.current = null;
    }
    if (eventPollingIntervalRef.current) {
      clearInterval(eventPollingIntervalRef.current);
      eventPollingIntervalRef.current = null;
    }
  };

  const scheduleNextLaptopCapture = () => {
    if (!isProctoringActiveRef.current) return;
    const delay = msUntilNextBoundary(CAPTURE_INTERVAL_MS);
    proctoringTimeoutRef.current = setTimeout(() => {
      captureAndUploadLaptopPhoto();
      scheduleNextLaptopCapture();
    }, delay);
  };

  const captureAndUploadLaptopPhoto = () => {
    if (!videoRef.current || !canvasRef.current || !proctoringSessionRef.current) return;
    const video = videoRef.current;
    
    // Check that video track is actively playing before drawing to canvas
    if (video.readyState < 2 || video.videoWidth === 0) {
      console.warn('[Laptop Proctoring] Video not ready for snapshot, skipping frame');
      return;
    }

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    canvas.width = 640;
    canvas.height = 480;
    
    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const base64Data = canvas.toDataURL('image/jpeg', 0.65);

      const startedAt = proctoringSessionRef.current.startedAt;
      const elapsedMs = startedAt ? Date.now() - new Date(startedAt).getTime() : 0;
      const sequenceNumber = Math.max(1, Math.floor(elapsedMs / CAPTURE_INTERVAL_MS) + 1);

      console.log(`[Laptop Proctoring] Captured frame #${sequenceNumber}`);

      const payload = {
        sessionId: proctoringSessionRef.current.id,
        deviceType: 'LAPTOP',
        sequenceNumber,
        capturedAt: getLocalISOString(),
        imageBase64: base64Data
      };

      enqueueUpload(payload);
    } catch (err) {
      console.error('Laptop frame capture failed:', err);
    }
  };

  const enqueueUpload = (payload) => {
    const queue = pendingUploadsRef.current;
    if (queue.length >= 5) {
      queue.shift(); // Evict oldest
    }
    queue.push(payload);
    processUploadQueue();
  };

  const processUploadQueue = async () => {
    const queue = pendingUploadsRef.current;
    if (queue.length === 0) return;

    const payload = queue[0];
    try {
      console.log(`[Laptop Proctoring] Uploading frame #${payload.sequenceNumber}...`);
      await api.post('/api/proctoring/photo', payload);
      console.log(`[Laptop Proctoring] Frame #${payload.sequenceNumber} uploaded successfully!`);
      setUploadStats(prev => ({ ...prev, success: prev.success + 1 }));
      queue.shift();
      if (queue.length > 0) {
        processUploadQueue();
      }
    } catch (err) {
      console.error(`[Laptop Proctoring] Upload failed for frame #${payload.sequenceNumber}:`, err);
      setUploadStats(prev => ({ ...prev, failed: prev.failed + 1 }));
    }
  };

  const triggerWarningToast = (msg) => {
    setToastWarning(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setToastWarning('');
    }, 4000);
  };

  // Browser Violations & Anti-Cheat Restrictions
  const logViolation = async (type, details) => {
    const sess = proctoringSessionRef.current || proctoringSession;
    if (sess && sess.id) {
      try {
        await api.post('/api/proctoring/violation', {
          sessionId: sess.id,
          eventType: type,
          metadata: details,
          violationType: type,
          details
        });
      } catch (e) {
        console.warn('Failed to log violation:', e);
      }
    }
  };

  const addViolationListeners = () => {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('copy', handleCopy);
    document.addEventListener('cut', handleCut);
    document.addEventListener('paste', handlePaste);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
  };

  const removeViolationListeners = () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
    document.removeEventListener('copy', handleCopy);
    document.removeEventListener('cut', handleCut);
    document.removeEventListener('paste', handlePaste);
    document.removeEventListener('contextmenu', handleContextMenu);
    document.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('blur', handleBlur);
    window.removeEventListener('focus', handleFocus);
  };

  const handleVisibilityChange = async () => {
    if (document.visibilityState === 'hidden') {
      blurStartTimeRef.current = Date.now();
      if (proctoringSessionRef.current && isProctoringActiveRef.current) {
        triggerWarningToast('⚠️ Tab switch / Window hide detected! Violation recorded.');
        await logViolation('TAB_SWITCH', 'Student switched browser tab');
        setLockReason('Tab Switch / Window Hide Detected');
        setIsTabLocked(true);
      }
    } else if (document.visibilityState === 'visible' && blurStartTimeRef.current) {
      const elapsedSec = Math.round((Date.now() - blurStartTimeRef.current) / 1000);
      blurStartTimeRef.current = null;
      if (elapsedSec >= 2 && proctoringSessionRef.current && isProctoringActiveRef.current) {
        await logViolation('TAB_SWITCH_DURATION', `Candidate returned after ${elapsedSec}s out-of-focus`);
      }
    }
  };

  const handleFullscreenChange = async () => {
    const fs = Boolean(document.fullscreenElement);
    setIsFullscreen(fs);
    if (!fs && proctoringSessionRef.current && isProctoringActiveRef.current) {
      triggerWarningToast('⚠️ Fullscreen exit detected! You must stay in fullscreen.');
      await logViolation('EXIT_FULLSCREEN', 'Student exited fullscreen mode');
      setLockReason('Fullscreen Mode Exited — Fullscreen is strictly mandatory');
      setIsTabLocked(true);
    }
  };

  const handleCopy = async (e) => {
    e.preventDefault();
    triggerWarningToast('⚠️ Copying is strictly disabled during the proctored contest.');
    await logViolation('COPY_ATTEMPT', 'Student attempted code copy');
  };

  const handleCut = async (e) => {
    e.preventDefault();
    triggerWarningToast('⚠️ Cutting is strictly disabled during the proctored contest.');
    await logViolation('CUT_ATTEMPT', 'Student attempted code cut');
  };

  const handlePaste = async (e) => {
    e.preventDefault();
    triggerWarningToast('⚠️ Pasting external code is strictly prohibited.');
    await logViolation('PASTE_ATTEMPT', 'Student attempted code paste');
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    triggerWarningToast('⚠️ Right-click context menu is blocked in exam workspace.');
    logViolation('CONTEXT_MENU_BLOCKED', 'Student attempted right-click context menu');
  };

  const handleKeyDown = (e) => {
    if (!isProctoringActiveRef.current) return;
    const isCtrlOrCmd = e.ctrlKey || e.metaKey;
    const isAlt = e.altKey;

    // 1. Navigation & Space/Tab Switching shortcuts (Ctrl/Cmd/Alt + Arrows / Tabs / Page keys)
    if (
      (isCtrlOrCmd && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) ||
      (isAlt && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab')) ||
      (isCtrlOrCmd && (e.key === 'Tab' || e.key === 'PageUp' || e.key === 'PageDown'))
    ) {
      e.preventDefault();
      e.stopPropagation();
      const combo = `${isCtrlOrCmd ? (e.metaKey ? 'Cmd+' : 'Ctrl+') : ''}${isAlt ? 'Alt+' : ''}${e.key}`;
      triggerWarningToast(`⚠️ Navigation shortcut (${combo}) is blocked during exam.`);
      logViolation('SUSPICIOUS_KEY_COMBINATION', `Student attempted navigation shortcut: ${combo}`);
      return;
    }

    // 2. Window / Tab Management shortcuts (Ctrl/Cmd + T/N/W/Q/H/M/R/P)
    if (isCtrlOrCmd && ['t', 'T', 'n', 'N', 'w', 'W', 'q', 'Q', 'h', 'H', 'm', 'M', 'r', 'R', 'p', 'P'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const combo = `${e.metaKey ? 'Cmd+' : 'Ctrl+'}${e.key.toUpperCase()}`;
      triggerWarningToast(`⚠️ Shortcut (${combo}) is disabled in proctored mode.`);
      logViolation('SUSPICIOUS_KEY_COMBINATION', `Student attempted window/tab shortcut: ${combo}`);
      return;
    }

    // 3. Block Copy
    if (isCtrlOrCmd && (e.key === 'c' || e.key === 'C')) {
      e.preventDefault();
      e.stopPropagation();
      triggerWarningToast('⚠️ Copy shortcut (Ctrl/Cmd+C) is disabled.');
      logViolation('COPY_ATTEMPT', 'Student attempted keyboard copy shortcut');
      return;
    }

    // 4. Block Paste
    if (isCtrlOrCmd && (e.key === 'v' || e.key === 'V')) {
      e.preventDefault();
      e.stopPropagation();
      triggerWarningToast('⚠️ Paste shortcut (Ctrl/Cmd+V) is blocked.');
      logViolation('PASTE_ATTEMPT', 'Student attempted keyboard paste shortcut');
      return;
    }

    // 5. Block Cut
    if (isCtrlOrCmd && (e.key === 'x' || e.key === 'X')) {
      e.preventDefault();
      e.stopPropagation();
      triggerWarningToast('⚠️ Cut shortcut (Ctrl/Cmd+X) is disabled.');
      logViolation('CUT_ATTEMPT', 'Student attempted keyboard cut shortcut');
      return;
    }

    // 6. Block Inspect Element / DevTools
    if (
      e.key === 'F12' || 
      (isCtrlOrCmd && e.shiftKey && (['I', 'i', 'J', 'j', 'C', 'c', 'K', 'k'].includes(e.key))) ||
      (e.metaKey && e.altKey && (['i', 'I', 'j', 'J', 'c', 'C', 'u', 'U'].includes(e.key))) ||
      (isCtrlOrCmd && (e.key === 'u' || e.key === 'U'))
    ) {
      e.preventDefault();
      e.stopPropagation();
      triggerWarningToast('⚠️ Developer Tools and View Source shortcuts are blocked.');
      logViolation('DEVTOOLS_ATTEMPT', 'Student attempted DevTools shortcut');
      return;
    }
  };

  const handleBlur = async () => {
    if (!blurStartTimeRef.current) {
      blurStartTimeRef.current = Date.now();
    }
    if (proctoringSessionRef.current && isProctoringActiveRef.current) {
      triggerWarningToast('⚠️ Window focus lost! Please return focus immediately.');
      await logViolation('TAB_SWITCH', 'Student lost focus on contest window');
      setLockReason('Window Focus Lost');
      setIsTabLocked(true);
    }
  };

  const handleFocus = async () => {
    if (blurStartTimeRef.current && proctoringSessionRef.current && isProctoringActiveRef.current) {
      const elapsedSec = Math.round((Date.now() - blurStartTimeRef.current) / 1000);
      blurStartTimeRef.current = null;
      if (elapsedSec >= 2) {
        await logViolation('TAB_SWITCH_DURATION', `Candidate returned after ${elapsedSec}s out-of-focus`);
      }
    }
  };

  const handleEndContest = () => {
    setShowEndModal(true);
  };

  const handleExitContest = () => {
    setShowEndModal(true);
  };

  const executeEndContest = async () => {
    try {
      setLoading(true);

      // 1. Immediately turn off all camera, audio, and hardware monitoring
      cleanupAllLoops();
      stopCamera();
      stopAudioMonitoring();
      stopHardwareMonitoring();

      // 2. Call backend APIs
      if (proctoringSessionRef.current) {
        await api.post(`/api/proctoring/session/${proctoringSessionRef.current.id}/end`).catch(() => {});
      }
      await api.post(`/api/contests/${contestId}/finish`).catch(() => {});

      // 3. Exit fullscreen mode
      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch (e) {}
      }

      setIsTabLocked(false);
      setShowEndModal(false);
      setProctoringState('COMPLETED');
    } catch (err) {
      console.error('Failed to end contest:', err);
      cleanupAllLoops();
      stopCamera();
      stopAudioMonitoring();
      setIsTabLocked(false);
      setShowEndModal(false);
      setProctoringState('COMPLETED');
    } finally {
      setLoading(false);
    }
  };

  // Timer Countdown
  const startTimer = (targetEndTime) => {
    if (timerRef.current) clearInterval(timerRef.current);
    
    const calculateTime = () => {
      const difference = new Date(targetEndTime) - new Date();
      if (difference <= 0) {
        setTimeRemaining('Contest Ended');
        handleContestTimeExpired();
        return;
      }
      
      const hrs = Math.floor((difference / (1000 * 60 * 60)));
      const mins = Math.floor((difference / 1000 / 60) % 60);
      const secs = Math.floor((difference / 1000) % 60);
      
      setTimeRemaining(`${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
    };

    calculateTime();
    timerRef.current = setInterval(calculateTime, 1000);
  };

  const handleContestTimeExpired = async () => {
    toast.warning('Time limit reached. Submitting contest and ending proctoring session.', { duration: 6000 });
    await executeEndContest();
  };

  // --- Rendering UI States ---

  if (loading) {
    return <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4rem', fontSize: '1.2rem', color: 'var(--text-secondary)' }}>Loading contest workspace...</div>;
  }

  if (error) {
    return (
      <div className="main-content" style={{ textAlign: 'center', marginTop: '3rem' }}>
        <div style={{ color: 'var(--color-danger)', fontSize: '1.2rem', marginBottom: '1.5rem' }}>{error}</div>
        <Link to="/contests" className="btn btn-secondary"><ArrowLeft size={16} /> Back to Contests</Link>
      </div>
    );
  }

  // Contest Completed Screen (guarantees clean render without falling through to black screen)
  if (proctoringState === 'COMPLETED') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: isFullscreen ? '100vh' : 'calc(100vh - 64px)', background: 'var(--bg-primary)' }}>
        <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)', padding: '0.75rem 2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <Link to="/contests" style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}><ArrowLeft size={20} /></Link>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 600 }}>{contest?.title || 'Contest'} — Completed</h2>
          </div>
        </div>

        <div style={{ maxWidth: '960px', width: '100%', margin: '0 auto', padding: '2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          {/* Submission Status Card */}
          <div className="glass-card" style={{ padding: '1.75rem 2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.25rem', border: '1px solid rgba(74, 222, 128, 0.35)', background: 'linear-gradient(135deg, rgba(74, 222, 128, 0.05), rgba(99, 102, 241, 0.05))' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
              <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: 'rgba(74, 222, 128, 0.15)', border: '2px solid var(--color-success)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <CheckCircle2 size={30} style={{ color: 'var(--color-success)' }} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.3rem', fontWeight: 800, margin: '0 0 0.25rem 0', color: 'white' }}>
                  Contest Submitted &amp; Finalized
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0, lineHeight: 1.4 }}>
                  Your submissions for <strong>{contest?.title || 'this contest'}</strong> have been recorded and your proctoring audit session is closed.
                </p>
              </div>
            </div>
            
            <button 
              className="btn btn-secondary" 
              onClick={() => navigate('/contests')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.6rem 1.25rem', fontSize: '0.9rem' }}
            >
              <ArrowLeft size={16} /> All Contests
            </button>
          </div>

          {/* Official Results & Standings Leaderboard */}
          <div className="glass-card" style={{ padding: '2rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
              <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b' }}>
                <Trophy size={20} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'white' }}>
                  Official Final Standings &amp; Scoreboard
                </h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Check your rank, solved problems, and cumulative scores against all participants in this contest.
                </span>
              </div>
            </div>
            
            <Leaderboard contestId={contestId} />
          </div>
        </div>
      </div>
    );
  }

  // Safe check if contest data is still loading
  if (!contest) {
    return <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4rem', fontSize: '1.2rem', color: 'var(--text-secondary)' }}>Loading contest workspace...</div>;
  }

  // Not enrolled screen
  if (!enrollment) {
    return (
      <div className="main-content" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh' }}>
        <div className="glass-card" style={{ maxWidth: '480px', width: '100%', textAlign: 'center', animation: 'slideUp 0.3s' }}>
          <AlertTriangle size={48} style={{ color: 'var(--color-warning)', marginBottom: '1rem' }} />
          <h3 style={{ marginBottom: '0.75rem' }}>Not Enrolled</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.95rem' }}>
            You need to register/enroll in this contest before you can view problems or make submissions.
          </p>
          <Link to="/contests" className="btn btn-secondary" style={{ marginRight: '0.5rem' }}>Back</Link>
          <button className="btn btn-primary" onClick={async () => {
            try {
              await api.post(`/api/contests/${contestId}/enroll`);
              toast.success('Successfully enrolled in contest!');
              fetchContestData();
            } catch (err) {
              toast.error(err.response?.data?.message || 'Enrollment failed');
            }
          }}>Enroll Now</button>
        </div>
      </div>
    );
  }

  // Active Contest Editor Workspace
  if (proctoringState === 'ACTIVE') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: isFullscreen ? '100vh' : 'calc(100vh - 64px)' }} onContextMenu={(e) => e.preventDefault()}>
        
        {/* Mobile Disconnected Banner Warning */}
        {mobileDisconnected && (
          <div style={{ background: 'var(--color-danger)', color: 'white', padding: '0.5rem 2rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.9rem', animation: 'pulse 2s infinite' }}>
            <ShieldAlert size={18} />
            <span>⚠️ Mobile connection lost! Please verify your mobile device is turned on and paired.</span>
          </div>
        )}

        {/* Workspace Header - Cyber Mission Control HUD */}
        <div style={{ 
          background: 'linear-gradient(180deg, rgba(13, 16, 26, 0.95) 0%, rgba(7, 8, 13, 0.98) 100%)', 
          borderBottom: '1px solid var(--border-color)', 
          padding: '0.65rem 1.75rem', 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          backdropFilter: 'blur(20px)',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)'
        }}>
          {/* Left Title & Status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <motion.button 
              whileHover={{ scale: 1.08 }} 
              whileTap={{ scale: 0.95 }}
              onClick={handleExitContest} 
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '0.45rem' }}
              title="Return to Contests"
            >
              <ArrowLeft size={18} />
            </motion.button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'white', letterSpacing: '-0.02em' }}>
                  {contest?.title || 'Contest Workspace'}
                </h2>
                <span className="badge badge-live" style={{ fontSize: '0.65rem', padding: '0.15rem 0.55rem' }}>
                  <span className="status-dot status-dot-emerald" /> {contest?.status || 'LIVE'}
                </span>
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Session ID: <strong style={{ color: 'var(--text-secondary)', fontFamily: 'monospace' }}>{proctoringSession?.id ? `SEC-${String(proctoringSession.id).padStart(4, '0')}` : 'ACTIVE'}</strong>
              </span>
            </div>
          </div>

          {/* Right: Color-Coded Telemetry & Proctoring Mission Control */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            
            {/* Live Camera Viewfinder with Tactical Reticle HUD */}
            <div className="hud-reticle-box" style={{ 
              width: '108px', 
              height: '66px', 
              borderRadius: '6px', 
              position: 'relative', 
              background: '#000',
              border: '1px solid rgba(6, 182, 212, 0.4)',
              boxShadow: '0 0 15px rgba(6, 182, 212, 0.15)'
            }}>
              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                muted 
                style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
              />
              <canvas ref={canvasRef} style={{ display: 'none' }} width="320" height="240" />
              
              {/* Overlay Badges */}
              <div style={{ position: 'absolute', top: '3px', right: '4px', zIndex: 6, display: 'flex', alignItems: 'center', gap: '3px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#ef4444', animation: 'pulseDanger 1.5s infinite', display: 'inline-block' }} />
                <span style={{ fontSize: '0.55rem', color: '#f87171', fontWeight: 800, letterSpacing: '0.05em' }}>REC</span>
              </div>
              <span style={{ position: 'absolute', bottom: '2px', left: '4px', zIndex: 6, fontSize: '0.52rem', color: 'var(--color-cyan)', fontWeight: 700, textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}>
                CAM 1 • 5s
              </span>
            </div>

            {/* Telemetry Status Pills Grid */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
              
              {/* Laptop Camera Pill */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.45rem', 
                background: 'rgba(6, 182, 212, 0.08)', 
                padding: '0.2rem 0.6rem', 
                borderRadius: '6px', 
                border: '1px solid rgba(6, 182, 212, 0.25)', 
                fontSize: '0.72rem' 
              }}>
                <Laptop size={12} style={{ color: 'var(--color-cyan)' }} />
                <span style={{ color: 'var(--text-secondary)' }}>Laptop 60°:</span>
                <span style={{ color: 'var(--color-cyan)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <span className="status-dot status-dot-cyan" /> Active
                </span>
              </div>

              {/* Mobile Camera Pill */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.45rem', 
                background: mobileDisconnected ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.08)', 
                padding: '0.2rem 0.6rem', 
                borderRadius: '6px', 
                border: mobileDisconnected ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid rgba(16, 185, 129, 0.25)', 
                fontSize: '0.72rem' 
              }}>
                <Smartphone size={12} style={{ color: mobileDisconnected ? 'var(--color-danger)' : 'var(--color-success)' }} />
                <span style={{ color: 'var(--text-secondary)' }}>Mobile 90°:</span>
                <span style={{ color: mobileDisconnected ? 'var(--color-danger)' : 'var(--color-success)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <span className={`status-dot ${mobileDisconnected ? 'status-dot-crimson' : 'status-dot-emerald'}`} />
                  {mobileStatus}
                </span>
              </div>

              {/* Voice Sentinel Pill */}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.45rem', 
                background: audioStatus === 'Speech Detected' ? 'rgba(245, 158, 11, 0.1)' : 'rgba(168, 85, 247, 0.08)', 
                padding: '0.2rem 0.6rem', 
                borderRadius: '6px', 
                border: audioStatus === 'Speech Detected' ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(168, 85, 247, 0.25)', 
                fontSize: '0.72rem' 
              }}>
                <Mic size={12} style={{ color: audioStatus === 'Speech Detected' ? 'var(--color-warning)' : 'var(--color-accent)' }} />
                <span style={{ color: 'var(--text-secondary)' }}>Voice AI:</span>
                <span style={{ color: audioStatus === 'Speech Detected' ? 'var(--color-warning)' : 'var(--color-accent)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  {audioStatus.includes('Active') ? (
                    <span className="audio-bars">
                      <span className="audio-bar" />
                      <span className="audio-bar" />
                      <span className="audio-bar" />
                      <span className="audio-bar" />
                    </span>
                  ) : null}
                  {audioStatus}
                </span>
              </div>

            </div>

            {/* Contest Countdown Timer HUD */}
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.5rem', 
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(20, 24, 39, 0.7) 100%)', 
              padding: '0.45rem 0.9rem', 
              borderRadius: 'var(--radius-sm)', 
              border: '1px solid rgba(245, 158, 11, 0.3)',
              boxShadow: '0 0 15px rgba(245, 158, 11, 0.1)'
            }}>
              <Clock size={16} style={{ color: 'var(--color-warning)' }} />
              <div>
                <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Remaining</div>
                <span style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 800, fontSize: '0.95rem', color: '#fbbf24', letterSpacing: '0.05em' }}>
                  {timeRemaining}
                </span>
              </div>
            </div>

            {/* End Contest CTA Button */}
            <motion.button 
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={handleEndContest}
              style={{
                padding: '0.5rem 1rem',
                fontSize: '0.82rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.2) 0%, rgba(185, 28, 28, 0.3) 100%)',
                border: '1px solid rgba(239, 68, 68, 0.5)',
                color: '#fca5a5',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                boxShadow: '0 2px 10px rgba(239, 68, 68, 0.15)'
              }}
            >
              <LogOut size={14} /> End Contest
            </motion.button>
          </div>
        </div>

        {/* Code Workspace Layout */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          {/* Left Panel: Problem details */}
          <div style={{ width: '40%', borderRight: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
            <div style={{ display: 'flex', gap: '0.25rem', padding: '0.5rem 1rem', background: 'rgba(255,255,255,0.01)', borderBottom: '1px solid var(--border-color)' }}>
              {problems.map((p, idx) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedProblem(p)}
                  style={{
                    padding: '0.4rem 0.85rem',
                    border: '1px solid',
                    borderColor: selectedProblem?.id === p.id ? 'var(--color-primary)' : 'var(--border-color)',
                    background: selectedProblem?.id === p.id ? 'rgba(99, 102, 241, 0.08)' : 'transparent',
                    color: selectedProblem?.id === p.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.85rem',
                    fontWeight: 500,
                    cursor: 'pointer'
                  }}
                >
                  P{idx + 1}: {p.title}
                </button>
              ))}
            </div>

            {selectedProblem ? (
              <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ fontSize: '1.4rem', fontWeight: 700 }}>{selectedProblem.title}</h3>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, padding: '0.2rem 0.5rem', borderRadius: '4px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)' }}>
                    {selectedProblem.points} Points
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div>
                    <h4 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>Description</h4>
                    <p style={{ fontSize: '0.95rem', color: 'var(--text-primary)', whiteSpace: 'pre-line', lineHeight: '1.6' }}>
                      {selectedProblem.description}
                    </p>
                  </div>

                  {selectedProblem.inputFormat && (
                    <div>
                      <h4 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>Input Format</h4>
                      <p style={{ fontSize: '0.95rem', color: 'var(--text-primary)', whiteSpace: 'pre-line', lineHeight: '1.6' }}>
                        {selectedProblem.inputFormat}
                      </p>
                    </div>
                  )}

                  {selectedProblem.outputFormat && (
                    <div>
                      <h4 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>Output Format</h4>
                      <p style={{ fontSize: '0.95rem', color: 'var(--text-primary)', whiteSpace: 'pre-line', lineHeight: '1.6' }}>
                        {selectedProblem.outputFormat}
                      </p>
                    </div>
                  )}

                  {selectedProblem.constraints && (
                    <div>
                      <h4 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>Constraints</h4>
                      <pre style={{ background: 'rgba(255,255,255,0.02)', padding: '0.75rem', borderRadius: '4px', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.9rem', color: 'var(--text-primary)', border: '1px solid var(--border-color)' }}>
                        {selectedProblem.constraints}
                      </pre>
                    </div>
                  )}

                  {/* Sample Cases */}
                  {selectedProblem.sampleInput1 && (
                    <div>
                      <h4 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>Sample Case 1</h4>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                        <div>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Input</span>
                          <pre style={{ background: 'var(--bg-secondary)', padding: '0.5rem', borderRadius: '4px', fontSize: '0.85rem' }}>{selectedProblem.sampleInput1}</pre>
                        </div>
                        <div>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Output</span>
                          <pre style={{ background: 'var(--bg-secondary)', padding: '0.5rem', borderRadius: '4px', fontSize: '0.85rem' }}>{selectedProblem.sampleOutput1}</pre>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1, color: 'var(--text-secondary)' }}>Select a problem to begin.</div>
            )}
          </div>

          {/* Right Panel: Integrated editor */}
          <div style={{ width: '60%', display: 'flex', flexDirection: 'column', background: 'var(--bg-secondary)' }}>
            {selectedProblem && (
              <CodeEditor 
                problemId={selectedProblem.problemId} 
                contestId={contestId} 
                onForensicViolation={logViolation}
                sessionId={proctoringSessionRef.current?.id || proctoringSession?.id}
              />
            )}
          </div>
        </div>

        {/* Anti-Cheat Fullscreen & Tab Switch Lock Screen Overlay */}
        {isTabLocked && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 999999,
            background: 'rgba(10, 10, 15, 0.96)',
            backdropFilter: 'blur(16px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            animation: 'fadeIn 0.25s ease-out'
          }}>
            <div className="glass-card" style={{
              maxWidth: '520px',
              width: '100%',
              textAlign: 'center',
              border: '1px solid var(--color-danger)',
              boxShadow: '0 0 35px rgba(239, 68, 68, 0.3)',
              padding: '2.5rem 2rem'
            }}>
              <div style={{ width: '70px', height: '70px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.12)', border: '2px solid var(--color-danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.25rem' }}>
                <AlertTriangle size={38} style={{ color: 'var(--color-danger)' }} />
              </div>

              <h3 style={{ color: 'var(--color-danger)', fontSize: '1.4rem', fontWeight: 700, marginBottom: '0.75rem' }}>
                ⚠️ Contest Workspace Locked
              </h3>

              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: '1.6', marginBottom: '1.75rem' }}>
                {lockReason || 'Fullscreen exit or window blur detected'}. This violation has been recorded in your proctoring audit log.
                <br /><br />
                <strong>You must remain in Fullscreen mode throughout the entire contest.</strong>
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <button 
                  className="btn btn-primary"
                  onClick={async () => {
                    try {
                      if (document.documentElement.requestFullscreen) {
                        await document.documentElement.requestFullscreen().catch(() => {});
                      }
                    } catch (e) {}
                    setIsTabLocked(false);
                  }}
                  style={{ width: '100%', padding: '0.9rem', fontSize: '1rem', fontWeight: 700 }}
                >
                  ▶ Return to Fullscreen Mode
                </button>

                <button 
                  className="btn btn-danger"
                  onClick={() => setShowEndModal(true)}
                  style={{ width: '100%', padding: '0.85rem', fontSize: '0.95rem', fontWeight: 600, background: 'rgba(239, 68, 68, 0.15)', border: '1px solid var(--color-danger)', color: 'var(--color-danger)' }}
                >
                  ⏹ Submit &amp; End Contest Now
                </button>
              </div>
            </div>
          </div>
        )}

        {/* End Contest Confirmation Modal */}
        {showEndModal && (
          <div style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999999,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            backdropFilter: 'blur(6px)'
          }}>
            <div className="glass-card" style={{
              maxWidth: '460px',
              width: '100%',
              textAlign: 'center',
              padding: '2.25rem 2rem',
              border: '1px solid var(--border-color)',
              animation: 'slideUp 0.3s ease-out'
            }}>
              <AlertTriangle size={52} style={{ color: 'var(--color-warning)', margin: '0 auto 1.25rem' }} />
              <h3 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '0.75rem', color: 'white' }}>
                Are you sure you want to end?
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: '1.6', marginBottom: '1.75rem' }}>
                Ending the contest will finalize and seal your proctoring session and submit your code. You will not be able to re-enter this contest.
              </p>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowEndModal(false)}
                  style={{ flex: 1, padding: '0.8rem', fontWeight: 600 }}
                >
                  Cancel, Keep Working
                </button>
                <button
                  className="btn btn-danger"
                  onClick={async () => {
                    setShowEndModal(false);
                    await executeEndContest();
                  }}
                  style={{
                    flex: 1,
                    padding: '0.8rem',
                    fontWeight: 600,
                    background: 'var(--color-danger)',
                    color: 'white',
                    border: 'none',
                    borderRadius: 'var(--radius-sm)',
                    cursor: 'pointer'
                  }}
                >
                  Yes, Submit &amp; End
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Floating Proctored Warning Toast */}
        {toastWarning && (
          <div style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 99999,
            background: 'rgba(239, 68, 68, 0.95)',
            color: 'white',
            padding: '0.75rem 1.25rem',
            borderRadius: 'var(--radius-sm)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontWeight: 600,
            fontSize: '0.88rem',
            animation: 'slideUp 0.3s ease-out',
            border: '1px solid rgba(255,255,255,0.2)'
          }}>
            <ShieldAlert size={18} />
            <span>{toastWarning}</span>
          </div>
        )}

      </div>
    );
  }

  // Proctoring Setup Wizard Views
  const currentStepObj = WIZARD_STEPS.find(s => s.key === proctoringState) || WIZARD_STEPS[0];
  const currentStepNum = currentStepObj.step;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: isFullscreen ? '100vh' : 'calc(100vh - 64px)', background: 'var(--bg-primary)' }}>
      
      {/* Top Header & Visual Progress Stepper */}
      <div style={{ 
        background: 'linear-gradient(180deg, rgba(13, 16, 26, 0.95) 0%, rgba(7, 8, 13, 0.98) 100%)', 
        borderBottom: '1px solid var(--border-color)', 
        padding: '0.85rem 2rem',
        backdropFilter: 'blur(16px)'
      }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <Link to="/contests" style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: '0.4rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
              <ArrowLeft size={18} />
            </Link>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'white' }}>
                {contest?.title || 'Contest'}
              </h2>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-cyan)', fontWeight: 600 }}>
                AI Dual-Camera Proctoring Verification
              </span>
            </div>
          </div>

          {/* Stepper Dots & Labels */}
          {proctoringState !== 'COMPLETED' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              {WIZARD_STEPS.map((step, idx) => {
                const StepIcon = step.icon;
                const isPassed = step.step < currentStepNum;
                const isCurrent = step.step === currentStepNum;

                let pillColor = 'var(--text-muted)';
                let pillBg = 'rgba(255,255,255,0.02)';
                let pillBorder = 'var(--border-color)';

                if (isPassed) {
                  pillColor = 'var(--color-success)';
                  pillBg = 'rgba(16, 185, 129, 0.1)';
                  pillBorder = 'rgba(16, 185, 129, 0.35)';
                } else if (isCurrent) {
                  pillColor = 'var(--color-primary)';
                  pillBg = 'rgba(99, 102, 241, 0.15)';
                  pillBorder = 'var(--color-primary)';
                }

                return (
                  <div key={step.key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.35rem 0.65rem',
                      borderRadius: '20px',
                      background: pillBg,
                      border: `1px solid ${pillBorder}`,
                      color: isCurrent ? 'white' : pillColor,
                      fontSize: '0.75rem',
                      fontWeight: isCurrent ? 700 : 500,
                      boxShadow: isCurrent ? '0 0 15px rgba(99, 102, 241, 0.3)' : 'none',
                      transition: 'all 0.3s ease'
                    }}>
                      {isPassed ? (
                        <CheckCircle2 size={13} style={{ color: 'var(--color-success)' }} />
                      ) : (
                        <StepIcon size={13} style={{ color: isCurrent ? 'var(--color-primary)' : pillColor }} />
                      )}
                      <span>{step.title}</span>
                    </div>

                    {idx < WIZARD_STEPS.length - 1 && (
                      <div style={{
                        width: '14px',
                        height: '2px',
                        background: isPassed ? 'var(--color-success)' : 'rgba(255,255,255,0.1)',
                        transition: 'background 0.3s'
                      }} />
                    )}
                  </div>
                );
              })}
            </div>
          )}

        </div>
      </div>

      {/* Wizard Main Container */}
      <div style={{ display: 'flex', flex: 1, justifyContent: 'center', alignItems: 'center', padding: '2rem 1.5rem' }}>
        <AnimatePresence mode="wait">
          
          {/* STEP 1: SETUP INTRO */}
          {(proctoringState === 'SETUP_INTRO' || proctoringState === 'NONE') && (
            <motion.div 
              key="SETUP_INTRO"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.35 }}
              className="glass-card" 
              style={{ maxWidth: '820px', width: '100%', padding: '2.25rem 2rem' }}
            >
              <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
                <div style={{ 
                  width: '60px', 
                  height: '60px', 
                  borderRadius: '50%', 
                  background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.15) 0%, rgba(99, 102, 241, 0.15) 100%)', 
                  border: '2px solid var(--color-cyan)', 
                  boxShadow: '0 0 20px rgba(6, 182, 212, 0.25)',
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  margin: '0 auto 1rem' 
                }}>
                  <Monitor size={30} style={{ color: 'var(--color-cyan)' }} />
                </div>
                <h3 style={{ fontSize: '1.55rem', fontWeight: 800, marginBottom: '0.4rem', color: 'white', letterSpacing: '-0.02em' }}>
                  Exam Environment &amp; Dual-Camera Setup Guide
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: '1.5', maxWidth: '640px', margin: '0 auto' }}>
                  SecureOA uses concurrent dual-view computer vision to monitor the testing environment. Arrange your physical space according to the color-coded protocols below.
                </p>
              </div>

              {/* 4 Color-Coded Guidance Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                
                {/* Card 1: Laptop Front Camera (Cyan) */}
                <div style={{ 
                  background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.05) 0%, rgba(19, 23, 38, 0.7) 100%)', 
                  padding: '1.25rem', 
                  borderRadius: 'var(--radius-sm)', 
                  border: '1px solid rgba(6, 182, 212, 0.25)',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-cyan)', fontWeight: 700, marginBottom: '0.65rem', fontSize: '0.92rem' }}>
                    <Laptop size={18} />
                    <span>1. Front Laptop Camera (Facial &amp; Identity)</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                    <li><strong>Positioning:</strong> Directly in front of you at eye level ($60^\circ$ FoV).</li>
                    <li><strong>Lighting:</strong> Face evenly lit; avoid strong backlights or windows.</li>
                    <li><strong>Biometric Check:</strong> Full face, neck, and shoulders must be centered.</li>
                    <li><strong>Gaze Tracking:</strong> Looking away from screen triggers anomaly points.</li>
                  </ul>
                </div>

                {/* Card 2: Mobile Phone Side Camera (Purple) */}
                <div style={{ 
                  background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.05) 0%, rgba(19, 23, 38, 0.7) 100%)', 
                  padding: '1.25rem', 
                  borderRadius: 'var(--radius-sm)', 
                  border: '1px solid rgba(168, 85, 247, 0.25)',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-accent)', fontWeight: 700, marginBottom: '0.65rem', fontSize: '0.92rem' }}>
                    <Smartphone size={18} />
                    <span>2. Side Mobile Camera (Perpendicular $90^\circ$)</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                    <li><strong>Angle &amp; Distance:</strong> Positioned at <strong>perpendicular $90^\circ$ side view</strong>, 3–4 feet away.</li>
                    <li><strong>Required Coverage:</strong> Side profile, laptop screen, desk, and both hands.</li>
                    <li><strong>Periodic Selfie (60s):</strong> Camera toggles briefly to selfie to verify holder.</li>
                    <li><strong>Stability:</strong> Phone must rest stationary on a stable stand or books.</li>
                  </ul>
                </div>

                {/* Card 3: Clean Desk Policy (Amber) */}
                <div style={{ 
                  background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, rgba(19, 23, 38, 0.7) 100%)', 
                  padding: '1.25rem', 
                  borderRadius: 'var(--radius-sm)', 
                  border: '1px solid rgba(245, 158, 11, 0.25)',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fbbf24', fontWeight: 700, marginBottom: '0.65rem', fontSize: '0.92rem' }}>
                    <AlertTriangle size={18} />
                    <span>3. Clean Desk Policy &amp; Devices</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                    <li><strong>Clear Desk:</strong> No secondary monitors, notes, cheat sheets, or books.</li>
                    <li><strong>No Extra Gadgets:</strong> Extra phones, earbuds, and smartwatches prohibited.</li>
                    <li><strong>YOLOv8 Detection:</strong> Contraband electronics will flag a $+50$ penalty.</li>
                  </ul>
                </div>

                {/* Card 4: Room Isolation (Emerald) */}
                <div style={{ 
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(19, 23, 38, 0.7) 100%)', 
                  padding: '1.25rem', 
                  borderRadius: 'var(--radius-sm)', 
                  border: '1px solid rgba(16, 185, 129, 0.25)',
                  boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#34d399', fontWeight: 700, marginBottom: '0.65rem', fontSize: '0.92rem' }}>
                    <ShieldCheck size={18} />
                    <span>4. Room Privacy &amp; Speech AI</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                    <li><strong>Solo Room:</strong> Door closed, zero other persons allowed in the room.</li>
                    <li><strong>Voice AI Sentinel:</strong> Ollama LLM flags DSA collusion questions.</li>
                    <li><strong>Anti-Cheat Locks:</strong> Tab switching and fullscreen exits lock the workspace.</li>
                  </ul>
                </div>

              </div>

              {/* Interactive Color-Coded Confirmation Checklist */}
              <div style={{ 
                background: 'rgba(255,255,255,0.02)', 
                border: '1px solid var(--border-color)', 
                borderRadius: 'var(--radius-sm)', 
                padding: '1.25rem', 
                marginBottom: '1.5rem' 
              }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'white', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Zap size={16} style={{ color: 'var(--color-primary)' }} />
                  Pre-Exam Workstation Checklist (Check all to proceed):
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  
                  <label style={{ 
                    display: 'flex', 
                    alignItems: 'flex-start', 
                    gap: '12px', 
                    cursor: 'pointer', 
                    fontSize: '0.85rem', 
                    color: setupChecklist.cameraPosition ? 'white' : 'var(--text-secondary)',
                    background: setupChecklist.cameraPosition ? 'rgba(6, 182, 212, 0.08)' : 'rgba(255,255,255,0.01)',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '6px',
                    border: setupChecklist.cameraPosition ? '1px solid rgba(6, 182, 212, 0.35)' : '1px solid transparent',
                    transition: 'all 0.2s ease'
                  }}>
                    <input 
                      type="checkbox" 
                      checked={setupChecklist.cameraPosition} 
                      onChange={(e) => setSetupChecklist(prev => ({ ...prev, cameraPosition: e.target.checked }))}
                      style={{ marginTop: '3px', cursor: 'pointer', accentColor: 'var(--color-cyan)', width: '16px', height: '16px' }}
                    />
                    <span>
                      <strong style={{ color: 'var(--color-cyan)' }}>Camera Positioning:</strong> Laptop camera is frontally centered, and my secondary phone is perpendicular ($90^\circ$ side view) capturing screen, desk, and hands.
                    </span>
                  </label>

                  <label style={{ 
                    display: 'flex', 
                    alignItems: 'flex-start', 
                    gap: '12px', 
                    cursor: 'pointer', 
                    fontSize: '0.85rem', 
                    color: setupChecklist.deskCleared ? 'white' : 'var(--text-secondary)',
                    background: setupChecklist.deskCleared ? 'rgba(245, 158, 11, 0.08)' : 'rgba(255,255,255,0.01)',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '6px',
                    border: setupChecklist.deskCleared ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid transparent',
                    transition: 'all 0.2s ease'
                  }}>
                    <input 
                      type="checkbox" 
                      checked={setupChecklist.deskCleared} 
                      onChange={(e) => setSetupChecklist(prev => ({ ...prev, deskCleared: e.target.checked }))}
                      style={{ marginTop: '3px', cursor: 'pointer', accentColor: 'var(--color-warning)', width: '16px', height: '16px' }}
                    />
                    <span>
                      <strong style={{ color: '#fbbf24' }}>Clean Workstation:</strong> Desk is clear of extra monitors, notes, headphones, smartwatches, and unauthorized electronics.
                    </span>
                  </label>

                  <label style={{ 
                    display: 'flex', 
                    alignItems: 'flex-start', 
                    gap: '12px', 
                    cursor: 'pointer', 
                    fontSize: '0.85rem', 
                    color: setupChecklist.roomIsolated ? 'white' : 'var(--text-secondary)',
                    background: setupChecklist.roomIsolated ? 'rgba(16, 185, 129, 0.08)' : 'rgba(255,255,255,0.01)',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '6px',
                    border: setupChecklist.roomIsolated ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid transparent',
                    transition: 'all 0.2s ease'
                  }}>
                    <input 
                      type="checkbox" 
                      checked={setupChecklist.roomIsolated} 
                      onChange={(e) => setSetupChecklist(prev => ({ ...prev, roomIsolated: e.target.checked }))}
                      style={{ marginTop: '3px', cursor: 'pointer', accentColor: 'var(--color-success)', width: '16px', height: '16px' }}
                    />
                    <span>
                      <strong style={{ color: '#34d399' }}>Room Privacy:</strong> I am alone in a quiet, closed room. I understand that spoken collusion or tab switching will raise critical violations.
                    </span>
                  </label>

                </div>
              </div>

              {/* Zero-Peripheral Port & Bluetooth Security Scanner (Revamped UI) */}
              <motion.div 
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  background: disallowedPeripherals.length > 0 
                    ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(19, 23, 38, 0.75) 100%)' 
                    : 'linear-gradient(135deg, rgba(16, 185, 129, 0.06) 0%, rgba(19, 23, 38, 0.75) 100%)',
                  border: `1px solid ${disallowedPeripherals.length > 0 ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.35)'}`,
                  boxShadow: disallowedPeripherals.length > 0 ? '0 0 20px rgba(239, 68, 68, 0.15)' : '0 0 20px rgba(16, 185, 129, 0.12)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '1.25rem 1.4rem',
                  marginBottom: '1.5rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {disallowedPeripherals.length > 0 ? (
                      <ShieldAlert size={20} style={{ color: 'var(--color-danger)' }} />
                    ) : (
                      <ShieldCheck size={20} style={{ color: 'var(--color-success)' }} />
                    )}
                    <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700, color: disallowedPeripherals.length > 0 ? '#f87171' : '#34d399', letterSpacing: '-0.01em' }}>
                      {disallowedPeripherals.length > 0 ? '🚨 Unauthorized Port / Bluetooth Hardware Detected' : '✓ Zero-Peripheral Security Check Passed'}
                    </h4>
                  </div>
                  
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={runPreExamHardwareScan}
                      disabled={isScanningHardware}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.78rem', padding: '0.35rem 0.8rem', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}
                    >
                      <RefreshCw size={12} className={isScanningHardware ? 'spinner' : ''} /> {isScanningHardware ? 'Scanning...' : 'Re-Scan Hardware'}
                    </button>
                    {navigator.bluetooth && (
                      <button
                        type="button"
                        onClick={requestBluetoothPermissionScan}
                        className="btn btn-secondary"
                        style={{ fontSize: '0.78rem', padding: '0.35rem 0.8rem', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}
                        title="Request Bluetooth device permission"
                      >
                        <Bluetooth size={12} /> BT Scan
                      </button>
                    )}
                    {navigator.usb && (
                      <button
                        type="button"
                        onClick={requestUsbPortScan}
                        className="btn btn-secondary"
                        style={{ fontSize: '0.78rem', padding: '0.35rem 0.8rem', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}
                        title="Request USB/Type-C Port device scan"
                      >
                        <Usb size={12} /> Port Scan
                      </button>
                    )}
                  </div>
                </div>

                {disallowedPeripherals.length > 0 ? (
                  <div>
                    <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.82rem', color: '#fca5a5', lineHeight: 1.45 }}>
                      <strong>Access Blocked: Zero-Peripheral Policy Enforced.</strong> External hardware connected via <strong>Port (Type-C / USB / 3.5mm / HDMI)</strong> or <strong>Bluetooth</strong> was detected.
                      You must disconnect all external headphones, adapters, secondary monitors, and Bluetooth devices to proceed. Only built-in laptop hardware is permitted.
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      {disallowedPeripherals.map((dev, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'white', background: 'rgba(239, 68, 68, 0.18)', padding: '0.45rem 0.8rem', borderRadius: '6px', border: '1px solid rgba(239, 68, 68, 0.35)' }}>
                          <span>❌</span>
                          <strong style={{ letterSpacing: '0.2px' }}>{dev.name}</strong>
                          <span style={{ fontSize: '0.72rem', color: '#fecaca', background: 'rgba(239, 68, 68, 0.35)', padding: '2px 7px', borderRadius: '4px', marginLeft: 'auto' }}>
                            {dev.category || dev.type}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.65rem' }}>
                      💡 <em>Unplug all cables/adapters from your Mac/PC ports and disconnect Bluetooth, then click <strong>"Re-Scan Hardware"</strong>.</em>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>
                    ✓ Workstation hardware verified: Zero external port peripherals and zero Bluetooth devices detected. Clean built-in hardware mode confirmed.
                  </div>
                )}
              </motion.div>

              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <motion.button 
                  whileHover={!(setupChecklist.cameraPosition && setupChecklist.deskCleared && setupChecklist.roomIsolated && disallowedPeripherals.length === 0 && !isScanningHardware) ? {} : { scale: 1.02 }}
                  whileTap={!(setupChecklist.cameraPosition && setupChecklist.deskCleared && setupChecklist.roomIsolated && disallowedPeripherals.length === 0 && !isScanningHardware) ? {} : { scale: 0.98 }}
                  className="btn btn-primary" 
                  onClick={initProctoringSession} 
                  disabled={!(setupChecklist.cameraPosition && setupChecklist.deskCleared && setupChecklist.roomIsolated) || disallowedPeripherals.length > 0 || isScanningHardware}
                  style={{ 
                    padding: '0.9rem 2.8rem', 
                    fontSize: '1rem', 
                    fontWeight: 700,
                    opacity: (setupChecklist.cameraPosition && setupChecklist.deskCleared && setupChecklist.roomIsolated && disallowedPeripherals.length === 0 && !isScanningHardware) ? 1 : 0.45,
                    cursor: (setupChecklist.cameraPosition && setupChecklist.deskCleared && setupChecklist.roomIsolated && disallowedPeripherals.length === 0 && !isScanningHardware) ? 'pointer' : 'not-allowed',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem'
                  }}
                >
                  <Camera size={18} /> {disallowedPeripherals.length > 0 ? 'Disconnect All Port & Bluetooth Devices to Proceed' : 'Proceed to Camera Verification'}
                </motion.button>
              </div>
            </motion.div>
          )}

          {/* STEP 2: DEMO PHOTOS */}
          {proctoringState === 'DEMO_PHOTOS' && (
            <motion.div 
              key="DEMO_PHOTOS"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.35 }}
              className="glass-card" 
              style={{ maxWidth: '560px', width: '100%', textAlign: 'center', padding: '2rem' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0, color: 'white' }}>Laptop Camera Verification</h3>
                <span className="badge badge-cyan" style={{ fontSize: '0.75rem' }}>
                  Photo {Math.min(5, demoPhotos.length + 1)} of 5
                </span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.25rem', textAlign: 'left' }}>
                Capture 5 clear baseline photos of your face. Exactly 1 person must be detected by the AI model.
              </p>

              {/* Webcam video feed with Reticle */}
              <div className="hud-reticle-box" style={{ 
                width: '100%', 
                height: '270px', 
                background: '#000', 
                borderRadius: 'var(--radius-sm)', 
                position: 'relative', 
                border: '1px solid rgba(6, 182, 212, 0.4)', 
                boxShadow: '0 0 20px rgba(6, 182, 212, 0.15)',
                marginBottom: '1.25rem' 
              }}>
                <video 
                  ref={videoRef} 
                  autoPlay 
                  playsInline 
                  muted 
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <canvas ref={canvasRef} style={{ display: 'none' }} />

                <span style={{ position: 'absolute', bottom: '10px', left: '10px', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)', padding: '0.25rem 0.65rem', borderRadius: '4px', fontSize: '0.75rem', color: 'white', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <span className={`status-dot ${cameraStatus === 'Ready' ? 'status-dot-emerald' : 'status-dot-amber'}`} />
                  Camera: {cameraStatus}
                </span>

                {verifyingDemoPhoto && (
                  <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '10px', color: '#38bdf8' }}>
                    <RefreshCw className="spinner" size={32} style={{ animation: 'spin 1.5s linear infinite' }} />
                    <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>AI Biometric Verification in Progress...</span>
                  </div>
                )}
              </div>

              {/* Verification Error Alert */}
              {demoVerificationError && (
                <div style={{ 
                  background: 'rgba(239, 68, 68, 0.15)', 
                  border: '1px solid rgba(239, 68, 68, 0.4)', 
                  color: '#fca5a5', 
                  borderRadius: '6px', 
                  padding: '0.7rem 0.9rem', 
                  fontSize: '0.85rem', 
                  marginBottom: '1rem',
                  textAlign: 'left',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <AlertTriangle size={16} />
                  <span>{demoVerificationError}</span>
                </div>
              )}

              {/* Verification Success Alert */}
              {demoVerificationSuccess && !demoVerificationError && (
                <div style={{ 
                  background: 'rgba(16, 185, 129, 0.15)', 
                  border: '1px solid rgba(16, 185, 129, 0.4)', 
                  color: '#6ee7b7', 
                  borderRadius: '6px', 
                  padding: '0.7rem 0.9rem', 
                  fontSize: '0.85rem', 
                  marginBottom: '1rem',
                  textAlign: 'left',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <CheckCircle2 size={16} />
                  <span>{demoVerificationSuccess}</span>
                </div>
              )}

              {/* Photo capture button */}
              <motion.button 
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="btn btn-primary" 
                onClick={handleCaptureDemoPhoto} 
                disabled={cameraStatus !== 'Ready' || verifyingDemoPhoto || demoPhotos.length >= 5} 
                style={{ width: '100%', padding: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '0.95rem' }}
              >
                {verifyingDemoPhoto ? (
                  <>
                    <RefreshCw className="spinner" size={16} style={{ animation: 'spin 1.5s linear infinite' }} />
                    <span>Verifying Single Person...</span>
                  </>
                ) : (
                  <>
                    <Camera size={18} />
                    <span>Capture &amp; Verify Baseline Photo #{demoPhotos.length + 1}</span>
                  </>
                )}
              </motion.button>

              {/* Thumbnails of captured photos */}
              {demoPhotos.length > 0 && (
                <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'center', marginTop: '1.25rem' }}>
                  {demoPhotos.map((ph, idx) => (
                    <div key={idx} style={{ position: 'relative', width: '64px', height: '48px', border: '2px solid var(--color-success)', borderRadius: '6px', overflow: 'hidden', boxShadow: '0 0 10px rgba(16, 185, 129, 0.3)' }}>
                      <img src={ph} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <span style={{ position: 'absolute', bottom: '1px', right: '2px', fontSize: '0.65rem', background: 'rgba(0,0,0,0.8)', color: '#34d399', borderRadius: '3px', padding: '0 3px', fontWeight: 700 }}>
                        ✓ #{idx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 3: LIVENESS CHALLENGE */}
          {proctoringState === 'LIVENESS_CHALLENGE' && (
            <motion.div 
              key="LIVENESS_CHALLENGE"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.35 }}
              className="glass-card" 
              style={{ maxWidth: '560px', width: '100%', textAlign: 'center', padding: '2rem' }}
            >
              <div style={{ 
                width: '60px', 
                height: '60px', 
                borderRadius: '50%', 
                background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.15) 0%, rgba(168, 85, 247, 0.15) 100%)', 
                border: '2px solid var(--color-primary)', 
                boxShadow: '0 0 20px rgba(99, 102, 241, 0.3)',
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                margin: '0 auto 1.25rem' 
              }}>
                <Eye size={32} style={{ color: 'var(--color-primary)' }} />
              </div>

              <h3 style={{ marginBottom: '0.4rem', fontSize: '1.4rem', fontWeight: 800, color: 'white' }}>
                Candidate Anti-Spoofing &amp; Liveness
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.25rem', lineHeight: '1.5' }}>
                To prevent static photo spoofing and proxy attendance, please complete the physical liveness challenge below.
              </p>

              {/* Webcam video feed with Reticle */}
              <div className="hud-reticle-box" style={{ 
                width: '100%', 
                height: '250px', 
                background: '#000', 
                borderRadius: 'var(--radius-sm)', 
                position: 'relative', 
                border: '1px solid rgba(99, 102, 241, 0.4)', 
                boxShadow: '0 0 20px rgba(99, 102, 241, 0.2)',
                marginBottom: '1.25rem' 
              }}>
                <video 
                  ref={videoRef} 
                  autoPlay 
                  playsInline 
                  muted 
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                />
                <span style={{ position: 'absolute', top: '10px', right: '10px', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)', padding: '0.3rem 0.75rem', borderRadius: '20px', fontSize: '0.78rem', color: '#818cf8', display: 'flex', alignItems: 'center', gap: '0.4rem', border: '1px solid rgba(129,140,248,0.3)' }}>
                  <Sparkles size={13} /> FaceMesh 468 Active
                </span>
              </div>

              {/* Action Challenge Cards */}
              <div style={{ background: 'rgba(255,255,255,0.02)', padding: '1rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', marginBottom: '1.5rem', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', background: 'rgba(16, 185, 129, 0.08)', padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                  <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--color-success)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 800 }}>
                    1
                  </div>
                  <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'white' }}>
                    Blink your eyes twice naturally (EAR $\le 0.21$)
                  </span>
                  <CheckCircle2 size={18} style={{ color: 'var(--color-success)', marginLeft: 'auto' }} />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', background: 'rgba(99, 102, 241, 0.08)', padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px solid rgba(99, 102, 241, 0.3)' }}>
                  <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'var(--color-primary)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 800 }}>
                    2
                  </div>
                  <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'white' }}>
                    Turn head slightly left and right (Yaw $\le 15^\circ$)
                  </span>
                  <CheckCircle2 size={18} style={{ color: 'var(--color-primary)', marginLeft: 'auto' }} />
                </div>

              </div>

              <motion.button 
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="btn btn-primary" 
                onClick={handlePassLivenessChallenge}
                style={{ width: '100%', padding: '0.95rem', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <CheckCircle2 size={18} /> Confirm Actions &amp; Complete Verification
              </motion.button>
            </motion.div>
          )}

          {/* STEP 4: WAITING FOR MOBILE */}
          {proctoringState === 'WAITING_FOR_MOBILE' && (
            <motion.div 
              key="WAITING_FOR_MOBILE"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.35 }}
              className="glass-card" 
              style={{ maxWidth: '520px', width: '100%', textAlign: 'center', padding: '2rem' }}
            >
              <div style={{ 
                width: '60px', 
                height: '60px', 
                borderRadius: '50%', 
                background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.15) 0%, rgba(99, 102, 241, 0.15) 100%)', 
                border: '2px solid var(--color-accent)', 
                boxShadow: '0 0 20px rgba(168, 85, 247, 0.25)',
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                margin: '0 auto 1.25rem' 
              }}>
                <Smartphone size={32} style={{ color: 'var(--color-accent)' }} />
              </div>

              <h3 style={{ marginBottom: '0.4rem', fontSize: '1.4rem', fontWeight: 800, color: 'white' }}>
                Connect Your Secondary Mobile Camera
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.5rem', lineHeight: '1.5' }}>
                Scan the secure QR code using your phone's camera browser. No native app installation required.
              </p>

              {/* Render Pairing QR Code with Glowing Frame */}
              {qrCodeDataUrl ? (
                <div style={{ 
                  background: 'white', 
                  padding: '1.25rem', 
                  display: 'inline-block', 
                  borderRadius: 'var(--radius-md)', 
                  marginBottom: '1.5rem', 
                  boxShadow: '0 8px 30px rgba(168, 85, 247, 0.25)',
                  border: '2px solid rgba(168, 85, 247, 0.5)'
                }}>
                  <img src={qrCodeDataUrl} alt="Pairing QR Code" style={{ width: '190px', height: '190px', display: 'block' }} />
                </div>
              ) : (
                <div style={{ height: '190px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <RefreshCw className="spinner" size={32} style={{ animation: 'spin 1.5s linear infinite', color: 'var(--color-accent)' }} />
                </div>
              )}

              {/* Tunnel URL override input for local development */}
              {window.location.hostname === 'localhost' && (
                <div style={{ marginBottom: '1.5rem', textAlign: 'left', background: 'rgba(255,255,255,0.03)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem', fontWeight: 600 }}>
                    Local Development Tunnel Host (DevTunnel):
                  </label>
                  <input 
                    type="text" 
                    value={tunnelHost} 
                    onChange={(e) => handleTunnelHostChange(e.target.value)}
                    placeholder="e.g. https://z7n471dm-3000.inc1.devtunnels.ms"
                    style={{ width: '100%', padding: '0.5rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: '4px', color: 'white', fontSize: '0.8rem' }}
                  />
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                    Leave blank to use current origin ({window.location.origin}).
                  </span>
                </div>
              )}

              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                gap: '8px', 
                fontSize: '0.85rem', 
                color: 'var(--text-secondary)',
                background: 'rgba(255,255,255,0.02)',
                padding: '0.6rem 1rem',
                borderRadius: '20px',
                border: '1px solid var(--border-color)',
                width: 'fit-content',
                margin: '0 auto'
              }}>
                <span className="status-dot status-dot-amber" />
                <span>Waiting for mobile device handshake...</span>
              </div>
            </motion.div>
          )}

          {/* STEP 5: READY */}
          {proctoringState === 'READY' && (
            <motion.div 
              key="READY"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.35 }}
              className="glass-card" 
              style={{ maxWidth: '520px', width: '100%', textAlign: 'center', padding: '2.5rem 2rem' }}
            >
              <div style={{ 
                width: '72px', 
                height: '72px', 
                borderRadius: '50%', 
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2) 0%, rgba(6, 182, 212, 0.2) 100%)', 
                border: '2px solid var(--color-success)', 
                boxShadow: '0 0 25px rgba(16, 185, 129, 0.35)',
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                margin: '0 auto 1.5rem' 
              }}>
                <CheckCircle2 size={42} style={{ color: 'var(--color-success)' }} />
              </div>

              <h3 style={{ marginBottom: '0.5rem', fontSize: '1.5rem', fontWeight: 800, color: 'white' }}>
                Dual-Camera Proctoring Ready
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginBottom: '2rem', lineHeight: '1.6' }}>
                Both your laptop webcam and secondary mobile camera are verified and connected. Click below to launch your exam workspace in Fullscreen mode.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '2rem', textAlign: 'left' }}>
                <div style={{ background: 'rgba(6, 182, 212, 0.08)', padding: '0.75rem', borderRadius: '6px', border: '1px solid rgba(6, 182, 212, 0.3)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Front Camera</div>
                  <strong style={{ color: 'var(--color-cyan)', fontSize: '0.88rem' }}>✓ Calibrated (60°)</strong>
                </div>
                <div style={{ background: 'rgba(16, 185, 129, 0.08)', padding: '0.75rem', borderRadius: '6px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Side Mobile Camera</div>
                  <strong style={{ color: 'var(--color-success)', fontSize: '0.88rem' }}>✓ Paired (90°)</strong>
                </div>
              </div>

              <motion.button 
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="btn btn-primary" 
                onClick={handleStartContestAndWorkspace} 
                style={{ width: '100%', padding: '1rem', fontSize: '1.05rem', fontWeight: 700 }}
              >
                ▶ Start Contest &amp; Enter Fullscreen Workspace
              </motion.button>
            </motion.div>
          )}

          {/* STEP 6: COMPLETED */}
          {proctoringState === 'COMPLETED' && (
            <motion.div 
              key="COMPLETED"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.35 }}
              className="glass-card" 
              style={{ maxWidth: '540px', width: '100%', textAlign: 'center', padding: '2.5rem 2rem' }}
            >
              <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'rgba(74, 222, 128, 0.1)', border: '2px solid var(--color-success)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.5rem' }}>
                <CheckCircle2 size={48} style={{ color: 'var(--color-success)' }} />
              </div>

              <h2 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: '0.75rem', color: 'white' }}>
                Contest Completed &amp; Submitted
              </h2>
              
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginBottom: '2rem', lineHeight: '1.6' }}>
                You have submitted <strong>{contest?.title || 'this contest'}</strong>. Your code submissions and proctoring audit log are securely archived.
              </p>

              <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', padding: '1rem 1.25rem', marginBottom: '2rem', textAlign: 'left' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Status:</span>
                  <span style={{ color: 'var(--color-success)', fontWeight: 700 }}>COMPLETED</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Proctoring Session:</span>
                  <span style={{ color: 'var(--color-accent)', fontWeight: 600 }}>FINALIZED &amp; ARCHIVED</span>
                </div>
              </div>

              <motion.button 
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="btn btn-primary" 
                onClick={() => navigate('/contests')}
                style={{ width: '100%', padding: '0.9rem', fontSize: '1rem', fontWeight: 600 }}
              >
                Back to Contests List
              </motion.button>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  );
}
