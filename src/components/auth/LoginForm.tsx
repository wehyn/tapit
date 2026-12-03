"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthActions, useConvexAuth } from "@convex-dev/auth/react";
import { useMutation, useQuery } from "convex/react";

import { AuthShell, type AuthMode } from "@/components/auth/AuthShell";
import { GoogleLoginForm } from "@/components/auth/GoogleLoginForm";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { hashDemoPassword, verifyDemoPassword } from "@/lib/demo/password";
import { resetCurrentDemoAccountData } from "@/lib/demo/card-order-assets";
import { isHostedDemoMode, isLocalDemoMode } from "@/lib/demo/mode";
import {
  createDemoSelfServiceAccount,
  refreshDemoAccessSnapshot,
  resolveDemoSessionAccess,
  setDemoSession,
  useDemoSession,
  useDemoState,
} from "@/lib/demo/store";
import { isActiveAccess } from "@/lib/auth/access";
import { normalizeProfileSlug, validateProfileSlug } from "@/lib/domain";
import { validateSignupInput, type SignupFormValues } from "@/lib/auth/signup";
import { api } from "../../../convex/_generated/api";
import { sanitizeReturnPath } from "@/lib/auth/return-path";

export { sanitizeReturnPath } from "@/lib/auth/return-path";

export function LoginForm({
  nextPath,
  initialMode = "signin",
  resetEmail,
  oauthError,
  reason,
}: {
  nextPath?: string;
  initialMode?: AuthMode;
  resetEmail?: string;
  oauthError?: string;
  reason?: "invitation-required" | "account-inactive";
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  if (isLocalDemoMode()) {
    return <DemoLoginForm mode={mode} onModeChange={setMode} nextPath={nextPath} reason={reason} />;
  }
  if (isHostedDemoMode()) {
    return (
      <LiveLoginForm
        mode={mode}
        onModeChange={setMode}
        nextPath={nextPath}
        resetEmail={resetEmail}
        reason={reason}
      />
    );
  }
  return (
    <GoogleLoginForm
      nextPath={nextPath}
      oauthError={oauthError}
      reason={reason}
      signupIntent={mode === "signup"}
    />
  );
}

function LoginReasonNotice({ reason }: { reason?: "invitation-required" | "account-inactive" }) {
  if (reason === "invitation-required")
    return <Notice tone="error">Use your invitation link to continue.</Notice>;
  if (reason === "account-inactive")
    return <Notice tone="error">Your account is inactive. Contact support for access.</Notice>;
  return null;
}

function DemoLoginForm({
  mode,
  onModeChange,
  nextPath,
  reason,
}: {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  nextPath?: string;
  reason?: "invitation-required" | "account-inactive";
}) {
  const router = useRouter();
  const state = useDemoState();
  const session = useDemoSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [bio, setBio] = useState("");
  const [slug, setSlug] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof SignupFormValues, string>>>({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const safeNextPath = sanitizeReturnPath(nextPath);
  useEffect(() => {
    if (mode !== "signin") return;
    const current = refreshDemoAccessSnapshot();
    if (current.kind !== "ready") return;
    const access = resolveDemoSessionAccess(current.snapshot.state, current.snapshot.session);
    if (access.kind === "active") {
      router.replace(
        safeNextPath || (access.account.role === "admin" ? "/admin/customers" : "/app/profile"),
      );
    }
  }, [mode, router, safeNextPath, session, state]);
  const availability = useMemo(() => {
    if (!slug.trim()) return null;
    const normalized = normalizeProfileSlug(slug);
    const validation = validateProfileSlug(normalized);
    if (validation) return validation;
    return state.profiles.some((profile) => profile.draft.slug === normalized)
      ? "That profile slug is already in use."
      : "Available";
  }, [slug, state.profiles]);
  function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes("@"))
      return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    setSubmitting(true);
    void (async () => {
      try {
        const before = refreshDemoAccessSnapshot();
        if (before.kind !== "ready") {
          setError(
            "The local demo account could not be checked. Check browser storage and try again.",
          );
          setSubmitting(false);
          return;
        }

        const account = before.snapshot.state.customers.find(
          (candidate) => candidate.email === normalizedEmail,
        );
        if (account === undefined || !(await verifyDemoPassword(password, account.passwordHash))) {
          setError("The email or password is not correct.");
          setSubmitting(false);
          return;
        }

        const after = refreshDemoAccessSnapshot();
        if (after.kind !== "ready") {
          setError(
            "The local demo account could not be checked. Check browser storage and try again.",
          );
          setSubmitting(false);
          return;
        }
        const currentAccount = after.snapshot.state.customers.find(
          (candidate) =>
            candidate.id === account.id &&
            candidate.email === account.email &&
            candidate.passwordHash === account.passwordHash,
        );
        if (currentAccount === undefined) {
          setError("The email or password is not correct.");
          setSubmitting(false);
          return;
        }

        const candidateSession = { email: currentAccount.email, role: currentAccount.role };
        if (currentAccount.demoResetInProgress === true && currentAccount.isDemo === true) {
          setDemoSession(candidateSession);
          await resetCurrentDemoAccountData();
          router.replace(
            `/onboarding${safeNextPath ? `?next=${encodeURIComponent(safeNextPath)}` : ""}`,
          );
          return;
        }
        const access = resolveDemoSessionAccess(after.snapshot.state, candidateSession);
        if (access.kind === "restricted") {
          if (currentAccount.demoOnboardingPending === true && currentAccount.isDemo === true) {
            setDemoSession(candidateSession);
            router.replace(
              `/onboarding${safeNextPath ? `?next=${encodeURIComponent(safeNextPath)}` : ""}`,
            );
            return;
          }
          setSubmitting(false);
          router.replace(
            access.reason === "invitation"
              ? "/login?reason=invitation-required"
              : "/login?reason=account-inactive",
          );
          return;
        }
        if (access.kind !== "active") {
          setError("The email or password is not correct.");
          setSubmitting(false);
          return;
        }

        setDemoSession({ email: access.account.email, role: access.account.role });
        router.replace(
          safeNextPath || (access.account.role === "admin" ? "/admin/customers" : "/app/profile"),
        );
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Local demo sign-in could not be completed.",
        );
        setSubmitting(false);
      }
    })();
  }
  function signUp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const result = validateSignupInput({ email, password, confirmation, name, website, bio, slug });
    setErrors(result.errors);
    if (!result.payload) return;
    setSubmitting(true);
    void (async () => {
      try {
        await createDemoSelfServiceAccount({
          email: result.payload!.email,
          name: result.payload!.name,
          website: result.payload!.website,
          bio: result.payload!.bio,
          slug: result.payload!.slug,
          passwordHash: await hashDemoPassword(result.payload!.password),
        });
        setDemoSession({ email: result.payload!.email, role: "customer" });
        router.replace(safeNextPath || "/app/profile");
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "The signup service is unavailable. Try again.",
        );
        setSubmitting(false);
      }
    })();
  }
  return (
    <AuthShell
      demoHint
      mode={mode}
      variant="demo"
      modeChangeDisabled={submitting}
      onModeChange={onModeChange}
      supportUrl={state.supportUrl}
    >
      {mode === "signup" ? (
        <form className="grid gap-6" onSubmit={signUp}>
          <LoginReasonNotice reason={reason} />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field
            id="signup-name"
            label="Display name"
            onChange={(e) => setName(e.target.value)}
            value={name}
            error={errors.name}
          />
          <Field
            id="signup-website"
            label="Website"
            onChange={(e) => setWebsite(e.target.value)}
            value={website}
            error={errors.website}
            help="Add an HTTPS address to start with a website link."
            placeholder="https://yourwebsite.com"
            type="url"
          />
          <Field
            id="signup-bio"
            label="Bio (optional)"
            onChange={(e) => setBio(e.target.value)}
            value={bio}
            error={errors.bio}
          />
          <Field
            id="signup-slug"
            label="Profile link"
            onChange={(e) => {
              setSlug(e.target.value);
              setErrors((current) => ({ ...current, slug: undefined }));
            }}
            value={slug}
            error={errors.slug}
            help={
              availability === "Available"
                ? "Available"
                : (availability ?? "Choose the link people will share.")
            }
          />
          <Field
            autoComplete="email"
            id="signup-email"
            label="Email"
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            value={email}
            error={errors.email}
          />
          <Field
            autoComplete="new-password"
            id="signup-password"
            label="Password"
            minLength={8}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            value={password}
            error={errors.password}
          />
          <Field
            autoComplete="new-password"
            id="signup-confirmation"
            label="Confirm password"
            onChange={(e) => setConfirmation(e.target.value)}
            type="password"
            value={confirmation}
            error={errors.confirmation}
          />
          <Button disabled={submitting} type="submit">
            {submitting ? "Creating profile" : "Create your profile"}
          </Button>
        </form>
      ) : (
        <form className="grid gap-6" onSubmit={signIn}>
          <LoginReasonNotice reason={reason} />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field
            autoComplete="email"
            id="email"
            label="Email"
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            value={email}
          />
          <Field
            autoComplete="current-password"
            id="password"
            label="Password"
            minLength={8}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            value={password}
          />
          <Button disabled={submitting} type="submit">
            {submitting ? "Signing in" : "Sign in"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

function LiveLoginForm({
  mode,
  onModeChange,
  nextPath,
  resetEmail,
  reason,
}: {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  nextPath?: string;
  resetEmail?: string;
  reason?: "invitation-required" | "account-inactive";
}) {
  const router = useRouter();
  const hostedDemo = isHostedDemoMode();
  const { signIn, signOut } = useAuthActions();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const access = useQuery(api.admin.currentAccess);
  const createAccount = useMutation(api.customers.createSelfServiceAccount);
  const [email, setEmail] = useState(resetEmail ?? "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof SignupFormValues, string>>>({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [awaitingAuth, setAwaitingAuth] = useState(false);
  const [pendingAuth, setPendingAuth] = useState<
    | { kind: "signup"; email: string; name: string; slug: string }
    | { kind: "signin"; email: string }
    | { kind: "reset"; email: string }
    | null
  >(resetEmail ? { kind: "reset", email: resetEmail } : null);
  const [authStep, setAuthStep] = useState<
    "form" | "reset-request" | "signup-verification" | "signin-verification" | "reset-verification"
  >(resetEmail ? "reset-request" : "form");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetConfirmation, setResetConfirmation] = useState("");
  const [creationFailed, setCreationFailed] = useState(false);
  const createStarted = useRef(false);
  const safeNextPath = sanitizeReturnPath(nextPath);
  let signedInPath: string | null = null;
  if (access?.accountStatus === "pending")
    signedInPath = `/onboarding${safeNextPath ? `?next=${encodeURIComponent(safeNextPath)}` : ""}`;
  else if (isActiveAccess(access)) {
    if (access.role === "admin") signedInPath = safeNextPath || "/admin/customers";
    else if (access.role === "customer" && access.profileId !== null)
      signedInPath = safeNextPath || "/app/profile";
  }
  useEffect(() => {
    if (
      mode === "signin" &&
      authStep === "form" &&
      !resetEmail &&
      !authLoading &&
      signedInPath !== null
    )
      router.replace(signedInPath);
  }, [authLoading, authStep, mode, resetEmail, router, signedInPath]);
  useEffect(() => {
    if (!awaitingAuth || !isAuthenticated) return;
    const pending = pendingAuth?.kind === "signup" ? pendingAuth : undefined;
    if (!pending) return;
    if (createStarted.current) return;
    createStarted.current = true;
    void createAccount({ name: pending.name, slug: pending.slug })
      .then(() => router.replace(safeNextPath || "/app/profile"))
      .catch((cause) => {
        createStarted.current = false;
        setError(
          cause instanceof Error ? cause.message : "Your profile could not be created. Try again.",
        );
        setSubmitting(false);
        setAwaitingAuth(false);
        setCreationFailed(true);
      });
  }, [awaitingAuth, createAccount, isAuthenticated, pendingAuth, router, safeNextPath]);
  function backToSignIn() {
    setSubmitting(false);
    setAuthStep("form");
    setPendingAuth(null);
    setEmail("");
    setPassword("");
    setCode("");
    setNewPassword("");
    setResetConfirmation("");
    setCreationFailed(false);
    setError("");
    onModeChange("signin");
  }
  function changeMode(nextMode: AuthMode) {
    setSubmitting(false);
    setAwaitingAuth(false);
    setPendingAuth(null);
    setAuthStep("form");
    setEmail("");
    setPassword("");
    setName("");
    setSlug("");
    setConfirmation("");
    setCode("");
    setNewPassword("");
    setResetConfirmation("");
    setErrors({});
    setCreationFailed(false);
    setError("");
    createStarted.current = false;
    onModeChange(nextMode);
  }
  async function requestReset() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await signIn("password", { flow: "reset", email: normalizedEmail });
    } catch {
      // Keep reset requests generic even when the provider declines the request.
    }
    setPendingAuth({ kind: "reset", email: normalizedEmail });
    setAuthStep("reset-verification");
    setSubmitting(false);
  }
  async function verifyCode() {
    if (!pendingAuth || !code.trim()) {
      setError("Enter the verification code from your email.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      if (pendingAuth.kind === "signup" || pendingAuth.kind === "signin") {
        const authResult = await signIn("password", {
          flow: "email-verification",
          email: pendingAuth.email,
          code: code.trim(),
        });
        if (!authResult.signingIn) throw new Error("Email verification did not complete.");
        if (pendingAuth.kind === "signup") {
          setAwaitingAuth(true);
        } else {
          setPassword("");
          setCode("");
          setPendingAuth(null);
          setAuthStep("form");
          setSubmitting(false);
        }
      } else {
        const authResult = await signIn("password", {
          flow: "reset-verification",
          email: pendingAuth.email,
          code: code.trim(),
          newPassword,
        });
        if (!authResult.signingIn) throw new Error("Password reset did not complete.");
        await signOut();
        backToSignIn();
        router.replace("/login");
      }
    } catch (cause) {
      setError(
        pendingAuth.kind === "reset" || pendingAuth.kind === "signin"
          ? "That code is invalid or expired. Try again."
          : cause instanceof Error
            ? cause.message
            : "That code is invalid or expired. Try again.",
      );
      setSubmitting(false);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (authStep === "reset-request") {
      await requestReset();
      return;
    }
    if (
      authStep === "signup-verification" ||
      authStep === "signin-verification" ||
      authStep === "reset-verification"
    ) {
      if (authStep === "reset-verification" && newPassword !== resetConfirmation) {
        setError("New passwords do not match.");
        return;
      }
      if (authStep === "reset-verification" && newPassword.length < 8) {
        setError("New password must be at least 8 characters.");
        return;
      }
      await verifyCode();
      return;
    }
    if (mode === "signin") {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes("@"))
        return setError("Enter a valid email address.");
      if (password.length < 8) return setError("Password must be at least 8 characters.");
      setSubmitting(true);
      try {
        const authResult = await signIn("password", {
          flow: "signIn",
          email: normalizedEmail,
          password,
        });
        if (!authResult.signingIn) {
          setPendingAuth({ kind: "signin", email: normalizedEmail });
          setAuthStep("signin-verification");
          setPassword("");
          setSubmitting(false);
        }
      } catch {
        setError("The email or password is not correct.");
        setSubmitting(false);
      }
      return;
    }
    const result = validateSignupInput(
      { email, password, confirmation, name, website: "", bio: "", slug },
      { requireWebsite: false },
    );
    setErrors(result.errors);
    if (!result.payload) return;
    setSubmitting(true);
    try {
      setName(result.payload.name);
      setSlug(result.payload.slug);
      setPendingAuth({
        kind: "signup",
        email: result.payload.email,
        name: result.payload.name,
        slug: result.payload.slug,
      });
      setCreationFailed(false);
      if (isAuthenticated && !access?.authenticated) {
        await createAccount({ name: result.payload.name, slug: result.payload.slug });
        router.replace(safeNextPath || "/app/profile");
      } else {
        const authResult = await signIn("password", {
          flow: "signUp",
          email: result.payload.email,
          password: result.payload.password,
        });
        setPassword("");
        setConfirmation("");
        if (authResult.signingIn) setAwaitingAuth(true);
        else {
          setAuthStep("signup-verification");
          setSubmitting(false);
        }
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The signup service is unavailable. Try again.",
      );
      setSubmitting(false);
    }
  }
  function retryProfileCreation() {
    const pending = pendingAuth?.kind === "signup" ? pendingAuth : undefined;
    if (!pending || createStarted.current) return;
    createStarted.current = true;
    setCreationFailed(false);
    setSubmitting(true);
    setError("");
    void createAccount({ name: pending.name, slug: pending.slug })
      .then(() => router.replace(safeNextPath || "/app/profile"))
      .catch((cause) => {
        createStarted.current = false;
        setError(
          cause instanceof Error ? cause.message : "Your profile could not be created. Try again.",
        );
        setSubmitting(false);
        setCreationFailed(true);
      });
  }
  const loading = authLoading || access === undefined;
  const availability = useQuery(
    api.profiles.checkSlugAvailability,
    mode === "signup" && slug ? { slug } : "skip",
  );
  return (
    <AuthShell
      mode={mode}
      modeChangeDisabled={submitting}
      onModeChange={changeMode}
      variant="hosted-demo"
    >
      {loading && mode === "signin" && authStep === "form" ? (
        <div className="grid gap-6">
          <LoginReasonNotice reason={reason} />
          <p className="text-sm text-tapit-muted">Checking your session…</p>
        </div>
      ) : hostedDemo && (authStep === "reset-request" || authStep === "reset-verification") ? (
        <div className="grid gap-6">
          <Notice>
            Password reset email delivery is disabled in hosted demo mode. Use the password you
            chose through your setup link.
          </Notice>
          <Button onClick={backToSignIn} type="button" variant="quiet">
            Back to sign in
          </Button>
        </div>
      ) : authStep === "reset-request" ? (
        <form className="grid gap-6" onSubmit={submit}>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <p className="text-sm leading-6 text-tapit-muted">
            Enter your email and we’ll send reset instructions if an account matches.
          </p>
          <Field
            autoComplete="email"
            id="reset-email"
            label="Email"
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            value={email}
          />
          <Button disabled={submitting} type="submit">
            {submitting ? "Sending reset instructions" : "Send reset instructions"}
          </Button>
          <Button onClick={backToSignIn} type="button" variant="quiet">
            Back to sign in
          </Button>
        </form>
      ) : authStep === "signup-verification" ||
        authStep === "signin-verification" ||
        authStep === "reset-verification" ? (
        <form className="grid gap-6" onSubmit={submit}>
          {error ? <Notice tone="error">{error}</Notice> : null}
          {pendingAuth?.kind === "reset" ? (
            <Notice tone="success">
              If an account matches that email, reset instructions are on the way.
            </Notice>
          ) : null}
          {creationFailed && pendingAuth?.kind === "signup" ? (
            <>
              <p className="text-sm leading-6 text-tapit-muted">
                Your email is verified, but the profile could not be created yet.
              </p>
              <Button disabled={submitting} onClick={retryProfileCreation} type="button">
                {submitting ? "Creating profile" : "Retry profile creation"}
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm leading-6 text-tapit-muted">
                Check your email for a verification code.
              </p>
              <Field
                autoComplete="one-time-code"
                autoFocus
                id="verification-code"
                inputMode="text"
                label="Verification code"
                onChange={(e) => setCode(e.target.value)}
                value={code}
              />
              {authStep === "reset-verification" ? (
                <>
                  <Field
                    autoComplete="new-password"
                    id="new-password"
                    label="New password"
                    minLength={8}
                    onChange={(e) => setNewPassword(e.target.value)}
                    type="password"
                    value={newPassword}
                  />
                  <Field
                    autoComplete="new-password"
                    id="reset-confirmation"
                    label="Confirm new password"
                    minLength={8}
                    onChange={(e) => setResetConfirmation(e.target.value)}
                    type="password"
                    value={resetConfirmation}
                  />
                </>
              ) : null}
              <Button disabled={submitting} type="submit">
                {submitting
                  ? "Verifying code"
                  : authStep === "reset-verification"
                    ? "Reset password"
                    : "Verify email"}
              </Button>
              <Button
                disabled={submitting}
                onClick={() => {
                  if (pendingAuth) {
                    setSubmitting(true);
                    void signIn("password", {
                      flow: pendingAuth.kind === "reset" ? "reset" : "email-verification",
                      email: pendingAuth.email,
                    })
                      .catch(() => setError("The email service is unavailable. Try again."))
                      .finally(() => setSubmitting(false));
                  }
                }}
                type="button"
                variant="quiet"
              >
                {submitting ? "Sending code" : "Resend code"}
              </Button>
            </>
          )}
        </form>
      ) : (
        <form className="grid gap-6" onSubmit={submit}>
          <LoginReasonNotice reason={reason} />
          {error ? <Notice tone="error">{error}</Notice> : null}
          {mode === "signup" ? (
            <>
              <Field
                id="signup-name"
                label="Display name"
                onChange={(e) => setName(e.target.value)}
                value={name}
                error={errors.name}
              />
              <Field
                id="signup-slug"
                label="Profile link"
                onChange={(e) => setSlug(e.target.value)}
                value={slug}
                error={errors.slug}
                help={
                  availability === undefined
                    ? "Checking availability…"
                    : availability.available
                      ? "Available"
                      : (availability.error ?? "That profile slug is already in use.")
                }
              />
              <Field
                autoComplete="email"
                id="signup-email"
                label="Email"
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                value={email}
                error={errors.email}
              />
              <Field
                autoComplete="new-password"
                id="signup-password"
                label="Password"
                minLength={8}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                value={password}
                error={errors.password}
              />
              <Field
                autoComplete="new-password"
                id="signup-confirmation"
                label="Confirm password"
                onChange={(e) => setConfirmation(e.target.value)}
                type="password"
                value={confirmation}
                error={errors.confirmation}
              />
              <Button disabled={submitting} type="submit">
                {submitting ? "Creating profile" : "Create your profile"}
              </Button>
            </>
          ) : (
            <>
              <Field
                autoComplete="email"
                id="live-email"
                label="Email"
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                value={email}
              />
              <Field
                autoComplete="current-password"
                id="live-password"
                label="Password"
                minLength={8}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                value={password}
              />
              <Button disabled={submitting} type="submit">
                {submitting ? "Signing in" : "Sign in"}
              </Button>
              {hostedDemo ? (
                <Notice>
                  Password reset email delivery is disabled in hosted demo mode. Use your setup link
                  password.
                </Notice>
              ) : (
                <Button
                  onClick={() => {
                    setError("");
                    setAuthStep("reset-request");
                  }}
                  type="button"
                  variant="quiet"
                >
                  Forgot password?
                </Button>
              )}
            </>
          )}
        </form>
      )}
    </AuthShell>
  );
}
