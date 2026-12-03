import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getFunctionName } from "convex/server";

import type { DraftSaveOutcome } from "../../src/components/layout/DraftSaveContext";

const replace = vi.fn();
const signIn = vi.fn();
const signOut = vi.fn();
const useQuery = vi.fn();
const mockQuery = useQuery;
const liveProfileForShell = { status: "published", draft: { slug: "mara-velasquez" } };
const mutation = vi.fn();
const setupEmailPreflight = vi.fn();
const useConvexAuth = vi.fn();
let currentPath = "/login";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => currentPath,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn, signOut }),
  useConvexAuth: () => useConvexAuth(),
}));

vi.mock("@convex-dev/auth/nextjs", () => ({
  ConvexAuthNextjsProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("convex/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("convex/react")>();
  return {
    ...actual,
    useAction: () => mutation,
    useMutation: () => mutation,
    useConvex: () => ({ mutation: setupEmailPreflight }),
    useQuery: (query: unknown, ...args: unknown[]) =>
      getFunctionName(query as Parameters<typeof getFunctionName>[0]) === "profiles:mine"
        ? liveProfileForShell
        : mockQuery(query, ...args),
  };
});

async function loadLogin() {
  vi.resetModules();
  return (await import("../../src/components/auth/LoginForm")).LoginForm;
}

async function loadProviders() {
  vi.resetModules();
  return (await import("../../src/components/providers/LiveProviders")).LiveProviders;
}

async function loadPublicAccountAction() {
  vi.resetModules();
  return (await import("../../src/components/layout/PublicAccountAction")).PublicAccountAction;
}

async function loadShells() {
  vi.resetModules();
  const { WorkspaceShell } = await import("../../src/components/layout/WorkspaceShell");
  return {
    AdminShell: ({ children }: { children: React.ReactNode }) => (
      <WorkspaceShell audience="admin">{children}</WorkspaceShell>
    ),
    CustomerShell: ({ children }: { children: React.ReactNode }) => (
      <WorkspaceShell audience="customer">{children}</WorkspaceShell>
    ),
  };
}

async function loadShellWithDraftSaver(audience: "admin" | "customer", outcome: DraftSaveOutcome) {
  const shells = await loadShells();
  const { useDraftSaveRegistration } = await import("../../src/components/layout/DraftSaveContext");
  const saveDraft = vi.fn(async () => outcome);
  function RegisterDraftSaver() {
    useDraftSaveRegistration(saveDraft);
    return <div>{audience} content</div>;
  }
  const Shell = audience === "admin" ? shells.AdminShell : shells.CustomerShell;
  return { Shell, RegisterDraftSaver, saveDraft };
}

async function loadDemoCustomerShell() {
  const { CustomerShell } = await loadShells();
  const { resetDemoState, setDemoSession } = await import("../../src/lib/demo/store");
  return { CustomerShell, resetDemoState, setDemoSession };
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
  replace.mockReset();
  signIn.mockReset();
  signOut.mockReset();
  mutation.mockReset();
  setupEmailPreflight.mockReset();
  useQuery.mockReset();
  currentPath = "/login";
  useConvexAuth.mockReset();
  useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
  useQuery.mockReturnValue(undefined);
});

async function loadOnboarding() {
  vi.resetModules();
  return (await import("../../src/components/auth/OnboardingForm")).OnboardingForm;
}

async function loadSetup() {
  vi.resetModules();
  return (await import("../../src/components/auth/SetupForm")).SetupForm;
}

describe("Google OAuth login", () => {
  it("renders one Google action and no password or email controls in live mode", async () => {
    const LoginForm = await loadLogin();
    render(<LoginForm />);

    expect(screen.getAllByRole("button", { name: "Continue with Google" })).toHaveLength(1);
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.queryByText(/verification|resend|reset|sign up/i)).not.toBeInTheDocument();
  }, 15_000);

  it.each([
    [undefined, "/app/profile"],
    ["/setup/token-value", "/setup/token-value"],
    ["https://evil.example/setup", "/app/profile"],
    ["//evil.example/setup", "/app/profile"],
    ["/\\\\evil.example/setup", "/app/profile"],
    ["/%zz", "/app/profile"],
  ])("passes a safe OAuth return path (%s)", async (nextPath, redirectTo) => {
    const LoginForm = await loadLogin();
    signIn.mockResolvedValue({ signingIn: false });
    const user = userEvent.setup();

    render(<LoginForm nextPath={nextPath} />);
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    expect(signIn).toHaveBeenCalledWith("google", { redirectTo });
  });

  it("preserves the complete card URL and query through Google OAuth", async () => {
    const LoginForm = await loadLogin();
    signIn.mockResolvedValue({ signingIn: false });
    const nextPath = "/c/card-abc?source=qr&claim=1";
    const user = userEvent.setup();
    render(<LoginForm nextPath={nextPath} />);
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(signIn).toHaveBeenCalledWith("google", { redirectTo: nextPath });
  });

  it("shows generic OAuth rejection copy and restores a retry action", async () => {
    const LoginForm = await loadLogin();
    signIn.mockRejectedValue(new Error("provider_secret=do-not-render"));
    const user = userEvent.setup();

    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be completed/i);
    expect(screen.getByRole("alert")).not.toHaveTextContent("provider_secret");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled(),
    );
    expect(screen.getByRole("button", { name: /cancel/i })).toBeInTheDocument();
  });

  it.each([
    ["invitation-required", /use your invitation link/i],
    ["account-inactive", /account is inactive/i],
  ])("explains the %s login reason without creating a redirect loop", async (reason, copy) => {
    const LoginForm = await loadLogin();

    render(<LoginForm reason={reason as "invitation-required" | "account-inactive"} />);

    expect(screen.getByRole("alert")).toHaveTextContent(copy);
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
  });

  it("holds a busy, disabled Google button while sign-in is in flight", async () => {
    const LoginForm = await loadLogin();
    signIn.mockReturnValue(new Promise(() => undefined));
    const user = userEvent.setup();

    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    const pendingButton = await screen.findByRole("button", { name: "Connecting to Google" });
    expect(pendingButton).toHaveAttribute("aria-busy", "true");
    expect(pendingButton).toBeDisabled();
  });
});

describe("demo auth isolation", () => {
  it("does not redirect an admin when demo sign-out cannot persist", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    localStorage.clear();
    const { AdminShell } = await loadShells();
    const { clearDemoSession, setDemoSession } = await import("../../src/lib/demo/store");
    setDemoSession({ email: "admin@tapit.local", role: "admin" });
    const originalRemoveItem = Storage.prototype.removeItem;
    const blockedRemoveItem = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(function (this: Storage, key: string) {
        if (key === "tapit:demo-session:v1")
          throw new DOMException("Storage is blocked", "SecurityError");
        return originalRemoveItem.call(this, key);
      });
    const user = userEvent.setup();

    render(
      <AdminShell>
        <div>admin content</div>
      </AdminShell>,
    );
    await user.click(screen.getByRole("button", { name: /^Account menu for / }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not sign out. Try again.");
    expect(screen.getByText("admin content")).toBeInTheDocument();
    blockedRemoveItem.mockRestore();
    clearDemoSession();
  });

  it("uses the current account role to guard the local admin shell", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    currentPath = "/admin/customers";
    localStorage.clear();
    const { AdminShell } = await loadShells();
    const { clearDemoSession, resetDemoState, setDemoSession } =
      await import("../../src/lib/demo/store");
    resetDemoState();
    setDemoSession({ email: "mara@example.test", role: "admin" });

    try {
      render(
        <AdminShell>
          <div>admin content</div>
        </AdminShell>,
      );

      expect(screen.queryByText("admin content")).not.toBeInTheDocument();
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/profile"));
    } finally {
      clearDemoSession();
      resetDemoState();
      localStorage.clear();
    }
  });

  it("preserves a Demo session during reset and routes the pending account to onboarding", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    currentPath = "/app/profile";
    localStorage.clear();
    const { CustomerShell } = await loadShells();
    const { finishCurrentDemoAccountReset, resetDemoState, setDemoSession, updateDemoState } =
      await import("../../src/lib/demo/store");
    resetDemoState();
    updateDemoState((state) => ({
      ...state,
      customers: state.customers.map((customer) =>
        customer.id === "customer-mara"
          ? { ...customer, isDemo: true, demoResetInProgress: true }
          : customer,
      ),
    }));
    setDemoSession({ email: "mara@example.test", role: "customer" });

    try {
      render(
        <CustomerShell>
          <div>customer content</div>
        </CustomerShell>,
      );

      expect(replace).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem("tapit:demo-session:v1") ?? "null")).toEqual({
        email: "mara@example.test",
        role: "customer",
      });

      finishCurrentDemoAccountReset("customer-mara");
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
      expect(JSON.parse(localStorage.getItem("tapit:demo-session:v1") ?? "null")).toEqual({
        email: "mara@example.test",
        role: "customer",
      });
    } finally {
      const { clearDemoSession } = await import("../../src/lib/demo/store");
      clearDemoSession();
      resetDemoState();
      localStorage.clear();
    }
  });

  it("can resume an interrupted Demo reset after a cleanup failure", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    currentPath = "/app/profile";
    localStorage.clear();
    const resumeReset = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("Cleanup could not access storage"))
      .mockImplementationOnce(async () => {
        const store = await import("../../src/lib/demo/store");
        store.finishCurrentDemoAccountReset("customer-mara");
      });
    vi.doMock("@/lib/demo/card-order-assets", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/demo/card-order-assets")>()),
      resetCurrentDemoAccountData: resumeReset,
    }));

    try {
      const { CustomerShell } = await loadShells();
      const store = await import("../../src/lib/demo/store");
      store.resetDemoState();
      store.updateDemoState((state) => ({
        ...state,
        customers: state.customers.map((customer) =>
          customer.id === "customer-mara"
            ? { ...customer, isDemo: true, demoResetInProgress: true }
            : customer,
        ),
      }));
      store.setDemoSession({ email: "mara@example.test", role: "customer" });
      const user = userEvent.setup();

      render(
        <CustomerShell>
          <div>customer content</div>
        </CustomerShell>,
      );

      expect(
        screen.getByRole("heading", { name: "Resume Demo account reset" }),
      ).toBeInTheDocument();
      expect(screen.queryByText("customer content")).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Resume reset" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Cleanup could not access storage",
      );
      expect(screen.queryByText("customer content")).not.toBeInTheDocument();
      expect(store.getDemoSession()).toEqual({ email: "mara@example.test", role: "customer" });

      await user.click(screen.getByRole("button", { name: "Resume reset" }));
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
      expect(store.getDemoSession()).toEqual({ email: "mara@example.test", role: "customer" });
    } finally {
      vi.doUnmock("@/lib/demo/card-order-assets");
      const store = await import("../../src/lib/demo/store");
      store.clearDemoSession();
      store.resetDemoState();
      localStorage.clear();
      vi.resetModules();
    }
  });

  it("keeps an invalid demo session on the error screen when storage cannot clear it", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    currentPath = "/app/profile";
    localStorage.clear();
    const { CustomerShell, setDemoSession } = await loadDemoCustomerShell();
    const { clearDemoSession } = await import("../../src/lib/demo/store");
    setDemoSession({ email: "missing@example.test", role: "customer" });
    const originalRemoveItem = Storage.prototype.removeItem;
    const blockedRemoveItem = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(function (this: Storage, key: string) {
        if (key === "tapit:demo-session:v1")
          throw new DOMException("Storage is blocked", "SecurityError");
        return originalRemoveItem.call(this, key);
      });
    const user = userEvent.setup();

    try {
      render(
        <CustomerShell>
          <div>customer content</div>
        </CustomerShell>,
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Could not clear the saved demo session. Try again.",
      );
      await user.click(screen.getByRole("button", { name: "Return to sign in" }));
      expect(replace).not.toHaveBeenCalled();
      blockedRemoveItem.mockRestore();
      await user.click(screen.getByRole("button", { name: "Return to sign in" }));
      expect(replace).toHaveBeenCalledWith("/login?reason=account-inactive");
    } finally {
      blockedRemoveItem.mockRestore();
      clearDemoSession();
    }
  });

  it("keeps the local deterministic email and password form", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    const LoginForm = await loadLogin();

    render(<LoginForm />);

    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).not.toBeInTheDocument();
  });

  it("routes the same local Demo identity to onboarding after reset", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    localStorage.clear();
    const store = await import("../../src/lib/demo/store");
    store.resetDemoState();
    store.updateDemoState((state) => ({
      ...state,
      customers: state.customers.map((customer) =>
        customer.id === "customer-mara"
          ? { ...customer, isDemo: true, profileId: undefined, demoOnboardingPending: true }
          : customer,
      ),
      profiles: state.profiles.filter((profile) => profile.id !== "profile-mara"),
      profile: state.profiles.find((profile) => profile.id === "profile-admin-demo")!,
    }));
    const LoginForm = await loadLogin();
    const user = userEvent.setup();

    render(<LoginForm />);
    await user.type(screen.getByLabelText("Email"), "mara@example.test");
    await user.type(screen.getByLabelText("Password"), "tapit-demo");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
    expect(JSON.parse(localStorage.getItem("tapit:demo-session:v1") ?? "null")).toEqual({
      email: "mara@example.test",
      role: "customer",
    });
  });

  it("resumes an interrupted local Demo reset after signing in again", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    localStorage.clear();
    const store = await import("../../src/lib/demo/store");
    store.resetDemoState();
    store.updateDemoState((state) => ({
      ...state,
      customers: state.customers.map((customer) =>
        customer.id === "customer-mara"
          ? { ...customer, isDemo: true, demoResetInProgress: true }
          : customer,
      ),
    }));
    const resumeReset = vi.fn(async () => {
      const currentStore = await import("../../src/lib/demo/store");
      currentStore.finishCurrentDemoAccountReset("customer-mara");
    });
    vi.doMock("@/lib/demo/card-order-assets", async (importOriginal) => ({
      ...(await importOriginal<typeof import("../../src/lib/demo/card-order-assets")>()),
      resetCurrentDemoAccountData: resumeReset,
    }));

    try {
      const LoginForm = await loadLogin();
      const user = userEvent.setup();
      render(<LoginForm />);
      await user.type(screen.getByLabelText("Email"), "mara@example.test");
      await user.type(screen.getByLabelText("Password"), "tapit-demo");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
      expect(resumeReset).toHaveBeenCalledOnce();
      const finalStore = await import("../../src/lib/demo/store");
      expect(
        finalStore.getDemoState().customers.find((customer) => customer.id === "customer-mara"),
      ).toMatchObject({ isDemo: true, demoOnboardingPending: true });
    } finally {
      vi.doUnmock("@/lib/demo/card-order-assets");
      vi.resetModules();
    }
  });

  it("confirms local Demo reset without invoking it on cancellation", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    localStorage.clear();
    const store = await import("../../src/lib/demo/store");
    store.resetDemoState();
    store.updateDemoState((state) => ({
      ...state,
      customers: state.customers.map((customer) =>
        customer.id === "customer-mara" ? { ...customer, isDemo: true } : customer,
      ),
    }));
    store.setDemoSession({ email: "mara@example.test", role: "customer" });
    const resetAccount = vi.fn().mockResolvedValue(undefined);
    vi.doMock("@/lib/demo/card-order-assets", async (importOriginal) => ({
      ...(await importOriginal<typeof import("../../src/lib/demo/card-order-assets")>()),
      resetCurrentDemoAccountData: resetAccount,
    }));

    try {
      const { AccountSettings } = await import("../../src/components/forms/AccountSettings");
      const user = userEvent.setup();
      render(<AccountSettings />);

      expect(screen.getByRole("button", { name: "Reset account" })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Reset account" }));
      const dialog = screen.getByRole("dialog", { name: "Reset Demo account?" });
      expect(dialog).toHaveTextContent("Your sign-in identity and Demo access will remain");
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(resetAccount).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Reset account" }));
      await user.click(
        within(screen.getByRole("dialog", { name: "Reset Demo account?" })).getByRole("button", {
          name: "Reset account",
        }),
      );
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
      expect(resetAccount).toHaveBeenCalledOnce();
    } finally {
      vi.doUnmock("@/lib/demo/card-order-assets");
      store.clearDemoSession();
      localStorage.clear();
    }
  });

  it("keeps account deletion for an ordinary local customer", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    localStorage.clear();
    const store = await import("../../src/lib/demo/store");
    store.resetDemoState();
    store.setDemoSession({ email: "mara@example.test", role: "customer" });
    const { AccountSettings } = await import("../../src/components/forms/AccountSettings");
    const user = userEvent.setup();

    render(<AccountSettings />);

    expect(screen.getByRole("button", { name: "Request deletion" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset account" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Request deletion" }));
    expect(screen.getByRole("dialog", { name: "Request account deletion?" })).toBeInTheDocument();
    expect(
      store.getDemoState().customers.find((customer) => customer.email === "mara@example.test")
        ?.deletionStatus,
    ).toBe("active");
    store.clearDemoSession();
    localStorage.clear();
  });

  it("keeps hosted demo on its isolated password form", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "convex");
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "unauthenticated",
      role: null,
    });
    const LoginForm = await loadLogin();

    render(<LoginForm />);

    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).not.toBeInTheDocument();
  });

  it("keeps an active hosted-demo customer without a profile on account recovery", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "convex");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      profileId: null,
    });
    const LoginForm = await loadLogin();

    render(<LoginForm reason="account-inactive" />);

    expect.soft(screen.queryByRole("alert")).toHaveTextContent(/account is inactive/i);
    expect.soft(replace).not.toHaveBeenCalledWith("/app/profile");
  });
});

describe("state-aware live redirects", () => {
  it.each([
    [{ authenticated: false, accountStatus: "pending", role: null }, "/onboarding"],
    [
      { authenticated: false, accountStatus: "invited", role: null },
      "/login?reason=invitation-required",
    ],
    [
      { authenticated: false, accountStatus: "deleted", role: null },
      "/login?reason=account-inactive",
    ],
    [{ authenticated: true, accountStatus: "active", role: "admin" }, "/admin"],
    [{ authenticated: true, accountStatus: "active", role: "customer" }, "/app/profile"],
  ])("routes %j to %s", async (access, destination) => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    if (access.accountStatus === "invited" || access.accountStatus === "deleted") {
      currentPath = "/app/profile";
    }
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue(access);
    const LiveProviders = await loadProviders();

    render(
      <LiveProviders>
        <div>content</div>
      </LiveProviders>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith(destination));
  });
});

describe("buyer onboarding return path", () => {
  it("sends pending accounts through profile onboarding before returning to the sanitized card path", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "convex");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: null,
    });
    const LoginForm = await loadLogin();

    render(<LoginForm nextPath="/c/card-abc?source=qr&claim=1" />);

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        "/onboarding?next=%2Fc%2Fcard-abc%3Fsource%3Dqr%26claim%3D1",
      ),
    );
  });
});

describe("homepage actions for live access", () => {
  it("keeps an authenticated legacy customer on the profile destination", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      role: "customer",
      profileId: "profile_1",
    });
    const PublicAccountAction = await loadPublicAccountAction();

    render(<PublicAccountAction placement="hero" />);

    expect(screen.getByRole("link", { name: "Go to your profile" })).toHaveAttribute(
      "href",
      "/app/profile",
    );
  });

  it("sends an active customer without a profile to account recovery", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      profileId: null,
    });
    const PublicAccountAction = await loadPublicAccountAction();

    render(<PublicAccountAction placement="hero" />);

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?reason=account-inactive",
    );
  });
});

describe("non-active workspace shells", () => {
  it.each([
    ["pending", "/onboarding"],
    ["invited", "/login?reason=invitation-required"],
    ["deleted", "/login?reason=account-inactive"],
  ])(
    "routes an admin %s account before rendering workspace content",
    async (accountStatus, destination) => {
      vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
      useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
      useQuery.mockReturnValue({ authenticated: false, accountStatus, role: null });
      const { AdminShell } = await loadShells();

      render(
        <AdminShell>
          <div>admin content</div>
        </AdminShell>,
      );

      expect(screen.queryByText("admin content")).not.toBeInTheDocument();
      await waitFor(() => expect(replace).toHaveBeenCalledWith(destination));
    },
  );

  it.each([
    ["pending", "/onboarding"],
    ["invited", "/login?reason=invitation-required"],
    ["deleted", "/login?reason=account-inactive"],
  ])(
    "routes a customer %s account before rendering workspace content",
    async (accountStatus, destination) => {
      vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
      useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
      useQuery.mockReturnValue({ authenticated: false, accountStatus, role: null });
      const { CustomerShell } = await loadShells();

      render(
        <CustomerShell>
          <div>customer content</div>
        </CustomerShell>,
      );

      expect(screen.queryByText("customer content")).not.toBeInTheDocument();
      await waitFor(() => expect(replace).toHaveBeenCalledWith(destination));
    },
  );

  it("keeps an active customer workspace visible while the access response is on the legacy shape", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      role: "customer",
      accountId: "customer_1",
      profileId: "profile_1",
    });
    const { CustomerShell } = await loadShells();

    render(
      <CustomerShell>
        <div>customer content</div>
      </CustomerShell>,
    );

    expect(screen.getByText("customer content")).toBeInTheDocument();
  });

  it("keeps the customer signed in and explains that the draft is still saving", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    currentPath = "/app/profile";
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      accountId: "customer_1",
      profileId: "profile_1",
      email: "mara@example.com",
    });
    const { Shell, RegisterDraftSaver } = await loadShellWithDraftSaver("customer", {
      kind: "deferred",
      reason: "pending-save",
    });

    render(
      <Shell>
        <RegisterDraftSaver />
      </Shell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for mara@example.com" }));
    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your draft is still saving. Try signing out again when it finishes. You are still signed in.",
    );
    expect(signOut).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("admin sign-out failure shows the error and stays signed in", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "admin",
      accountId: "admin_1",
      profileId: null,
      email: "admin@example.com",
    });
    signOut.mockRejectedValue(new Error("Sign out failed"));
    const { AdminShell } = await loadShells();

    render(
      <AdminShell>
        <div>admin content</div>
      </AdminShell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for admin@example.com" }));
    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Sign out failed");
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalledWith("/login");
    expect(screen.getByText("admin content")).toBeInTheDocument();
  });

  it("admin sign-out saves the draft before signing out", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "admin",
      accountId: "admin_1",
      profileId: null,
      email: "admin@example.com",
    });
    const { Shell, RegisterDraftSaver, saveDraft } = await loadShellWithDraftSaver("admin", {
      kind: "saved",
    });

    render(
      <Shell>
        <RegisterDraftSaver />
      </Shell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for admin@example.com" }));
    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(saveDraft.mock.invocationCallOrder[0]).toBeLessThan(
      signOut.mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("admin sign-out does not sign out when the draft cannot be saved", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "admin",
      accountId: "admin_1",
      profileId: null,
      email: "admin@example.com",
    });
    const { Shell, RegisterDraftSaver } = await loadShellWithDraftSaver("admin", {
      kind: "failed",
      message: "Network down",
    });

    render(
      <Shell>
        <RegisterDraftSaver />
      </Shell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for admin@example.com" }));
    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your draft could not be saved. You are still signed in.",
    );
    expect(signOut).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalledWith("/login");
  });

  it("admin sign-out can be retried after a failed sign-out", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "admin",
      accountId: "admin_1",
      profileId: null,
      email: "admin@example.com",
    });
    signOut.mockRejectedValueOnce(new Error("Sign out failed")).mockResolvedValueOnce(undefined);
    const { Shell, RegisterDraftSaver } = await loadShellWithDraftSaver("admin", {
      kind: "saved",
    });

    render(
      <Shell>
        <RegisterDraftSaver />
      </Shell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for admin@example.com" }));
    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign out failed");

    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it("admin sign-out redirects to login after a successful sign-out", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "admin",
      accountId: "admin_1",
      profileId: null,
      email: "admin@example.com",
    });
    signOut.mockResolvedValue(undefined);
    const { AdminShell } = await loadShells();

    render(
      <AdminShell>
        <div>admin content</div>
      </AdminShell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for admin@example.com" }));
    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("customer sign-out redirects to login after a successful sign-out", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    currentPath = "/app/profile";
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      accountId: "customer_1",
      profileId: "profile_1",
      email: "mara@example.com",
    });
    signOut.mockResolvedValue(undefined);
    const { Shell, RegisterDraftSaver } = await loadShellWithDraftSaver("customer", {
      kind: "saved",
    });

    render(
      <Shell>
        <RegisterDraftSaver />
      </Shell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for mara@example.com" }));
    await user.click(screen.getByRole("button", { name: /^Sign out$/ }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("marks Customize active for an active customer at /app/customize", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    currentPath = "/app/customize";
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      accountId: "customer_1",
      profileId: "profile_1",
    });
    const { CustomerShell } = await loadShells();

    render(
      <CustomerShell>
        <div>customization content</div>
      </CustomerShell>,
    );

    expect(screen.getByText("customization content")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Customize" })).toHaveAttribute(
      "href",
      "/app/customize",
    );
    expect(screen.getByRole("link", { name: "Customize" })).toHaveAttribute("aria-current", "page");
    expect(
      within(screen.getByTestId("workspace-sidebar")).getByRole("link", { name: "Profile" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("shows Customize for an active admin in CustomerShell", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    currentPath = "/app/profile";
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "admin",
      accountId: "admin_1",
      profileId: "profile_1",
    });
    const { CustomerShell } = await loadShells();

    render(
      <CustomerShell>
        <div>admin profile content</div>
      </CustomerShell>,
    );

    expect(screen.getByText("admin profile content")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("workspace-sidebar")).getByRole("link", { name: "Profile" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Customize" })).toHaveAttribute(
      "href",
      "/app/customize",
    );
  });

  it("shows Customize for an admin session in demo CustomerShell", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "local");
    currentPath = "/app/profile";
    localStorage.clear();
    const { CustomerShell, resetDemoState, setDemoSession } = await loadDemoCustomerShell();
    resetDemoState();
    setDemoSession({ email: "admin@tapit.local", role: "admin" });

    render(
      <CustomerShell>
        <div>demo admin profile content</div>
      </CustomerShell>,
    );

    expect(screen.getByText("demo admin profile content")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("workspace-sidebar")).getByRole("link", { name: "Profile" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Customize" })).toHaveAttribute(
      "href",
      "/app/customize",
    );
  });

  it("keeps an active admin workspace visible while the access response is on the legacy shape", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      role: "admin",
      accountId: "customer_1",
      profileId: "profile_1",
    });
    const { AdminShell } = await loadShells();

    render(
      <AdminShell>
        <div>admin content</div>
      </AdminShell>,
    );

    expect(screen.getByText("admin content")).toBeInTheDocument();
  });
});

describe("pending Google onboarding", () => {
  it("explains that invited accounts must use their setup link", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "invited",
      role: null,
      accountId: "customer_1",
      profileId: null,
      onboardingName: null,
    });
    const OnboardingForm = await loadOnboarding();

    render(<OnboardingForm />);

    expect(screen.getByRole("alert")).toHaveTextContent(/use your invitation link/i);
  });

  it("waits for Demo reset cleanup before showing onboarding fields", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: "customer",
      accountId: "customer_1",
      profileId: null,
      onboardingName: null,
      isDemo: true,
      demoResetInProgress: true,
    });
    const OnboardingForm = await loadOnboarding();

    render(<OnboardingForm />);

    expect(screen.getByRole("status")).toHaveTextContent(/resetting your demo account/i);
    expect(screen.queryByRole("button", { name: /complete onboarding/i })).not.toBeInTheDocument();
  });

  it("routes an already active account back to its profile", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      accountId: "customer_1",
      profileId: "profile_1",
      onboardingName: "Existing Name",
    });
    const OnboardingForm = await loadOnboarding();

    render(<OnboardingForm />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/profile"));
  });

  it("returns active accounts to a sanitized card path after OAuth onboarding", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      accountId: "customer_1",
      profileId: "profile_1",
      onboardingName: "Existing Name",
    });
    const OnboardingForm = await loadOnboarding();
    render(<OnboardingForm nextPath="/c/card-abc?source=qr&claim=1" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/c/card-abc?source=qr&claim=1"));
  });

  it("preserves the attach or skip choice after card-return onboarding", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: null,
      accountId: "customer_1",
      profileId: null,
      onboardingName: "Google Display Name",
    });
    mutation.mockResolvedValue({ slug: "google-display-name" });
    const OnboardingForm = await loadOnboarding();
    const user = userEvent.setup();

    render(<OnboardingForm nextPath="/c/card-abc?source=qr&claim=1" />);
    await user.type(screen.getByLabelText("Website (required)"), "https://bio.example.test");
    expect(screen.getByText("https://bio.example.test")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Complete onboarding" }));

    expect(await screen.findByRole("heading", { name: "Your profile is ready" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Attach this card" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(replace).toHaveBeenCalledWith("/app/profile");
  });

  it("returns to the sanitized card path when the customer chooses Attach", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: null,
      accountId: "customer_1",
      profileId: null,
      onboardingName: "Google Display Name",
    });
    mutation.mockResolvedValue({ slug: "google-display-name" });
    const OnboardingForm = await loadOnboarding();
    const user = userEvent.setup();

    const cardPath = "/c/card-abc?source=qr&claim=1";
    const { rerender } = render(<OnboardingForm nextPath={cardPath} />);
    await user.type(screen.getByLabelText("Website (required)"), "https://bio.example.test");
    await user.click(screen.getByRole("button", { name: "Complete onboarding" }));
    expect(await screen.findByRole("button", { name: "Attach this card" })).toBeVisible();
    useQuery.mockReturnValue({
      authenticated: true,
      accountStatus: "active",
      role: "customer",
      accountId: "customer_1",
      profileId: "profile_1",
      onboardingName: "Google Display Name",
    });
    rerender(<OnboardingForm nextPath={cardPath} />);
    expect(screen.getByRole("button", { name: "Attach this card" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Attach this card" }));

    expect(replace).toHaveBeenCalledWith(cardPath);
  });

  it("requires a website and routes directly to profile customization", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: null,
      accountId: "customer_1",
      profileId: null,
      onboardingName: "Google Display Name",
    });
    mutation.mockResolvedValue({ slug: "google-display-name" });
    const OnboardingForm = await loadOnboarding();
    const user = userEvent.setup();

    render(<OnboardingForm />);

    const name = screen.getByLabelText(/^Display name/);
    const website = screen.getByLabelText("Website (required)");
    const bio = screen.getByLabelText("Bio or role (optional)");
    expect(name).toHaveValue("Google Display Name");
    expect(name.compareDocumentPosition(website) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(website.compareDocumentPosition(bio) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(website).toBeRequired();
    expect(screen.getByText(/private draft/i)).toBeInTheDocument();
    await user.type(bio, "A short bio");
    await user.type(website, "https://bio.example.test");
    await user.clear(name);
    await user.type(name, "Updated Name");
    await user.click(screen.getByRole("button", { name: /complete onboarding/i }));

    expect(mutation).toHaveBeenCalledWith({
      name: "Updated Name",
      bio: "A short bio",
      website: "https://bio.example.test",
    });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/profile"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("rejects a non-HTTPS website before submitting onboarding", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: null,
      accountId: "customer_1",
      profileId: null,
      onboardingName: "Google Display Name",
    });
    const OnboardingForm = await loadOnboarding();
    const user = userEvent.setup();

    render(<OnboardingForm />);

    await user.type(screen.getByLabelText("Website (required)"), "http://unsafe.example.test");
    await user.click(screen.getByRole("button", { name: /complete onboarding/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/valid HTTPS website/i);
    expect(mutation).not.toHaveBeenCalled();
  });

  it("rejects credential-bearing HTTPS websites before submitting onboarding", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: null,
      accountId: "customer_1",
      profileId: null,
      onboardingName: "Google Display Name",
    });
    const OnboardingForm = await loadOnboarding();
    const user = userEvent.setup();

    render(<OnboardingForm />);

    await user.type(
      screen.getByLabelText("Website (required)"),
      "https://person:secret@unsafe.example.test",
    );
    await user.click(screen.getByRole("button", { name: /complete onboarding/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/valid HTTPS website/i);
    expect(mutation).not.toHaveBeenCalled();
  });

  it("requires confirmation before deleting a pending account and signs out", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({
      authenticated: false,
      accountStatus: "pending",
      role: null,
      accountId: "customer_1",
      profileId: null,
      onboardingName: "Google Display Name",
    });
    mutation.mockResolvedValue(null);
    const OnboardingForm = await loadOnboarding();
    const user = userEvent.setup();

    render(<OnboardingForm />);
    await user.click(screen.getByRole("button", { name: /delete pending account/i }));
    expect(screen.getByRole("button", { name: /confirm delete account/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /confirm delete account/i }));

    expect(mutation).toHaveBeenCalledWith({});
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledWith("/login");
  });
});

describe("reusable Google invitation setup", () => {
  it("marks a public invitation as expired using its expiry timestamp", async () => {
    useQuery.mockReturnValue({ state: "valid", expiresAt: Date.now() - 1 });
    const SetupForm = await loadSetup();
    render(<SetupForm token="slow-status-token" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/expired/i);
    expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  });

  it("hashes the route token and queries invitation status without sending the raw token", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    useQuery.mockReturnValue({ state: "valid", expiresAt: null });
    const SetupForm = await loadSetup();

    render(<SetupForm token="raw-secret-token" />);

    expect(
      await screen.findByText("Continue with the Google account that received this invitation."),
    ).toBeInTheDocument();
    await waitFor(() => {
      const statusCall = useQuery.mock.calls.find(([, args]) => args !== "skip");
      expect(statusCall?.[1]).toEqual({ tokenHash: expect.any(String) });
      expect(statusCall?.[1]).not.toEqual({ tokenHash: "raw-secret-token" });
    });
    expect(screen.queryByText(/invite@example\.test|Invited Profile/)).not.toBeInTheDocument();
    expect(mutation).not.toHaveBeenCalledWith(
      expect.objectContaining({ token: expect.anything() }),
    );
    expect(mutation).not.toHaveBeenCalledWith(
      expect.objectContaining({ email: expect.anything() }),
    );
  });

  it("offers Google OAuth on a valid unauthenticated invitation and returns to the same setup path", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    useQuery.mockReturnValue({ state: "valid", expiresAt: null });
    signIn.mockResolvedValue({ signingIn: false });
    const SetupForm = await loadSetup();
    const user = userEvent.setup();

    render(<SetupForm token="raw-secret-token" />);
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));

    expect(signIn).toHaveBeenCalledWith("google", { redirectTo: "/setup/raw-secret-token" });
  });

  it("accepts a valid invitation with only the token hash and routes to the profile", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({ state: "valid", expiresAt: null });
    mutation.mockResolvedValue({ profileId: "profile_1" });
    const SetupForm = await loadSetup();

    render(<SetupForm token="raw-secret-token" />);

    await waitFor(() => expect(mutation).toHaveBeenCalledWith({ tokenHash: expect.any(String) }));
    expect(mutation.mock.calls[0]?.[0]).not.toEqual({ tokenHash: "raw-secret-token" });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/profile"));
  });

  it("offers account switching after a wrong-account invitation failure", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
    useQuery.mockReturnValue({ state: "valid", expiresAt: null });
    mutation.mockRejectedValue(
      new Error("This authenticated account does not match the invitation email."),
    );
    signOut.mockResolvedValue(undefined);
    const SetupForm = await loadSetup();
    const user = userEvent.setup();

    render(<SetupForm token="raw-secret-token" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This Google account does not match the invitation email.",
    );
    expect(screen.queryByText("Finishing your invitation…")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign out and switch Google account" }));
    expect(signOut).toHaveBeenCalledOnce();
  }, 15_000);

  it.each([
    ["missing", /could not be found/i],
    ["revoked", /revoked/i],
  ])("renders the distinct %s invitation state", async (state, copy) => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    useQuery.mockReturnValue({ state, expiresAt: null });
    const SetupForm = await loadSetup();

    render(<SetupForm token="raw-secret-token" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(copy);
  });
});

describe("hosted-demo invitation setup", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_DEMO_STORAGE", "convex");
  });

  it("uses the invitation email and completes setup with the hashed token", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    useQuery.mockReturnValue({ state: "valid", expiresAt: null });
    setupEmailPreflight.mockResolvedValue(true);
    signIn.mockResolvedValue({ signingIn: false });
    mutation.mockResolvedValue({ profileId: "profile_1" });
    const SetupForm = await loadSetup();
    const user = userEvent.setup();

    render(<SetupForm token="hosted-demo-raw-token" />);

    await user.type(await screen.findByLabelText("Invitation email"), "invite@example.test");
    await user.type(screen.getByLabelText("Password"), "safe-password");
    await user.type(screen.getByLabelText("Confirm password"), "safe-password");
    await user.click(screen.getByRole("button", { name: "Set password" }));

    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith("password", {
        flow: "signUp",
        email: "invite@example.test",
        password: "safe-password",
      }),
    );
    await waitFor(() => expect(mutation).toHaveBeenCalledWith({ tokenHash: expect.any(String) }));
    expect(mutation.mock.calls[0]?.[0]).not.toEqual({ tokenHash: "hosted-demo-raw-token" });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/profile"));
  });

  it("does not start password signup when the invitation email does not match", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    useQuery.mockReturnValue({ state: "valid", expiresAt: null });
    let finishPreflight!: (matches: boolean) => void;
    setupEmailPreflight.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finishPreflight = resolve;
      }),
    );
    signIn.mockResolvedValue({ signingIn: false });
    const SetupForm = await loadSetup();
    const user = userEvent.setup();

    render(<SetupForm token="hosted-demo-raw-token" />);

    await user.type(await screen.findByLabelText("Invitation email"), "typo@example.test");
    await user.type(screen.getByLabelText("Password"), "safe-password");
    await user.type(screen.getByLabelText("Confirm password"), "safe-password");
    await user.click(screen.getByRole("button", { name: "Set password" }));

    await waitFor(() => expect(setupEmailPreflight).toHaveBeenCalled());
    expect(signIn).not.toHaveBeenCalled();
    finishPreflight(false);
    expect(await screen.findByRole("alert")).toHaveTextContent(/invitation/i);
    expect(signIn).not.toHaveBeenCalled();
    expect(mutation).not.toHaveBeenCalled();
  });

  it("does not allow password signup for an invalid invitation", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    useQuery.mockReturnValue({ state: "revoked", expiresAt: null });
    const SetupForm = await loadSetup();

    render(<SetupForm token="revoked-hosted-demo-token" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/revoked/i);
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("does not show password setup after invitation expiry", async () => {
    useQuery.mockReturnValue({
      state: "valid",
      expiresAt: Date.now() - 1,
    });
    const SetupForm = await loadSetup();

    render(<SetupForm token="expired-while-open-token" />);

    expect(signIn).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(/expired/i);
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  });

  it("retries setup with password sign-in when invitation linking fails after signup", async () => {
    useConvexAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
    useQuery.mockReturnValue({ state: "valid", expiresAt: null });
    setupEmailPreflight.mockResolvedValue(true);
    signIn.mockResolvedValue({ signingIn: false });
    mutation
      .mockRejectedValueOnce(new Error("temporary setup failure"))
      .mockResolvedValueOnce({ profileId: "profile_1" });
    const SetupForm = await loadSetup();
    const user = userEvent.setup();

    render(<SetupForm token="hosted-demo-raw-token" />);
    await user.type(await screen.findByLabelText("Invitation email"), "invite@example.test");
    await user.type(await screen.findByLabelText("Password"), "safe-password");
    await user.type(screen.getByLabelText("Confirm password"), "safe-password");
    await user.click(screen.getByRole("button", { name: "Set password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/setup could not be completed/i);

    await user.click(screen.getByRole("button", { name: "Set password" }));

    await waitFor(() => {
      expect(signIn).toHaveBeenNthCalledWith(1, "password", {
        flow: "signUp",
        email: "invite@example.test",
        password: "safe-password",
      });
      expect(signIn).toHaveBeenNthCalledWith(2, "password", {
        flow: "signIn",
        email: "invite@example.test",
        password: "safe-password",
      });
    });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/profile"));
  });
});
