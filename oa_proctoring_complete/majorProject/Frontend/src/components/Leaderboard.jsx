import React, { useState, useEffect } from 'react';
import { Award, RefreshCw, Star } from 'lucide-react';
import api from '../utils/api';

export default function Leaderboard({ contestId }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const currentUser = (() => {
    try {
      return JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
      return null;
    }
  })();

  const fetchLeaderboard = async () => {
    try {
      setError('');
      const res = await api.get(`/api/contests/${contestId}/leaderboard`);
      setRows(res.data || []);
    } catch (err) {
      setError('Failed to fetch leaderboard standings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard();
  }, [contestId]);

  if (loading) {
    return <div style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-secondary)' }}>Loading live leaderboard and standings...</div>;
  }

  if (error) {
    return <div style={{ color: 'var(--color-danger)', padding: '1rem', textAlign: 'center' }}>{error}</div>;
  }

  const topScore = rows.length > 0 ? Math.max(...rows.map(r => r.score || 0)) : 0;
  const myRow = rows.find(r => currentUser && (r.username === currentUser.username || String(r.userId) === String(currentUser.id)));

  return (
    <div>
      {/* Header Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '0.85rem 1rem' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Total Ranked</span>
          <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'white', marginTop: '0.2rem' }}>{rows.length} Participants</div>
        </div>
        <div style={{ background: 'rgba(245, 158, 11, 0.05)', border: '1px solid rgba(245, 158, 11, 0.25)', borderRadius: '8px', padding: '0.85rem 1rem' }}>
          <span style={{ fontSize: '0.75rem', color: '#f59e0b', textTransform: 'uppercase', fontWeight: 600 }}>Top Score</span>
          <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#f59e0b', marginTop: '0.2rem' }}>{topScore} Pts</div>
        </div>
        {myRow && (
          <div style={{ background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.35)', borderRadius: '8px', padding: '0.85rem 1rem' }}>
            <span style={{ fontSize: '0.75rem', color: '#818cf8', textTransform: 'uppercase', fontWeight: 600 }}>Your Standing</span>
            <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#818cf8', marginTop: '0.2rem' }}>Rank #{myRow.rank} ({myRow.score} Pts)</div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Rankings and cumulative points verified across submissions</span>
        <button className="btn btn-secondary" onClick={fetchLeaderboard} style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      {rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.01)', borderRadius: '8px', border: '1px dashed var(--border-color)' }}>
          <Award size={36} style={{ color: 'var(--text-secondary)', opacity: 0.5, marginBottom: '0.5rem' }} />
          <div style={{ fontWeight: 600, color: 'white', marginBottom: '0.25rem' }}>No Submissions Yet</div>
          <div>No participants have made graded submissions for this contest.</div>
        </div>
      ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th style={{ width: '80px' }}>Rank</th>
                <th>Participant</th>
                <th style={{ textAlign: 'center' }}>Problems Solved</th>
                <th style={{ textAlign: 'center' }}>Submissions</th>
                <th style={{ textAlign: 'center' }}>Last Action</th>
                <th style={{ textAlign: 'right' }}>Score</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isMe = currentUser && (row.username === currentUser.username || String(row.userId) === String(currentUser.id));
                const isTop3 = row.rank <= 3;
                const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : null;

                return (
                  <tr 
                    key={row.userId || row.rank} 
                    style={{ 
                      background: isMe ? 'rgba(99, 102, 241, 0.12)' : row.rank === 1 ? 'rgba(245, 158, 11, 0.04)' : undefined,
                      outline: isMe ? '1px solid rgba(99, 102, 241, 0.4)' : undefined,
                    }}
                  >
                    <td>
                      <span style={{ 
                        display: 'inline-flex', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        width: '28px', 
                        height: '28px', 
                        borderRadius: '50%',
                        background: row.rank === 1 ? 'rgba(245, 158, 11, 0.2)' : row.rank === 2 ? 'rgba(154, 160, 185, 0.2)' : row.rank === 3 ? 'rgba(180, 83, 9, 0.15)' : 'rgba(255,255,255,0.03)',
                        color: row.rank === 1 ? '#f59e0b' : row.rank === 2 ? '#cbd5e1' : row.rank === 3 ? '#d97706' : 'var(--text-secondary)',
                        fontWeight: 800,
                        fontSize: '0.85rem'
                      }}>
                        {medal || row.rank}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>{row.username}</span>
                        {isMe && (
                          <span style={{ background: 'var(--color-primary)', color: 'white', padding: '0.15rem 0.45rem', borderRadius: '4px', fontSize: '0.65rem', fontWeight: 800, letterSpacing: '0.04em' }}>
                            YOU
                          </span>
                        )}
                        {row.rank === 1 && <Star size={13} style={{ color: '#f59e0b', fill: '#f59e0b' }} />}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 600, color: row.problemsSolved > 0 ? 'var(--color-success)' : 'var(--text-secondary)' }}>
                      {row.problemsSolved}
                    </td>
                    <td style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>{row.submissionCount}</td>
                    <td style={{ textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {row.lastSubmissionTime ? new Date(row.lastSubmissionTime).toLocaleTimeString() : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--color-primary)', fontSize: '1.05rem' }}>
                      {row.score}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
