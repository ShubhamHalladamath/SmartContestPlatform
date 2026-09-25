import React, { useState, useEffect } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Doughnut, Bar, Scatter, Pie } from 'react-chartjs-2';
import { BarChart3, RefreshCw, TrendingUp, PieChart, Activity, Zap, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../utils/api';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

ChartJS.defaults.color = '#ffffff';
ChartJS.defaults.borderColor = 'rgba(255, 255, 255, 0.08)';
ChartJS.defaults.font.family = 'Outfit, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const CHART_COLORS = {
  primary: '#6366f1',
  primaryLight: 'rgba(99, 102, 241, 0.3)',
  accent: '#a855f7',
  accentLight: 'rgba(168, 85, 247, 0.3)',
  success: '#10b981',
  successLight: 'rgba(16, 185, 129, 0.2)',
  danger: '#ef4444',
  dangerLight: 'rgba(239, 68, 68, 0.2)',
  warning: '#f59e0b',
  warningLight: 'rgba(245, 158, 11, 0.2)',
  cyan: '#06b6d4',
  cyanLight: 'rgba(6, 182, 212, 0.2)',
  pink: '#ec4899',
  pinkLight: 'rgba(236, 72, 153, 0.2)',
  text: '#f1f5f9',
  textMuted: '#94a3b8',
  textLight: 'rgba(241, 245, 249, 0.4)',
  gridLine: 'rgba(255, 255, 255, 0.08)',
  white: '#ffffff',
};

const DARK_THEME_DEFAULTS = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 800, easing: 'easeInOutQuart' },
  plugins: {
    legend: {
      labels: {
        color: '#ffffff',
        fontColor: '#ffffff',
        font: { family: 'Outfit', size: 12, weight: '600' },
        usePointStyle: true,
        padding: 16
      }
    },
    tooltip: {
      backgroundColor: 'rgba(18, 18, 30, 0.95)',
      titleColor: '#ffffff',
      bodyColor: '#e2e8f0',
      borderColor: 'rgba(99, 102, 241, 0.4)',
      borderWidth: 1,
      cornerRadius: 8,
      padding: 12,
      titleFont: { family: 'Outfit', weight: '600' },
      bodyFont: { family: 'Outfit' },
    }
  },
  scales: {
    x: {
      ticks: { color: '#cbd5e1', font: { family: 'Outfit', size: 11, weight: '500' } },
      grid: { color: 'rgba(255, 255, 255, 0.08)' },
    },
    y: {
      ticks: { color: '#cbd5e1', font: { family: 'Outfit', size: 11, weight: '500' } },
      grid: { color: 'rgba(255, 255, 255, 0.08)' },
    }
  }
};

const chartCardStyle = {
  background: 'linear-gradient(135deg, rgba(20, 26, 42, 0.95) 0%, rgba(15, 20, 35, 0.95) 100%)',
  backdropFilter: 'blur(16px)',
  border: '1px solid rgba(99, 102, 241, 0.22)',
  borderRadius: '12px',
  padding: '1.4rem',
  boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
};

const chartContainerStyle = {
  position: 'relative',
  width: '100%',
  height: '320px',
};

const chartTitleStyle = {
  fontSize: '1.05rem',
  fontWeight: 700,
  color: '#ffffff',
  marginBottom: '0.5rem',
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
};

const chartSubtitleStyle = {
  fontSize: '0.82rem',
  color: '#cbd5e1',
  marginBottom: '1.15rem',
  fontWeight: 500,
};

// Fixed Motion Props - Forces animation on mount regardless of parent state
const cardMotionProps = {
  initial: "hidden",
  animate: "visible",
  variants: {
    hidden: { opacity: 0, y: 24, scale: 0.98 },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { type: 'spring', stiffness: 260, damping: 20 },
    },
  },
  whileHover: {
    y: -4,
    borderColor: 'rgba(99, 102, 241, 0.35)',
    boxShadow: '0 12px 36px 0 rgba(99, 102, 241, 0.15)',
    transition: { duration: 0.25, ease: 'easeOut' },
  },
};

// ============================================================
//  Individual Student Charts
// ============================================================

function RiskTimelineChart({ data }) {
  if (!data || !data.dataPoints || data.dataPoints.length === 0) return null;

  const chartData = {
    labels: data.dataPoints.map(p => p.time),
    datasets: [
      {
        label: 'Risk Score',
        data: data.dataPoints.map(p => p.riskScore),
        borderColor: CHART_COLORS.danger,
        backgroundColor: CHART_COLORS.dangerLight,
        fill: true,
        tension: 0.4,
        pointRadius: data.dataPoints.length > 50 ? 1 : 3,
        pointHoverRadius: 6,
        pointBackgroundColor: data.dataPoints.map(p =>
          p.riskScore >= 40 ? CHART_COLORS.danger : p.riskScore >= 15 ? CHART_COLORS.warning : CHART_COLORS.success
        ),
        borderWidth: 2,
      },
      {
        label: 'Running Average',
        data: data.dataPoints.map(p => p.avgRisk),
        borderColor: CHART_COLORS.accent,
        borderDash: [6, 3],
        fill: false,
        tension: 0.4,
        pointRadius: 0,
        borderWidth: 2,
      },
    ],
  };

  const options = {
    ...DARK_THEME_DEFAULTS,
    plugins: {
      ...DARK_THEME_DEFAULTS.plugins,
      title: { display: false },
      tooltip: {
        ...DARK_THEME_DEFAULTS.plugins.tooltip,
        callbacks: {
          afterBody: (context) => {
            const idx = context[0]?.dataIndex;
            if (idx != null && data.dataPoints[idx]) {
              const pt = data.dataPoints[idx];
              return [
                `Frame: #${pt.frameNumber}`,
                pt.hasViolation ? '⚠ Violation Detected' : '✓ Clean Frame'
              ];
            }
            return [];
          }
        }
      }
    },
    scales: {
      ...DARK_THEME_DEFAULTS.scales,
      x: {
        ...DARK_THEME_DEFAULTS.scales.x,
        title: { display: true, text: 'Time', color: '#ffffff', font: { family: 'Outfit', weight: '600' } },
        ticks: {
          ...DARK_THEME_DEFAULTS.scales.x.ticks,
          maxTicksLimit: 12,
          maxRotation: 45,
          color: '#cbd5e1',
        }
      },
      y: {
        ...DARK_THEME_DEFAULTS.scales.y,
        title: { display: true, text: 'Risk Score', color: '#ffffff', font: { family: 'Outfit', weight: '600' } },
        ticks: { color: '#cbd5e1' },
        beginAtZero: true,
      }
    }
  };

  return (
    <motion.div {...cardMotionProps} style={chartCardStyle}>
      <div style={chartTitleStyle}>
        <TrendingUp size={18} style={{ color: CHART_COLORS.danger }} />
        Risk Score Over Time
      </div>
      <div style={{ ...chartSubtitleStyle, color: '#cbd5e1' }}>
        {data.totalFrames} frames analyzed • Peak: <strong style={{ color: CHART_COLORS.danger }}>{data.maxRisk}</strong> • Avg: <strong style={{ color: CHART_COLORS.accent }}>{data.avgRisk}</strong>
      </div>
      <div style={chartContainerStyle}>
        <Line data={chartData} options={options} />
      </div>
    </motion.div>
  );
}

function ViolationBreakdownChart({ data }) {
  if (!data || !data.categories) return null;

  const categories = data.categories;
  const labels = Object.keys(categories);
  const values = Object.values(categories);

  if (labels.length === 0 && (!data.cleanFrames || data.cleanFrames === 0)) return null;

  const allLabels = [...labels, 'Clean Frames'];
  const allValues = [...values, data.cleanFrames || 0];

  const violationColors = [
    CHART_COLORS.danger,
    CHART_COLORS.warning,
    CHART_COLORS.pink,
    CHART_COLORS.accent,
    '#f97316',
    '#14b8a6',
    '#8b5cf6',
    '#f43f5e',
    '#eab308',
    CHART_COLORS.cyan,
  ];

  const backgroundColors = allLabels.map((_, i) =>
    i === allLabels.length - 1 ? CHART_COLORS.successLight : (violationColors[i % violationColors.length] + '40')
  );
  const borderColors = allLabels.map((_, i) =>
    i === allLabels.length - 1 ? CHART_COLORS.success : violationColors[i % violationColors.length]
  );

  const chartData = {
    labels: allLabels,
    datasets: [{
      data: allValues,
      backgroundColor: backgroundColors,
      borderColor: borderColors,
      borderWidth: 2,
      hoverOffset: 8,
    }]
  };

  const totalFrames = allValues.reduce((sum, val) => sum + val, 0);

  const options = {
    ...DARK_THEME_DEFAULTS,
    scales: undefined,
    cutout: '58%',
    plugins: {
      ...DARK_THEME_DEFAULTS.plugins,
      legend: {
        display: true,
        position: 'bottom',
        labels: {
          color: '#ffffff',
          fontColor: '#ffffff',
          padding: 14,
          font: { family: 'Outfit', size: 12, weight: '600' },
          usePointStyle: true,
          pointStyle: 'circle',
          generateLabels: (chart) => {
            const dataset = chart.data.datasets[0];
            return chart.data.labels.map((label, i) => ({
              text: `${label} (${dataset.data[i]})`,
              fillStyle: borderColors[i],
              strokeStyle: borderColors[i],
              fontColor: '#ffffff',
              color: '#ffffff',
              hidden: false,
              index: i,
              pointStyle: 'circle',
            }));
          }
        }
      },
      tooltip: {
        ...DARK_THEME_DEFAULTS.plugins.tooltip,
        callbacks: {
          label: (context) => {
            const val = context.raw || 0;
            const pct = totalFrames > 0 ? ((val / totalFrames) * 100).toFixed(1) : 0;
            return ` ${context.label}: ${val} frames (${pct}%)`;
          }
        }
      }
    }
  };

  return (
    <motion.div {...cardMotionProps} style={chartCardStyle}>
      <div style={chartTitleStyle}>
        <PieChart size={18} style={{ color: CHART_COLORS.warning }} />
        Violation Category Breakdown
      </div>
      <div style={{ ...chartSubtitleStyle, color: '#cbd5e1' }}>
        <strong style={{ color: '#ffffff' }}>{data.totalViolations}</strong> violations across {labels.length} categories • <strong style={{ color: '#10b981' }}>{data.cleanFrames}</strong> clean frames
      </div>
      <div style={{ ...chartContainerStyle, height: '280px' }}>
        <Doughnut data={chartData} options={options} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
        {allLabels.map((lbl, i) => {
          const val = allValues[i];
          const pct = totalFrames > 0 ? ((val / totalFrames) * 100).toFixed(1) : '0';
          const isClean = lbl === 'Clean Frames';
          return (
            <motion.div
              key={lbl}
              whileHover={{ scale: 1.05, y: -2 }}
              whileTap={{ scale: 0.96 }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                background: isClean ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                border: `1px solid ${borderColors[i]}`,
                borderRadius: '8px',
                fontSize: '0.82rem',
                cursor: 'pointer'
              }}
            >
              <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: borderColors[i], display: 'inline-block', boxShadow: `0 0 6px ${borderColors[i]}` }} />
              <span style={{ color: '#ffffff', fontWeight: 600 }}>{lbl}</span>
              <span style={{ background: 'rgba(0, 0, 0, 0.4)', color: isClean ? '#6ee7b7' : '#fca5a5', padding: '2px 8px', borderRadius: '6px', fontWeight: 700, fontSize: '0.8rem' }}>
                {val} ({pct}%)
              </span>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}

function DeviceStatsChart({ data }) {
  if (!data || !data.devices) return null;

  const devices = Array.from(data.devices);
  if (devices.length === 0) return null;

  const chartData = {
    labels: devices,
    datasets: [
      {
        label: 'Clean',
        data: devices.map(d => (data.clean && data.clean[d]) || 0),
        backgroundColor: CHART_COLORS.successLight,
        borderColor: CHART_COLORS.success,
        borderWidth: 1,
        borderRadius: 4,
      },
      {
        label: 'Flagged',
        data: devices.map(d => (data.flagged && data.flagged[d]) || 0),
        backgroundColor: CHART_COLORS.dangerLight,
        borderColor: CHART_COLORS.danger,
        borderWidth: 1,
        borderRadius: 4,
      },
      {
        label: 'Pending',
        data: devices.map(d => (data.pending && data.pending[d]) || 0),
        backgroundColor: CHART_COLORS.textLight,
        borderColor: CHART_COLORS.text,
        borderWidth: 1,
        borderRadius: 4,
      },
    ],
  };

  const options = {
    ...DARK_THEME_DEFAULTS,
    plugins: {
      ...DARK_THEME_DEFAULTS.plugins,
      title: { display: false },
      legend: {
        display: true,
        position: 'top',
        labels: {
          color: '#ffffff',
          fontColor: '#ffffff',
          font: { family: 'Outfit', size: 12, weight: '600' }
        }
      }
    },
    scales: {
      ...DARK_THEME_DEFAULTS.scales,
      x: {
        ...DARK_THEME_DEFAULTS.scales.x,
        stacked: true,
        ticks: { color: '#ffffff', font: { family: 'Outfit', size: 12, weight: '600' } }
      },
      y: {
        ...DARK_THEME_DEFAULTS.scales.y,
        stacked: true,
        beginAtZero: true,
        title: { display: true, text: 'Photo Count', color: '#ffffff', font: { family: 'Outfit', size: 12, weight: '600' } },
        ticks: { color: '#cbd5e1', font: { family: 'Outfit', size: 11, weight: '500' } }
      }
    }
  };

  return (
    <motion.div {...cardMotionProps} style={chartCardStyle}>
      <div style={chartTitleStyle}>
        <BarChart3 size={18} style={{ color: CHART_COLORS.primary }} />
        Device Analysis Comparison
      </div>
      <div style={{ ...chartSubtitleStyle, color: '#cbd5e1' }}>
        <strong style={{ color: '#ffffff' }}>{data.totalPhotos}</strong> total photos across {devices.length} device types
      </div>
      <div style={chartContainerStyle}>
        <Bar data={chartData} options={options} />
      </div>
    </motion.div>
  );
}

// ============================================================
//  Contest-Level Overview Charts
// ============================================================

function AllStudentsRiskChart({ data }) {
  if (!data || !data.students || data.students.length === 0) return null;

  const students = data.students.slice(0, 30);

  const chartData = {
    labels: students.map(s => s.username),
    datasets: [{
      label: 'Risk Score',
      data: students.map(s => s.riskScore),
      backgroundColor: students.map(s =>
        s.riskScore >= 50 ? CHART_COLORS.dangerLight :
        s.riskScore >= 20 ? CHART_COLORS.warningLight : CHART_COLORS.successLight
      ),
      borderColor: students.map(s =>
        s.riskScore >= 50 ? CHART_COLORS.danger :
        s.riskScore >= 20 ? CHART_COLORS.warning : CHART_COLORS.success
      ),
      borderWidth: 2,
      borderRadius: 6,
    }]
  };

  const options = {
    ...DARK_THEME_DEFAULTS,
    indexAxis: 'y',
    plugins: {
      ...DARK_THEME_DEFAULTS.plugins,
      legend: { display: false },
      tooltip: {
        ...DARK_THEME_DEFAULTS.plugins.tooltip,
        callbacks: {
          afterBody: (context) => {
            const idx = context[0]?.dataIndex;
            if (idx != null && students[idx]) {
              const st = students[idx];
              return [
                `Contest Score: ${st.contestScore}`,
                `Problems Solved: ${st.problemsSolved}`,
                `Stage: ${st.integrityStage}`,
                `Violations: ${st.violationCount}`,
              ];
            }
            return [];
          }
        }
      }
    },
    scales: {
      ...DARK_THEME_DEFAULTS.scales,
      x: {
        ...DARK_THEME_DEFAULTS.scales.x,
        beginAtZero: true,
        title: { display: true, text: 'Risk Score', color: CHART_COLORS.text, font: { family: 'Outfit' } },
      },
      y: {
        ...DARK_THEME_DEFAULTS.scales.y,
        ticks: {
          ...DARK_THEME_DEFAULTS.scales.y.ticks,
          font: { family: 'Outfit', size: 11 },
        }
      }
    }
  };

  const dynamicHeight = Math.max(320, students.length * 32);

  return (
    <motion.div {...cardMotionProps} style={chartCardStyle}>
      <div style={chartTitleStyle}>
        <Activity size={18} style={{ color: CHART_COLORS.accent }} />
        All Students — Risk Score Comparison
      </div>
      <div style={chartSubtitleStyle}>
        {data.totalStudents} students • Avg Risk: {data.avgRisk}% • Max: {data.maxRisk}% • Min: {data.minRisk}%
      </div>
      <div style={{ ...chartContainerStyle, height: `${dynamicHeight}px` }}>
        <Bar data={chartData} options={options} />
      </div>
    </motion.div>
  );
}

function IntegrityStageChart({ data }) {
  if (!data || !data.stageDistribution) return null;

  const dist = data.stageDistribution;
  const labels = Object.keys(dist);
  const values = Object.values(dist);

  const stageColors = {
    'Verified': CHART_COLORS.success,
    'Under Review': CHART_COLORS.warning,
    'High Risk': CHART_COLORS.danger,
  };

  const chartData = {
    labels,
    datasets: [{
      data: values,
      backgroundColor: labels.map(l => (stageColors[l] || CHART_COLORS.primary) + '40'),
      borderColor: labels.map(l => stageColors[l] || CHART_COLORS.primary),
      borderWidth: 2,
      hoverOffset: 10,
    }]
  };

  const options = {
    ...DARK_THEME_DEFAULTS,
    scales: undefined,
    plugins: {
      ...DARK_THEME_DEFAULTS.plugins,
      legend: {
        ...DARK_THEME_DEFAULTS.plugins.legend,
        position: 'bottom',
      },
      tooltip: {
        ...DARK_THEME_DEFAULTS.plugins.tooltip,
        callbacks: {
          label: (context) => {
            const total = values.reduce((a, b) => a + b, 0);
            const pct = total > 0 ? ((context.raw / total) * 100).toFixed(1) : 0;
            return ` ${context.label}: ${context.raw} students (${pct}%)`;
          }
        }
      }
    }
  };

  return (
    <motion.div {...cardMotionProps} style={chartCardStyle}>
      <div style={chartTitleStyle}>
        <PieChart size={18} style={{ color: CHART_COLORS.success }} />
        Integrity Stage Distribution
      </div>
      <div style={chartSubtitleStyle}>
        {data.totalStudents} total students across 3 integrity stages
      </div>
      <div style={{ ...chartContainerStyle, height: '300px' }}>
        <Pie data={chartData} options={options} />
      </div>
    </motion.div>
  );
}

function ScoreVsRiskScatterChart({ data }) {
  if (!data || !data.scatterData || data.scatterData.length === 0) return null;

  const chartData = {
    datasets: [{
      label: 'Students',
      data: data.scatterData.map(pt => ({ x: pt.x, y: pt.y })),
      backgroundColor: data.scatterData.map(pt =>
        pt.y >= 50 ? CHART_COLORS.dangerLight :
        pt.y >= 20 ? CHART_COLORS.warningLight : CHART_COLORS.primaryLight
      ),
      borderColor: data.scatterData.map(pt =>
        pt.y >= 50 ? CHART_COLORS.danger :
        pt.y >= 20 ? CHART_COLORS.warning : CHART_COLORS.primary
      ),
      borderWidth: 2,
      pointRadius: 8,
      pointHoverRadius: 12,
    }]
  };

  const options = {
    ...DARK_THEME_DEFAULTS,
    plugins: {
      ...DARK_THEME_DEFAULTS.plugins,
      legend: { display: false },
      tooltip: {
        ...DARK_THEME_DEFAULTS.plugins.tooltip,
        callbacks: {
          title: (context) => {
            const idx = context[0]?.dataIndex;
            return data.scatterData[idx]?.label || '';
          },
          label: (context) => {
            return `Contest Score: ${context.parsed.x} • Risk: ${context.parsed.y}%`;
          }
        }
      }
    },
    scales: {
      x: {
        ...DARK_THEME_DEFAULTS.scales.x,
        title: { display: true, text: 'Contest Score', color: CHART_COLORS.text, font: { family: 'Outfit', weight: '600' } },
        beginAtZero: true,
      },
      y: {
        ...DARK_THEME_DEFAULTS.scales.y,
        title: { display: true, text: 'Risk Score (%)', color: CHART_COLORS.text, font: { family: 'Outfit', weight: '600' } },
        beginAtZero: true,
      }
    }
  };

  return (
    <motion.div {...cardMotionProps} style={chartCardStyle}>
      <div style={chartTitleStyle}>
        <Zap size={18} style={{ color: CHART_COLORS.cyan }} />
        Contest Score vs Risk Score
      </div>
      <div style={chartSubtitleStyle}>
        Each dot represents a student — hover for details. Ideal students appear bottom-right (high score, low risk).
      </div>
      <div style={chartContainerStyle}>
        <Scatter data={chartData} options={options} />
      </div>
    </motion.div>
  );
}

function RiskHistogramChart({ data }) {
  if (!data || !data.riskHistogram) return null;

  const labels = Object.keys(data.riskHistogram);
  const values = Object.values(data.riskHistogram);

  const barColors = labels.map(label => {
    if (label.includes('0-10') || label.includes('10-20')) return CHART_COLORS.success;
    if (label.includes('20-30') || label.includes('30-40')) return CHART_COLORS.warning;
    return CHART_COLORS.danger;
  });

  const chartData = {
    labels,
    datasets: [{
      label: 'Student Count',
      data: values,
      backgroundColor: barColors.map(c => c + '40'),
      borderColor: barColors,
      borderWidth: 2,
      borderRadius: 6,
    }]
  };

  const options = {
    ...DARK_THEME_DEFAULTS,
    plugins: {
      ...DARK_THEME_DEFAULTS.plugins,
      legend: { display: false },
    },
    scales: {
      ...DARK_THEME_DEFAULTS.scales,
      x: {
        ...DARK_THEME_DEFAULTS.scales.x,
        title: { display: true, text: 'Risk Score Range', color: CHART_COLORS.text, font: { family: 'Outfit' } },
      },
      y: {
        ...DARK_THEME_DEFAULTS.scales.y,
        beginAtZero: true,
        title: { display: true, text: 'Number of Students', color: CHART_COLORS.text, font: { family: 'Outfit' } },
        ticks: {
          ...DARK_THEME_DEFAULTS.scales.y.ticks,
          stepSize: 1,
        }
      }
    }
  };

  return (
    <motion.div {...cardMotionProps} style={chartCardStyle}>
      <div style={chartTitleStyle}>
        <BarChart3 size={18} style={{ color: CHART_COLORS.warning }} />
        Risk Score Distribution
      </div>
      <div style={chartSubtitleStyle}>
        Histogram of how students are distributed across risk score ranges
      </div>
      <div style={chartContainerStyle}>
        <Bar data={chartData} options={options} />
      </div>
    </motion.div>
  );
}

// ============================================================
//  Main Exported Components
// ============================================================

export function IndividualAnalytics({ sessionId, detail }) {
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchSnapshots();
  }, [sessionId]);

  const fetchSnapshots = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get(`/api/proctoring/admin/analytics/session/${sessionId}`);
      setSnapshots(res.data);
    } catch (err) {
      setError('Analytics not yet generated for this session.');
    } finally {
      setLoading(false);
    }
  };

  const getSnapshotData = (type) => {
    const snap = snapshots.find(s => s.snapshotType === type);
    if (!snap || !snap.snapshotData) return null;
    try {
      return JSON.parse(snap.snapshotData);
    } catch (e) {
      return null;
    }
  };

  if (loading) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '2rem', color: '#9aa0b9' }}>
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }} style={{ display: 'inline-flex', marginRight: '0.5rem' }}>
          <RefreshCw size={16} />
        </motion.div>
        Loading analytics data...
      </motion.div>
    );
  }

  // Synthesize from live detail if backend snapshot records don't exist yet
  const riskTimeline = getSnapshotData('RISK_TIMELINE') || (() => {
    if (!detail?.images || detail.images.length === 0) return null;
    const sorted = [...detail.images].sort((a, b) => new Date(a.capturedAt || 0) - new Date(b.capturedAt || 0));
    const timeline = sorted.map((img, idx) => ({
      timestamp: new Date(img.capturedAt).toLocaleTimeString(),
      riskScore: Math.round(img.riskScore || 0),
      hasViolation: Boolean(img.hasViolation || (img.riskScore && img.riskScore > 20)),
      frameNumber: idx + 1,
      deviceType: img.deviceType || 'LAPTOP'
    }));
    const risks = timeline.map(t => t.riskScore);
    const maxRisk = risks.length > 0 ? Math.max(...risks) : 0;
    const avgRisk = risks.length > 0 ? Math.round(risks.reduce((a, b) => a + b, 0) / risks.length) : 0;
    return {
      totalFrames: timeline.length,
      maxRisk,
      avgRisk,
      timeline
    };
  })();

  const violationBreakdown = getSnapshotData('VIOLATION_BREAKDOWN') || (() => {
    if (!detail) return null;
    const categories = {};
    (detail.events || []).forEach(evt => {
      if (evt.eventType && evt.eventType !== 'SESSION_CREATED') {
        const name = evt.eventType.replace(/_/g, ' ');
        categories[name] = (categories[name] || 0) + 1;
      }
    });
    let flaggedFrames = 0;
    (detail.images || []).forEach(img => {
      if (img.hasViolation || (img.riskScore && img.riskScore > 20)) {
        flaggedFrames++;
      }
    });
    const totalViolations = Object.values(categories).reduce((a, b) => a + b, 0) + flaggedFrames;
    const totalPhotos = detail.photoCount || (detail.images ? detail.images.length : 0);
    const cleanFrames = Math.max(0, totalPhotos - flaggedFrames);
    if (totalViolations === 0 && cleanFrames === 0) return null;
    return {
      totalViolations,
      cleanFrames,
      categories
    };
  })();

  const deviceStats = getSnapshotData('DEVICE_STATS') || (() => {
    if (!detail?.images || detail.images.length === 0) return null;
    const hasMobile = detail.images.some(img => img.deviceType?.includes('MOBILE'));
    const devices = hasMobile ? ['LAPTOP', 'MOBILE'] : ['LAPTOP'];
    const clean = {};
    const flagged = {};
    const pending = {};
    devices.forEach(d => { clean[d] = 0; flagged[d] = 0; pending[d] = 0; });
    detail.images.forEach(img => {
      const d = img.deviceType?.includes('MOBILE') ? 'MOBILE' : 'LAPTOP';
      if (!clean[d]) clean[d] = 0;
      if (!flagged[d]) flagged[d] = 0;
      if (!pending[d]) pending[d] = 0;
      if (img.hasViolation || (img.riskScore && img.riskScore > 20)) {
        flagged[d]++;
      } else if (img.analysisStatus === 'COMPLETED') {
        clean[d]++;
      } else {
        pending[d]++;
      }
    });
    return { devices, clean, flagged, pending };
  })();

  if (loading && !riskTimeline && !violationBreakdown && !deviceStats) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '2rem', color: '#cbd5e1' }}>
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }} style={{ display: 'inline-flex', marginRight: '0.5rem' }}>
          <RefreshCw size={16} />
        </motion.div>
        Loading telemetry and analytics graphs...
      </motion.div>
    );
  }

  if (!riskTimeline && !violationBreakdown && !deviceStats) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ ...chartCardStyle, textAlign: 'center', padding: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
        <AlertTriangle size={26} style={{ color: '#f59e0b' }} />
        <div style={{ color: '#ffffff', fontWeight: 600, fontSize: '0.95rem' }}>Telemetry Graphs Pending</div>
        <div style={{ color: '#cbd5e1', fontSize: '0.82rem' }}>
          {error || 'No visual frames or telemetry events recorded yet for this session.'}
        </div>
      </motion.div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {riskTimeline && <RiskTimelineChart data={riskTimeline} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem' }}>
        {violationBreakdown && <ViolationBreakdownChart data={violationBreakdown} />}
        {deviceStats && <DeviceStatsChart data={deviceStats} />}
      </div>
    </div>
  );
}

export function ContestAnalytics({ contestId }) {
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (contestId) fetchSnapshots();
  }, [contestId]);

  const fetchSnapshots = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get(`/api/proctoring/admin/analytics/contest/${contestId}`);
      setSnapshots(res.data);
    } catch (err) {
      setError('Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  const generateAnalytics = async () => {
    try {
      setGenerating(true);
      setError('');
      await api.post(`/api/proctoring/admin/analytics/contest/${contestId}/generate`);
      await fetchSnapshots();
    } catch (err) {
      setError('Failed to generate analytics: ' + (err.response?.data?.message || err.message));
    } finally {
      setGenerating(false);
    }
  };

  const overviewData = (() => {
    const snap = snapshots.find(s => s.snapshotType === 'CONTEST_OVERVIEW');
    return snap?.snapshotData ? JSON.parse(snap.snapshotData) : null;
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <motion.div
        {...cardMotionProps}
        style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '1rem 1.5rem', background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12) 0%, rgba(168, 85, 247, 0.08) 100%)',
          border: '1px solid rgba(99, 102, 241, 0.25)', borderRadius: '12px', boxShadow: '0 4px 20px rgba(0, 0, 0, 0.2)'
        }}
      >
        <div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#f5f5f7', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BarChart3 size={20} style={{ color: '#6366f1' }} />
            Contest Analytics Dashboard
          </div>
          <div style={{ fontSize: '0.8rem', color: '#9aa0b9', marginTop: '0.25rem' }}>
            Interactive graphs showing risk distributions, score correlations, and integrity analysis
          </div>
        </div>
        <motion.button
          className="btn btn-primary" onClick={generateAnalytics} disabled={generating}
          whileHover={{ scale: 1.04, filter: 'brightness(1.1)' }} whileTap={{ scale: 0.96 }}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.5rem 1rem', fontSize: '0.85rem', fontWeight: 600, cursor: generating ? 'not-allowed' : 'pointer' }}
        >
          <motion.div animate={generating ? { rotate: 360 } : { rotate: 0 }} transition={generating ? { duration: 1, repeat: Infinity, ease: 'linear' } : {}} style={{ display: 'inline-flex' }}>
            <RefreshCw size={14} />
          </motion.div>
          {generating ? 'Generating...' : (snapshots.length > 0 ? '🔄 Refresh Analytics' : '⚡ Generate Analytics')}
        </motion.button>
      </motion.div>

      <AnimatePresence>
        {error && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} style={{ color: '#ef4444', fontSize: '0.85rem', textAlign: 'center', padding: '0.5rem' }}>
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {loading && !overviewData && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '3rem', color: '#9aa0b9' }}>
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }} style={{ display: 'inline-flex', marginRight: '0.5rem' }}>
            <RefreshCw size={16} />
          </motion.div>
          Loading analytics...
        </motion.div>
      )}

      {!loading && !overviewData && !error && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ ...chartCardStyle, textAlign: 'center', padding: '3rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
          <BarChart3 size={48} style={{ color: 'rgba(99, 102, 241, 0.4)' }} />
          <div style={{ color: '#f5f5f7', fontSize: '1.1rem', fontWeight: 600 }}>No Analytics Generated Yet</div>
          <div style={{ color: '#9aa0b9', fontSize: '0.85rem', maxWidth: '400px' }}>
            Click <strong>"⚡ Generate Analytics"</strong> above to process proctoring data and create interactive charts.
          </div>
        </motion.div>
      )}

      {overviewData && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem' }}>
            {[
              { label: 'Total Students', value: overviewData.totalStudents, color: CHART_COLORS.primary, icon: '👥' },
              { label: 'Average Risk', value: `${overviewData.avgRisk}%`, color: CHART_COLORS.warning, icon: '📊' },
              { label: 'Max Risk', value: `${overviewData.maxRisk}%`, color: CHART_COLORS.danger, icon: '🔴' },
              { label: 'Min Risk', value: `${overviewData.minRisk}%`, color: CHART_COLORS.success, icon: '🟢' },
            ].map((stat, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1, type: 'spring', stiffness: 260, damping: 20 }}
                whileHover={{ y: -5, scale: 1.02, boxShadow: `0 8px 24px ${stat.color}33`, borderColor: `${stat.color}80` }}
                style={{ ...chartCardStyle, padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'default' }}
              >
                <div style={{ fontSize: '1.5rem' }}>{stat.icon}</div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: '#9aa0b9', fontWeight: 500 }}>{stat.label}</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 800, color: stat.color }}>{stat.value}</div>
                </div>
              </motion.div>
            ))}
          </div>

          <AllStudentsRiskChart data={overviewData} />
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
            <IntegrityStageChart data={overviewData} />
            <RiskHistogramChart data={overviewData} />
          </div>

          <ScoreVsRiskScatterChart data={overviewData} />
        </>
      )}
    </div>
  );
}