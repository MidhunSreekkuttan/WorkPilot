import { Route, Routes } from "react-router-dom"
import { ToastContainer } from 'react-toastify'

import GlobalRoutes from "./routes/GlobalRoutes"
import PageNotFound from "./components/PageNotFound"
import WorkSpaceRoutes from "./routes/WorkSpaceRoutes"
import SocketContextProvider from "./context/SocketContext"

const App = () => {
  return (
    <SocketContextProvider>

      <ToastContainer />

      <Routes>

        {GlobalRoutes()}

        {WorkSpaceRoutes()}

        <Route path="*" element={<PageNotFound />} />
      </Routes>

    </SocketContextProvider>
  )
}

export default App