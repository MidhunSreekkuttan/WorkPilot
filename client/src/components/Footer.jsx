import { Link, useNavigate } from "react-router-dom";
import {
  FaArrowRight,
  FaDiscord,
  FaGithub,
  FaLinkedin,
  FaTwitter,
} from "react-icons/fa";
import { PrimaryBtn } from "../configs/UseBtn";

const CURRENT_YEAR = new Date().getFullYear();

const FOOTER_LINK_COLUMNS = {
  Workspace: [
    { name: "Overview", to: "/", scrollTop: true },
    { name: "Get Started", to: "/login" },
    { name: "Dashboard", to: "/dashboard" },
    { name: "Create Workspace", to: "/onboarding" },
  ],
  "Resources & Legal": [
    { name: "Team Chats", to: "/chats" },
    { name: "Friends & People", to: "/friends" },
    { name: "Terms of Service", to: "/terms", scrollTop: true },
    { name: "Privacy Policy", to: "/privacy", scrollTop: true },
  ],
};

const SOCIAL_LINKS = [
  { icon: FaTwitter, href: "https://x.com", label: "Twitter" },
  { icon: FaGithub, href: "https://github.com", label: "GitHub" },
  { icon: FaDiscord, href: "https://discord.com", label: "Discord" },
  { icon: FaLinkedin, href: "https://linkedin.com", label: "LinkedIn" },
];

const Footer = () => {
  const navigate = useNavigate();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer className="relative w-full overflow-hidden surface-level-0 text-text-main border-t border-outline-variant/60 mt-auto">
      {/* Matching Landing Grid Pattern & Subtle Ambient Glows */}
      <div className="absolute inset-0 bg-grid-pattern pointer-events-none z-0 opacity-75" />
      <div
        className="absolute -bottom-24 left-1/4 w-[24rem] h-[16rem] bg-brand-orange/20 dark:bg-brand-orange/12 rounded-full blur-[110px] pointer-events-none z-0"
      />
      <div
        className="absolute -top-24 right-1/6 w-[20rem] h-[14rem] bg-brand-orange/15 dark:bg-brand-orange-light/10 rounded-full blur-[100px] pointer-events-none z-0"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-12 pb-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10 pb-10">
          {/* Brand & Social Lockup (Matches Landing Navbar) */}
          <div className="sm:col-span-2 lg:col-span-4 flex flex-col gap-4 min-w-0">
            <Link
              to="/"
              onClick={scrollToTop}
              className="inline-flex items-center gap-2.5 md:gap-3 w-fit group"
            >
              <img
                className="h-8 md:h-9 w-auto transition-transform duration-200 group-hover:scale-105"
                src="/workPilot_logo.svg"
                alt="WorkPilot Logo"
              />
              <div className="flex flex-col">
                <span className="text-lg md:text-xl font-extrabold text-text-main leading-tight font-display">
                  WorkPilot
                </span>
                <p className="text-[10px] md:text-xs text-text-muted leading-none">
                  Task Management
                </p>
              </div>
            </Link>

            <p className="text-body-md text-text-muted leading-relaxed max-w-sm">
              The all-in-one workspace for modern teams. Manage projects,
              track tasks, collaborate in real time, and get more done.
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              {SOCIAL_LINKS.map((social) => {
                const Icon = social.icon;
                return (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    title={social.label}
                    className="btn-secondary p-2.5 rounded-lg text-text-muted hover:text-brand-orange"
                  >
                    <Icon className="size-4" />
                  </a>
                );
              })}
            </div>
          </div>

          {/* Navigation Columns */}
          {Object.entries(FOOTER_LINK_COLUMNS).map(([category, links]) => (
            <div key={category} className="lg:col-span-2 flex flex-col gap-3.5 min-w-0">
              <h4 className="text-label-caps text-text-muted">{category}</h4>
              <ul className="flex flex-col gap-2.5">
                {links.map((link) => (
                  <li key={link.name}>
                    <Link
                      to={link.to}
                      onClick={link.scrollTop ? scrollToTop : undefined}
                      className="text-body-md text-text-muted hover:text-brand-orange transition-colors font-medium"
                    >
                      {link.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Glass CTA Card Matching Landing Hero Panels */}
          <div className="sm:col-span-2 lg:col-span-4 min-w-0">
            <div className="glass-kinetic p-5 flex flex-col justify-between gap-4 h-full">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full badge-completed text-[10px] font-mono font-semibold uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-emerald" />
                    Workspace Ready
                  </span>
                  <h4 className="text-title-md font-bold text-text-main mt-2.5 font-display">
                    Start organizing your team today
                  </h4>
                  <p className="text-body-sm text-text-muted mt-1 leading-relaxed">
                    Launch projects, assign tasks, discuss files, and track sprint velocity in one place.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <PrimaryBtn
                  type="button"
                  onClick={() => navigate("/login")}
                  text="Launch WorkPilot"
                  icon={<FaArrowRight className="text-xs" />}
                  iconHover="group-hover:translate-x-1"
                  position="right"
                  className="w-full sm:w-auto px-4 py-2 text-sm"
                />
                <span className="text-[11px] font-mono text-text-muted hidden sm:inline">
                  10k+ teams
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status & Legal Bar */}
        <div className="pt-6 border-t border-outline-variant/60 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 text-body-sm text-text-muted">
            <p>© {CURRENT_YEAR} WorkPilot, Inc. All rights reserved.</p>
            <div className="flex items-center gap-3">
              <Link
                to="/terms"
                onClick={scrollToTop}
                className="hover:text-brand-orange transition-colors"
              >
                Terms of Service
              </Link>
              <span aria-hidden="true" className="text-outline-variant">
                ·
              </span>
              <Link
                to="/privacy"
                onClick={scrollToTop}
                className="hover:text-brand-orange transition-colors"
              >
                Privacy Policy
              </Link>
            </div>
          </div>

          <div className="glass-kinetic rounded-full px-3.5 py-1.5 border-outline-variant/60 flex items-center gap-2 cursor-default">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-emerald opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-brand-emerald" />
            </span>
            <span className="text-[11px] font-mono font-semibold text-text-main">
              All Systems Operational
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
