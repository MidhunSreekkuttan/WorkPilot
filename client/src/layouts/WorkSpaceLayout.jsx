import { Navigate, Outlet, useLocation, useParams } from "react-router-dom"
import WorkspaceNavigation from "../workspace/shared/components/WorkspaceNavigation"
import WorkspaceSkeleton from "../workspace/shared/components/WorkspaceLoaders";
import { useFetchApi } from "../coustom-hooks/UseCallApi";

const WorkSpaceLayout = () => {
    const { workspaceId } = useParams();

    const { pathname } = useLocation()
    const hideNavbar = pathname === "/work-space"

    const { data, isLoading } = useFetchApi(
        ["workspace"],
        "workspaces/"
    )

    const { data: overviewResponse, isLoading: isOverviewLoading } = useFetchApi(
        ["workspace-overview", workspaceId],
        `/workspaces/${workspaceId}/overview/`,
        {
            enabled: Boolean(workspaceId),
        }
    )

    if (isLoading && !data) {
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
        <div className="flex flex-col flex-1 min-w-0 w-full">
            {!hideNavbar && (
                <WorkspaceNavigation
                    role={role}
                    workspaceName={activeWorkspace?.name || "Workspace"}
                    workspaceSubtitle={activeWorkspace?.description || "Workspace Collaboration Hub"}
                />
            )}
            <div className="flex-1 min-w-0 w-full flex flex-col">
                <Outlet context={{ role, isWorkspaceLoading, workspace: activeWorkspace }} />
            </div>
        </div>
    )
}

export default WorkSpaceLayout