import { Helmet } from "react-helmet-async";
import { useSearchParams } from "react-router-dom";
import {
  FaBell,
  FaPalette,
  FaShieldAlt,
  FaSlidersH,
  FaUser,
} from "react-icons/fa";
import LoadingScreen from "../components/LoadingScreen";
import AppearanceSettings from "../components/settings/AppearanceSettings";
import NotificationSettings from "../components/settings/NotificationSettings";
import ProfileSettings from "../components/settings/ProfileSettings";
import SecuritySettings from "../components/settings/SecuritySettings";
import { useGlobalUserContext } from "../context/GlobalUserContext";

const SETTINGS_TABS = [
  {
    id: "profile",
    label: "Profile & Identity",
    subtitle: "Name, role title, email & avatar",
    icon: FaUser,
  },
  {
    id: "appearance",
    label: "Appearance & UI",
    subtitle: "Theme mode, density & motion",
    icon: FaPalette,
  },
  {
    id: "notifications",
    label: "Notifications",
    subtitle: "Delivery channels & activity alerts",
    icon: FaBell,
  },
  {
    id: "security",
    label: "Security & Access",
    subtitle: "Password, session & deactivation",
    icon: FaShieldAlt,
  },
];

const VALID_TAB_IDS = new Set(SETTINGS_TABS.map((tab) => tab.id));

const Settings = () => {
  const { isLoading } = useGlobalUserContext();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = (searchParams.get("tab") || "profile").toLowerCase();
  const activeTab = VALID_TAB_IDS.has(rawTab) ? rawTab : "profile";

  const handleSelectTab = (tabId) => {
    setSearchParams((prev) => {
      if (tabId === "profile") {
        prev.delete("tab")
      }
      else {
        prev.set("tab", tabId)
      }
      return prev
    }, { replace: true })
  };

  if (isLoading) {
    return <LoadingScreen message="Loading account settings..." />;
  }

  return (
    <>
      <Helmet>
        <title>WorkPilot | Settings</title>
      </Helmet>

      <div className="min-h-dvh surface-level-0 text-text-main flex flex-col w-full flex-1 min-w-0 selection:bg-brand-orange selection:text-white">
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-[1440px] w-full mx-auto">
          {/* Header Banner & Responsive Tabs */}
          <header className="mb-6 flex flex-col gap-5 pb-5 border-b border-outline-variant/40">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-panel dark:bg-surface-container-high border border-outline-variant/40 mb-2">
                <FaSlidersH className="text-brand-orange text-xs" />
                <span className="text-label-caps text-text-muted font-mono">
                  CONTROL PLANE • ACCOUNT PREFERENCES
                </span>
              </div>
              <h1 className="text-headline-md sm:text-headline-lg text-text-main font-extrabold tracking-tight">
                Account &amp; Notification Settings
              </h1>
              <p className="text-body-md text-text-muted mt-0.5">
                Configure your operator profile, theme preferences, notification
                channels, and security credentials.
              </p>
            </div>

            {/* Mobile Horizontal Pill Bar */}
            <nav
              aria-label="Settings sections"
              className="flex sm:hidden items-center gap-2 overflow-x-auto no-scrollbar pb-1"
            >
              {SETTINGS_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${isActive
                      ? "bg-gradient-to-r from-brand-orange to-brand-orange-dark text-white border-brand-orange shadow-orange-glow"
                      : "bg-panel dark:bg-surface-container border-outline-variant/40 text-text-muted hover:text-text-main"
                      }`}
                  >
                    <Icon className="text-xs shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Tablet / Desktop Tab Cards */}
            <nav
              aria-label="Settings sections grid"
              className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              {SETTINGS_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectTab(tab.id)}
                    className={`w-full p-3.5 rounded-xl flex items-start gap-3.5 text-left border transition-all cursor-pointer ${isActive
                      ? "bg-gradient-to-r from-brand-orange to-brand-orange-dark text-white border-brand-orange shadow-orange-glow"
                      : "bg-panel dark:bg-surface-container border-outline-variant/40 text-text-muted hover:text-text-main hover:bg-card"
                      }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${isActive
                        ? "bg-white/20 text-white"
                        : "bg-card dark:bg-surface-container-high text-text-muted"
                        }`}
                    >
                      <Icon className="text-base" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-title-md leading-snug truncate ${isActive
                          ? "font-bold text-white"
                          : "font-semibold text-text-main"
                          }`}
                      >
                        {tab.label}
                      </p>
                      <p
                        className={`text-body-sm truncate mt-0.5 ${isActive ? "text-white/85" : "text-text-muted"
                          }`}
                      >
                        {tab.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>
          </header>

          {/* Active Section Panel */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 md:p-7 border border-outline-variant/40 shadow-level-2">
            {activeTab === "profile" && <ProfileSettings />}
            {activeTab === "appearance" && <AppearanceSettings />}
            {activeTab === "notifications" && <NotificationSettings />}
            {activeTab === "security" && <SecuritySettings />}
          </section>
        </main>
      </div>
    </>
  );
};

export default Settings;