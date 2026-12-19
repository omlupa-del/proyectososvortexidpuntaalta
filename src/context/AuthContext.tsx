import React, { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, LogIn, X } from 'lucide-react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  loginWithGoogle,
  loginWithGoogleRedirect,
  completeGoogleRedirectLogin,
  formatFirebaseAuthError,
  logoutUser
} from '../firebase/firebase';
import { syncUserProfile, UserProfileData } from '../firebase/firestoreService';

interface AuthContextType {
  user: User | null;
  profile: UserProfileData | null;
  loading: boolean;
  signingIn: boolean;
  isAdmin: boolean;
  authError: string | null;
  authErrorCode: string | null;
  authErrorHint: string | null;
  canRetryWithRedirect: boolean;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  signingIn: false,
  isAdmin: false,
  authError: null,
  authErrorCode: null,
  authErrorHint: null,
  canRetryWithRedirect: false,
  clearAuthError: () => {},
  signInWithGoogle: async () => {},
  signInWithGoogleRedirect: async () => {},
  logout: async () => {}
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [authErrorHint, setAuthErrorHint] = useState<string | null>(null);
  const [canRetryWithRedirect, setCanRetryWithRedirect] = useState<boolean>(false);

  const clearAuthError = () => {
    setAuthError(null);
    setAuthErrorCode(null);
    setAuthErrorHint(null);
    setCanRetryWithRedirect(false);
  };

  useEffect(() => {
    // Finish any pending mobile redirect login (non-blocking)
    completeGoogleRedirectLogin()
      .then(async (redirectUser) => {
        if (redirectUser) {
          clearAuthError();
          try {
            const prof = await syncUserProfile(redirectUser);
            setProfile(prof);
          } catch {
            // onAuthStateChanged will supply fallback profile
          }
        }
      })
      .catch((err) => {
        const formatted = formatFirebaseAuthError(err);
        setAuthError(formatted.message);
        setAuthErrorCode(formatted.code);
        setAuthErrorHint(formatted.hint || null);
        setCanRetryWithRedirect(false);
      });

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        clearAuthError();
        try {
          const prof = await syncUserProfile(currentUser);
          setProfile(prof);
        } catch {
          // If profile sync fails, create a fallback profile state
          setProfile({
            userId: currentUser.uid,
            email: currentUser.email,
            displayName: currentUser.displayName,
            photoURL: currentUser.photoURL,
            role: currentUser.email === 'omlupa@gmail.com' ? 'admin' : 'user',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleSignIn = async () => {
    if (signingIn) return;
    clearAuthError();
    setSigningIn(true);
    try {
      const u = await loginWithGoogle();
      if (u) {
        try {
          const prof = await syncUserProfile(u);
          setProfile(prof);
        } catch {
          // Fallback profile will be handled by onAuthStateChanged
        }
      }
    } catch (err) {
      console.error('Sign-in failed:', err);
      const formatted = formatFirebaseAuthError(err);
      setAuthError(formatted.message);
      setAuthErrorCode(formatted.code);
      setAuthErrorHint(formatted.hint || null);
      setCanRetryWithRedirect(formatted.canTryRedirect);
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    if (signingIn) return;
    clearAuthError();
    setSigningIn(true);
    try {
      await loginWithGoogleRedirect();
    } catch (err) {
      console.error('Redirect sign-in failed:', err);
      const formatted = formatFirebaseAuthError(err);
      setAuthError(formatted.message);
      setAuthErrorCode(formatted.code);
      setAuthErrorHint(formatted.hint || null);
      setCanRetryWithRedirect(false);
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
    setProfile(null);
    clearAuthError();
  };

  const isAdmin = user?.email === 'omlupa@gmail.com' || profile?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signingIn,
        isAdmin,
        authError,
        authErrorCode,
        authErrorHint,
        canRetryWithRedirect,
        clearAuthError,
        signInWithGoogle: handleSignIn,
        signInWithGoogleRedirect: handleSignInRedirect,
        logout: handleLogout
      }}
    >
      {children}
      {authError && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[9999] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="auth-error-title"
              onClick={clearAuthError}
            >
              <div
                className="w-full max-w-md rounded-2xl bg-white dark:bg-[#07122a] border border-amber-400/70 dark:border-amber-500/50 shadow-2xl p-5 space-y-3.5 text-slate-900 dark:text-white"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/70 border border-amber-400/60 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 id="auth-error-title" className="text-sm font-black leading-tight">
                        No se pudo acceder con Google
                      </h2>
                      {authErrorCode && (
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {authErrorCode}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 shrink-0"
                    aria-label="Cerrar aviso"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {authError}
                </p>

                {authErrorHint && (
                  <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-500/40 px-3 py-2.5 text-xs text-sky-900 dark:text-sky-100 leading-relaxed">
                    {authErrorHint}
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  {canRetryWithRedirect && (
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void handleSignInRedirect()}
                      className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow transition active:scale-95"
                    >
                      <LogIn className="w-4 h-4 shrink-0" />
                      <span>{signingIn ? 'Redirigiendo a Google…' : 'Entrar sin ventana emergente (Celular)'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="w-full py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#0d1f42] dark:hover:bg-[#142d5e] border border-slate-300 dark:border-[#24417a] text-slate-800 dark:text-slate-100 font-semibold text-xs transition"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
