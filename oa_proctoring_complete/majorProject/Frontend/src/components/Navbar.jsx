import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Trophy, BookOpen, Clock, Shield } from 'lucide-react';

export default function Navbar() {
  const [user, setUser] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const navigate = useNavigate();

  const loadUser = () => {
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      setUser(JSON.parse(savedUser));
    } else {
      setUser(null);
    }
  };

  useEffect(() => {
    loadUser();
    window.addEventListener('auth-change', loadUser);

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      window.removeEventListener('auth-change', loadUser);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('user');
    setUser(null);
    navigate('/login');
  };

  if (isFullscreen) {
    return null;
  }

  return (
    <nav style={{
      background: 'rgba(7, 8, 13, 0.85)',
      backdropFilter: 'blur(16px)',
      WebkitBackdropFilter: 'blur(16px)',
      borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
      padding: '0.85rem 2rem',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      position: 'sticky',
      top: 0,
      zIndex: 100,
      boxShadow: '0 4px 20px rgba(0, 0, 0, 0.4)'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '2.5rem' }}>
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', textDecoration: 'none', color: 'white' }}>
          <div style={{ width: '34px', height: '34px', borderRadius: '8px', background: 'linear-gradient(135deg, #06b6d4, #6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 12px rgba(6, 182, 212, 0.4)' }}>
            <Trophy style={{ color: '#fff' }} size={18} />
          </div>
          <span style={{ fontWeight: 800, fontSize: '1.25rem', letterSpacing: '-0.02em', background: 'linear-gradient(135deg, #ffffff 40%, #06b6d4 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            SmartContest
          </span>
        </Link>

        {user && (
          <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
            <Link to="/contests" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none', color: 'var(--text-secondary)', fontSize: '0.9rem', fontWeight: 600, transition: 'color 0.2s' }}>
              <BookOpen size={15} /> Contests
            </Link>
            {user.role === 'USER' && (
              <Link to="/submissions/my" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none', color: 'var(--text-secondary)', fontSize: '0.9rem', fontWeight: 600, transition: 'color 0.2s' }}>
                <Clock size={15} /> History
              </Link>
            )}
            {user.role === 'ADMIN' && (
              <Link to="/admin" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none', color: '#c084fc', fontSize: '0.9rem', fontWeight: 700, background: 'rgba(168, 85, 247, 0.12)', padding: '0.3rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(168, 85, 247, 0.3)' }}>
                <Shield size={14} /> Admin Portal
              </Link>
            )}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
        {user ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: user.role === 'ADMIN' ? 'linear-gradient(135deg, #a855f7, #6366f1)' : 'linear-gradient(135deg, #06b6d4, #10b981)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.8rem', color: 'white' }}>
                {user.username ? user.username.charAt(0).toUpperCase() : 'U'}
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'white', lineHeight: 1.2 }}>{user.username}</div>
                <div style={{ fontSize: '0.7rem', color: user.role === 'ADMIN' ? '#c084fc' : '#34d399', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{user.role}</div>
              </div>
            </div>
            <button className="btn btn-secondary" onClick={handleLogout} style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <LogOut size={13} /> Log Out
            </button>
          </>
        ) : (
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <Link to="/login" className="btn btn-secondary" style={{ padding: '0.45rem 1rem', fontSize: '0.85rem', textDecoration: 'none', borderRadius: '8px' }}>
              Login
            </Link>
            <Link to="/register" className="btn btn-primary" style={{ padding: '0.45rem 1rem', fontSize: '0.85rem', textDecoration: 'none', borderRadius: '8px' }}>
              Register
            </Link>
          </div>
        )}
      </div>
    </nav>
  );
}
