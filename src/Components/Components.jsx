import Home from "./Home/Home.jsx";
import About from "./About/About.jsx";
import Footer from "./Footer/Footer.jsx";
import {
    BrowserRouter as Router,
    Routes,
    Route,
    Navigate
} from "react-router-dom";
import Auth from "./Auth/Auth.jsx";
import AuthRegister from "./Auth/AuthRegister.jsx";
import AuthLogin from "./Auth/AuthLogin.jsx";
import EmployeeLogin from "./Auth/EmployeeLogin.jsx";
import ProtectedRoute from "./ProtectedRoute/ProtectedRoute.jsx";


export default function Components() {
    // 1) tell react about the routes (registering routes)
    return (<Router>
        <Routes>
            <Route path="/customer" element={<Auth/>} />
            <Route path="/customer/register" element={<AuthRegister/>} />
            <Route path="/customer/login" element={<AuthLogin/>} />
            <Route path="/employee/login" element={<EmployeeLogin/>} />
            <Route path="/auth" element={<Navigate to="/customer" replace />} />
            <Route path="/auth/register" element={<Navigate to="/customer/register" replace />} />
            <Route path="/auth/login" element={<Navigate to="/customer/login" replace />} />
            <Route path="/" element={<ProtectedRoute element={Home} />} />
            <Route path="/about" element={<ProtectedRoute element={About} />} />
            <Route path="*" element={<Navigate to="/customer" replace />} />
        </Routes>
        <Footer/>
    </Router>
    );
}