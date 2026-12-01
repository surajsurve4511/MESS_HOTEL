import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import supabase from '@/lib/supabase';
import LoginPage from '@/pages/LoginPage';
import DashboardPage from '@/pages/DashboardPage';
import AdminSecurityGate from '@/components/AdminSecurityGate';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [actorId, setActorId] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    let generation = 0;
    let pendingCheck: ReturnType<typeof setTimeout> | undefined;

    const checkAuth = async () => {
      const run = ++generation;
      setLoading(true);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          const { data: identity, error: identityError } = await supabase.auth.getUser(session.access_token);
          if (identityError || identity.user?.id !== session.user.id || !identity.user.email_confirmed_at) throw new Error('Identity unavailable');
          // Own-profile RLS is a presentation guard; the API independently verifies authority and MFA.
          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('id,is_super_admin')
            .eq('id', session.user.id)
            .single();

          if (profileError || profile?.id !== identity.user.id) throw new Error('Profile unavailable');
          if (isMounted && run === generation) {
            setIsAuthenticated(true);
            setIsSuperAdmin(profile?.is_super_admin === true);
            setActorId(identity.user.id);
          }
        } else {
          if (isMounted && run === generation) {
            setIsAuthenticated(false);
            setIsSuperAdmin(false);
            setActorId(null);
          }
        }
      } catch {
        if (isMounted && run === generation) {
          setIsAuthenticated(false);
          setIsSuperAdmin(false);
          setActorId(null);
        }
      } finally {
        if (isMounted && run === generation) setLoading(false);
      }
    };

    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === 'SIGNED_OUT') {
        ++generation;
        setIsAuthenticated(false);
        setIsSuperAdmin(false);
        setActorId(null);
        setLoading(false);
      } else if (session) {
        ++generation;
        setLoading(true);
        // Leave the provider callback before requesting its session lock again.
        clearTimeout(pendingCheck);
        pendingCheck = setTimeout(() => { if (isMounted) void checkAuth(); }, 0);
      }
    });

    return () => {
      isMounted = false;
      clearTimeout(pendingCheck);
      ++generation;
      subscription.unsubscribe();
    };
  }, []);

  if (loading) {
    return <div className="admin-shell admin-login" role="status">Verifying platform account…</div>;
  }

  return (
    <>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
        <Routes>
          {!isAuthenticated ? (
            <>
              <Route path="/login" element={<LoginPage />} />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </>
          ) : !isSuperAdmin ? (
            <Route path="*" element={<div className="p-8 text-red-500 font-bold bg-zinc-950 min-h-screen">Access Denied: You are not a Super Admin. Please use the main application.</div>} />
          ) : (
            <>
              <Route path="/dashboard" element={<AdminSecurityGate key={actorId} actorId={actorId ?? ''}><DashboardPage /></AdminSecurityGate>} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </>
          )}
        </Routes>
      </BrowserRouter>
      <Toaster position="top-right" />
    </>
  );
}

export default App;
