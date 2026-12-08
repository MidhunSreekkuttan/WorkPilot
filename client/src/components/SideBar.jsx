import {
  FaHome,
  FaRegComments,
  FaLayerGroup,
  FaCog,
  FaSignOutAlt,
  FaTimes,
  FaUserFriends
} from "react-icons/fa";
import { NavLink } from 'react-router-dom'
import { useQueryClient } from "@tanstack/react-query";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import { toast } from "react-toastify";
import AxiosInstance, { clearAuthTokens, resolveBackendUrl } from "../configs/AxiosInstance";
import { clearUserIndexedDBCache } from "../configs/IndexDB";

const NavItem = ({ icon: Icon, label, active, badge = 0, ...props }) => {
  return (
    <button
      {...props}
      className={`flex items-center gap-3.5 px-4 py-2.5 min-h-[42px] rounded-xl transition-all duration-200 w-full cursor-pointer ${active
        ? "bg-gradient-to-r from-brand-orange to-brand-orange-dark text-white shadow-orange-glow font-semibold"
        : "text-text-muted hover:text-text-main hover:bg-card"
        }`}
    >
      <Icon className="text-lg shrink-0" />
      <span className="text-body-md tracking-wide flex-1 text-left">{label}</span>
      {badge > 0 && (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${active
              ? "bg-white/25 text-white"
              : "bg-brand-orange text-white shadow-orange-glow"
            }`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
};

const navigations = [
  { label: "Home", icon: FaHome, path: "/dashboard" },
  { label: "Chat", icon: FaRegComments, path: "/chats" },
  { label: "Workspace", icon: FaLayerGroup, path: "/work-space" },
  { label: "Friends", icon: FaUserFriends, path: "/friends" },
];

const SideBar = ({ isOpen = false, onClose }) => {

  const queryClient = useQueryClient()
  const { userData, setUserData } = useGlobalUserContext()
  const { isConnected, unreadChatCount, pendingFriendRequestsCount } = useSocket()

  const logout = async () => {
    try {
      const uid = userData?.id
      const { data } = await AxiosInstance.post("/auth/logout/")
      clearAuthTokens()
      await clearUserIndexedDBCache(uid)
      queryClient.clear()
      setUserData(null)
      onClose?.()
      toast.info(data?.message)
    } catch (error) {
      clearAuthTokens()
      console.log(error?.response?.data);
      toast.error(error?.response?.data?.message)
    }
  }

  return (
    <>
      {/* Dimmed mobile backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-background/75 backdrop-blur-xs lg:hidden transition-opacity"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-50 w-64 lg:w-56 h-dvh bg-panel border-r border-outline-variant/40 flex flex-col px-4 py-4 shrink-0 lg:sticky lg:top-0 transform transition-transform duration-200 ease-out overflow-y-auto custom-scrollbar ${
          isOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex items-center justify-end lg:hidden mb-1">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="w-10 h-10 rounded-xl text-text-muted hover:text-text-main hover:bg-card flex items-center justify-center transition-colors cursor-pointer"
          >
            <FaTimes className="text-base" />
          </button>
        </div>

        {/* Top Branding */}
        <div className="flex flex-col items-center mb-8 lg:mb-10">
          <div className="relative">
            {/* Subtle glow behind logo */}
            <div className="absolute inset-0 bg-brand-cyan/20 blur-lg rounded-full" />
            <img
              src="/workPilot_logo.svg"
              alt="WorkPilot Logo"
              className="w-16 h-16 lg:w-20 lg:h-20 relative z-10 drop-shadow-md mx-3"
            />
          </div>
          <h2 className="text-headline-md font-display font-extrabold text-text-main tracking-tight">
            WorkPilot
          </h2>
        </div>

        <nav className="flex flex-col gap-2">
          {navigations.map((items) => (
            <NavLink
              key={items.label}
              to={items.path}
              onClick={onClose}
              className="w-full block"
            >
              {({ isActive }) => (
                <NavItem
                  icon={items.icon}
                  label={items.label}
                  active={isActive}
                  badge={
                    items.path === "/chats"
                      ? unreadChatCount
                      : items.path === "/friends"
                        ? pendingFriendRequestsCount
                        : 0
                  }
                />
              )}
            </NavLink>
          ))}
        </nav>

        {/* Flexible spacer to push bottom content down */}
        <div className="flex-1 min-h-4" />

        {/* Bottom Section */}
        <div className="flex flex-col pt-4">
          {/* User Profile Widget */}
          <div className="flex items-center gap-3 p-3 mb-3 rounded-xl hover:bg-card border border-transparent hover:border-outline-variant/30 transition-all min-w-0">
            <div className="relative shrink-0">
              <img
                src={
                  resolveBackendUrl(userData?.avatar_url) ||
                  "https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y&s=200"
                }
                alt="profile photo"
                className="w-10 h-10 rounded-full object-cover ring-2 ring-surface-container"
              />
              {/* Online Indicator */}
              <span
                title={isConnected ? "Online" : "Reconnecting"}
                className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-panel ${isConnected ? "bg-brand-emerald" : "bg-text-placeholder"
                  }`}
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-label-md text-text-main font-bold truncate leading-tight">
                {userData ? userData?.full_name : "User"}
              </p>
            </div>
          </div>

          {/* Divider */}
          <hr className="border-t border-outline-variant/40 mb-3 mx-2" />

          {/* System/Action Navigation */}
          <nav className="flex flex-col gap-1.5">
            <NavLink to="/settings" onClick={onClose}>
              {({ isActive }) => (
                <NavItem icon={FaCog} label="Settings" active={isActive} />
              )}
            </NavLink>
            <NavItem onClick={logout} icon={FaSignOutAlt} label="Logout" />
          </nav>
        </div>

      </aside>
    </>
  );
};

export default SideBar;