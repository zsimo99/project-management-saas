'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { ApiError } from '@/lib/api';
import { AuthShell } from './auth-shell';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

type AuthMode = 'login' | 'register';
type FieldName = 'name' | 'email' | 'password';

interface FormValues {
  name: string;
  email: string;
  password: string;
}

type FieldErrors = Partial<Record<FieldName, string>>;

interface AuthFormProps {
  mode: AuthMode;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateFieldValue(
  mode: AuthMode,
  field: FieldName,
  value: string,
): string | undefined {
  const trimmed = value.trim();

  if (field === 'name' && mode === 'register') {
    if (!trimmed) {
      return 'Enter your full name.';
    }
    if (trimmed.length < 6) {
      return 'Name must be at least 6 characters long.';
    }
    return undefined;
  }

  if (field === 'email') {
    if (!trimmed) {
      return 'Enter your email address.';
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      return 'Enter an email address in the format you@example.com.';
    }
    return undefined;
  }

  if (field === 'password') {
    if (!value) {
      return 'Enter your password.';
    }
    if (mode === 'register' && value.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    return undefined;
  }

  return undefined;
}

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="currentColor"
        className="h-4 w-4"
      >
        <path
          fillRule="evenodd"
          d="M3.28 2.22a.75.75 0 0 0-1.06 1.06l14.5 14.5a.75.75 0 1 0 1.06-1.06l-1.745-1.745a10.029 10.029 0 0 0 3.3-4.38 1.651 1.651 0 0 0 0-1.185A10.004 10.004 0 0 0 9.999 3a9.956 9.956 0 0 0-4.744 1.194L3.28 2.22ZM7.752 6.69l1.092 1.092a2.5 2.5 0 0 1 3.374 3.373l1.091 1.092a4 4 0 0 0-5.557-5.557Z"
          clipRule="evenodd"
        />
        <path d="m10.748 13.93 2.523 2.523a9.987 9.987 0 0 1-3.27.547c-4.258 0-7.894-2.66-9.337-6.41a1.651 1.651 0 0 1 0-1.186A10.007 10.007 0 0 1 2.839 6.02L6.07 9.252a4 4 0 0 0 4.678 4.678Z" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="h-4 w-4"
    >
      <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
      <path
        fillRule="evenodd"
        d="M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function RequirementBadge({ met, label }: { met: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
        met
          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
          : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700'
      }`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="currentColor"
        className="h-3 w-3 shrink-0"
      >
        {met ? (
          <path
            fillRule="evenodd"
            d="M12.416 3.376a.75.75 0 0 1 .208 1.04l-5 7.5a.75.75 0 0 1-1.154.114l-3-3a.75.75 0 0 1 1.06-1.06l2.353 2.353 4.493-6.74a.75.75 0 0 1 1.04-.207Z"
            clipRule="evenodd"
          />
        ) : (
          <circle cx="8" cy="8" r="2.5" />
        )}
      </svg>
      <span>{label}</span>
    </span>
  );
}

const INPUT_BASE_CLASS =
  'min-h-12 w-full rounded-xl border border-slate-500 bg-white py-2.5 text-base text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 aria-[invalid=true]:border-red-600 aria-[invalid=true]:bg-red-50/40 dark:border-zinc-500 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400 dark:aria-[invalid=true]:border-red-500 dark:aria-[invalid=true]:bg-red-950/20';

export function AuthForm({ mode }: AuthFormProps) {
  const isRegister = mode === 'register';
  const router = useRouter();

  const user = useAuthStore((s) => s.user);
  const hasInitialized = useAuthStore((s) => s.hasInitialized);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);

  const [values, setValues] = useState<FormValues>({
    name: '',
    email: '',
    password: '',
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [dirtyFields, setDirtyFields] = useState<
    Partial<Record<FieldName, boolean>>
  >({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const headingId = useId();
  const nameId = useId();
  const nameHintId = useId();
  const nameErrorId = useId();
  const emailId = useId();
  const emailHintId = useId();
  const emailErrorId = useId();
  const passwordId = useId();
  const passwordHintId = useId();
  const passwordErrorId = useId();
  const toggleWarningId = useId();

  useEffect(() => {
    if (hasInitialized && user) {
      router.replace('/projects');
    }
  }, [hasInitialized, user, router]);

  const handleChange =
    (field: FieldName) => (event: ChangeEvent<HTMLInputElement>) => {
      const nextValue = event.target.value;
      setValues((prev) => ({ ...prev, [field]: nextValue }));
      setDirtyFields((prev) => ({ ...prev, [field]: true }));
      setServerError(null);

      // Only clear or update an already-visible error while typing
      if (errors[field]) {
        const nextError = validateFieldValue(mode, field, nextValue);
        setErrors((prev) => ({ ...prev, [field]: nextError }));
      }
    };

  const handleBlur = (field: FieldName) => () => {
    if (!dirtyFields[field]) {
      return;
    }

    const nextError = validateFieldValue(mode, field, values[field]);
    setErrors((prev) => ({ ...prev, [field]: nextError }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    const fieldsToValidate: FieldName[] = isRegister
      ? ['name', 'email', 'password']
      : ['email', 'password'];

    const nextErrors: FieldErrors = {};
    for (const field of fieldsToValidate) {
      const error = validateFieldValue(mode, field, values[field]);
      if (error) {
        nextErrors[field] = error;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setDirtyFields({
        name: true,
        email: true,
        password: true,
      });

      if (nextErrors.name) {
        nameRef.current?.focus();
      } else if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    try {
      if (isRegister) {
        await register({
          name: values.name.trim(),
          email: values.email.trim(),
          password: values.password,
        });
      } else {
        await login({
          email: values.email.trim(),
          password: values.password,
        });
      }
      router.replace('/projects');
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Something went wrong. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const emailDescribedBy = errors.email
    ? `${emailHintId} ${emailErrorId}`
    : emailHintId;

  const passwordDescribedBy =
    [isRegister ? passwordHintId : null, errors.password ? passwordErrorId : null]
      .filter(Boolean)
      .join(' ') || undefined;

  const nameMet = values.name.trim().length >= 6;
  const passwordLengthMet = values.password.length >= 8;

  return (
    <AuthShell>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
        <nav
          aria-label="Authentication mode"
          className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <Link
            href="/login"
            aria-current={!isRegister ? 'page' : undefined}
            className={`flex min-h-10 items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
              !isRegister
                ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            Sign in
          </Link>
          <Link
            href="/register"
            aria-current={isRegister ? 'page' : undefined}
            className={`flex min-h-10 items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
              isRegister
                ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            Create account
          </Link>
        </nav>

        <div className="mb-6">
          <h1
            id={headingId}
            className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50"
          >
            {isRegister ? 'Create your account' : 'Welcome back'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-zinc-400">
            {isRegister
              ? 'Set up your profile to organize projects and collaborate.'
              : 'Sign in with your email and password to continue.'}
          </p>
        </div>

        {serverError ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
          >
            <ErrorIcon />
            <span>{serverError}</span>
          </div>
        ) : null}

        <form
          aria-labelledby={headingId}
          method="POST"
          onSubmit={handleSubmit}
          noValidate
          className="space-y-5"
        >
          {isRegister ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={nameId}
                  className="text-sm font-medium text-slate-900 dark:text-zinc-100"
                >
                  Full name <span aria-hidden="true">*</span>
                </label>
                <RequirementBadge met={nameMet} label="6+ chars" />
              </div>
              <span
                id={nameHintId}
                className="text-xs text-slate-600 dark:text-zinc-400"
              >
                At least 6 characters.
              </span>
              <div className="relative flex items-center">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500 dark:text-zinc-400"
                >
                  <path d="M10 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.465 14.493a1.23 1.23 0 0 0 .41 1.412A9.957 9.957 0 0 0 10 18c2.31 0 4.438-.784 6.131-2.1.43-.333.604-.903.408-1.41a7.002 7.002 0 0 0-13.074.003Z" />
                </svg>
                <input
                  ref={nameRef}
                  id={nameId}
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={6}
                  enterKeyHint="next"
                  placeholder="Jane Doe"
                  value={values.name}
                  onChange={handleChange('name')}
                  onBlur={handleBlur('name')}
                  aria-invalid={errors.name ? 'true' : 'false'}
                  aria-describedby={
                    errors.name ? `${nameHintId} ${nameErrorId}` : nameHintId
                  }
                  className={`${INPUT_BASE_CLASS} pr-3.5 pl-10`}
                />
              </div>
              {errors.name ? (
                <div
                  id={nameErrorId}
                  className="mt-0.5 flex items-start gap-1.5 text-sm text-red-700 dark:text-red-300"
                >
                  <ErrorIcon />
                  <span>{errors.name}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={emailId}
              className="text-sm font-medium text-slate-900 dark:text-zinc-100"
            >
              Email address <span aria-hidden="true">*</span>
            </label>
            <span
              id={emailHintId}
              className="text-xs text-slate-600 dark:text-zinc-400"
            >
              Format: you@example.com
            </span>
            <div className="relative flex items-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500 dark:text-zinc-400"
              >
                <path d="M3 4a2 2 0 0 0-2 2v1.161l8.441 4.221a1.25 1.25 0 0 0 1.118 0L19 7.162V6a2 2 0 0 0-2-2H3Z" />
                <path d="m19 8.839-7.77 3.885a2.75 2.75 0 0 1-2.46 0L1 8.839V14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.839Z" />
              </svg>
              <input
                ref={emailRef}
                id={emailId}
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                enterKeyHint="next"
                placeholder="you@example.com"
                value={values.email}
                onChange={handleChange('email')}
                onBlur={handleBlur('email')}
                aria-invalid={errors.email ? 'true' : 'false'}
                aria-describedby={emailDescribedBy}
                className={`${INPUT_BASE_CLASS} pr-3.5 pl-10`}
              />
            </div>
            {errors.email ? (
              <div
                id={emailErrorId}
                className="mt-0.5 flex items-start gap-1.5 text-sm text-red-700 dark:text-red-300"
              >
                <ErrorIcon />
                <span>{errors.email}</span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={passwordId}
                className="text-sm font-medium text-slate-900 dark:text-zinc-100"
              >
                Password <span aria-hidden="true">*</span>
              </label>
              {isRegister ? (
                <RequirementBadge met={passwordLengthMet} label="8+ chars" />
              ) : null}
            </div>
            {isRegister ? (
              <span
                id={passwordHintId}
                className="text-xs text-slate-600 dark:text-zinc-400"
              >
                At least 8 characters.
              </span>
            ) : null}
            <div className="relative flex items-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500 dark:text-zinc-400"
              >
                <path
                  fillRule="evenodd"
                  d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                  clipRule="evenodd"
                />
              </svg>
              <input
                ref={passwordRef}
                id={passwordId}
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                minLength={isRegister ? 8 : undefined}
                required
                enterKeyHint="done"
                placeholder={isRegister ? 'Create a password' : 'Enter your password'}
                value={values.password}
                onChange={handleChange('password')}
                onBlur={handleBlur('password')}
                aria-invalid={errors.password ? 'true' : 'false'}
                aria-describedby={passwordDescribedBy}
                className={`${INPUT_BASE_CLASS} pr-14 pl-10`}
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-describedby={toggleWarningId}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2 inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-indigo-400"
              >
                <EyeIcon open={showPassword} />
              </button>
              <span id={toggleWarningId} className="visually-hidden">
                Warning: this will display your password on the screen.
              </span>
            </div>
            {errors.password ? (
              <div
                id={passwordErrorId}
                className="mt-0.5 flex items-start gap-1.5 text-sm text-red-700 dark:text-red-300"
              >
                <ErrorIcon />
                <span>{errors.password}</span>
              </div>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-base font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:outline-indigo-400"
          >
            {isSubmitting ? <SpinnerIcon /> : null}
            <span>
              {isSubmitting
                ? isRegister
                  ? 'Creating account...'
                  : 'Signing in...'
                : isRegister
                  ? 'Create account'
                  : 'Sign in'}
            </span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600 dark:text-zinc-400">
          {isRegister ? (
            <>
              Already have an account?{' '}
              <Link
                href="/login"
                className="font-medium text-indigo-700 underline underline-offset-4 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                Sign in
              </Link>
            </>
          ) : (
            <>
              New here?{' '}
              <Link
                href="/register"
                className="font-medium text-indigo-700 underline underline-offset-4 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                Create account
              </Link>
            </>
          )}
        </p>
      </div>
    </AuthShell>
  );
}
