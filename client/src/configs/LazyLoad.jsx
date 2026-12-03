import { Suspense } from "react"
import LoadingScreen from "../components/LoadingScreen"

const LazyLoad = ({
    children,
    fallback = <LoadingScreen message="Synchronizing Telemetry..." />,
}) => {
    return (
        <Suspense fallback={fallback}>
            {children}
        </Suspense>
    )

}

export default LazyLoad