import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useNavigate } from "react-router-dom";
import {
  FaArrowLeft,
  FaArrowRight,
  FaFileContract,
  FaMoon,
  FaShieldAlt,
  FaSun,
} from "react-icons/fa";
import { PrimaryBtn, SecondaryBtn } from "../configs/UseBtn";
import { useTheme } from "../context/ThemeContext";

const LEGAL_DOCS = {
  terms: {
    id: "terms",
    badge: "Legal Agreement",
    title: "Terms of Service",
    subtitle:
      "Clear guidelines governing access to WorkPilot workspaces, projects, real-time messaging, and shared files.",
    effectiveDate: "Effective December 2026",
    icon: FaFileContract,
    sections: [
      {
        heading: "1. Acceptance of Terms",
        body: "By creating a WorkPilot account, joining a workspace, or using any part of the WorkPilot platform, you agree to comply with these Terms of Service and all applicable laws. If you administer a workspace on behalf of an organization, you confirm that you have authority to bind that organization to these terms.",
      },
      {
        heading: "2. Workspaces, Roles & Permissions",
        body: "WorkPilot organizes collaboration into isolated workspaces managed by Workspace Managers. Managers control project creation, member invitations, task assignment, and workspace-wide file management. Project-scoped resources, tasks, and discussions are accessible only to assigned project members and authorized workspace managers.",
      },
      {
        heading: "3. Accounts & Security Responsibilities",
        body: "You are responsible for safeguarding your login credentials, connected OAuth sessions, and active workspace invitations. You must promptly notify workspace administrators if you suspect unauthorized account activity or compromised access.",
      },
      {
        heading: "4. Acceptable Use & Uploaded Content",
        body: "You retain ownership of tasks, messages, comments, and files uploaded to your workspaces. You may not upload malicious software, violate third-party intellectual property rights, attempt to bypass workspace or project authorization boundaries, or disrupt WorkPilot's real-time and API services.",
      },
      {
        heading: "5. Availability, Changes & Account Termination",
        body: "We continuously improve WorkPilot and may update features or maintenance schedules with reasonable care. Workspace Managers or account owners may deactivate accounts or remove workspace files in accordance with workspace controls, subject to data retention requirements.",
      },
    ],
  },
  privacy: {
    id: "privacy",
    badge: "Data Protection",
    title: "Privacy Policy",
    subtitle:
      "How WorkPilot collects, stores, secures, and lets you manage your account, workspace activity, and files.",
    effectiveDate: "Effective December 2026",
    icon: FaShieldAlt,
    sections: [
      {
        heading: "1. Information We Collect",
        body: "We collect the information you provide when registering and collaborating in WorkPilot, including your name, email address, profile avatar, job title, workspace memberships, project tasks, comments, direct and project discussion messages, and uploaded attachments.",
      },
      {
        heading: "2. How We Use Your Data",
        body: "Your information is used strictly to authenticate sessions, enforce workspace and project access controls, deliver real-time Socket.IO updates, generate notification preferences you configure, and keep your project workflows synchronized across devices.",
      },
      {
        heading: "3. Authentication Cookies & Local Cache",
        body: "WorkPilot uses secure HTTP-only cookies for authentication tokens and browser storage (IndexedDB and local storage) to keep your theme preferences, UI density settings, and active query cache responsive across page refreshes.",
      },
      {
        heading: "4. Workspace Visibility & Sharing",
        body: "Your profile and presence status are visible to teammates with whom you share a workspace or accepted friend connection. Project discussions and files are restricted strictly to authorized project members and workspace managers—never exposed across unrelated workspaces.",
      },
      {
        heading: "5. Retention, Deletion & User Controls",
        body: "You can update your profile, configure notification settings, leave workspaces, or delete files you uploaded (and Workspace Managers can manage workspace files) directly inside WorkPilot. Removed files and account deactivation requests are processed promptly across active records.",
      },
    ],
  },
};

const LegalDocument = ({ docType = "terms" }) => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const activeDoc = LEGAL_DOCS[docType] || LEGAL_DOCS.terms;
  const DocIcon = activeDoc.icon;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [docType]);

  return (
    <div className="relative min-h-dvh overflow-x-clip surface-level-0 text-text-main">
      <Helmet>
        <title>{`${activeDoc.title} | WorkPilot`}</title>
      </Helmet>

      {/* Matching Landing Grid Pattern & Ambient Glows */}
      <div className="absolute inset-0 bg-grid-pattern pointer-events-none z-0" />
      <div className="absolute top-12 right-1/6 w-56 sm:w-[24rem] h-56 sm:h-[24rem] bg-brand-orange/25 dark:bg-brand-orange/15 rounded-full blur-[120px] pointer-events-none z-0" />
      <div className="absolute bottom-24 -left-16 w-48 sm:w-[20rem] h-48 sm:h-[20rem] bg-brand-orange/20 dark:bg-brand-orange-light/12 rounded-full blur-[100px] pointer-events-none z-0" />

      {/* Full-width Navbar Bottom Divider */}
      <div className="absolute pointer-events-none inset-x-0 top-16 sm:top-20 border-b border-outline-variant/60 z-10" />

      <div className="relative z-10 max-w-5xl md:max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 sm:pb-16 md:pb-20">
        {/* Matching Landing Navbar */}
        <nav className="w-full h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-4">
          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 md:gap-3 min-w-0">
            <img
              className="h-7 sm:h-8 md:h-10 w-auto shrink-0"
              src="/workPilot_logo.svg"
              alt="WorkPilot Logo"
            />
            <div className="flex flex-col min-w-0">
              <span className="text-base sm:text-lg md:text-2xl font-extrabold text-text-main leading-tight font-display truncate">
                WorkPilot
              </span>
              <p className="hidden sm:block text-[10px] md:text-xs text-text-muted leading-none">
                Task Management
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Theme"
              className="btn-secondary p-2.5 min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              {theme === "light" ? (
                <FaMoon className="size-4 md:size-5" />
              ) : (
                <FaSun className="size-4 md:size-5" />
              )}
            </button>

            <SecondaryBtn
              type="button"
              onClick={() => navigate("/")}
              text="Home"
              icon={<FaArrowLeft className="text-xs" />}
              position="left"
              className="text-sm md:text-base hidden sm:inline-flex min-h-[40px]"
            />

            <PrimaryBtn
              type="button"
              onClick={() => navigate("/login")}
              text="Get Started"
              className="text-xs sm:text-sm md:text-base px-3 sm:px-4 min-h-[40px]"
              icon={<FaArrowRight />}
              iconHover="group-hover:translate-x-1"
              position="right"
            />
          </div>
        </nav>

        {/* Document Header & Switcher */}
        <section className="pt-6 sm:pt-10 md:pt-14 max-w-4xl mx-auto space-y-5 sm:space-y-6">
          <div className="glass-kinetic p-4 sm:p-6 md:p-8 flex flex-col gap-4 sm:gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full badge-in-progress text-[11px] font-mono font-semibold uppercase tracking-wider">
                <DocIcon className="text-xs" />
                <span>{activeDoc.badge}</span>
              </span>

              <div className="w-full sm:w-auto flex sm:inline-flex items-center p-1 rounded-xl bg-card dark:bg-surface-container-highest border border-outline-variant/50 overflow-x-auto no-scrollbar">
                <Link
                  to="/terms"
                  className={`flex-1 sm:flex-initial text-center whitespace-nowrap px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                    activeDoc.id === "terms"
                      ? "bg-brand-orange text-white shadow-orange-glow"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  Terms of Service
                </Link>
                <Link
                  to="/privacy"
                  className={`flex-1 sm:flex-initial text-center whitespace-nowrap px-3.5 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                    activeDoc.id === "privacy"
                      ? "bg-brand-orange text-white shadow-orange-glow"
                      : "text-text-muted hover:text-text-main"
                  }`}
                >
                  Privacy Policy
                </Link>
              </div>
            </div>

            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-text-main font-display">
                {activeDoc.title}
              </h1>
              <p className="text-body-lg text-text-muted leading-relaxed">
                {activeDoc.subtitle}
              </p>
              <p className="text-xs font-mono text-text-placeholder pt-1">
                {activeDoc.effectiveDate} · WorkPilot, Inc.
              </p>
            </div>
          </div>

          {/* Policy / Terms Sections */}
          <div className="glass-kinetic p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-7">
            {activeDoc.sections.map((section) => (
              <article
                key={section.heading}
                className="space-y-2 pb-6 last:pb-0 border-b last:border-b-0 border-outline-variant/40"
              >
                <h2 className="text-title-md sm:text-headline-sm font-bold text-text-main font-display">
                  {section.heading}
                </h2>
                <p className="text-body-md text-text-muted leading-relaxed">
                  {section.body}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export default LegalDocument;