import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { 
  CalendarRange, ShieldAlert, ShieldCheck, Monitor, Smartphone, 
  RefreshCw, Eye, User2, Trophy, Star, 
  AlertTriangle, CheckCircle2, HelpCircle, ArrowUpDown, Search, 
  Sparkles, TrendingUp, Info, Check, X, Edit3, RotateCcw, Play, Calculator, Code2,
  ArrowLeft, BarChart3
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../utils/api';
import AdminProctoringDetails from './AdminProctoringDetails';
import { ContestAnalytics } from './ProctoringCharts';
import { toast } from '../context/ToastContext';

const DEFAULT_FORMULA = 'contestScore * Math.max(0, (1 - riskScore / 100))';

const FORMULA_PRESETS = [
  {
    id: 'standard',
    name: 'Standard Linear (Default)',
    description: 'Score × (1 - Risk/100). Linear proportional deduction based on risk percentage.',
    formula: 'contestScore * Math.max(0, (1 - riskScore / 100))'
  },
  {
    id: 'grace_buffer',
    name: 'Grace Buffer (Clean < 20%)',
    description: 'No penalty if Risk < 20%. Smooth scaled penalty for Risk between 20% and 100%.',
    formula: 'riskScore < 20 ? contestScore : contestScore * Math.max(0, 1 - (riskScore - 20) / 80)'
  },
  {
    id: 'strict_quadratic',
    name: 'Strict Quadratic Penalty',
    description: 'Severe exponential penalty: Score × (1 - (Risk/100)²). Rapid drop for moderate/high risk.',
    formula: 'contestScore * Math.max(0, 1 - Math.pow(riskScore / 100, 2))'
  },
  {
    id: 'zero_tolerance',
    name: 'Zero Tolerance (Cutoff ≥ 50%)',
    description: 'Instant 0 effective score if Risk ≥ 50% (Disqualification threshold), else linear deduction.',
    formula: 'riskScore >= 50 ? 0 : contestScore * Math.max(0, 1 - riskScore / 100)'
  },
  {
    id: 'double_penalty',
    name: 'Aggressive 2x Penalty',
    description: 'Double penalty factor: Score - (Score × (Risk/50)). Drops to 0 at 50% risk.',
    formula: 'Math.max(0, contestScore - (contestScore * (riskScore / 50)))'
  }
];

export default function AdminProctoringDashboard() {
  const navigate = useNavigate();
  const { contestId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const [contests, setContests] = useState([]);
  const [selectedContest, setSelectedContest] = useState(null);
  const activeTab = searchParams.get('tab') || 'rankings'; // 'rankings' | 'formula' | 'analytics'
  const setActiveTab = (tab) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    }, { replace: true });
  };
  const [students, setStudents] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [polling, setPolling] = useState(false);

  // Custom Formula State
  const [customFormula, setCustomFormula] = useState(() => {
    return localStorage.getItem('smart_contest_custom_formula') || DEFAULT_FORMULA;
  });
  const [formulaInput, setFormulaInput] = useState(customFormula);
  const [formulaError, setFormulaError] = useState('');
  const [formulaSuccess, setFormulaSuccess] = useState('');

  // Interactive Test Calculator in Modal
  const [testContestScore, setTestContestScore] = useState(300);
  const [testRiskScore, setTestRiskScore] = useState(25);

  // Filters and Sorting
  const [activeStageFilter, setActiveStageFilter] = useState('ALL'); // 'ALL' | 'VERIFIED' | 'UNDER_REVIEW' | 'HIGH_RISK'
  const [sortBy, setSortBy] = useState('COMPOSITE_RANK'); // 'COMPOSITE_RANK' | 'CONTEST_SCORE' | 'EFFECTIVE_SCORE' | 'RISK_HIGH' | 'RISK_LOW'
  const [searchQuery, setSearchQuery] = useState('');
  const [showLogicModal, setShowLogicModal] = useState(false);

  useEffect(() => {
    fetchContests();
  }, []);

  // Sync selected contest from URL parameter
  useEffect(() => {
    if (contestId && contests.length > 0) {
      const match = contests.find(c => String(c.id) === String(contestId));
      if (match) {
        setSelectedContest(match);
      }
    } else if (!contestId) {
      setSelectedContest(null);
      setStudents([]);
    }
  }, [contestId, contests]);

  // Polling students for active contest
  useEffect(() => {
    const currentContestId = contestId || selectedContest?.id;
    let interval;
    if (currentContestId && !selectedSessionId) {
      fetchStudents(currentContestId);
      // Poll student list status every 4 seconds to show live updates
      interval = setInterval(() => {
        fetchStudents(currentContestId, true);
      }, 4000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [contestId, selectedContest?.id, selectedSessionId]);

  const fetchContests = async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/contests');
      const sorted = Array.isArray(res.data)
        ? [...res.data].sort((a, b) => (b.id || 0) - (a.id || 0) || new Date(b.startTime || 0) - new Date(a.startTime || 0))
        : [];
      setContests(sorted);
    } catch (err) {
      setError('Failed to load contests');
    } finally {
      setLoading(false);
    }
  };

  const fetchStudents = async (contestId, silent = false) => {
    try {
      if (!silent) setPolling(true);
      const res = await api.get(`/api/proctoring/admin/sessions/contest/${contestId}`);
      setStudents(res.data);
    } catch (err) {
      console.error('Failed to load student proctoring sessions:', err);
    } finally {
      setPolling(false);
    }
  };

  // Safe formula evaluator
  const evaluateScore = (formulaStr, contestScore, riskScore) => {
    try {
      const cs = Number(contestScore) || 0;
      const rs = Number(riskScore) || 0;
      const fn = new Function('contestScore', 'riskScore', 'Math', `
        try {
          return (${formulaStr});
        } catch(e) {
          return contestScore * Math.max(0, (1 - riskScore / 100));
        }
      `);
      const val = fn(cs, rs, Math);
      if (isNaN(val) || val === null || val === undefined) {
        return Math.max(0, Math.round(cs * (1 - rs / 100) * 10) / 10);
      }
      return Math.max(0, Math.round(Number(val) * 10) / 10);
    } catch (err) {
      return Math.max(0, Math.round((Number(contestScore) || 0) * (1 - (Number(riskScore) || 0) / 100) * 10) / 10);
    }
  };

  // Apply custom formula to recalculate students and composite ranks
  const processedStudents = useMemo(() => {
    if (!students || students.length === 0) return [];

    // 1. Recalculate effectiveScore for all students
    const withUpdatedEffective = students.map(st => {
      const eff = evaluateScore(customFormula, st.contestScore, st.finalRiskScore);
      return {
        ...st,
        effectiveScore: eff
      };
    });

    // 2. Comparator for composite ranking
    const compositeComparator = (a, b) => {
      // Stage precedence: VERIFIED (1) > UNDER_REVIEW (2) > HIGH_RISK (3)
      const stageA = a.integrityStage === 'VERIFIED' ? 1 : (a.integrityStage === 'UNDER_REVIEW' ? 2 : 3);
      const stageB = b.integrityStage === 'VERIFIED' ? 1 : (b.integrityStage === 'UNDER_REVIEW' ? 2 : 3);
      if (stageA !== stageB) return stageA - stageB;

      // Effective score desc
      if ((b.effectiveScore || 0) !== (a.effectiveScore || 0)) {
        return (b.effectiveScore || 0) - (a.effectiveScore || 0);
      }

      // Raw contest score desc
      if ((b.contestScore || 0) !== (a.contestScore || 0)) {
        return (b.contestScore || 0) - (a.contestScore || 0);
      }

      // Problems solved desc
      if ((b.problemsSolved || 0) !== (a.problemsSolved || 0)) {
        return (b.problemsSolved || 0) - (a.problemsSolved || 0);
      }

      // Violations count asc
      if ((a.violationsCount || 0) !== (b.violationsCount || 0)) {
        return (a.violationsCount || 0) - (b.violationsCount || 0);
      }

      // Risk score asc
      if ((a.finalRiskScore || 0) !== (b.finalRiskScore || 0)) {
        return (a.finalRiskScore || 0) - (b.finalRiskScore || 0);
      }

      return (a.studentUsername || '').localeCompare(b.studentUsername || '');
    };

    // 3. Sort and assign compositeRank
    const compositeSorted = [...withUpdatedEffective].sort(compositeComparator);
    const withRanks = compositeSorted.map((st, idx) => ({
      ...st,
      compositeRank: idx + 1
    }));

    // 4. Assign stageRank
    const stageGroups = {};
    withRanks.forEach(st => {
      const stage = st.integrityStage || 'VERIFIED';
      if (!stageGroups[stage]) stageGroups[stage] = [];
      stageGroups[stage].push(st);
    });

    Object.keys(stageGroups).forEach(stage => {
      stageGroups[stage].forEach((st, idx) => {
        st.stageRank = idx + 1;
      });
    });

    return withRanks;
  }, [students, customFormula]);

  // Stage Metrics computation
  const stageMetrics = useMemo(() => {
    const verified = processedStudents.filter(s => s.integrityStage === 'VERIFIED');
    const underReview = processedStudents.filter(s => s.integrityStage === 'UNDER_REVIEW');
    const highRisk = processedStudents.filter(s => s.integrityStage === 'HIGH_RISK');

    const avgVerifiedRisk = verified.length > 0 
      ? Math.round(verified.reduce((acc, s) => acc + (s.finalRiskScore || 0), 0) / verified.length) 
      : 0;

    const avgReviewRisk = underReview.length > 0 
      ? Math.round(underReview.reduce((acc, s) => acc + (s.finalRiskScore || 0), 0) / underReview.length) 
      : 0;

    const avgHighRisk = highRisk.length > 0 
      ? Math.round(highRisk.reduce((acc, s) => acc + (s.finalRiskScore || 0), 0) / highRisk.length) 
      : 0;

    return {
      verifiedCount: verified.length,
      underReviewCount: underReview.length,
      highRiskCount: highRisk.length,
      avgVerifiedRisk,
      avgReviewRisk,
      avgHighRisk,
      totalCount: processedStudents.length
    };
  }, [processedStudents]);

  // Filtered & Sorted Students
  const displayedStudents = useMemo(() => {
    let result = [...processedStudents];

    // Stage filtering
    if (activeStageFilter !== 'ALL') {
      result = result.filter(s => s.integrityStage === activeStageFilter);
    }

    // Search query filtering
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(s => s.studentUsername?.toLowerCase().includes(q));
    }

    // Sorting
    result.sort((a, b) => {
      switch (sortBy) {
        case 'CONTEST_SCORE':
          return (b.contestScore || 0) - (a.contestScore || 0);
        case 'EFFECTIVE_SCORE':
          return (b.effectiveScore || 0) - (a.effectiveScore || 0);
        case 'RISK_HIGH':
          return (b.finalRiskScore || 0) - (a.finalRiskScore || 0);
        case 'RISK_LOW':
          return (a.finalRiskScore || 0) - (b.finalRiskScore || 0);
        case 'COMPOSITE_RANK':
        default:
          return (a.compositeRank || 9999) - (b.compositeRank || 9999);
      }
    });

    return result;
  }, [processedStudents, activeStageFilter, searchQuery, sortBy]);

  // Handle formula save & validation
  const handleSaveFormula = () => {
    setFormulaError('');
    setFormulaSuccess('');

    try {
      // Validate by testing evaluation
      const testVal = evaluateScore(formulaInput, 100, 20);
      if (typeof testVal !== 'number' || isNaN(testVal)) {
        throw new Error('Formula must return a numeric value.');
      }

      setCustomFormula(formulaInput);
      localStorage.setItem('smart_contest_custom_formula', formulaInput);
      setFormulaSuccess('✓ Formula successfully applied and live rankings updated!');
      toast.success('Custom scoring formula applied! Composite rankings updated.');
      setTimeout(() => setFormulaSuccess(''), 4000);
    } catch (err) {
      setFormulaError('Invalid formula syntax. Ensure valid JS expressions with contestScore and riskScore.');
      toast.error('Invalid formula syntax. Ensure valid JS expression.');
    }
  };

  const handleResetFormula = () => {
    setFormulaInput(DEFAULT_FORMULA);
    setCustomFormula(DEFAULT_FORMULA);
    localStorage.removeItem('smart_contest_custom_formula');
    setFormulaError('');
    setFormulaSuccess('✓ Restored default formula: Contest Score × (1 - Risk/100)');
    toast.info('Restored standard linear score formula.');
    setTimeout(() => setFormulaSuccess(''), 4000);
  };

  const handleApplyPreset = (presetFormula) => {
    setFormulaInput(presetFormula);
    setFormulaError('');
  };

  const insertVariable = (varName) => {
    setFormulaInput(prev => prev + ' ' + varName);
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

  const getAiStatusColor = (aiStatus) => {
    switch (aiStatus?.toUpperCase()) {
      case 'HIGH_RISK': return 'var(--color-danger)';
      case 'SUSPICIOUS': return 'var(--color-warning)';
      case 'CLEAR': return 'var(--color-success)';
      default: return 'var(--text-secondary)';
    }
  };

  const getStageBadge = (stage) => {
    switch (stage) {
      case 'VERIFIED':
        return {
          label: 'Stage 1: Verified',
          color: '#34d399',
          bg: 'rgba(16, 185, 129, 0.12)',
          border: 'rgba(16, 185, 129, 0.3)',
          icon: ShieldCheck
        };
      case 'UNDER_REVIEW':
        return {
          label: 'Stage 2: Under Review',
          color: '#fbbf24',
          bg: 'rgba(245, 158, 11, 0.12)',
          border: 'rgba(245, 158, 11, 0.3)',
          icon: AlertTriangle
        };
      case 'HIGH_RISK':
        return {
          label: 'Stage 3: High Risk',
          color: '#f87171',
          bg: 'rgba(239, 68, 68, 0.12)',
          border: 'rgba(239, 68, 68, 0.3)',
          icon: ShieldAlert
        };
      default:
        return {
          label: 'Stage: Pending',
          color: '#9ca3af',
          bg: 'rgba(156, 163, 175, 0.12)',
          border: 'rgba(156, 163, 175, 0.3)',
          icon: HelpCircle
        };
    }
  };

  const getRankMedal = (rank) => {
    if (rank === 1) return { text: '#1 🥇', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.2)' };
    if (rank === 2) return { text: '#2 🥈', color: '#e2e8f0', bg: 'rgba(226, 232, 240, 0.2)' };
    if (rank === 3) return { text: '#3 🥉', color: '#f97316', bg: 'rgba(249, 115, 22, 0.2)' };
    return { text: `#${rank}`, color: 'var(--text-secondary)', bg: 'rgba(255, 255, 255, 0.05)' };
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4rem', fontSize: '1.2rem', color: 'var(--text-secondary)' }}>
        <RefreshCw className="spinner" style={{ animation: 'spin 1.5s linear infinite', marginRight: '0.5rem' }} />
        Loading proctoring records...
      </div>
    );
  }

  if (selectedSessionId) {
    return (
      <AdminProctoringDetails 
        sessionId={selectedSessionId} 
        onBack={() => setSelectedSessionId(null)} 
      />
    );
  }

  const isCustomFormulaActive = customFormula !== DEFAULT_FORMULA;
  const activeContest = selectedContest || (contestId ? contests.find(c => String(c.id) === String(contestId)) : null);

  // View 1: Contest List when no contest is selected
  if (!activeContest) {
    return (
      <motion.div 
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
      >
        <div className="glass-card" style={{ padding: '1.75rem', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 0, right: 0, width: '280px', height: '100%', background: 'radial-gradient(circle at top right, rgba(99, 102, 241, 0.15), transparent 70%)', pointerEvents: 'none' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', position: 'relative', zIndex: 1 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.2), rgba(99, 102, 241, 0.2))', border: '1px solid rgba(6, 182, 212, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CalendarRange size={22} style={{ color: 'var(--color-primary)' }} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em', color: 'white' }}>
                    Contest Proctoring Central
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: '0.25rem 0 0 0' }}>
                    Select an active contest to inspect synchronized multi-angle camera feeds, monitor live anti-cheat telemetry, and configure risk deduction matrices.
                  </p>
                </div>
              </div>
            </div>

            {isCustomFormulaActive && (
              <span className="badge" style={{ background: 'rgba(168, 85, 247, 0.18)', color: '#c084fc', border: '1px solid rgba(168, 85, 247, 0.4)', fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', padding: '0.35rem 0.75rem', borderRadius: '20px' }}>
                <Sparkles size={14} /> Custom Scoring Formula Active
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.25rem' }}>
          {contests.length === 0 ? (
            <div className="glass-card" style={{ padding: '3.5rem', textAlign: 'center', color: 'var(--text-secondary)', gridColumn: '1 / -1' }}>
              <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📋</div>
              <div style={{ fontWeight: 600, color: 'white', marginBottom: '0.25rem' }}>No Active Contests Found</div>
              <div>Create a contest from the Admin panel to begin automated proctoring and integrity audits.</div>
            </div>
          ) : (
            contests.map((c, idx) => {
              const isLive = c.status === 'LIVE' || c.status === 'ACTIVE';
              return (
                <motion.div 
                  key={c.id} 
                  className="glass-card"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05, duration: 0.3 }}
                  whileHover={{ y: -5, borderColor: isLive ? 'rgba(74, 222, 128, 0.6)' : 'rgba(99, 102, 241, 0.5)', boxShadow: isLive ? '0 12px 30px rgba(74, 222, 128, 0.15)' : '0 12px 30px rgba(99, 102, 241, 0.12)' }}
                  onClick={() => {
                    setSelectedContest(c);
                    setStudents([]);
                    navigate(`/admin/proctoring/${c.id}`);
                  }}
                  style={{
                    padding: '1.5rem',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    border: isLive ? '1px solid rgba(74, 222, 128, 0.4)' : '1px solid var(--border-color)',
                    borderRadius: '14px',
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                >
                  {isLive && (
                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: 'linear-gradient(90deg, #10b981, #06b6d4)' }} />
                  )}

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                      <span className={`badge ${isLive ? 'badge-live' : ''}`} style={{ fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        {isLive && <span className="status-dot-emerald" />}
                        {c.status || 'SCHEDULED'}
                      </span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontFamily: 'JetBrains Mono, monospace' }}>
                        ID #{c.id}
                      </span>
                    </div>

                    <h4 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem', color: 'white', letterSpacing: '-0.01em' }}>
                      {c.title}
                    </h4>

                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.25rem', lineHeight: '1.5' }}>
                      {c.description ? (c.description.length > 115 ? c.description.substring(0, 115) + '...' : c.description) : 'Dual-camera multi-modal proctored coding competition.'}
                    </p>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)', borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem', marginBottom: '1rem' }}>
                      <span>Duration: <strong style={{ color: 'white' }}>{c.duration || 60} min</strong></span>
                      <span>Problems: <strong style={{ color: 'white' }}>{c.problemCount || '—'}</strong></span>
                    </div>

                    <button 
                      className="btn btn-primary"
                      style={{ width: '100%', padding: '0.7rem', fontSize: '0.88rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', borderRadius: '8px' }}
                    >
                      <Eye size={16} /> Open Proctoring &amp; Rankings
                    </button>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>
      </motion.div>
    );
  }

  // View 2: Contest Overview with Tab Switcher (Rankings vs Formula Preview)
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
    >
      
      {/* Contest Overview Header & Tab Bar */}
      <div className="glass-card" style={{ padding: '1.25rem 1.5rem', position: 'relative' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button 
              className="btn btn-secondary" 
              onClick={() => {
                setSelectedContest(null);
                setStudents([]);
                navigate('/admin/proctoring');
              }}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.45rem 0.85rem', fontSize: '0.85rem', borderRadius: '8px' }}
            >
              <ArrowLeft size={16} /> Back to Contests
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0, color: 'white' }}>
                  {activeContest?.title}
                </h3>
                <span className="badge badge-live" style={{ fontSize: '0.68rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span className="status-dot-emerald" /> {activeContest?.status || 'LIVE'}
                </span>
              </div>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Duration: {activeContest?.duration || 60}m • <strong>{processedStudents.length}</strong> candidate sessions audited
              </span>
            </div>
          </div>

          {/* Tab Switcher */}
          <div style={{ display: 'flex', background: 'rgba(15, 23, 42, 0.7)', padding: '5px', borderRadius: '10px', border: '1px solid var(--border-color)', gap: '4px' }}>
            <button
              onClick={() => setActiveTab('rankings')}
              className={`btn ${activeTab === 'rankings' ? 'btn-primary' : ''}`}
              style={{
                padding: '0.45rem 1rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                background: activeTab === 'rankings' ? 'linear-gradient(135deg, #06b6d4, #3b82f6)' : 'transparent',
                border: 'none',
                color: activeTab === 'rankings' ? 'white' : 'var(--text-secondary)',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease'
              }}
            >
              <Trophy size={15} /> Student Rankings &amp; Scores
            </button>
            <button
              onClick={() => setActiveTab('formula')}
              className={`btn ${activeTab === 'formula' ? 'btn-primary' : ''}`}
              style={{
                padding: '0.45rem 1rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                background: activeTab === 'formula' ? 'linear-gradient(135deg, #8b5cf6, #ec4899)' : 'transparent',
                border: 'none',
                color: activeTab === 'formula' ? 'white' : 'var(--text-secondary)',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease'
              }}
            >
              <Calculator size={15} /> Risk Formula &amp; Scoring Preview
            </button>
            <button
              onClick={() => setActiveTab('analytics')}
              className={`btn ${activeTab === 'analytics' ? 'btn-primary' : ''}`}
              style={{
                padding: '0.45rem 1rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                background: activeTab === 'analytics' ? 'linear-gradient(135deg, #10b981, #06b6d4)' : 'transparent',
                border: 'none',
                color: activeTab === 'analytics' ? 'white' : 'var(--text-secondary)',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease'
              }}
            >
              <BarChart3 size={15} /> Contest Analytics
            </button>
          </div>

        </div>
      </div>

      {/* Tab 1 Content: Student Rankings & Proctoring Feed */}
      {activeTab === 'rankings' && (
        <>
          {/* Stage Hero Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.25rem' }}>
            
            {/* Stage 1: Verified */}
            <motion.div 
              className="glass-card" 
              whileHover={{ y: -3, scale: 1.01 }}
              transition={{ duration: 0.2 }}
              onClick={() => setActiveStageFilter(activeStageFilter === 'VERIFIED' ? 'ALL' : 'VERIFIED')}
              style={{ 
                padding: '1.35rem', 
                cursor: 'pointer',
                border: activeStageFilter === 'VERIFIED' ? '2px solid #10b981' : '1px solid rgba(16, 185, 129, 0.25)',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(13, 16, 26, 0.8) 100%)',
                boxShadow: activeStageFilter === 'VERIFIED' ? '0 0 25px rgba(16, 185, 129, 0.25)' : 'none',
                borderRadius: '12px',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: '#10b981' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontSize: '0.85rem', fontWeight: 800, letterSpacing: '0.04em' }}>
                    <ShieldCheck size={18} /> STAGE 1: VERIFIED
                  </div>
                  <div style={{ fontSize: '2.1rem', fontWeight: 900, color: 'white', marginTop: '0.35rem', lineHeight: 1 }}>
                    {stageMetrics.verifiedCount} <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>candidates</span>
                  </div>
                </div>
                <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.4)', fontSize: '0.75rem', fontWeight: 800, padding: '0.2rem 0.55rem', borderRadius: '12px' }}>
                  Risk &lt; 20%
                </span>
              </div>
              <div style={{ marginTop: '0.85rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Avg Risk: <strong style={{ color: '#34d399' }}>{stageMetrics.avgVerifiedRisk}%</strong> • Official contenders
              </div>
            </motion.div>

            {/* Stage 2: Under Review */}
            <motion.div 
              className="glass-card" 
              whileHover={{ y: -3, scale: 1.01 }}
              transition={{ duration: 0.2 }}
              onClick={() => setActiveStageFilter(activeStageFilter === 'UNDER_REVIEW' ? 'ALL' : 'UNDER_REVIEW')}
              style={{ 
                padding: '1.35rem', 
                cursor: 'pointer',
                border: activeStageFilter === 'UNDER_REVIEW' ? '2px solid #f59e0b' : '1px solid rgba(245, 158, 11, 0.25)',
                background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(13, 16, 26, 0.8) 100%)',
                boxShadow: activeStageFilter === 'UNDER_REVIEW' ? '0 0 25px rgba(245, 158, 11, 0.25)' : 'none',
                borderRadius: '12px',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: '#f59e0b' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#fbbf24', fontSize: '0.85rem', fontWeight: 800, letterSpacing: '0.04em' }}>
                    <AlertTriangle size={18} /> STAGE 2: UNDER REVIEW
                  </div>
                  <div style={{ fontSize: '2.1rem', fontWeight: 900, color: 'white', marginTop: '0.35rem', lineHeight: 1 }}>
                    {stageMetrics.underReviewCount} <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>candidates</span>
                  </div>
                </div>
                <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.4)', fontSize: '0.75rem', fontWeight: 800, padding: '0.2rem 0.55rem', borderRadius: '12px' }}>
                  Risk 20-49%
                </span>
              </div>
              <div style={{ marginTop: '0.85rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Avg Risk: <strong style={{ color: '#fbbf24' }}>{stageMetrics.avgReviewRisk}%</strong> • Minor anomalies detected
              </div>
            </motion.div>

            {/* Stage 3: High Risk */}
            <motion.div 
              className="glass-card" 
              whileHover={{ y: -3, scale: 1.01 }}
              transition={{ duration: 0.2 }}
              onClick={() => setActiveStageFilter(activeStageFilter === 'HIGH_RISK' ? 'ALL' : 'HIGH_RISK')}
              style={{ 
                padding: '1.35rem', 
                cursor: 'pointer',
                border: activeStageFilter === 'HIGH_RISK' ? '2px solid #ef4444' : '1px solid rgba(239, 68, 68, 0.25)',
                background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.1) 0%, rgba(13, 16, 26, 0.8) 100%)',
                boxShadow: activeStageFilter === 'HIGH_RISK' ? '0 0 25px rgba(239, 68, 68, 0.25)' : 'none',
                borderRadius: '12px',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: '#ef4444' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#f87171', fontSize: '0.85rem', fontWeight: 800, letterSpacing: '0.04em' }}>
                    <ShieldAlert size={18} /> STAGE 3: HIGH RISK
                  </div>
                  <div style={{ fontSize: '2.1rem', fontWeight: 900, color: 'white', marginTop: '0.35rem', lineHeight: 1 }}>
                    {stageMetrics.highRiskCount} <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>candidates</span>
                  </div>
                </div>
                <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.4)', fontSize: '0.75rem', fontWeight: 800, padding: '0.2rem 0.55rem', borderRadius: '12px' }}>
                  Risk ≥ 50%
                </span>
              </div>
              <div style={{ marginTop: '0.85rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Avg Risk: <strong style={{ color: '#f87171' }}>{stageMetrics.avgHighRisk}%</strong> • Severe violations flagged
              </div>
            </motion.div>

          </div>

          {/* Main Feed Container */}
          <div className="glass-card" style={{ padding: '1.5rem', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
            
            {/* Toolbar: Search, Stage Filter Tabs & Sort Selection */}
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1.25rem' }}>
              
              {/* Title & Live Status */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h4 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'white', letterSpacing: '-0.01em' }}>
                    Ranked Live Telemetry: {activeContest?.title}
                  </h4>
                  <span className="badge badge-live" style={{ fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span className="status-dot-emerald" /> LIVE 4s
                  </span>
                </div>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Displaying {displayedStudents.length} of {processedStudents.length} candidate sessions in real-time integrity ranking
                </span>
              </div>

              {/* Action Controls */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
                
                {/* Search Input */}
                <div style={{ position: 'relative', minWidth: '200px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                  <input
                    type="text"
                    placeholder="Search candidate..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      padding: '0.5rem 0.85rem 0.5rem 2.2rem',
                      fontSize: '0.85rem',
                      background: 'rgba(15, 23, 42, 0.8)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      color: 'white',
                      outline: 'none',
                      width: '100%',
                      transition: 'border-color 0.2s ease, box-shadow 0.2s ease'
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = 'rgba(6, 182, 212, 0.6)';
                      e.target.style.boxShadow = '0 0 10px rgba(6, 182, 212, 0.2)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = 'var(--border-color)';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                  {searchQuery && (
                    <X size={14} onClick={() => setSearchQuery('')} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', color: 'var(--text-secondary)' }} />
                  )}
                </div>

                {/* Sort Dropdown */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ArrowUpDown size={14} style={{ color: 'var(--text-secondary)' }} />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    style={{
                      background: 'rgba(15, 23, 42, 0.8)',
                      border: '1px solid var(--border-color)',
                      color: 'white',
                      padding: '0.5rem 0.85rem',
                      borderRadius: '8px',
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      outline: 'none'
                    }}
                  >
                    <option value="COMPOSITE_RANK">Sort: Composite Rank (Score + Risk)</option>
                    <option value="CONTEST_SCORE">Sort: Raw Contest Score</option>
                    <option value="EFFECTIVE_SCORE">Sort: Effective (Verified) Score</option>
                    <option value="RISK_HIGH">Sort: Highest Risk Score First</option>
                    <option value="RISK_LOW">Sort: Lowest Risk Score First</option>
                  </select>
                </div>

                {polling && (
                  <RefreshCw className="spinner" size={14} style={{ animation: 'spin 1.5s linear infinite', color: 'var(--color-primary)' }} />
                )}
              </div>

            </div>

            {/* Stage Filter Tab Buttons */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
              <button
                onClick={() => setActiveStageFilter('ALL')}
                className={`btn ${activeStageFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '0.4rem 0.85rem', fontSize: '0.82rem', borderRadius: '8px', fontWeight: 600 }}
              >
                All Ranked ({stageMetrics.totalCount})
              </button>
              <button
                onClick={() => setActiveStageFilter('VERIFIED')}
                className="btn"
                style={{
                  padding: '0.4rem 0.85rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                  background: activeStageFilter === 'VERIFIED' ? 'rgba(16, 185, 129, 0.25)' : 'rgba(255, 255, 255, 0.03)',
                  border: `1px solid ${activeStageFilter === 'VERIFIED' ? '#10b981' : 'var(--border-color)'}`,
                  color: activeStageFilter === 'VERIFIED' ? '#34d399' : 'var(--text-secondary)'
                }}
              >
                🟢 Stage 1: Verified ({stageMetrics.verifiedCount})
              </button>
              <button
                onClick={() => setActiveStageFilter('UNDER_REVIEW')}
                className="btn"
                style={{
                  padding: '0.4rem 0.85rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                  background: activeStageFilter === 'UNDER_REVIEW' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255, 255, 255, 0.03)',
                  border: `1px solid ${activeStageFilter === 'UNDER_REVIEW' ? '#f59e0b' : 'var(--border-color)'}`,
                  color: activeStageFilter === 'UNDER_REVIEW' ? '#fbbf24' : 'var(--text-secondary)'
                }}
              >
                🟡 Stage 2: Under Review ({stageMetrics.underReviewCount})
              </button>
              <button
                onClick={() => setActiveStageFilter('HIGH_RISK')}
                className="btn"
                style={{
                  padding: '0.4rem 0.85rem',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                  background: activeStageFilter === 'HIGH_RISK' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(255, 255, 255, 0.03)',
                  border: `1px solid ${activeStageFilter === 'HIGH_RISK' ? '#ef4444' : 'var(--border-color)'}`,
                  color: activeStageFilter === 'HIGH_RISK' ? '#f87171' : 'var(--text-secondary)'
                }}
              >
                🔴 Stage 3: High Risk ({stageMetrics.highRiskCount})
              </button>
            </div>

            {/* Candidates Ranked Table */}
            {displayedStudents.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '3.5rem' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🔍</div>
                <div style={{ fontWeight: 600, color: 'white' }}>No candidates found</div>
                <div style={{ fontSize: '0.85rem' }}>No student submissions match the active search or stage filter.</div>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', fontWeight: 700, textTransform: 'uppercase', fontSize: '0.75rem', letterSpacing: '0.05em' }}>
                      <th style={{ padding: '0.85rem 0.75rem', width: '70px', textAlign: 'center' }}>Rank</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Candidate &amp; Stage</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Contest Score</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Risk Score</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Effective Score</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>Violations</th>
                      <th style={{ padding: '0.85rem 1rem' }}>Proctoring State &amp; Quota</th>
                      <th style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>Audit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedStudents.map((st) => {
                      const medal = getRankMedal(st.compositeRank || 99);
                      const stageBadge = getStageBadge(st.integrityStage);
                      const StageIcon = stageBadge.icon;
                      const penalty = (st.contestScore || 0) - (st.effectiveScore || 0);

                      return (
                        <tr 
                          key={st.sessionId} 
                          style={{ 
                            borderBottom: '1px solid rgba(255,255,255,0.04)', 
                            verticalAlign: 'middle',
                            background: st.compositeRank === 1 ? 'linear-gradient(90deg, rgba(245, 158, 11, 0.06), transparent)' : undefined,
                            transition: 'background 0.2s ease'
                          }}
                        >
                          
                          {/* Rank Medal / Badge */}
                          <td style={{ padding: '0.95rem 0.75rem', textAlign: 'center' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                              <span style={{ 
                                display: 'inline-flex', 
                                alignItems: 'center', 
                                justifyContent: 'center', 
                                minWidth: '34px', 
                                height: '34px', 
                                borderRadius: '50%',
                                background: medal.bg,
                                color: medal.color,
                                fontWeight: 800,
                                fontSize: '0.85rem',
                                padding: '0 4px',
                                border: st.compositeRank === 1 ? '1px solid rgba(245, 158, 11, 0.5)' : 'none',
                                boxShadow: st.compositeRank === 1 ? '0 0 10px rgba(245, 158, 11, 0.3)' : 'none'
                              }}>
                                {medal.text}
                              </span>
                              {st.stageRank && (
                                <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                                  #{st.stageRank} in stage
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Candidate & Stage Tier */}
                          <td style={{ padding: '0.95rem 1rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                              <div style={{ fontWeight: 700, color: 'white', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.95rem' }}>
                                <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: 'rgba(99, 102, 241, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#818cf8', fontSize: '0.75rem', fontWeight: 800 }}>
                                  {st.studentUsername ? st.studentUsername.charAt(0).toUpperCase() : 'U'}
                                </div>
                                <span>{st.studentUsername}</span>
                                {st.compositeRank === 1 && <Star size={14} style={{ color: '#fbbf24', fill: '#fbbf24' }} />}
                              </div>

                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', width: 'fit-content' }}>
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  padding: '0.2rem 0.55rem',
                                  borderRadius: '12px',
                                  color: stageBadge.color,
                                  background: stageBadge.bg,
                                  border: `1px solid ${stageBadge.border}`
                                }}>
                                  <StageIcon size={12} /> {stageBadge.label}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Contest Score */}
                          <td style={{ padding: '0.95rem 1rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                              <strong style={{ fontSize: '1.1rem', color: 'var(--color-primary)', fontWeight: 800 }}>
                                {st.contestScore ?? 0} pts
                              </strong>
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                {st.problemsSolved ?? 0} solved • Rank #{st.contestRank || '-'}
                              </span>
                            </div>
                          </td>

                          {/* Risk Score + Meter Bar */}
                          <td style={{ padding: '0.95rem 1rem', minWidth: '150px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <strong style={{ fontSize: '0.95rem', color: getAiStatusColor(st.aiStatus), fontWeight: 800 }}>
                                  {Math.round(st.finalRiskScore ?? 0)}%
                                </strong>
                                <span style={{ 
                                  color: getAiStatusColor(st.aiStatus), 
                                  fontSize: '0.72rem', 
                                  fontWeight: 800 
                                }}>
                                  {(st.aiStatus || 'PENDING').replace('_', ' ')}
                                </span>
                              </div>

                              {/* Progress bar */}
                              <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                                <div style={{ 
                                  width: `${Math.min(100, Math.max(0, st.finalRiskScore || 0))}%`, 
                                  height: '100%', 
                                  background: (st.finalRiskScore || 0) >= 50 
                                    ? 'linear-gradient(90deg, #f59e0b, #ef4444)' 
                                    : (st.finalRiskScore || 0) >= 20 
                                      ? 'linear-gradient(90deg, #10b981, #f59e0b)' 
                                      : 'linear-gradient(90deg, #06b6d4, #10b981)',
                                  transition: 'width 0.4s ease',
                                  borderRadius: '3px'
                                }} />
                              </div>
                            </div>
                          </td>

                          {/* Effective Score (Integrity-Adjusted) */}
                          <td style={{ padding: '0.95rem 1rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                              <strong style={{ fontSize: '1.1rem', color: (st.effectiveScore || 0) === (st.contestScore || 0) ? '#34d399' : '#fbbf24', fontWeight: 800 }}>
                                {st.effectiveScore !== null && st.effectiveScore !== undefined ? st.effectiveScore : (st.contestScore ?? 0)} pts
                              </strong>
                              {penalty > 0 ? (
                                <span style={{ fontSize: '0.72rem', color: 'var(--color-danger)', fontWeight: 700 }}>
                                  -{Math.round(penalty * 10) / 10} pts risk penalty
                                </span>
                              ) : (
                                <span style={{ fontSize: '0.72rem', color: '#34d399', fontWeight: 600 }}>
                                  ✓ 100% verified
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Violations Count */}
                          <td style={{ padding: '0.95rem 1rem', textAlign: 'center' }}>
                            {st.violationsCount > 0 ? (
                              <span style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#f87171', borderRadius: '6px', padding: '0.2rem 0.6rem', fontWeight: 800, fontSize: '0.78rem' }}>
                                🚨 {st.violationsCount} Alert(s)
                              </span>
                            ) : (
                              <span style={{ color: '#34d399', fontSize: '0.82rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                ✓ 0 Clean
                              </span>
                            )}
                          </td>

                          {/* Proctoring Status & Photo Quota */}
                          <td style={{ padding: '0.95rem 1rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <span style={{ color: getStatusColor(st.status), fontWeight: 700, fontSize: '0.82rem' }}>
                                {st.status}
                              </span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                {st.photoCount ?? 0} {st.expectedPhotoCount ? `/ ${st.expectedPhotoCount}` : ''} uploads
                                {st.photoCoveragePercentage !== null && st.photoCoveragePercentage !== undefined && st.expectedPhotoCount > 0 && (
                                  <strong style={{ color: (st.photoCoveragePercentage ?? 100) >= 90 ? '#34d399' : (st.photoCoveragePercentage ?? 100) >= 70 ? '#fbbf24' : '#f87171', marginLeft: '4px' }}>
                                    ({Math.round(st.photoCoveragePercentage)}%)
                                  </strong>
                                )}
                              </span>
                              {(st.missingPhotoPenalty || 0) > 0 && (
                                <span style={{ 
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  background: 'rgba(239, 68, 68, 0.15)', 
                                  border: '1px solid rgba(239, 68, 68, 0.3)', 
                                  color: '#f87171', 
                                  fontSize: '0.68rem', 
                                  fontWeight: 700, 
                                  borderRadius: '4px', 
                                  padding: '0.1rem 0.4rem',
                                  width: 'fit-content'
                                }}>
                                  +{Math.round(st.missingPhotoPenalty)} Quota Risk
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Audit Action */}
                          <td style={{ padding: '0.95rem 1rem', textAlign: 'center' }}>
                            <button 
                              onClick={() => {
                                const cid = activeContest?.id || contestId;
                                navigate(`/admin/proctoring/${cid}/session/${st.sessionId}`);
                              }}
                              className="btn btn-secondary" 
                              style={{ padding: '0.4rem 0.8rem', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', borderRadius: '6px', fontWeight: 600 }}
                            >
                              <Eye size={13} /> Inspect
                            </button>
                          </td>

                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Tab 2 Content: Risk Formula & Calculation Preview */}
      {activeTab === 'formula' && (
        <div className="glass-card" style={{ padding: '2rem', animation: 'fadeIn 0.3s' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Calculator size={24} style={{ color: 'var(--color-accent)' }} />
              <div>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0, color: 'white' }}>
                  Risk Deduction Formula &amp; Calculation Preview
                </h3>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Preview, test in real-time, and customize how anti-cheat risk scores reduce final contest scores.
                </span>
              </div>
            </div>

            <button 
              onClick={handleResetFormula} 
              className="btn btn-secondary" 
              style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '5px' }}
            >
              <RotateCcw size={13} /> Reset to Default
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem', fontSize: '0.9rem', lineHeight: 1.6 }}>
            {/* Interactive Formula Editor Section */}
            <div style={{ background: 'var(--bg-tertiary)', padding: '1.5rem', borderRadius: '8px', border: '1px solid rgba(168, 85, 247, 0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: 'white', fontSize: '1.05rem' }}>
                  <Code2 size={18} style={{ color: 'var(--color-accent)' }} />
                  <span>Effective Score JavaScript Formula</span>
                </div>
              </div>

              {/* Formula Presets */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', fontWeight: 600 }}>Quick Formula Presets:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {FORMULA_PRESETS.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset.formula)}
                      className="btn"
                      style={{
                        padding: '0.4rem 0.75rem',
                        fontSize: '0.8rem',
                        background: formulaInput === preset.formula ? 'rgba(168, 85, 247, 0.25)' : 'rgba(255,255,255,0.05)',
                        border: `1px solid ${formulaInput === preset.formula ? 'var(--color-accent)' : 'rgba(255,255,255,0.1)'}`,
                        color: formulaInput === preset.formula ? '#c084fc' : 'var(--text-secondary)'
                      }}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Formula Text Area */}
              <div style={{ position: 'relative', marginTop: '0.5rem' }}>
                <textarea
                  rows={2}
                  value={formulaInput}
                  onChange={(e) => {
                    setFormulaInput(e.target.value);
                    setFormulaError('');
                    setFormulaSuccess('');
                  }}
                  placeholder="Enter mathematical formula using contestScore and riskScore..."
                  style={{
                    width: '100%',
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '0.95rem',
                    background: '#0f172a',
                    color: '#38bdf8',
                    border: formulaError ? '1px solid var(--color-danger)' : '1px solid var(--border-color)',
                    borderRadius: '6px',
                    padding: '0.85rem',
                    outline: 'none',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* Quick Insert Badges */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginTop: '0.75rem' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Click to Insert:</span>
                <button type="button" onClick={() => insertVariable('contestScore')} className="badge" style={{ cursor: 'pointer', background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8', border: '1px solid rgba(99, 102, 241, 0.4)', padding: '0.3rem 0.6rem' }}>
                  + contestScore
                </button>
                <button type="button" onClick={() => insertVariable('riskScore')} className="badge" style={{ cursor: 'pointer', background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.4)', padding: '0.3rem 0.6rem' }}>
                  + riskScore
                </button>
                <button type="button" onClick={() => insertVariable('Math.max(0, ...)')} className="badge" style={{ cursor: 'pointer', background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.4)', padding: '0.3rem 0.6rem' }}>
                  + Math.max
                </button>
                <button type="button" onClick={() => insertVariable('Math.pow(riskScore / 100, 2)')} className="badge" style={{ cursor: 'pointer', background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.4)', padding: '0.3rem 0.6rem' }}>
                  + Math.pow
                </button>
              </div>

              {/* Interactive Test Playground */}
              <div style={{ marginTop: '1.25rem', padding: '1rem 1.25rem', background: 'rgba(0,0,0,0.3)', borderRadius: '6px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Test Contest Score:</span>
                    <input 
                      type="number" 
                      value={testContestScore} 
                      onChange={(e) => setTestContestScore(Number(e.target.value))} 
                      style={{ width: '80px', padding: '0.35rem 0.6rem', background: '#1e293b', border: '1px solid var(--border-color)', color: 'white', borderRadius: '4px', fontSize: '0.9rem' }}
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Test Risk Score:</span>
                    <input 
                      type="number" 
                      value={testRiskScore} 
                      onChange={(e) => setTestRiskScore(Number(e.target.value))} 
                      style={{ width: '70px', padding: '0.35rem 0.6rem', background: '#1e293b', border: '1px solid var(--border-color)', color: 'white', borderRadius: '4px', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>

                {/* Evaluated Output */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Simulated Result:</span>
                  <strong style={{ fontSize: '1.4rem', color: '#34d399' }}>
                    {evaluateScore(formulaInput, testContestScore, testRiskScore)} pts
                  </strong>
                </div>
              </div>

              {/* Feedback Alerts */}
              {formulaError && (
                <div style={{ color: 'var(--color-danger)', fontSize: '0.9rem', marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={15} /> {formulaError}
                </div>
              )}
              {formulaSuccess && (
                <div style={{ color: 'var(--color-success)', fontSize: '0.9rem', marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CheckCircle2 size={15} /> {formulaSuccess}
                </div>
              )}

              {/* Apply Button */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
                <button
                  onClick={handleSaveFormula}
                  className="btn btn-primary"
                  style={{ padding: '0.6rem 1.5rem', fontSize: '0.9rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <Check size={16} /> Save &amp; Apply to Student Feed
                </button>
              </div>

            </div>

            {/* Three-Tier Stage Classification Info */}
            <div>
              <h4 style={{ color: 'var(--color-primary)', fontWeight: 700, marginBottom: '0.5rem', fontSize: '1rem' }}>
                1. Three-Tier Ranked Stage Classification
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginTop: '0.5rem' }}>
                <div style={{ padding: '1rem', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                  <div style={{ color: '#34d399', fontWeight: 700, marginBottom: '0.25rem' }}>🟢 Stage 1: Verified (Risk &lt; 20%)</div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.4' }}>
                    Clean attendance, zero/minimal alerts, continuous face &amp; gaze match. Ranked first on the leaderboard.
                  </div>
                </div>

                <div style={{ padding: '1rem', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                  <div style={{ color: '#fbbf24', fontWeight: 700, marginBottom: '0.25rem' }}>🟡 Stage 2: Under Review (Risk 20% - 49%)</div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.4' }}>
                    Occasional gaze deflection, minor background audio, or a single tab switch. Requires quick audit.
                  </div>
                </div>

                <div style={{ padding: '1rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                  <div style={{ color: '#f87171', fontWeight: 700, marginBottom: '0.25rem' }}>🔴 Stage 3: High Risk (Risk ≥ 50%)</div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.4' }}>
                    Severe violations: phone detected, extra person, voice cheating, or multiple fullscreen exits.
                  </div>
                </div>
              </div>
            </div>

            {/* Global Composite Ranking Hierarchy */}
            <div>
              <h4 style={{ color: 'var(--color-primary)', fontWeight: 700, marginBottom: '0.5rem', fontSize: '1rem' }}>
                2. Global Composite Ranking Hierarchy
              </h4>
              <ol style={{ margin: '0.25rem 0 0 1.25rem', color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: '1.6' }}>
                <li>Integrity Stage Tier (Verified &gt; Under Review &gt; High Risk)</li>
                <li>Effective (Risk-Adjusted) Score descending</li>
                <li>Raw Contest Score descending</li>
                <li>Problems solved count descending</li>
                <li>Fewer violations count ascending</li>
                <li>Fastest submission time ascending</li>
              </ol>
            </div>

            {/* Photo Quota & Duration Integrity Rule */}
            <div>
              <h4 style={{ color: 'var(--color-primary)', fontWeight: 700, marginBottom: '0.5rem', fontSize: '1rem' }}>
                3. Photo Quota &amp; Test Duration Integrity Rule
              </h4>
              <p style={{ margin: '0 0 0.5rem 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                Photos are captured at fixed 5-second intervals across both laptop and mobile cameras (12 photos/min each = 24 photos/min total).
                The platform compares actual received uploads against the expected quota for the candidate's active test duration.
              </p>
              <div style={{ background: 'var(--bg-tertiary)', padding: '0.75rem 1rem', borderRadius: '6px', margin: '0.5rem 0', fontFamily: 'monospace', color: '#e2e8f0', fontSize: '0.85rem' }}>
                Missing Deficit Penalty = ⌊(100 - Coverage %) / 10⌋ × 100 Risk Score
              </div>
              <ul style={{ margin: '0.25rem 0 0 1.25rem', color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: '1.6' }}>
                <li><strong>Benchmark:</strong> A 1-hour session expects 1,440 total images (720 laptop + 720 mobile).</li>
                <li><strong>Deficit Penalty:</strong> Every 10% deficit in photo uploads adds +100 to the candidate's final Risk Score.</li>
              </ul>
            </div>

          </div>
        </div>
      )}

      {/* Ranking & Stage Logic + Live Formula Editor Modal */}
      {showLogicModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(5px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000, padding: '1.5rem' }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: '780px', maxHeight: '90vh', overflowY: 'auto', padding: '1.75rem', border: '1px solid var(--border-color)', animation: 'slideUp 0.2s ease-out' }}>
            
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={22} style={{ color: 'var(--color-accent)' }} />
                <div>
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 700, margin: 0 }}>
                    Contest Scoring &amp; Stage Ranking
                  </h3>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Customize the Effective Score formula using variables <code style={{ color: '#c084fc' }}>contestScore</code> &amp; <code style={{ color: '#c084fc' }}>riskScore</code>
                  </span>
                </div>
              </div>
              <button 
                className="btn btn-secondary" 
                style={{ padding: '0.35rem 0.7rem' }} 
                onClick={() => setShowLogicModal(false)}
              >
                Close
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', fontSize: '0.9rem', lineHeight: 1.6 }}>
              
              {/* Interactive Formula Editor Section */}
              <div style={{ background: 'var(--bg-tertiary)', padding: '1.25rem', borderRadius: '8px', border: '1px solid rgba(168, 85, 247, 0.3)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: 'white' }}>
                    <Code2 size={16} style={{ color: 'var(--color-accent)' }} />
                    <span>Effective Score Formula Editor</span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button 
                      onClick={handleResetFormula} 
                      className="btn btn-secondary" 
                      style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <RotateCcw size={12} /> Reset to Default
                    </button>
                  </div>
                </div>

                {/* Formula Presets */}
                <div style={{ marginBottom: '0.75rem' }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Formula Presets:</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {FORMULA_PRESETS.map(preset => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyPreset(preset.formula)}
                        className="btn"
                        style={{
                          padding: '0.25rem 0.6rem',
                          fontSize: '0.75rem',
                          background: formulaInput === preset.formula ? 'rgba(168, 85, 247, 0.25)' : 'rgba(255,255,255,0.05)',
                          border: `1px solid ${formulaInput === preset.formula ? 'var(--color-accent)' : 'rgba(255,255,255,0.1)'}`,
                          color: formulaInput === preset.formula ? '#c084fc' : 'var(--text-secondary)'
                        }}
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Formula Text Area */}
                <div style={{ position: 'relative', marginTop: '0.5rem' }}>
                  <textarea
                    rows={2}
                    value={formulaInput}
                    onChange={(e) => {
                      setFormulaInput(e.target.value);
                      setFormulaError('');
                      setFormulaSuccess('');
                    }}
                    placeholder="Enter mathematical formula using contestScore and riskScore..."
                    style={{
                      width: '100%',
                      fontFamily: 'JetBrains Mono, monospace',
                      fontSize: '0.9rem',
                      background: '#0f172a',
                      color: '#38bdf8',
                      border: formulaError ? '1px solid var(--color-danger)' : '1px solid var(--border-color)',
                      borderRadius: '6px',
                      padding: '0.75rem',
                      outline: 'none',
                      resize: 'vertical'
                    }}
                  />
                </div>

                {/* Quick Insert Badges */}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem', marginTop: '0.5rem' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Insert:</span>
                  <button type="button" onClick={() => insertVariable('contestScore')} className="badge" style={{ cursor: 'pointer', background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8', border: '1px solid rgba(99, 102, 241, 0.4)' }}>
                    + contestScore
                  </button>
                  <button type="button" onClick={() => insertVariable('riskScore')} className="badge" style={{ cursor: 'pointer', background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.4)' }}>
                    + riskScore
                  </button>
                  <button type="button" onClick={() => insertVariable('Math.max(0, ...)')} className="badge" style={{ cursor: 'pointer', background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.4)' }}>
                    + Math.max
                  </button>
                  <button type="button" onClick={() => insertVariable('Math.pow(riskScore / 100, 2)')} className="badge" style={{ cursor: 'pointer', background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                    + Math.pow
                  </button>
                </div>

                {/* Interactive Test Playground */}
                <div style={{ marginTop: '1rem', padding: '0.75rem 1rem', background: 'rgba(0,0,0,0.3)', borderRadius: '6px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Test Contest Score:</span>
                      <input 
                        type="number" 
                        value={testContestScore} 
                        onChange={(e) => setTestContestScore(Number(e.target.value))} 
                        style={{ width: '70px', padding: '0.25rem 0.5rem', background: '#1e293b', border: '1px solid var(--border-color)', color: 'white', borderRadius: '4px', fontSize: '0.85rem' }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Test Risk Score:</span>
                      <input 
                        type="number" 
                        value={testRiskScore} 
                        onChange={(e) => setTestRiskScore(Number(e.target.value))} 
                        style={{ width: '60px', padding: '0.25rem 0.5rem', background: '#1e293b', border: '1px solid var(--border-color)', color: 'white', borderRadius: '4px', fontSize: '0.85rem' }}
                      />
                    </div>
                  </div>

                  {/* Evaluated Output */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Result:</span>
                    <strong style={{ fontSize: '1.25rem', color: '#34d399' }}>
                      {evaluateScore(formulaInput, testContestScore, testRiskScore)} pts
                    </strong>
                  </div>
                </div>

                {/* Feedback Alerts */}
                {formulaError && (
                  <div style={{ color: 'var(--color-danger)', fontSize: '0.85rem', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <AlertTriangle size={14} /> {formulaError}
                  </div>
                )}
                {formulaSuccess && (
                  <div style={{ color: 'var(--color-success)', fontSize: '0.85rem', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <CheckCircle2 size={14} /> {formulaSuccess}
                  </div>
                )}

                {/* Apply Button */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                  <button
                    onClick={handleSaveFormula}
                    className="btn btn-primary"
                    style={{ padding: '0.5rem 1.25rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Check size={16} /> Apply Formula to Live Feed
                  </button>
                </div>

              </div>

              {/* Three-Tier Stage Classification Info */}
              <div>
                <h4 style={{ color: 'var(--color-primary)', fontWeight: 700, marginBottom: '0.35rem' }}>
                  2. Three-Tier Ranked Stage Classification
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.5rem' }}>
                  
                  <div style={{ padding: '0.75rem', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                    <div style={{ color: '#34d399', fontWeight: 700 }}>🟢 Stage 1: Verified Contenders (Risk &lt; 20%)</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      Clean attendance, zero/minimal alerts, continuous face &amp; gaze match. Ranked first on the official leaderboard.
                    </div>
                  </div>

                  <div style={{ padding: '0.75rem', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                    <div style={{ color: '#fbbf24', fontWeight: 700 }}>🟡 Stage 2: Under Review (Risk 20% - 49%)</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      Occasional gaze deflections, minor background noise, or a single tab switch. Admin quick review required before certification.
                    </div>
                  </div>

                  <div style={{ padding: '0.75rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                    <div style={{ color: '#f87171', fontWeight: 700 }}>🔴 Stage 3: High Risk / Flagged (Risk ≥ 50%)</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      Severe violations: phone detected, secondary person in frame, photo spoofing, or repeated tab exit violations.
                    </div>
                  </div>

                </div>
              </div>

              {/* Global Composite Ranking Hierarchy */}
              <div>
                <h4 style={{ color: 'var(--color-primary)', fontWeight: 700, marginBottom: '0.35rem' }}>
                  3. Global Composite Ranking Hierarchy
                </h4>
                <ol style={{ margin: '0.25rem 0 0 1.25rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  <li>Integrity Stage Tier (Verified &gt; Under Review &gt; High Risk)</li>
                  <li>Effective (Adjusted) Score descending</li>
                  <li>Raw Contest Score descending</li>
                  <li>Problems solved count descending</li>
                  <li>Fewer violations count ascending</li>
                  <li>Fastest submission time ascending</li>
                </ol>
              </div>

              {/* Photo Quota & Duration Integrity Rule */}
              <div>
                <h4 style={{ color: 'var(--color-primary)', fontWeight: 700, marginBottom: '0.35rem' }}>
                  4. Photo Quota &amp; Test Duration Integrity Rule
                </h4>
                <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                  Photos are taken at fixed 5-second intervals across both laptop and mobile cameras (12 photos/min each = 24 photos/min total).
                  The platform compares actual received uploads against the expected quota for the candidate's active test duration.
                </p>
                <div style={{ background: 'var(--bg-tertiary)', padding: '0.75rem 1rem', borderRadius: '6px', margin: '0.5rem 0', fontFamily: 'monospace', color: '#e2e8f0', fontSize: '0.85rem' }}>
                  Missing Deficit Penalty = ⌊(100 - Coverage %) / 10⌋ × 100 Risk Score
                </div>
                <ul style={{ margin: '0.25rem 0 0 1.25rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  <li><strong>Active Duration Benchmark:</strong> A candidate who takes a 1-hour contest session is expected to upload 1,440 total images (720 laptop + 720 mobile).</li>
                  <li><strong>10% Threshold Penalty:</strong> For every 10% deficit in photo uploads, +100 is added directly to the candidate's Risk Score.</li>
                  <li><strong>Example:</strong> 80% Coverage (20% missing) → <strong>+200 Risk Penalty</strong>. 60% Coverage (40% missing) → <strong>+400 Risk Penalty</strong>.</li>
                </ul>
              </div>

            </div>

          </div>
        </div>
      )}

      {/* Tab 3 Content: Analytics Charts */}
      {activeTab === 'analytics' && activeContest && (
        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="glass-card" 
          style={{ padding: '1.75rem', borderRadius: '14px', border: '1px solid var(--border-color)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1.25rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.85rem' }}>
            <BarChart3 size={20} style={{ color: 'var(--color-primary)' }} />
            <div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'white' }}>
                Contest Telemetry &amp; Anti-Cheat Analytics
              </h3>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Aggregated cross-candidate violation distributions, risk clusters, and camera timeline benchmarks
              </span>
            </div>
          </div>
          <ContestAnalytics contestId={activeContest.id} />
        </motion.div>
      )}

    </motion.div>
  );
}
