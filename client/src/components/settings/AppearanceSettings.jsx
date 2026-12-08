import { toast } from "react-toastify";
import { FaCheck, FaMoon, FaSun, FaUndo } from "react-icons/fa";
import { GhostBtn } from "../../configs/UseBtn";
import { useTheme } from "../../context/ThemeContext";

const AppearanceSettings = () => {
  const { theme, setTheme, uiPrefs, updateUiPrefs, resetUiPrefs } = useTheme();

  const handleReset = () => {
    resetUiPrefs();
    if (theme !== "dark") {
      setTheme("dark");
    }
    toast.info("Appearance preferences reset to defaults.");
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-outline-variant/30 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-headline-sm text-text-main font-bold">
            Appearance &amp; Workspace UI
          </h2>
          <p className="text-body-sm text-text-muted mt-0.5">
            Changes apply immediately and persist on this browser.
          </p>
        </div>

        <GhostBtn
          type="button"
          onClick={handleReset}
          text="Reset to defaults"
          icon={<FaUndo className="text-xs" />}
          position="left"
          className="text-xs px-3 py-2 border border-outline-variant/40 rounded-lg"
        />
      </div>

      {/* Theme Mode Cards */}
      <div className="flex flex-col gap-2.5">
        <span className="text-label-md text-text-main font-semibold">
          Color Theme Mode
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
              theme === "light"
                ? "border-brand-orange bg-brand-orange/10 shadow-orange-glow"
                : "border-outline-variant/40 bg-card/50 dark:bg-surface-container-low hover:border-outline-variant"
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                <FaSun className="text-lg" />
              </div>
              <div className="min-w-0">
                <p className="text-title-md font-bold text-text-main">
                  Kinetic Daylight
                </p>
                <p className="text-body-sm text-text-muted">
                  High-contrast light canvas for bright environments
                </p>
              </div>
            </div>
            {theme === "light" && (
              <span className="px-2 py-0.5 rounded-full bg-brand-orange text-white text-[10px] font-mono font-bold shrink-0">
                ACTIVE
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
              theme === "dark"
                ? "border-brand-orange bg-brand-orange/10 shadow-orange-glow"
                : "border-outline-variant/40 bg-card/50 dark:bg-surface-container-low hover:border-outline-variant"
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center shrink-0">
                <FaMoon className="text-lg" />
              </div>
              <div className="min-w-0">
                <p className="text-title-md font-bold text-text-main">
                  Horizon Obsidian
                </p>
                <p className="text-body-sm text-text-muted">
                  Deep slate dark surfaces with orange glow accents
                </p>
              </div>
            </div>
            {theme === "dark" && (
              <span className="px-2 py-0.5 rounded-full bg-brand-orange text-white text-[10px] font-mono font-bold shrink-0">
                ACTIVE
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Layout Density */}
      <div className="flex flex-col gap-2.5">
        <span className="text-label-md text-text-main font-semibold">
          Layout Density
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              id: "comfortable",
              title: "Comfortable (Default)",
              desc: "Generous spacing across Kanban boards and tables",
            },
            {
              id: "compact",
              title: "Compact Tactical",
              desc: "Tighter row spacing for dense task backlogs",
            },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => updateUiPrefs({ density: option.id })}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                uiPrefs.density === option.id
                  ? "border-brand-orange bg-brand-orange/10"
                  : "border-outline-variant/40 bg-card/40 dark:bg-surface-container-low hover:bg-card"
              }`}
            >
              <p className="text-label-lg font-bold text-text-main">
                {option.title}
              </p>
              <p className="text-body-sm text-text-muted mt-0.5">
                {option.desc}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Default Startup Route */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="defaultView"
            className="text-label-md text-text-main font-semibold"
          >
            Preferred Workspace Landing Screen
          </label>
          <select
            id="defaultView"
            value={uiPrefs.defaultView}
            onChange={(e) => updateUiPrefs({ defaultView: e.target.value })}
            className="input-kinetic cursor-pointer"
          >
            <option value="/dashboard">Dashboard Overview</option>
            <option value="/work-space">Joined Workspaces Directory</option>
            <option value="/chats">Team Chats</option>
            <option value="/friends">Friends &amp; Teammates</option>
          </select>
        </div>
      </div>

      {/* Accessibility & Font Rendering */}
      <div className="flex flex-col gap-3 pt-1">
        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/40 hover:border-brand-orange/40 transition-colors cursor-pointer">
          <div className="relative flex items-center justify-center shrink-0 mt-0.5">
            <input
              type="checkbox"
              checked={Boolean(uiPrefs.reducedMotion)}
              onChange={(e) =>
                updateUiPrefs({ reducedMotion: e.target.checked })
              }
              className="peer checkbox-kinetic"
            />
            <FaCheck className="absolute text-[10px] text-white opacity-0 peer-checked:opacity-100 pointer-events-none" />
          </div>
          <div>
            <p className="text-label-lg font-semibold text-text-main">
              Reduce Orbital &amp; Floating Animations
            </p>
            <p className="text-body-sm text-text-muted">
              Disable decorative transitions and keyframe motion across the app.
            </p>
          </div>
        </label>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/40 hover:border-brand-orange/40 transition-colors cursor-pointer">
          <div className="relative flex items-center justify-center shrink-0 mt-0.5">
            <input
              type="checkbox"
              checked={Boolean(uiPrefs.codeFontLigatures)}
              onChange={(e) =>
                updateUiPrefs({ codeFontLigatures: e.target.checked })
              }
              className="peer checkbox-kinetic"
            />
            <FaCheck className="absolute text-[10px] text-white opacity-0 peer-checked:opacity-100 pointer-events-none" />
          </div>
          <div>
            <p className="text-label-lg font-semibold text-text-main">
              Enable Monospace Telemetry Ligatures
            </p>
            <p className="text-body-sm text-text-muted">
              Use enhanced typography formatting for task codes and timestamps.
            </p>
          </div>
        </label>
      </div>
    </div>
  );
};

export default AppearanceSettings;