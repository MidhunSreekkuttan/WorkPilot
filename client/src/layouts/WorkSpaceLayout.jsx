import { Navigate, Outlet, useLocation, useParams } from "react-router-dom"
import WorkspaceNavigation from "../workspace/shared/components/WorkspaceNavigation"
import WorkspaceSkeleton from "../workspace/shared/components/WorkspaceLoaders";
import { useFetchApi } from "../coustom-hooks/UseCallApi";
import { useEffect } from "react";
import localforage from 'localforage'

const WorkSpaceLayout = () => {
    const { workspaceId } = useParams();

    const { pathname } = useLocation()
    const hideNavbar = pathname === "/work-space"

    const { data, isLoading, isFetching } = useFetchApi(
        ["workspace"],
        "workspaces/",
        {
            staleTime: Infinity
        }
    )

    const { data: overviewResponse, isLoading: isOverviewLoading } = useFetchApi(
        ["workspace-overview", workspaceId],
        `/workspaces/${workspaceId}/overview/`,
        {
            enabled: Boolean(workspaceId),
            staleTime: 30 * 1000,
        }
    )

    useEffect(() => {
        if (data?.data) {
            localforage.setItem("workspaceData", data.data).catch((err) => console.error("Failed to save to IndexedDB:", err))
        }
    }, [data])

    if (isLoading || (isFetching && !data?.data?.length)) {
        return (
            <WorkspaceSkeleton
                variant={hideNavbar ? "overview" : "workspace"}
                message="Fetching Workspaces"
            />
        )
    }

    if (data?.data?.length === 0) {
        return <Navigate to="/onboarding" replace />
    }

    const matchedWorkspace = Array.isArray(data?.data)
        ? data.data.find((ws) => String(ws.id) === String(workspaceId))
        : null;
    const activeWorkspace = overviewResponse?.data?.workspace || matchedWorkspace || null;
    const role = activeWorkspace?.role || "member";
    const isWorkspaceLoading = Boolean(workspaceId) && isOverviewLoading && !activeWorkspace;

    return (
        <div className="flex flex-col">
            {!hideNavbar && (
                <WorkspaceNavigation
                    role={role}
                    workspaceName={activeWorkspace?.name || "Workspace"}
                    workspaceSubtitle={activeWorkspace?.description || "Workspace Collaboration Hub"}
                />
            )}
            <Outlet context={{ role, isWorkspaceLoading, workspace: activeWorkspace }} />
        </div>
    )
}

export default WorkSpaceLayout