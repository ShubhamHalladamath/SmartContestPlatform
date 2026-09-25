import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Users, Award, Play, Clock, Trophy, X, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../utils/api';
import { toast } from '../context/ToastContext';
import Leaderboard from './Leaderboard';

export default function ContestList() {
  const [contests, setContests] = useState([]);
  const [enrollments, setEnrollments] = useState({}); // maps contestId -> enrollment record
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resultsModalContest, setResultsModalContest] = useState(null);
  const navigate = useNavigate();

  const fetchContests = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/api/contests');
      const list = Array.isArray(res.data) ? res.data : [];
      setContests(list);

      // Fetch user's personal enrollment for each contest to know if they gave/completed the test
      const map = {};
      await Promise.all(
        list.map(async (c) => {
          try {
            const enRes = await api.get(`/api/contests/${c.id}/enrollment`);
            if (enRes.data) {
              map[c.id] = enRes.data;
            }
          } catch (e) {
            // Not enrolled or 404 is normal
          }
        })
      );

      setEnrollments(map);
    } catch (err) {
      if (err.response?.status === 403 || err.response?.status === 401) {
        setError('Your login session has expired. Please log out and sign in again.');
      } else {
        setError('Failed to fetch contests');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContests();
  }, []);

  const handleEnroll = async (contestId) => {
    try {
      const res = await api.post(`/api/contests/${contestId}/enroll`);
      setEnrollments(prev => ({ ...prev, [contestId]: res.data }));
      fetchContests(); // Refresh status
      toast.success('Successfully enrolled in contest!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to enroll');
    }
  };

  const handleEnrollAndEnter = async (contestId) => {
    try {
      const res = await api.post(`/api/contests/${contestId}/enroll`);
      setEnrollments(prev => ({ ...prev, [contestId]: res.data }));
      navigate(`/contests/${contestId}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to enroll and enter');
    }
  };

  const handleStart = (contestId) => {
    navigate(`/contests/${contestId}`);
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'LIVE':
        return (
          <motion.span
            className="badge badge-live"
            animate={{
              boxShadow: [
                '0 0 0px rgba(74, 222, 128, 0)',
                '0 0 12px rgba(74, 222, 128, 0.35)',
                '0 0 0px rgba(74, 222, 128, 0)'
              ]
            }}
            transition={{
              duration: 2.5,
              repeat: Infinity,
              ease: 'easeInOut'
            }}
          >
            <motion.span
              animate={{
                opacity: [1, 0.4, 1],
                scale: [1, 0.8, 1]
              }}
              transition={{
                duration: 1.5,
                repeat: Infinity,
                ease: 'easeInOut'
              }}
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: '#4ade80',
                display: 'inline-block',
                marginRight: '6px'
              }}
            />
            Live
          </motion.span>
        );

      case 'UPCOMING':
        return (
          <motion.span
            className="badge badge-upcoming"
            whileHover={{
              y: -1,
              scale: 1.03
            }}
            transition={{
              type: 'spring',
              stiffness: 400,
              damping: 20
            }}
          >
            Upcoming
          </motion.span>
        );

      case 'ENDED':
        return (
          <motion.span
            className="badge badge-ended"
            whileHover={{
              scale: 1.03
            }}
          >
            Ended
          </motion.span>
        );

      default:
        return (
          <span className="badge badge-ended">
            {status}
          </span>
        );
    }
  };

  /* =========================================================
     FRAMER MOTION VARIANTS
  ========================================================= */

  const pageVariants = {
    hidden: {
      opacity: 0,
      y: 18
    },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.65,
        ease: [0.22, 1, 0.36, 1]
      }
    }
  };

  const headerVariants = {
    hidden: {
      opacity: 0,
      y: -15
    },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.65,
        ease: [0.22, 1, 0.36, 1]
      }
    }
  };

  const cardContainerVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.08,
        delayChildren: 0.12
      }
    }
  };

  const cardVariants = {
    hidden: {
      opacity: 0,
      y: 28,
      scale: 0.97
    },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        duration: 0.6,
        ease: [0.22, 1, 0.36, 1]
      }
    }
  };

  const buttonTransition = {
    type: 'spring',
    stiffness: 420,
    damping: 22
  };

  if (loading) {
    return (
      <div
        style={{
          minHeight: '70vh',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          fontSize: '1.2rem',
          color: 'var(--text-secondary)'
        }}
      >
        <motion.div
          initial={{
            opacity: 0,
            scale: 0.9
          }}
          animate={{
            opacity: 1,
            scale: 1
          }}
          transition={{
            duration: 0.4
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px'
          }}
        >
          <motion.div
            animate={{
              rotate: 360
            }}
            transition={{
              duration: 1,
              repeat: Infinity,
              ease: 'linear'
            }}
            style={{
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              border: '2px solid rgba(255,255,255,0.12)',
              borderTopColor: 'var(--color-primary)'
            }}
          />

          Loading contests...
        </motion.div>
      </div>
    );
  }

  return (
    <div
      className="main-content"
      style={{
        position: 'relative',
        overflow: 'hidden'
      }}
    >

      {/* =========================================================
          SUBTLE LIQUID BACKGROUND
          Visual only - no logic changes
      ========================================================= */}

      <div
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
          zIndex: -1
        }}
      >

        {/* Purple liquid */}
        <motion.div
          animate={{
            x: [0, 60, -30, 0],
            y: [0, -40, 25, 0],
            scale: [1, 1.08, 0.96, 1]
          }}
          transition={{
            duration: 20,
            repeat: Infinity,
            ease: 'easeInOut'
          }}
          style={{
            position: 'absolute',
            width: '520px',
            height: '520px',
            top: '-220px',
            right: '-140px',
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(124,58,237,0.13) 0%, rgba(124,58,237,0.04) 38%, transparent 72%)',
            filter: 'blur(35px)'
          }}
        />

        {/* Cyan liquid */}
        <motion.div
          animate={{
            x: [0, -50, 25, 0],
            y: [0, 40, -25, 0],
            scale: [1, 0.94, 1.08, 1]
          }}
          transition={{
            duration: 24,
            repeat: Infinity,
            ease: 'easeInOut'
          }}
          style={{
            position: 'absolute',
            width: '480px',
            height: '480px',
            left: '-220px',
            bottom: '-200px',
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(6,182,212,0.09) 0%, rgba(6,182,212,0.03) 40%, transparent 72%)',
            filter: 'blur(40px)'
          }}
        />

        {/* Center glow */}
        <motion.div
          animate={{
            opacity: [0.15, 0.35, 0.15],
            scale: [1, 1.12, 1]
          }}
          transition={{
            duration: 8,
            repeat: Infinity,
            ease: 'easeInOut'
          }}
          style={{
            position: 'absolute',
            width: '320px',
            height: '320px',
            top: '35%',
            left: '45%',
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(139,92,246,0.05), transparent 70%)',
            filter: 'blur(35px)'
          }}
        />

      </div>

      <motion.div
        variants={pageVariants}
        initial="hidden"
        animate="visible"
      >

        {/* =========================================================
            HEADER
        ========================================================= */}

        <motion.div
          variants={headerVariants}
          style={{
            marginBottom: '2.5rem'
          }}
        >
          <motion.h1
            className="gradient-text"
            style={{
              fontSize: '2.25rem',
              marginBottom: '0.5rem',
              letterSpacing: '-0.035em'
            }}
          >
            Active Coding Contests
          </motion.h1>

          <motion.p
            style={{
              color: 'var(--text-secondary)'
            }}
            initial={{
              opacity: 0
            }}
            animate={{
              opacity: 1
            }}
            transition={{
              delay: 0.2,
              duration: 0.5
            }}
          >
            Enroll and compete to showcase your algorithmic skills on the scoreboard.
          </motion.p>
        </motion.div>

        {/* =========================================================
            ERROR
        ========================================================= */}

        <AnimatePresence>
          {error && (
            <motion.div
              className="glass-card"
              initial={{
                opacity: 0,
                y: -15,
                height: 0
              }}
              animate={{
                opacity: 1,
                y: 0,
                height: 'auto'
              }}
              exit={{
                opacity: 0,
                y: -10,
                height: 0
              }}
              transition={{
                duration: 0.35
              }}
              style={{
                padding: '1.25rem 1.5rem',
                marginBottom: '1.75rem',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                background: 'rgba(239, 68, 68, 0.05)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem',
                overflow: 'hidden'
              }}
            >
              <div>
                <div
                  style={{
                    color: 'var(--color-danger)',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    marginBottom: '0.2rem'
                  }}
                >
                  {error}
                </div>

                <span
                  style={{
                    color: 'var(--text-secondary)',
                    fontSize: '0.82rem'
                  }}
                >
                  Click below to sign in and refresh your secure session token.
                </span>
              </div>

              <motion.button
                className="btn btn-primary"
                style={{
                  fontSize: '0.85rem',
                  padding: '0.45rem 1.15rem'
                }}
                onClick={() => {
                  localStorage.removeItem('accessToken');
                  localStorage.removeItem('user');
                  window.dispatchEvent(new Event('auth-change'));
                  navigate('/login');
                }}
                whileHover={{
                  scale: 1.03
                }}
                whileTap={{
                  scale: 0.96
                }}
                transition={buttonTransition}
              >
                Log In Again
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* =========================================================
            EMPTY STATE
        ========================================================= */}

        {contests.length === 0 ? (
          <motion.div
            className="glass-card"
            initial={{
              opacity: 0,
              y: 25,
              scale: 0.98
            }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1
            }}
            transition={{
              duration: 0.6,
              ease: [0.22, 1, 0.36, 1]
            }}
            style={{
              textAlign: 'center',
              padding: '3rem'
            }}
          >
            <motion.div
              animate={{
                y: [0, -5, 0]
              }}
              transition={{
                duration: 2.5,
                repeat: Infinity,
                ease: 'easeInOut'
              }}
              style={{
                fontSize: '2rem',
                marginBottom: '0.75rem'
              }}
            >
              🏆
            </motion.div>

            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '1.1rem'
              }}
            >
              No contests are available right now. Check back later!
            </p>
          </motion.div>
        ) : (

          /* =========================================================
              CONTEST GRID
          ========================================================= */

          <motion.div
            variants={cardContainerVariants}
            initial="hidden"
            animate="visible"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
              gap: '1.5rem'
            }}
          >
            {contests.map((contest) => {
              const startDate = new Date(contest.startTime).toLocaleString();
              const durationHrs = Math.floor(contest.duration / 60);
              const durationMins = contest.duration % 60;
              const enrollment = enrollments[contest.id];
              const isEnrolled = Boolean(enrollment);
              const hasSubmitted = enrollment?.status === 'COMPLETED';
              const hasStarted = enrollment?.status === 'STARTED';

              return (
                <motion.div
                  key={contest.id}
                  variants={cardVariants}
                  whileHover={{
                    y: -7,
                    scale: 1.012
                  }}
                  transition={{
                    duration: 0.35,
                    ease: [0.22, 1, 0.36, 1]
                  }}
                  style={{
                    position: 'relative',
                    borderRadius: '18px'
                  }}
                >

                  {/* Animated card glow */}

                  <motion.div
                    initial={{
                      opacity: 0
                    }}
                    whileHover={{
                      opacity: 1
                    }}
                    transition={{
                      duration: 0.35
                    }}
                    style={{
                      position: 'absolute',
                      inset: '-1px',
                      borderRadius: '19px',
                      background:
                        'linear-gradient(135deg, rgba(139,92,246,0.45), rgba(6,182,212,0.16), transparent 70%)',
                      filter: 'blur(7px)',
                      pointerEvents: 'none'
                    }}
                  />

                  <div
                    className="glass-card"
                    style={{
                      position: 'relative',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      overflow: 'hidden'
                    }}
                  >

                    {/* Moving highlight */}

                    <motion.div
                      initial={{
                        left: '-100%'
                      }}
                      whileHover={{
                        left: '130%'
                      }}
                      transition={{
                        duration: 0.8,
                        ease: 'easeInOut'
                      }}
                      style={{
                        position: 'absolute',
                        top: 0,
                        width: '70%',
                        height: '1px',
                        background:
                          'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)',
                        pointerEvents: 'none'
                      }}
                    />

                    <div>

                      {/* =================================================
                          TOP ROW
                      ================================================= */}

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '1rem',
                          gap: '0.5rem',
                          flexWrap: 'wrap'
                        }}
                      >

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem'
                          }}
                        >
                          {getStatusBadge(contest.status)}

                          {hasSubmitted && (
                            <motion.span
                              className="badge"
                              initial={{
                                opacity: 0,
                                scale: 0.85
                              }}
                              animate={{
                                opacity: 1,
                                scale: 1
                              }}
                              transition={{
                                duration: 0.3
                              }}
                              style={{
                                background: 'rgba(74, 222, 128, 0.15)',
                                color: '#4ade80',
                                border: '1px solid rgba(74, 222, 128, 0.3)',
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '0.72rem'
                              }}
                            >
                              <CheckCircle2 size={11} /> Test Submitted
                            </motion.span>
                          )}

                          {!hasSubmitted && isEnrolled && contest.status === 'UPCOMING' && (
                            <motion.span
                              className="badge"
                              initial={{
                                opacity: 0,
                                scale: 0.85
                              }}
                              animate={{
                                opacity: 1,
                                scale: 1
                              }}
                              transition={{
                                duration: 0.3
                              }}
                              style={{
                                background: 'rgba(99, 102, 241, 0.15)',
                                color: '#818cf8',
                                border: '1px solid rgba(99, 102, 241, 0.3)',
                                fontSize: '0.72rem'
                              }}
                            >
                              Enrolled
                            </motion.span>
                          )}
                        </div>

                        <motion.span
                          whileHover={{
                            color: 'var(--text-primary)',
                            x: 2
                          }}
                          style={{
                            fontSize: '0.8rem',
                            color: 'var(--text-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Clock size={12} /> {durationHrs}h {durationMins}m
                        </motion.span>
                      </div>

                      {/* =================================================
                          TITLE
                      ================================================= */}

                      <motion.h3
                        style={{
                          fontSize: '1.25rem',
                          marginBottom: '0.75rem',
                          fontWeight: 600
                        }}
                        whileHover={{
                          x: 3
                        }}
                        transition={{
                          duration: 0.2
                        }}
                      >
                        {contest.title}
                      </motion.h3>

                      {/* =================================================
                          DESCRIPTION
                      ================================================= */}

                      <p
                        style={{
                          color: 'var(--text-secondary)',
                          fontSize: '0.9rem',
                          marginBottom: '1.5rem',
                          minHeight: '40px',
                          lineHeight: 1.55
                        }}
                      >
                        {contest.description}
                      </p>

                      {/* =================================================
                          START DATE
                      ================================================= */}

                      <motion.div
                        whileHover={{
                          backgroundColor: 'rgba(139,92,246,0.07)',
                          borderColor: 'rgba(139,92,246,0.16)'
                        }}
                        transition={{
                          duration: 0.25
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem',
                          background: 'rgba(255,255,255,0.02)',
                          padding: '0.75rem 1rem',
                          borderRadius: 'var(--radius-sm)',
                          marginBottom: '1.5rem',
                          border: '1px solid transparent'
                        }}
                      >
                        <div
                          style={{
                            fontSize: '0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}
                        >
                          <Calendar
                            size={14}
                            style={{
                              color: 'var(--color-primary)'
                            }}
                          />

                          <span>
                            Starts: {startDate}
                          </span>
                        </div>
                      </motion.div>
                    </div>

                    {/* =================================================
                        ACTIONS
                    ================================================= */}

                    <div
                      style={{
                        display: 'flex',
                        gap: '0.75rem',
                        marginTop: '1rem'
                      }}
                    >

                      {hasSubmitted ? (
                        // User took/submitted this test - always provide "View Results"
                        <motion.button
                          className="btn btn-primary"
                          style={{
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                          }}
                          onClick={() => setResultsModalContest(contest)}
                          whileHover={{
                            scale: 1.025
                          }}
                          whileTap={{
                            scale: 0.96
                          }}
                          transition={buttonTransition}
                        >
                          <Award size={16} /> View Results
                        </motion.button>
                      ) : contest.status === 'LIVE' ? (
                        isEnrolled ? (
                          <motion.button
                            className="btn btn-primary"
                            style={{
                              flex: 1,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}
                            onClick={() => handleStart(contest.id)}
                            whileHover={{
                              scale: 1.025
                            }}
                            whileTap={{
                              scale: 0.96
                            }}
                            transition={buttonTransition}
                          >
                            <Play size={16} /> {hasStarted ? 'Resume Contest' : 'Enter Contest'}
                          </motion.button>
                        ) : (
                          <motion.button
                            className="btn btn-primary"
                            style={{
                              flex: 1,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}
                            onClick={() => handleEnrollAndEnter(contest.id)}
                            whileHover={{
                              scale: 1.025
                            }}
                            whileTap={{
                              scale: 0.96
                            }}
                            transition={buttonTransition}
                          >
                            <Play size={16} /> Enroll & Enter
                          </motion.button>
                        )
                      ) : contest.status === 'UPCOMING' ? (
                        isEnrolled ? (
                          <motion.button
                            className="btn btn-secondary"
                            style={{
                              flex: 1,
                              opacity: 0.85,
                              cursor: 'default',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}
                            disabled
                          >
                            <Users size={16} /> Enrolled
                          </motion.button>
                        ) : (
                          <motion.button
                            className="btn btn-secondary"
                            style={{
                              flex: 1
                            }}
                            onClick={() => handleEnroll(contest.id)}
                            whileHover={{
                              scale: 1.025
                            }}
                            whileTap={{
                              scale: 0.96
                            }}
                            transition={buttonTransition}
                          >
                            Enroll Now
                          </motion.button>
                        )
                      ) : contest.status === 'ENDED' ? (
                        // User did NOT submit/give this test, show View Scoreboard
                        <motion.button
                          className="btn btn-secondary"
                          style={{
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                          }}
                          onClick={() => setResultsModalContest(contest)}
                          whileHover={{
                            scale: 1.025
                          }}
                          whileTap={{
                            scale: 0.96
                          }}
                          transition={buttonTransition}
                        >
                          <Trophy size={16} /> View Scoreboard
                        </motion.button>
                      ) : (
                        <span
                          style={{
                            color: 'var(--text-secondary)',
                            fontSize: '0.85rem'
                          }}
                        >
                          Contest Concluded
                        </span>
                      )}

                    </div>

                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}

        {/* =========================================================
            CONTEST RESULTS & OFFICIAL LEADERBOARD MODAL
        ========================================================= */}

        <AnimatePresence>
          {resultsModalContest && (
            <motion.div
              initial={{
                opacity: 0
              }}
              animate={{
                opacity: 1
              }}
              exit={{
                opacity: 0
              }}
              transition={{
                duration: 0.25
              }}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(0, 0, 0, 0.78)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 1000,
                padding: '1.5rem'
              }}
              onClick={() => setResultsModalContest(null)}
            >

              <motion.div
                initial={{
                  opacity: 0,
                  scale: 0.92,
                  y: 25,
                  filter: 'blur(5px)'
                }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  filter: 'blur(0px)'
                }}
                exit={{
                  opacity: 0,
                  scale: 0.94,
                  y: 15,
                  filter: 'blur(4px)'
                }}
                transition={{
                  type: 'spring',
                  stiffness: 280,
                  damping: 24
                }}
                className="glass-card"
                style={{
                  maxWidth: '850px',
                  width: '100%',
                  maxHeight: '88vh',
                  overflowY: 'auto',
                  padding: '2rem',
                  position: 'relative',
                  border: '1px solid rgba(99, 102, 241, 0.35)',
                  boxShadow:
                    '0 20px 50px rgba(0, 0, 0, 0.65), 0 0 50px rgba(99, 102, 241, 0.08)'
                }}
                onClick={(e) => e.stopPropagation()}
              >

                {/* Modal Header */}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: '1.5rem',
                    borderBottom: '1px solid var(--border-color)',
                    paddingBottom: '1rem'
                  }}
                >
                  <motion.div
                    initial={{
                      opacity: 0,
                      x: -15
                    }}
                    animate={{
                      opacity: 1,
                      x: 0
                    }}
                    transition={{
                      delay: 0.1,
                      duration: 0.4
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem'
                    }}
                  >

                    <motion.div
                      animate={{
                        boxShadow: [
                          '0 0 0px rgba(245,158,11,0)',
                          '0 0 18px rgba(245,158,11,0.15)',
                          '0 0 0px rgba(245,158,11,0)'
                        ]
                      }}
                      transition={{
                        duration: 3,
                        repeat: Infinity,
                        ease: 'easeInOut'
                      }}
                      style={{
                        width: '46px',
                        height: '46px',
                        borderRadius: '12px',
                        background:
                          'linear-gradient(135deg, rgba(245, 158, 11, 0.2), rgba(99, 102, 241, 0.2))',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#f59e0b'
                      }}
                    >
                      <Trophy size={24} />
                    </motion.div>

                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.65rem'
                        }}
                      >
                        <h2
                          style={{
                            fontSize: '1.4rem',
                            fontWeight: 800,
                            margin: 0,
                            color: 'white'
                          }}
                        >
                          {resultsModalContest.title}
                        </h2>

                        {enrollments[resultsModalContest.id]?.status === 'COMPLETED' ? (
                          <span
                            className="badge"
                            style={{
                              background: 'rgba(74, 222, 128, 0.15)',
                              color: '#4ade80',
                              border: '1px solid rgba(74, 222, 128, 0.3)',
                              fontSize: '0.7rem'
                            }}
                          >
                            TEST SUBMITTED
                          </span>
                        ) : (
                          <span
                            className="badge badge-ended"
                            style={{
                              fontSize: '0.7rem'
                            }}
                          >
                            {resultsModalContest.status}
                          </span>
                        )}
                      </div>

                      <span
                        style={{
                          fontSize: '0.85rem',
                          color: 'var(--text-secondary)'
                        }}
                      >
                        {enrollments[resultsModalContest.id]?.status === 'COMPLETED'
                          ? 'Your Contest Results & Verified Standings'
                          : 'Official Scoreboard & Participant Standings'}
                      </span>
                    </div>
                  </motion.div>

                  <motion.button
                    onClick={() => setResultsModalContest(null)}
                    whileHover={{
                      scale: 1.08,
                      rotate: 3,
                      backgroundColor: 'rgba(255,255,255,0.1)'
                    }}
                    whileTap={{
                      scale: 0.92
                    }}
                    transition={buttonTransition}
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      padding: '0.4rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                    title="Close Results"
                  >
                    <X size={18} />
                  </motion.button>
                </div>

                {enrollments[resultsModalContest.id]?.status === 'COMPLETED' && (
                  <motion.div
                    initial={{
                      opacity: 0,
                      y: 10
                    }}
                    animate={{
                      opacity: 1,
                      y: 0
                    }}
                    transition={{
                      delay: 0.15,
                      duration: 0.35
                    }}
                    style={{
                      background: 'rgba(74, 222, 128, 0.08)',
                      border: '1px solid rgba(74, 222, 128, 0.25)',
                      borderRadius: '8px',
                      padding: '0.75rem 1rem',
                      marginBottom: '1.25rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      color: '#86efac',
                      fontSize: '0.88rem'
                    }}
                  >
                    <CheckCircle2
                      size={18}
                      style={{
                        flexShrink: 0,
                        color: 'var(--color-success)'
                      }}
                    />

                    <span>
                      You have successfully completed and submitted this contest. Check your final score, rank, and standing below.
                    </span>
                  </motion.div>
                )}

                {/* Leaderboard Table */}

                <motion.div
                  initial={{
                    opacity: 0,
                    y: 15
                  }}
                  animate={{
                    opacity: 1,
                    y: 0
                  }}
                  transition={{
                    delay: 0.2,
                    duration: 0.4
                  }}
                >
                  <Leaderboard contestId={resultsModalContest.id} />
                </motion.div>

                {/* Modal Footer */}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: '1.75rem',
                    paddingTop: '1rem',
                    borderTop: '1px solid var(--border-color)'
                  }}
                >
                  <motion.button
                    className="btn btn-secondary"
                    onClick={() => navigate(`/contests/${resultsModalContest.id}`)}
                    style={{
                      fontSize: '0.85rem'
                    }}
                    whileHover={{
                      scale: 1.025
                    }}
                    whileTap={{
                      scale: 0.96
                    }}
                    transition={buttonTransition}
                  >
                    View Contest Details
                  </motion.button>

                  <motion.button
                    className="btn btn-primary"
                    onClick={() => setResultsModalContest(null)}
                    style={{
                      padding: '0.5rem 1.5rem',
                      fontSize: '0.88rem'
                    }}
                    whileHover={{
                      scale: 1.035
                    }}
                    whileTap={{
                      scale: 0.96
                    }}
                    transition={buttonTransition}
                  >
                    Close Results
                  </motion.button>
                </div>

              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </motion.div>
    </div>
  );
}