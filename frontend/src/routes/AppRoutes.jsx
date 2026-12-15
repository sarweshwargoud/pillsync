import { useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/layouts/PublicLayout";
import { AuthenticatedLayout, RoleLayout } from "@/layouts/AuthenticatedLayout";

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

import { PatientDashboardPage } from "@/pages/patient/PatientDashboardPage";
import { MedicinesPage } from "@/pages/patient/MedicinesPage";
import { MedicineDetailPage } from "@/pages/patient/MedicineDetailPage";
import { ScanPrescriptionPage } from "@/pages/patient/ScanPrescriptionPage";
import { SchedulePage } from "@/pages/patient/SchedulePage";
import { HistoryPage } from "@/pages/patient/HistoryPage";
import { AnalyticsPage } from "@/pages/patient/AnalyticsPage";
import { RefillsPage } from "@/pages/patient/RefillsPage";
import { PatientNotificationsPage } from "@/pages/patient/PatientNotificationsPage";
import { AssistantPage } from "@/pages/patient/AssistantPage";
import { PatientSettingsPage } from "@/pages/patient/PatientSettingsPage";

import { CaregiverDashboardPage } from "@/pages/caregiver/CaregiverDashboardPage";
import { CaregiverPatientsPage } from "@/pages/caregiver/CaregiverPatientsPage";
import { CaregiverAssistantPage } from "@/pages/caregiver/CaregiverAssistantPage";
import { PatientMonitorPage } from "@/pages/caregiver/PatientMonitorPage";
import { CaregiverAlertsPage } from "@/pages/caregiver/CaregiverAlertsPage";
import { CaregiverRefillsPage } from "@/pages/caregiver/CaregiverRefillsPage";
import { CaregiverReportsPage } from "@/pages/caregiver/CaregiverReportsPage";
import { CaregiverSettingsPage } from "@/pages/caregiver/CaregiverSettingsPage";

import { AdminDashboardPage } from "@/pages/admin/AdminDashboardPage";
import { AdminUsersPage } from "@/pages/admin/AdminUsersPage";
import { AdminCaregiversPage } from "@/pages/admin/AdminCaregiversPage";
import { AdminMonitoringPage } from "@/pages/admin/AdminMonitoringPage";
import { AdminAnalyticsPage } from "@/pages/admin/AdminAnalyticsPage";
import { AdminNotificationsPage } from "@/pages/admin/AdminNotificationsPage";
import { AdminAuditLogsPage } from "@/pages/admin/AdminAuditLogsPage";
import { AdminSettingsPage } from "@/pages/admin/AdminSettingsPage";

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

        {/* Authenticated role-based routes */}
        <Route element={<AuthenticatedLayout />}>
          <Route path="/patient" element={<RoleLayout role="patient" />}>
            <Route index element={<Navigate to="/patient/dashboard" replace />} />
            <Route path="dashboard" element={<PatientDashboardPage />} />
            <Route path="medicines" element={<MedicinesPage />} />
            <Route path="medicines/:medicationId" element={<MedicineDetailPage />} />
            <Route path="scan-prescription" element={<ScanPrescriptionPage />} />
            <Route path="schedule" element={<SchedulePage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="refills" element={<RefillsPage />} />
            <Route path="notifications" element={<PatientNotificationsPage />} />
            <Route path="assistant" element={<AssistantPage />} />
            <Route path="settings" element={<PatientSettingsPage />} />
          </Route>

          <Route path="/caregiver" element={<RoleLayout role="caregiver" />}>
            <Route index element={<Navigate to="/caregiver/dashboard" replace />} />
            <Route path="dashboard" element={<CaregiverDashboardPage />} />
            <Route path="patients" element={<CaregiverPatientsPage />} />
            <Route path="patients/:patientId" element={<PatientMonitorPage />} />
            <Route path="assistant" element={<CaregiverAssistantPage />} />
            <Route path="alerts" element={<CaregiverAlertsPage />} />
            <Route path="refills" element={<CaregiverRefillsPage />} />
            <Route path="reports" element={<CaregiverReportsPage />} />
            <Route path="settings" element={<CaregiverSettingsPage />} />
          </Route>

          <Route path="/admin" element={<RoleLayout role="admin" />}>
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboardPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="caregivers" element={<AdminCaregiversPage />} />
            <Route path="monitoring" element={<AdminMonitoringPage />} />
            <Route path="analytics" element={<AdminAnalyticsPage />} />
            <Route path="notifications" element={<AdminNotificationsPage />} />
            <Route path="audit-logs" element={<AdminAuditLogsPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
