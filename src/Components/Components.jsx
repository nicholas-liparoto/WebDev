import Home from "./Home/Home.jsx";
import Footer from "./Footer/Footer.jsx";
import {
    BrowserRouter as Router,
    Routes,
    Route,
    Navigate,
    Outlet,
    useLocation
} from "react-router-dom";
import Auth from "./Auth/Auth.jsx";
import AuthRegister from "./Auth/AuthRegister.jsx";
import AuthLogin from "./Auth/AuthLogin.jsx";
import EmployeeLogin from "./Auth/EmployeeLogin.jsx";
import ProtectedRoute from "./ProtectedRoute/ProtectedRoute.jsx";
import EmployeeRoute from "./ProtectedRoute/EmployeeRoute.jsx";
import { ScheduleProvider } from "./Employee/ScheduleContext.jsx";
import JobsPage from "./Employee/Jobs/JobsPage.jsx";
import SchedulePage from "./Employee/Schedule/SchedulePage.jsx";

// employee pages share one schedule state, loaded only after the employee check passes
function EmployeeArea() {
    return (
        <ScheduleProvider>
            <Outlet />
        </ScheduleProvider>
    );
}

// the customer footer doesn't belong on the employee tool
function CustomerFooter() {
    const { pathname } = useLocation();
    return pathname.startsWith("/employee") ? null : <Footer />;
}

export default function Components() {
    // 1) tell react about the routes (registering routes)
    return (<Router>
        <Routes>
            <Route path="/customer" element={<Auth/>} />
            <Route path="/customer/register" element={<AuthRegister/>} />
            <Route path="/customer/login" element={<AuthLogin/>} />
            <Route path="/employee/login" element={<EmployeeLogin/>} />
            <Route path="/employee" element={<Navigate to="/employee/jobs" replace />} />
            <Route element={<EmployeeRoute element={EmployeeArea} />}>
                <Route path="/employee/jobs" element={<JobsPage />} />
                <Route path="/employee/schedule" element={<SchedulePage />} />
            </Route>
            <Route path="/auth" element={<Navigate to="/customer" replace />} />
            <Route path="/auth/register" element={<Navigate to="/customer/register" replace />} />
            <Route path="/auth/login" element={<Navigate to="/customer/login" replace />} />
            <Route path="/" element={<ProtectedRoute element={Home} />} />
            <Route path="/about" element={<Navigate to="/employee/login" replace />} />
            <Route path="*" element={<Navigate to="/customer" replace />} />
        </Routes>
        <CustomerFooter/>
    </Router>
    );
}
