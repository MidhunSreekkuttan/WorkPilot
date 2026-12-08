import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import SideBar from "../components/SideBar";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";

const GlobalLayout = () => {
    const { pathname } = useLocation();
    const [drawerPathname, setDrawerPathname] = useState(null);

    const hideComp = [
        "/",
        "/login",
        "/onboarding",
        "/terms",
        "/terms-of-service",
        "/privacy",
        "/privacy-policy",
    ].includes(pathname);
    const hideFooter = [
        "/dashboard",
        "/chats",
        "/friends",
        "/settings",
        "/login",
        "/terms",
        "/terms-of-service",
        "/privacy",
        "/privacy-policy",
    ].includes(pathname);

    const isSidebarOpen = !hideComp && drawerPathname === pathname;

    useEffect(() => {
        if (!isSidebarOpen) return undefined;

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setDrawerPathname(null);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [isSidebarOpen]);

    return (
        <div className="min-h-dvh flex flex-col w-full">
            <div className="flex flex-1 min-w-0 w-full">
                {!hideComp && (
                    <SideBar
                        isOpen={isSidebarOpen}
                        onClose={() => setDrawerPathname(null)}
                    />
                )}
                <div className="flex-1 min-w-0 w-full flex flex-col">
                    {!hideComp && (
                        <Navbar
                            isSidebarOpen={isSidebarOpen}
                            onOpenSidebar={() => setDrawerPathname(pathname)}
                        />
                    )}
                    <div className="flex-1 min-w-0 w-full flex flex-col">
                        <Outlet />
                    </div>
                </div>
            </div>
            {!hideFooter && <Footer />}
        </div>
    );
};

export default GlobalLayout;