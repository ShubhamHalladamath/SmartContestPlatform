import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Bar } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend } from 'chart.js';
import { Users, Code, Activity, Award, RefreshCw, Radio } from 'lucide-react';
import api from '../utils/api';

// Register ChartJS modules
ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

export default function AdminStats() {
  const { contestId: paramContestId } = useParams();
  const navigate = useNavigate();

  const [contests, setContests] = useState([]);
  const [selectedContestId, setSelectedContestId] = useState('');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [isLivePolling, setIsLivePolling] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  const [submissions, setSubmissions] = useState([]);
  const [selectedSubmissionCode, setSelectedSubmissionCode] = useState(null);

  useEffect(() => {
    fetchContests();
  }, []);

  const fetchContests = async () => {
    try {
      const res = await api.get('/api/admin/contests');
      const list = Array.isArray(res.data) ? res.data : [];
      // Sort most recent first
      const sorted = [...list].sort((a, b) => (b.id || 0) - (a.id || 0) || new Date(b.startTime || 0) - new Date(a.startTime || 0));
      setContests(sorted);

      const targetId = paramContestId || (sorted.length > 0 ? sorted[0].id : '');
      if (targetId) {
        setSelectedContestId(String(targetId));
      }
    } catch (err) {
      console.error('Failed to load contests:', err);
    }
  };

  const fetchStats = async (contestId, silent = false) => {
    if (!contestId) return;
    if (!silent) {
      setLoading(true);
      setError('');
    } else {
      setRefreshing(true);
    }

    try {
      const [statsRes, subRes] = await Promise.allSettled([
        api.get(`/api/admin/contests/${contestId}/statistics`),
        api.get(`/api/admin/submissions/contest/${contestId}`)
      ]);

      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value.data);
        setError('');
      } else if (!silent) {
        setError('No live statistics available for this contest.');
        setStats(null);
      }

      if (subRes.status === 'fulfilled') {
        setSubmissions(subRes.value.data || []);
      } else if (!silent) {
        setSubmissions([]);
      }

      setLastUpdated(new Date());
    } catch (err) {
      if (!silent) {
        setError('Failed to fetch statistics');
        setStats(null);
        setSubmissions([]);
      }
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  };

  // Real-time live polling effect
  useEffect(() => {
    if (!selectedContestId) return;

    // Fetch immediately on contest selection
    fetchStats(selectedContestId, false);

    if (!isLivePolling) return;

    // Real-time polling interval: every 3 seconds
    const interval = setInterval(() => {
      fetchStats(selectedContestId, true);
    }, 3000);

    return () => clearInterval(interval);
  }, [selectedContestId, isLivePolling]);

  const handleContestChange = (e) => {
    const id = e.target.value;
    setSelectedContestId(id);
    if (id) {
      navigate(`/admin/stats/${id}`);
    } else {
      navigate('/admin/stats');
    }
  };

  // Build Chart Data
  const getChartData = () => {
    if (!stats || !stats.submissionsBreakdown) return null;
    const labels = Object.keys(stats.submissionsBreakdown);
    const data = Object.values(stats.submissionsBreakdown);
    
    return {
      labels,
      datasets: [
        {
          label: 'Submissions Count',
          data,
          backgroundColor: [
            'rgba(99, 102, 241, 0.6)', // QUEUED
            'rgba(245, 158, 11, 0.6)', // JUDGING
            'rgba(16, 185, 129, 0.6)', // ACCEPTED
            'rgba(239, 68, 68, 0.6)',  // WRONG_ANSWER
            'rgba(220, 38, 38, 0.6)',  // RUNTIME_ERROR
            'rgba(217, 119, 6, 0.6)',  // COMPILATION_ERROR
            'rgba(245, 158, 11, 0.6)', // TIME_LIMIT_EXCEEDED
            'rgba(156, 163, 175, 0.6)' // INTERNAL_ERROR
          ],
          borderColor: 'rgba(255, 255, 255, 0.1)',
          borderWidth: 1
        }
      ]
    };
  };

  const chartOptions = {
    responsive: true,
    plugins: {
      legend: { display: false },
      title: { display: true, text: 'Submission Status Breakdown', color: '#9aa0b9' }
    },
    scales: {
      y: {
        grid: { color: 'rgba(255, 255, 255, 0.05)' },
        ticks: { color: '#9aa0b9' }
      },
      x: {
        grid: { display: false },
        ticks: { color: '#9aa0b9' }
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0 }}>Live Monitoring &amp; Statistics</h2>
            <div 
              onClick={() => setIsLivePolling(!isLivePolling)}
              title={isLivePolling ? "Click to pause live polling" : "Click to resume live polling"}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.25rem 0.65rem',
                borderRadius: '12px',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: isLivePolling ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                color: isLivePolling ? '#34d399' : '#94a3b8',
                border: isLivePolling ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(255, 255, 255, 0.1)',
                transition: 'all 0.2s ease'
              }}
            >
              <span style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                background: isLivePolling ? '#10b981' : '#94a3b8',
                boxShadow: isLivePolling ? '0 0 8px #10b981' : 'none',
                display: 'inline-block'
              }} />
              {isLivePolling ? 'LIVE (Auto-sync 3s)' : 'PAUSED (Click to Sync)'}
            </div>
            {refreshing && (
              <span style={{ fontSize: '0.72rem', color: '#818cf8', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <RefreshCw size={11} className="spin" /> syncing...
              </span>
            )}
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
            Real-time live telemetry of code submissions, active competitors, and verdict distributions
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <select 
            value={selectedContestId} 
            onChange={handleContestChange} 
            style={{ 
              background: 'var(--bg-tertiary)', 
              border: '1px solid var(--border-color)', 
              color: 'white', 
              padding: '0.55rem 0.85rem', 
              borderRadius: '6px', 
              fontSize: '0.88rem',
              fontWeight: 600
            }}
          >
            <option value="">-- Select Contest --</option>
            {contests.map(c => <option key={c.id} value={c.id}>{c.title} (ID: #{c.id})</option>)}
          </select>

          <button
            type="button"
            onClick={() => fetchStats(selectedContestId, false)}
            disabled={loading || refreshing}
            className="btn btn-secondary"
            title="Refresh now"
            style={{ 
              padding: '0.55rem 0.85rem', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '6px', 
              fontSize: '0.82rem',
              fontWeight: 600
            }}
          >
            <RefreshCw size={14} style={{ animation: (loading || refreshing) ? 'spin 1s linear infinite' : 'none' }} /> 
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem' }}>Loading live statistics...</div>
      ) : error ? (
        <div className="glass-card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>{error}</div>
      ) : stats ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Quick Metrics Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.25rem' }}>
            <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ background: 'rgba(99, 102, 241, 0.1)', color: 'var(--color-primary)', padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}>
                <Users size={24} />
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{stats.totalEnrolled}</div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Enrolled Students</div>
              </div>
            </div>

            <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ background: 'rgba(16, 185, 129, 0.1)', color: 'var(--color-success)', padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}>
                <Activity size={24} />
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{stats.totalActive}</div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Active Competitors</div>
              </div>
            </div>

            <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ background: 'rgba(168, 85, 247, 0.1)', color: 'var(--color-accent)', padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}>
                <Code size={24} />
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{stats.totalSubmissions}</div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Total Submissions</div>
              </div>
            </div>
          </div>

          {/* Bar Chart breakdown */}
          {getChartData() && (
            <div className="glass-card" style={{ width: '100%', maxWidth: '800px', margin: '0 auto' }}>
              <Bar data={getChartData()} options={chartOptions} />
            </div>
          )}

          {/* Submissions Monitor Section */}
          <div className="glass-card" style={{ marginTop: '1.5rem' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Live Submissions Monitor</span>
              <span style={{ fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-secondary)' }}>Total: {submissions.length}</span>
            </h3>
            
            {submissions.length === 0 ? (
              <div style={{ color: 'var(--text-secondary)', padding: '2rem', textAlign: 'center' }}>
                No submissions recorded for this contest yet.
              </div>
            ) : (
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Competitor</th>
                      <th>Problem</th>
                      <th>Status</th>
                      <th>Passed / Total</th>
                      <th>Score</th>
                      <th>Date</th>
                      <th style={{ textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submissions.map((sub) => (
                      <tr key={sub.id}>
                        <td style={{ fontWeight: 600 }}>{sub.username}</td>
                        <td>{sub.problemTitle}</td>
                        <td>
                          <span className={`badge ${
                            sub.status === 'ACCEPTED' ? 'badge-live' : 'badge-danger'
                          }`}>
                            {sub.status}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600, color: 'white' }}>
                          {sub.passed !== null && sub.total !== null ? `${sub.passed} / ${sub.total}` : 'N/A'}
                        </td>
                        <td>{sub.score !== null ? sub.score : 0}</td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {new Date(sub.createdAt).toLocaleString()}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button 
                            className="btn btn-secondary" 
                            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} 
                            onClick={() => setSelectedSubmissionCode(sub)}
                          >
                            View Code
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="glass-card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>Select a contest above to monitor stats.</div>
      )}

      {/* Code Viewer Modal */}
      {selectedSubmissionCode && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000, padding: '2rem' }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: '800px', maxHeight: '85vh', display: 'flex', flexDirection: 'column', padding: '1.5rem', border: '1px solid var(--border-color)', animation: 'slideUp 0.2s ease-out' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>
                  Submission Details - {selectedSubmissionCode.username}
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Problem: <strong style={{ color: 'white' }}>{selectedSubmissionCode.problemTitle}</strong> | Status: <span className={`badge ${selectedSubmissionCode.status === 'ACCEPTED' ? 'badge-live' : 'badge-danger'}`} style={{ fontSize: '0.75rem' }}>{selectedSubmissionCode.status}</span> ({selectedSubmissionCode.passed} / {selectedSubmissionCode.total} passed)
                </p>
              </div>
              <button 
                className="btn btn-secondary" 
                style={{ padding: '0.4rem 0.8rem' }} 
                onClick={() => setSelectedSubmissionCode(null)}
              >
                Close
              </button>
            </div>
            
            <div style={{ flex: 1, overflowY: 'auto', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '1rem' }}>
              <pre style={{ margin: 0, fontFamily: 'JetBrains Mono, monospace', fontSize: '0.85rem', color: '#e2e8f0', whiteSpace: 'pre-wrap', wordBreak: 'break-all', textAlign: 'left' }}>
                {selectedSubmissionCode.sourceCode}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
