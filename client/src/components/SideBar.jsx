import {
  FaHome,
  FaRegComments,
  FaLayerGroup,
  FaCog,
  FaSignOutAlt,
  FaUserFriends
} from "react-icons/fa";
import { NavLink } from 'react-router-dom'
import { useQueryClient } from "@tanstack/react-query";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import { toast } from "react-toastify";
import AxiosInstance from "../configs/AxiosInstance";
import { clearUserIndexedDBCache } from "../configs/IndexDB";

const NavItem = ({ icon: Icon, label, active, badge = 0, ...props }) => {
  return (
    <button
      {...props}
      className={`flex items-center gap-3.5 px-4 py-3 rounded-xl transition-all duration-200 w-full cursor-pointer ${active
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

const SideBar = () => {

  const queryClient = useQueryClient()
  const { userData, setUserData } = useGlobalUserContext()
  const { isConnected, unreadChatCount, pendingFriendRequestsCount } = useSocket()

  const logout = async () => {
    try {
      const uid = userData?.id
      const { data } = await AxiosInstance.post("/auth/logout/")
      await clearUserIndexedDBCache(uid)
      queryClient.clear()
      setUserData(null)
      toast.info(data?.message)
    } catch (error) {
      console.log(error?.response?.data);
      toast.error(error?.response?.data?.message)
    }
  }

  return (
    <aside className="w-54 h-screen z-50 bg-panel border-r border-outline-variant/40 flex flex-col px-4 shrink-0 sticky top-0">

      {/* Top Branding[cite: 1] */}
      <div className="flex flex-col items-center mb-10">
        <div className="relative">
          {/* Subtle glow behind logo */}
          <div className="absolute inset-0 bg-brand-cyan/20 blur-lg rounded-full" />
          <img
            src="/workPilot_logo.svg"
            alt="WorkPilot Logo"
            className="w-20 h-20 relative z-10 drop-shadow-md mx-3"
          />
        </div>
        <h2 className="text-headline-md font-display font-extrabold text-text-main tracking-tight">
          WorkPilot
        </h2>
      </div>

      <nav className="flex flex-col gap-2">
        {navigations.map((items) => (
          <NavLink key={items.label}
            to={items.path}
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
      <div className="flex-1" />

      {/* Bottom Section[cite: 1] */}
      <div className="flex flex-col">
        {/* User Profile Widget[cite: 1] */}
        <div className="flex items-center gap-3 p-3 mb-4 rounded-xl hover:bg-card border border-transparent 
          hover:border-outline-variant/30 cursor-pointer transition-all">
          <div className="relative shrink-0">
            <img
              src={userData?.avatar_url ? userData?.avatar_url : "https://www.gravatar.com/avatar/00000000000000000000000000000000?d=mp&f=y&s=200"}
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

          <div className="flex-1">
            <p className="text-label-md text-text-main font-bold truncate leading-tight">
              {userData ? userData?.full_name : "User"}
            </p>
          </div>
        </div>

        {/* Divider[cite: 1] */}
        <hr className="border-t border-outline-variant/40 mb-4 mx-2" />

        {/* System/Action Navigation[cite: 1] */}
        <nav className="flex flex-col gap-1.5">
          <NavLink to="/settings">
            {({ isActive }) => (
              <NavItem icon={FaCog} label="Settings" active={isActive} />
            )}
          </NavLink>
          <NavItem onClick={logout} icon={FaSignOutAlt} label="Logout" />
        </nav>
      </div>

    </aside>
  );
};

export default SideBar;