import { Link, useNavigate } from "react-router-dom";
import { FaBars, FaMoon, FaSearch, FaSun, FaUserFriends } from "react-icons/fa";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import { useTheme } from "../context/ThemeContext";
import { resolveBackendUrl } from "../configs/AxiosInstance";
import NotificationBell from "./NotificationBell";

const Navbar = ({ isSidebarOpen = false, onOpenSidebar }) => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { userData } = useGlobalUserContext();
  const { pendingFriendRequestsCount } = useSocket();
  const avatarSrc = resolveBackendUrl(userData?.avatar_url);

  const initials = (userData?.full_name || userData?.email || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  return (
    <header className="sticky top-0 z-40 w-full">
      <div
        aria-hidden="true"
        className="absolute inset-0 z-0 pointer-events-none backdrop-blur-md bg-canvas/85 border-b border-outline-variant/40"
      />
      <div className="relative z-10 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8 h-14 sm:h-16 mx-auto max-w-[1440px]">

        {/* Mobile Menu Trigger + Compact Brand */}
        <div className="flex items-center gap-2 lg:hidden min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Open navigation menu"
            aria-expanded={isSidebarOpen}
            className="w-10 h-10 rounded-xl text-text-main hover:bg-surface-container flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <FaBars className="text-lg" />
          </button>

          <Link
            to="/dashboard"
            className="flex items-center gap-2 min-w-0 sm:pr-2"
          >
            <img
              src="/workPilot_logo.svg"
              alt="WorkPilot"
              className="w-7 h-7 shrink-0"
            />
            <span className="font-display font-extrabold text-base text-text-main tracking-tight truncate hidden min-[360px]:inline sm:inline">
              WorkPilot
            </span>
          </Link>
        </div>

        {/* Center/Left: Search Bar */}
        <div className="flex-1 max-w-2xl hidden md:block min-w-0">
          <div className="relative flex items-center w-full h-10 rounded-lg bg-surface-container-lowest border 
            border-outline-variant/50 focus-within:border-brand-orange focus-within:ring-1 focus-within:ring-brand-orange 
              transition-all overflow-hidden shadow-inner">
            <div className="pl-3.5 flex items-center justify-center text-text-muted">
              <FaSearch className="text-sm" />
            </div>
            <input
              className="w-full h-full pl-2.5 pr-4 bg-transparent text-text-main text-body-md focus:outline-none 
                placeholder:text-text-placeholder"
              type="text"
              placeholder="Search workspaces, tasks, or members..."
            />
          </div>
        </div>

        {/* Right: Actions & Profile */}
        <div className="flex items-center gap-1 sm:gap-3 ml-auto shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-10 h-10 flex items-center justify-center text-text-muted hover:text-text-main transition-colors rounded-full hover:bg-surface-container 
              cursor-pointer"
            aria-label="Toggle Theme"
          >
            {theme === "light" ? <FaMoon className="text-base sm:text-lg" /> : <FaSun className="text-base sm:text-lg" />}
          </button>

          <button
            type="button"
            onClick={() => navigate("/friends?tab=requests")}
            aria-label="Friend requests"
            title={
              pendingFriendRequestsCount > 0
                ? `${pendingFriendRequestsCount} pending friend request${pendingFriendRequestsCount === 1 ? "" : "s"}`
                : "Friends & Requests"
            }
            className="relative w-10 h-10 flex items-center justify-center text-text-muted hover:text-text-main transition-colors rounded-full hover:bg-surface-container cursor-pointer"
          >
            <FaUserFriends className="text-lg sm:text-xl" />
            {pendingFriendRequestsCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-brand-orange text-white text-[10px] font-mono font-bold flex items-center justify-center border border-panel shadow-orange-glow">
                {pendingFriendRequestsCount > 99 ? "99+" : pendingFriendRequestsCount}
              </span>
            )}
          </button>

          <NotificationBell buttonClassName="w-10 h-10 flex items-center justify-center" />

          <div className="h-7 w-px bg-outline-variant/40 mx-0.5 hidden sm:block" />

          {/* Profile Settings Shortcut */}
          <button
            type="button"
            onClick={() => navigate("/settings")}
            title={userData?.full_name ? `${userData.full_name} — Settings` : "Account Settings"}
            aria-label="Account Settings"
            className="flex items-center justify-center w-10 h-10 hover:opacity-85 transition-opacity cursor-pointer rounded-full"
          >
            {avatarSrc ? (
              <img
                className="w-8 h-8 rounded-full ring-2 ring-surface-container object-cover"
                src={avatarSrc}
                alt={userData.full_name || "Profile"}
              />
            ) : (
              <div className="w-8 h-8 rounded-full ring-2 ring-surface-container bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-xs font-mono font-bold flex items-center justify-center">
                {initials || "U"}
              </div>
            )}
          </button>
        </div>

      </div>
    </header>
  );
};

export default Navbar;