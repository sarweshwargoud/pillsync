import { lazy, Suspense, useEffect } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/layouts/PublicLayout";
import { FullScreenLoader } from "@/components/app/PageSkeleton";

import { HomePage } from "@/pages/public/HomePage";
import { FeaturesPage } from "@/pages/public/FeaturesPage";
import { HowItWorksPage } from "@/pages/public/HowItWorksPage";
import { AboutPage } from "@/pages/public/AboutPage";
import { PrivacyPage } from "@/pages/public/PrivacyPage";
import { TermsPage } from "@/pages/public/TermsPage";

import { LoginChooserPage } from "@/pages/auth/LoginChooserPage";
import { RoleLoginPage } from "@/pages/auth/RoleLoginPage";
import { SignupPage } from "@/pages/auth/SignupPage";
import { ForgotPasswordPage } from "@/pages/auth/ForgotPasswordPage";
import { GoogleCallbackPage } from "@/pages/auth/GoogleCallbackPage";
import { PatientInvitePage } from "@/pages/auth/PatientInvitePage";
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage";

// Keep charts, reports and workspace tools out of the public first load.
const WorkspaceRoutes = lazy(() => import("./WorkspaceRoutes"));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function NotFoundPage() {
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center">
        <p className="text-sm font-semibold text-primary">404</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">Page not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">The page you are looking for does not exist or has been moved.</p>
        <Button asChild className="mt-6">
          <Link to="/">Back to home</Link>
        </Button>
      </div>
    </PublicLayout>
  );
}

export function AppRoutes() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* Public pages */}
        <Route path="/" element={<HomePage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />

        {/* Auth pages */}
        <Route path="/login" element={<LoginChooserPage />} />
        <Route path="/login/:role" element={<RoleLoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invite" element={<PatientInvitePage />} />

        <Route
          path="*"
          element={
            <Suspense fallback={<FullScreenLoader />}>
              <WorkspaceRoutes notFound={<NotFoundPage />} />
            </Suspense>
          }
        />
      </Routes>
    </>
  );
}
