import { useAuth } from "@/context/AuthContext";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authService } from "@/services/authService";
import { extractErrorMessage } from "@/services/api";

function GoogleLogo() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function GoogleContinueButton({
  role = "patient",
  nextPath,
  remember = true,
  managementPreference,
  disabled = false,
  label = "Continue with Google",
  onError,
}) {
  const [loading, setLoading] = useState(false);
  const { authOptions } = useAuth();
  if (!authOptions.google) return null;

  async function handleClick() {
    onError?.(null);
    setLoading(true);
    try {
      sessionStorage.setItem("pillsync.oauth_remember", remember ? "1" : "0");
      const { auth_url } = await authService.getGoogleUrl({
        role,
        origin: window.location.origin,
        ...(nextPath ? { next: nextPath } : {}),
        remember,
        ...(managementPreference ? { management_preference: managementPreference } : {}),
      });
      const state = new URL(auth_url).searchParams.get("state");
      if (!state) throw new Error("Google sign-in could not start. Please try again.");
      sessionStorage.setItem("pillsync.oauth_state", state);
      window.location.assign(auth_url);
    } catch (err) {
      setLoading(false);
      onError?.(extractErrorMessage(err, "Could not start Google sign-in."));
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="h-auto min-h-11 w-full justify-center gap-2.5 whitespace-normal bg-background px-3 py-2 font-medium"
      disabled={disabled || loading}
      onClick={() => void handleClick()}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : <GoogleLogo />}
      {label}
    </Button>
  );
}

export function AuthOrDivider() {
  const { authOptions } = useAuth();
  if (!authOptions.google) return null;
  return (
    <div className="relative my-4 flex items-center justify-center">
      <span className="w-full border-t border-border/80" />
      <span className="shrink-0 bg-card px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">or</span>
      <span className="w-full border-t border-border/80" />
    </div>
  );
}
