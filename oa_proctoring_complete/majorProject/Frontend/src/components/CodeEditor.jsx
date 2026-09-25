import React, { useState, useEffect, useRef } from 'react';
import Editor from '@monaco-editor/react';
import { Play, Send, CheckCircle, XCircle, Loader2, Code2, RotateCcw, Activity, ShieldAlert, Zap } from 'lucide-react';
import api from '../utils/api';
import { toast } from '../context/ToastContext';

const LANGUAGES = [
  { id: 62, name: 'Java (JDK 17)', monacoLang: 'java' },
  { id: 71, name: 'Python (3.8.1)', monacoLang: 'python' },
  { id: 54, name: 'C++ (GCC 9.2.0)', monacoLang: 'cpp' },
  { id: 63, name: 'JavaScript (Node.js 12.14.0)', monacoLang: 'javascript' }
];

const DEFAULT_TEMPLATES = {
  62: `public class Main {\n    public static void main(String[] args) {\n        // Your code here\n    }\n}`,
  71: `# Your code here\nimport sys\n\nfor line in sys.stdin:\n    # Read input line by line\n    pass`,
  54: `#include <iostream>\nusing namespace std;\n\nint main() {\n    // Your code here\n    return 0;\n}`,
  63: `// Your code here\nconst readline = require('readline');`
};

export default function CodeEditor({ problemId, contestId, onForensicViolation, sessionId }) {
  const [languageId, setLanguageId] = useState(62);
  const [sourceCode, setSourceCode] = useState(DEFAULT_TEMPLATES[62]);
  const [submitting, setSubmitting] = useState(false);
  const [submissionId, setSubmissionId] = useState(null);
  const [judgingStatus, setJudgingStatus] = useState(null); // 'QUEUED' | 'JUDGING' | etc.
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [selectedTestCaseIdx, setSelectedTestCaseIdx] = useState(null);

  // Client-Side Keystroke & Clipboard Telemetry State
  const [keystrokeCount, setKeystrokeCount] = useState(0);
  const [currentWpm, setCurrentWpm] = useState(0);
  const [cadenceStatus, setCadenceStatus] = useState('STEADY'); // 'STEADY' | 'RAPID' | 'ANOMALOUS_BURST'
  const [burstPastesCount, setBurstPastesCount] = useState(0);
  const [lastForensicAlert, setLastForensicAlert] = useState('');

  const keystrokeTimestampsRef = useRef([]);
  const editorRef = useRef(null);
  const isResettingRef = useRef(false);
  const lastAlertTimerRef = useRef(null);

  const currentLang = LANGUAGES.find(l => l.id === languageId) || LANGUAGES[0];

  const getStorageKey = (pId, lId) => `smart_contest_${contestId || 'active'}_problem_${pId}_lang_${lId}`;

  // Helper to log forensic violations both to callback and backend API
  const reportForensicViolation = (eventType, metadata) => {
    if (onForensicViolation) {
      try {
        onForensicViolation(eventType, metadata);
      } catch (err) {}
    }
    if (sessionId) {
      api.post('/api/proctoring/violation', {
        sessionId,
        eventType,
        metadata
      }).catch(() => {});
    }
  };

  // Record keydown to measure cadence and detect robotic injection
  const recordKeystroke = () => {
    const now = Date.now();
    keystrokeTimestampsRef.current.push(now);
    setKeystrokeCount(prev => prev + 1);

    // Keep timestamps from the last 15 seconds
    const cutoff = now - 15000;
    keystrokeTimestampsRef.current = keystrokeTimestampsRef.current.filter(t => t >= cutoff);

    const recentKeys = keystrokeTimestampsRef.current.length;
    if (recentKeys >= 5) {
      const earliest = keystrokeTimestampsRef.current[0];
      const elapsedMinutes = Math.max((now - earliest) / 60000, 0.05);
      // Standard 5 keystrokes per word formula
      const calculatedWpm = Math.min(300, Math.round((recentKeys / 5) / elapsedMinutes));
      setCurrentWpm(calculatedWpm);

      if (calculatedWpm > 220 && recentKeys >= 30) {
        setCadenceStatus('ANOMALOUS_BURST');
        showTemporaryAlert('⚠️ Superhuman typing velocity flagged (>220 WPM)');
        reportForensicViolation('KEYSTROKE_ANOMALY', `Superhuman typing rate detected: ${calculatedWpm} WPM across ${recentKeys} keys in ${Math.round(elapsedMinutes * 60)}s`);
      } else if (calculatedWpm > 110) {
        setCadenceStatus('RAPID');
      } else {
        setCadenceStatus('STEADY');
      }
    }
  };

  const showTemporaryAlert = (msg) => {
    setLastForensicAlert(msg);
    if (lastAlertTimerRef.current) clearTimeout(lastAlertTimerRef.current);
    lastAlertTimerRef.current = setTimeout(() => {
      setLastForensicAlert('');
    }, 5000);
  };

  // Load cached code or template on problem/language change
  useEffect(() => {
    if (!problemId) return;
    const key = getStorageKey(problemId, languageId);
    const cached = localStorage.getItem(key);
    isResettingRef.current = true;
    if (cached !== null) {
      setSourceCode(cached);
    } else {
      setSourceCode(DEFAULT_TEMPLATES[languageId] || '');
    }
    setTimeout(() => {
      isResettingRef.current = false;
    }, 300);
  }, [problemId, languageId, contestId]);

  // Clean state when problem changes
  useEffect(() => {
    setResults(null);
    setJudgingStatus(null);
    setSubmissionId(null);
    setSelectedTestCaseIdx(null);
    setError('');
  }, [problemId]);

  const handleEditorDidMount = (editor) => {
    editorRef.current = editor;
    // Monitor key presses inside Monaco
    editor.onKeyDown(() => {
      recordKeystroke();
    });
    // Monitor direct Monaco paste command
    editor.onDidPaste((pasteEvent) => {
      setBurstPastesCount(prev => prev + 1);
      showTemporaryAlert('⚠️ External paste intercepted in code editor');
      reportForensicViolation('CODE_BURST_PASTE', `Direct editor paste executed at line ${pasteEvent.range?.startLineNumber || 1}`);
    });
  };

  const handleCodeChange = (newVal, ev) => {
    const val = newVal ?? '';
    setSourceCode(val);

    // Analyze text mutation delta for sudden external code injection
    if (!isResettingRef.current && ev && ev.changes && ev.changes.length > 0) {
      for (const chg of ev.changes) {
        const text = chg.text || '';
        // If 35+ characters appear in a single change event
        if (text.length >= 35) {
          const now = Date.now();
          const recentKeys = keystrokeTimestampsRef.current.filter(t => t >= now - 2000).length;
          // If fewer than 6 keystrokes were typed in the last 2s, this is a code burst paste!
          if (recentKeys < 6) {
            const lineCount = (text.match(/\n/g) || []).length + 1;
            const snippet = text.slice(0, 45).replace(/\s+/g, ' ');
            setBurstPastesCount(prev => prev + 1);
            setCadenceStatus('ANOMALOUS_BURST');
            showTemporaryAlert(`⚠️ External code burst detected (+${text.length} chars)`);
            reportForensicViolation(
              'CODE_BURST_PASTE',
              `Rapid code injection: ${text.length} chars (${lineCount} lines) inserted with only ${recentKeys} keystrokes. Preview: "${snippet}..."`
            );
          }
        }
      }
    }

    if (problemId) {
      const key = getStorageKey(problemId, languageId);
      try {
        localStorage.setItem(key, val);
      } catch (e) {}
    }
  };

  const handleResetTemplate = async () => {
    const confirmed = await toast.confirm({
      title: 'Reset Starter Code',
      message: 'Reset code to the default starter template? Any unsaved edits will be cleared.',
      confirmText: 'Reset Code',
      isDestructive: true
    });
    if (confirmed) {
      isResettingRef.current = true;
      const defaultCode = DEFAULT_TEMPLATES[languageId] || '';
      setSourceCode(defaultCode);
      if (problemId) {
        const key = getStorageKey(problemId, languageId);
        try {
          localStorage.setItem(key, defaultCode);
        } catch (e) {}
      }
      toast.info('Starter code template reset');
      setTimeout(() => {
        isResettingRef.current = false;
      }, 300);
    }
  };

  const handleSubmit = async () => {
    if (!sourceCode.trim()) {
      toast.warning('Source code cannot be empty');
      return;
    }
    setSubmitting(true);
    setJudgingStatus('QUEUED');
    setResults(null);
    setError('');
    setSelectedTestCaseIdx(null);

    try {
      const res = await api.post('/api/submissions', {
        problemId,
        sourceCode,
        languageId,
        contestId
      });
      const subId = res.data.submissionId;
      setSubmissionId(subId);
      
      // Start polling
      pollSubmission(subId);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to submit code';
      setError(msg);
      toast.error(msg);
      setSubmitting(false);
      setJudgingStatus(null);
    }
  };

  const pollSubmission = (subId) => {
    const interval = setInterval(async () => {
      try {
        const res = await api.get(`/api/submissions/${subId}`);
        const status = res.data.status;
        setJudgingStatus(status);

        if (status !== 'QUEUED' && status !== 'JUDGING') {
          // Finished judging!
          setResults(res.data);
          setSubmitting(false);
          clearInterval(interval);
          if (status === 'ACCEPTED') {
            toast.success('Accepted! All test cases passed.');
          } else {
            toast.error(`Verdict: ${status.replace(/_/g, ' ')}`);
          }
        }
      } catch (err) {
        setError('Error polling submission results.');
        toast.error('Error polling submission results.');
        setSubmitting(false);
        clearInterval(interval);
      }
    }, 1500);
  };

  const getStatusColor = (status) => {
    switch (status?.toUpperCase()) {
      case 'ACCEPTED': return 'var(--color-success)';
      case 'WRONG_ANSWER': return 'var(--color-danger)';
      case 'COMPILATION_ERROR': return 'var(--color-warning)';
      case 'RUNTIME_ERROR': return 'var(--color-danger)';
      case 'TIME_LIMIT_EXCEEDED': return 'var(--color-warning)';
      default: return 'var(--text-secondary)';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Editor Options Bar */}
      <div style={{ padding: '0.5rem 1rem', background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Code2 size={16} style={{ color: 'var(--color-primary)' }} />
            <select 
              value={languageId} 
              onChange={(e) => setLanguageId(Number(e.target.value))}
              style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', color: 'white', padding: '0.3rem 0.6rem', borderRadius: '4px', fontSize: '0.85rem', cursor: 'pointer' }}
            >
              {LANGUAGES.map(lang => <option key={lang.id} value={lang.id}>{lang.name}</option>)}
            </select>
          </div>

          <button
            onClick={handleResetTemplate}
            title="Reset code to standard boilerplate"
            style={{
              background: 'transparent',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              padding: '0.3rem 0.6rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* Keystroke Velocity & Anomaly Forensics Bar */}
          <div 
            title="Real-time Client Keystroke Cadence and Clipboard Telemetry"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.3rem 0.65rem',
              background: cadenceStatus === 'ANOMALOUS_BURST' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(255, 255, 255, 0.04)',
              border: `1px solid ${cadenceStatus === 'ANOMALOUS_BURST' ? 'rgba(239, 68, 68, 0.4)' : 'var(--border-color)'}`,
              borderRadius: '4px',
              fontSize: '0.76rem',
              color: cadenceStatus === 'ANOMALOUS_BURST' ? '#f87171' : 'var(--text-secondary)'
            }}
          >
            <Activity size={13} style={{ color: cadenceStatus === 'ANOMALOUS_BURST' ? '#f87171' : 'var(--color-primary)' }} />
            <span>Cadence: <strong style={{ color: 'white' }}>{currentWpm} WPM</strong></span>
            <span style={{ opacity: 0.4 }}>•</span>
            <span>{keystrokeCount} keys</span>
            {burstPastesCount > 0 ? (
              <>
                <span style={{ opacity: 0.4 }}>•</span>
                <span style={{ color: '#f87171', fontWeight: 700 }}>🚨 {burstPastesCount} burst paste{burstPastesCount > 1 ? 's' : ''}</span>
              </>
            ) : (
              <>
                <span style={{ opacity: 0.4 }}>•</span>
                <span style={{ color: '#34d399', fontWeight: 500 }}>🛡️ Forensics Clean</span>
              </>
            )}
          </div>

          <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting} style={{ padding: '0.4rem 1.25rem', fontSize: '0.85rem' }}>
            {submitting ? (
              <>
                <Loader2 className="spinner" size={14} style={{ animation: 'spin 1s linear infinite' }} /> Judging ({judgingStatus})
              </>
            ) : (
              <>
                <Send size={14} /> Submit Code
              </>
            )}
          </button>
        </div>
      </div>

      {/* Real-time Forensic Alert Banner */}
      {lastForensicAlert && (
        <div style={{
          background: 'rgba(239, 68, 68, 0.15)',
          borderBottom: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#fca5a5',
          padding: '0.35rem 1rem',
          fontSize: '0.78rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldAlert size={14} style={{ color: '#ef4444' }} /> {lastForensicAlert}
          </span>
          <span style={{ fontSize: '0.72rem', opacity: 0.8 }}>Recorded to live invigilator timeline</span>
        </div>
      )}

      {/* Code Input Area - Monaco Editor */}
      <div style={{ flex: 1, position: 'relative', minHeight: '300px' }}>
        <Editor
          height="100%"
          language={currentLang.monacoLang}
          theme="vs-dark"
          value={sourceCode}
          onMount={handleEditorDidMount}
          onChange={handleCodeChange}
          loading={
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Loading Code Editor...
            </div>
          }
          options={{
            fontSize: 14,
            fontFamily: "'JetBrains Mono', Consolas, Monaco, monospace",
            minimap: { enabled: false },
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 4,
            wordWrap: 'on',
            readOnly: submitting,
            cursorBlinking: 'smooth',
            cursorSmoothCaretAnimation: 'on',
            autoClosingBrackets: 'always',
            autoClosingQuotes: 'always',
            formatOnType: true
          }}
        />
      </div>

      {/* Judging / Test Case Results Board */}
      {(judgingStatus || results || error) && (
        <div style={{ background: 'var(--bg-primary)', borderTop: '1px solid var(--border-color)', padding: '1.25rem', maxHeight: '250px', overflowY: 'auto' }}>
          {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.9rem' }}>{error}</div>}

          {submitting && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
              <Loader2 className="spinner" style={{ animation: 'spin 1.5s linear infinite' }} size={16} />
              <span>Compiling and running against test cases... Status: <strong style={{ color: 'var(--color-warning)' }}>{judgingStatus}</strong></span>
            </div>
          )}

          {results && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
                <h4 style={{ fontSize: '1rem' }}>
                  Result: <span style={{ color: getStatusColor(results.status) }}>{results.status}</span>
                </h4>
                <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  Passed: <strong>{results.passed} / {results.total}</strong> | Score: <strong style={{ color: 'var(--color-accent)' }}>{results.score}</strong>
                </div>
              </div>

              {results.error && (
                <pre style={{ background: 'rgba(239, 68, 68, 0.05)', color: 'var(--color-danger)', padding: '0.75rem', borderRadius: '4px', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.85rem', marginBottom: '1rem', whiteSpace: 'pre-wrap' }}>
                  {results.error}
                </pre>
              )}

              {results.testCaseResults && results.testCaseResults.length > 0 && (
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                    {results.testCaseResults.map((tc, idx) => {
                      const isPassed = tc.status?.toUpperCase() === 'ACCEPTED';
                      const isSelected = selectedTestCaseIdx === idx;
                      return (
                        <button 
                          key={tc.id || idx}
                          onClick={() => setSelectedTestCaseIdx(idx)}
                          style={{ 
                            display: 'flex', 
                            alignItems: 'center', 
                            gap: '6px', 
                            background: isSelected 
                              ? (isPassed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)')
                              : (isPassed ? 'rgba(16, 185, 129, 0.05)' : 'rgba(239, 68, 68, 0.05)'),
                            border: '1px solid',
                            borderColor: isSelected
                              ? (isPassed ? 'var(--color-success)' : 'var(--color-danger)')
                              : (isPassed ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)'),
                            padding: '0.4rem 0.75rem', 
                            borderRadius: '4px',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                            color: 'var(--text-primary)',
                            fontWeight: isSelected ? 600 : 400
                          }}
                          title={!isPassed && tc.message ? tc.message : undefined}
                        >
                          {isPassed ? <CheckCircle size={14} style={{ color: 'var(--color-success)' }} /> : <XCircle size={14} style={{ color: 'var(--color-danger)' }} />}
                          <span style={{ fontWeight: 500 }}>TC #{idx + 1}</span>
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                            ({isPassed ? 'Passed' : tc.status})
                          </span>
                          {tc.time !== null && tc.time !== undefined && (
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                              | {(tc.time * 1000).toFixed(0)}ms
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Render test case comparison details */}
                  {selectedTestCaseIdx !== null && results.testCaseResults[selectedTestCaseIdx] && (() => {
                    const tc = results.testCaseResults[selectedTestCaseIdx];
                    return (
                      <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '1rem', marginTop: '1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                          <h5 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600 }}>Test Case #{selectedTestCaseIdx + 1} Execution Details</h5>
                          <span style={{ fontSize: '0.8rem', color: tc.status?.toUpperCase() === 'ACCEPTED' ? 'var(--color-success)' : 'var(--color-danger)', fontWeight: 600 }}>
                            {tc.status} {tc.time !== null ? `(${ (tc.time * 1000).toFixed(0) }ms)` : ''}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          {tc.input !== undefined && tc.input !== null && (
                            <div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>Input:</div>
                              <pre style={{ margin: 0, padding: '0.5rem', background: 'var(--bg-secondary)', borderRadius: '4px', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem', overflowX: 'auto', whiteSpace: 'pre-wrap', border: '1px solid var(--border-color)' }}>
                                {tc.input || '[No Input]'}
                              </pre>
                            </div>
                          )}

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                            {tc.expectedOutput !== undefined && tc.expectedOutput !== null && (
                              <div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>Expected Output:</div>
                                <pre style={{ margin: 0, padding: '0.5rem', background: 'var(--bg-secondary)', borderRadius: '4px', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem', overflowX: 'auto', whiteSpace: 'pre-wrap', border: '1px solid var(--border-color)' }}>
                                  {tc.expectedOutput || '[No Output]'}
                                </pre>
                              </div>
                            )}

                            <div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>Your Output:</div>
                              <pre style={{ margin: 0, padding: '0.5rem', background: 'var(--bg-secondary)', borderRadius: '4px', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem', overflowX: 'auto', whiteSpace: 'pre-wrap', color: tc.status?.toUpperCase() === 'ACCEPTED' ? 'var(--color-success)' : 'var(--color-danger)', border: '1px solid var(--border-color)' }}>
                                {tc.stdout || '[No Output]'}
                              </pre>
                            </div>
                          </div>

                          {(tc.stderr || tc.message) && (
                            <div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--color-danger)', marginBottom: '0.2rem' }}>Error Details / Stderr:</div>
                              <pre style={{ margin: 0, padding: '0.5rem', background: 'rgba(239, 68, 68, 0.05)', color: 'var(--color-danger)', borderRadius: '4px', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem', overflowX: 'auto', whiteSpace: 'pre-wrap', border: '1px solid rgba(239, 68, 68, 0.1)' }}>
                                {tc.stderr || tc.message}
                              </pre>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Spinner Spin Animation */}
      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
