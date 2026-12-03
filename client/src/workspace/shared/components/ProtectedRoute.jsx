import { Navigate, Outlet, useOutletContext } from "react-router-dom"
import WorkspaceSkeleton from "./WorkspaceLoaders"

// Role protection
const ProtectedRoute = ({ allowedRoles }) => {
    const { role, isWorkspaceLoading } = useOutletContext()

    if (isWorkspaceLoading) {
        return <WorkspaceSkeleton variant="workspace" message="Loading workspace..." />
    }

    if (!allowedRoles.includes(role)) {
        return <Navigate to="/login" replace />
    }

    return <Outlet />
}

export default ProtectedRoute