import React from "react";
import { Navigate } from "react-router-dom";
import { checkUser } from "../Auth/AuthService.jsx";

const ProtectedRoute = ({ element: Component }) => {
    if (checkUser()) {
        return <Component />;
    }
    return <Navigate to="/customer/login" replace />;

};

export default ProtectedRoute;