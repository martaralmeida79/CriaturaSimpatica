import React, { useState } from 'react';
import { Lock, LogIn, ShieldCheck } from 'lucide-react';

interface TeacherLoginCardProps {
  backendAvailable: boolean;
  needsSetup: boolean;
  authSource: 'env' | 'stored' | 'none';
  onLoginSuccess: (token: string, username: string) => void;
  onGoogleSignIn: () => Promise<void>;
  googleAuthReady: boolean;
  googleEmail?: string | null;
  googleIsAuthorized: boolean;
}

export const TeacherLoginCard: React.FC<TeacherLoginCardProps> = ({
  backendAvailable,
  needsSetup,
  onLoginSuccess,
  onGoogleSignIn,
  googleAuthReady,
  googleEmail,
  googleIsAuthorized,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setErrorMsg('Preencha o nome de utilizador e a palavra-passe.');
      return;
    }

    if (needsSetup) {
      if (password.length < 6) {
        setErrorMsg('A palavra-passe deve ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('As palavras-passe não coincidem.');
        return;
      }
    }

    setBusy(true);
    try {
      const endpoint = needsSetup ? '/api/auth/teacher/setup' : '/api/auth/teacher/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json()) as { token?: string; username?: string; error?: string })
        : {};

      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Não foi possível iniciar sessão.');
      }

      setPassword('');
      setConfirmPassword('');
      onLoginSuccess(data.token, data.username || cleanUser);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao validar credenciais do professor.'
      );
    } finally {
      setBusy(false);
    }
  };

  if (!backendAvailable) {
    const handleGoogleClick = async () => {
      if (busy) return;
      setBusy(true);
      setErrorMsg('');
      try {
        await onGoogleSignIn();
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Não foi possível iniciar sessão com Google.'
        );
      } finally {
        setBusy(false);
      }
    };

    return (
      <section className="max-w-lg mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              Acesso exclusivo do professor
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Nesta versão pública estática (GitHub Pages), a validação por palavra-passe requer o servidor Node ativo. Para entrar como professor, autentique-se com a sua conta Google autorizada da Firebase.
            </p>
          </div>
        </div>

        {googleEmail && !googleIsAuthorized && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">
            A conta {googleEmail} não tem permissão de professor.
          </p>
        )}

        {errorMsg && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          disabled={!googleAuthReady || busy}
          onClick={() => void handleGoogleClick()}
          className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
        >
          <LogIn className="w-4 h-4" />
          {busy ? 'A abrir Google…' : 'Entrar como Professor (Google)'}
        </button>
      </section>
    );
  }

  return (
    <section className="max-w-md mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
      <div className="flex items-start gap-3">
        {needsSetup ? (
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        )}
        <div className="space-y-1">
          <h2 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
            {needsSetup ? 'Configuração inicial do professor' : 'Área do Professor'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {needsSetup
              ? 'Ainda não existem credenciais definidas no servidor. Defina agora o nome de utilizador e a palavra-passe do professor para proteger o painel, a criação de tarefas e a edição do Livro da Turma.'
              : 'Introduza o nome de utilizador e a palavra-passe do professor para gerir tarefas, editar o Livro da Turma e aceder ao painel pedagógico.'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label
            htmlFor="teacher-login-username"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Nome de utilizador
          </label>
          <input
            id="teacher-login-username"
            type="text"
            autoComplete="username"
            required
            maxLength={60}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ex.: marta"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="teacher-login-password"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Palavra-passe
          </label>
          <input
            id="teacher-login-password"
            type="password"
            autoComplete={needsSetup ? 'new-password' : 'current-password'}
            required
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={needsSetup ? 'Mínimo de 6 caracteres' : 'Introduza a palavra-passe'}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        {needsSetup && (
          <div>
            <label
              htmlFor="teacher-login-confirm"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Confirmar palavra-passe
            </label>
            <input
              id="teacher-login-confirm"
              type="password"
              autoComplete="new-password"
              required
              maxLength={128}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repita a palavra-passe"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60"
        >
          <LogIn className="w-4 h-4" />
          {busy
            ? needsSetup
              ? 'A guardar…'
              : 'A validar…'
            : needsSetup
              ? 'Guardar credenciais e entrar'
              : 'Entrar como professor'}
        </button>
      </form>
    </section>
  );
};
