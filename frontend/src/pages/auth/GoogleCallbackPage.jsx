import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthLayout } from "@/layouts/AuthLayout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { authService } from "@/services/authService";
import { extractErrorMessage } from "@/services/api";
import { ROLE_META } from "@/utils/constants";
import { browserTz } from "@/utils/time";

export function GoogleCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeOAuthSignIn } = useAuth();
  const startedRef = useRef(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const expectedState = sessionStorage.getItem("pillsync.oauth_state");
    sessionStorage.removeItem("pillsync.oauth_state");
    const oauthError = searchParams.get("error");
    if (oauthError) {
      setError(
        oauthError === "access_denied"
          ? "Google sign-in was cancelled. You can try again anytime."
          : `Google sign-in failed (${oauthError}).`,
      );
      return;
    }

    const code = searchParams.get("code");
    const state = searchParams.get("state");
    if (!code || !state) {
      setError("Missing Google authorization response. Please start sign-in again.");
      return;
    }

    if (!expectedState || expectedState !== state) {
      setError("This sign-in did not start in this tab. Please start Google sign-in again.");
      return;
    }

    const remember = sessionStorage.getItem("pillsync.oauth_remember") !== "0";
    sessionStorage.removeItem("pillsync.oauth_remember");

    authService
      .exchangeGoogleCode({ code, state, timezone: browserTz() })
      .then((res) => {
        completeOAuthSignIn(res, remember);
        const roleLabel = ROLE_META[res.role]?.label?.toLowerCase() || "user";
        toast.success(
          res.is_new_user
            ? `Welcome to PillSync! Account created as ${roleLabel}.`
            : `Welcome back! Signed in with Google as ${roleLabel}.`,
        );
        const target = res.next_path || ROLE_META[res.role]?.dashboard || "/";
        navigate(target, { replace: true });
      })
      .catch((err) => {
        setError(extractErrorMessage(err, "Could not complete Google sign-in. Please try again."));
      });
  }, [searchParams, completeOAuthSignIn, navigate]);

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Signing you in with Google</h1>
          <p className="mt-1 text-sm text-muted-foreground">Completing your secure PillSync authentication…</p>
        </div>

        {error ? (
          <div className="space-y-4">
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
            <Button asChild variant="outline">
              <Link to="/login">
                <ArrowLeft className="mr-1.5 size-4" /> Back to sign in
              </Link>
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl border bg-card p-6 shadow-card text-sm text-muted-foreground">
            <Loader2 className="size-5 animate-spin text-primary" />
            Verifying your Google account and loading your dashboard…
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
