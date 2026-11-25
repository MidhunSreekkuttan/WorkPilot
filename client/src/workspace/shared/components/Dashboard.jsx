import LoadingScreen from "../../../components/LoadingScreen"
import { useFetchApi } from "../../../coustom-hooks/UseCallApi"
import { toast } from 'react-toastify'


const Dashboard = () => {

    const { data: dashboardResponse, isLoading, isError } = useFetchApi(
        ["workspace-dashboard"],
        "/workspaces/dashboard/"
    )

    const workspaces = dashboardResponse?.data ?? []

    if (isLoading) return <LoadingScreen message="Loading workspaces..." />
    if (isError) return toast.error("Unable to load workspaces.")

    return (
        <div>
            {workspaces.map((workspace) => (
                <div key={workspace.id}>
                    <h2>{workspace.name}</h2>
                    <p>{workspace.subtitle}</p>
                    <p>{workspace.progress}% completed</p>
                    <p>{workspace.projects_count} projects</p>
                    <p>{workspace.active_tasks_count} open tasks</p>
                    <p>{workspace.online_count} online</p>
                </div>
            ))}
        </div>
    )
}

export default Dashboard