import { Eye, EyeOff, LogIn } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { Button, IconButton, fieldClass, cn } from '../../components/ui';
import {
  isAppLocale,
  localeToolbarCode,
  nextAppLocale,
  writeUserLocaleOverride,
  type AppLocale,
} from '../../i18n/localePreference';
import { useAuth } from './AuthContext';
import { translateAccessError } from './translateAccessDisplay';

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const [account, setAccount] = useState('syncdrive');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | 'FALLBACK'>('');
  const valid = /^[A-Za-z0-9._-]{3,64}$/.test(account.trim()) && password.length > 0;
  const currentLocale: AppLocale = isAppLocale(i18n.language) ? i18n.language : 'zh-TW';

  const cycleLocale = () => {
    const next = nextAppLocale(currentLocale);
    writeUserLocaleOverride(next);
    void i18n.changeLanguage(next);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await auth.login(account.trim(), password);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'FALLBACK');
      setBusy(false);
    }
  };

  const renderedError =
    error === 'FALLBACK'
      ? t('authAccess.login.fallbackError')
      : error
        ? translateAccessError(error, i18n.language)
        : '';

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-sub-background px-5 text-text-primary">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,var(--surface-theme),transparent_38%)]" />
      <section className="relative w-full max-w-md rounded-3xl border border-border-quaternary bg-surface-primary p-8 shadow-2xl shadow-black-30" aria-labelledby="login-title">
        <div className="mb-8 flex items-center gap-3">
          <img src="/logo.svg" alt="" className="size-11" />
          <div>
            <div className="text-headline-3">VTMS</div>
            <div className="text-body-s text-text-quaternary">{t('authAccess.login.systemSubtitle')}</div>
          </div>
          <Button
            hierarchy="subordinate"
            variant="outlined"
            className="ml-auto"
            onPress={cycleLocale}
            title={t('shell.language')}
            aria-label={t('shell.language')}
          >
            {localeToolbarCode(currentLocale)}
          </Button>
        </div>
        <h1 id="login-title" className="text-headline-4">{t('authAccess.login.title')}</h1>
        <p className="mt-2 text-body-s text-text-quaternary">{t('authAccess.login.subtitle')}</p>
        <form onSubmit={submit} className="mt-7 space-y-5">
          <label className="block text-body-s text-text-secondary">{t('authAccess.login.accountLabel')}
            <input autoFocus autoComplete="username" value={account} onChange={(event) => setAccount(event.target.value)} className={cn(fieldClass({ size: 'md', fullWidth: true }), 'mt-2')} placeholder={t('authAccess.login.accountPlaceholder')} />
          </label>
          <label className="block text-body-s text-text-secondary">{t('authAccess.login.passwordLabel')}
            <span className="relative mt-2 block">
              <input autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} type={show ? 'text' : 'password'} className={cn(fieldClass({ size: 'md', fullWidth: true }), 'pr-12')} placeholder={t('authAccess.login.passwordPlaceholder')} />
              <IconButton hierarchy="subordinate" variant="standard" className="absolute right-3 top-1/2 -translate-y-1/2" onPress={() => setShow((value) => !value)} label={show ? t('authAccess.login.hidePassword') : t('authAccess.login.showPassword')} icon={show ? <EyeOff /> : <Eye />} />
            </span>
          </label>
          {renderedError ? <p role="alert" className="rounded-xl border border-border-danger-light bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis">{renderedError}</p> : null}
          <Button type="submit" hierarchy="superior" variant="filled" block disabled={!valid || busy} leadingIcon={<LogIn />}>
            {busy ? t('authAccess.login.submitting') : t('authAccess.login.submit')}
          </Button>
        </form>
      </section>
    </main>
  );
}
