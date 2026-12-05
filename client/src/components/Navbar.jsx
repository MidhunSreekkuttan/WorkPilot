import { useNavigate } from "react-router-dom";
import { FaSearch, FaMoon, FaSun, FaUserFriends } from "react-icons/fa";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import { useTheme } from "../context/ThemeContext";
import NotificationBell from "./NotificationBell";

const Navbar = () => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { userData } = useGlobalUserContext();
  const { pendingFriendRequestsCount } = useSocket();

  const initials = (userData?.full_name || userData?.email || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-canvas/80 border-b border-outline-variant/40">
      <div className="flex items-center justify-between px-4 sm:px-8 py-3 mx-auto max-w-[1440px]">

        {/* Center/Left: Search Bar */}
        <div className="flex-1 max-w-2xl hidden md:block">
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
        <div className="flex items-center gap-2 sm:gap-4 ml-auto">
          <button
            onClick={toggleTheme}
            className="text-text-muted hover:text-text-main transition-colors p-2 rounded-full hover:bg-surface-container 
              cursor-pointer"
            aria-label="Toggle Theme"
          >
            {theme === "light" ? <FaMoon className="text-lg" /> : <FaSun className="text-lg" />}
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
            className="relative text-text-muted hover:text-text-main transition-colors p-2 rounded-full hover:bg-surface-container cursor-pointer"
          >
            <FaUserFriends className="text-xl" />
            {pendingFriendRequestsCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-orange text-white text-[10px] font-mono font-bold flex items-center justify-center border border-panel shadow-orange-glow">
                {pendingFriendRequestsCount > 99 ? "99+" : pendingFriendRequestsCount}
              </span>
            )}
          </button>

          <NotificationBell />

          <div className="h-7 w-px bg-outline-variant/40 mx-1 hidden sm:block" />

          {/* Profile Settings Shortcut */}
          <button
            type="button"
            onClick={() => navigate("/settings")}
            title={userData?.full_name ? `${userData.full_name} — Settings` : "Account Settings"}
            aria-label="Account Settings"
            className="flex items-center gap-2 hover:opacity-85 transition-opacity cursor-pointer pl-1"
          >
            {userData?.avatar_url ? (
              <img
                className="w-8 h-8 rounded-full ring-2 ring-surface-container object-cover"
                src={userData.avatar_url}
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