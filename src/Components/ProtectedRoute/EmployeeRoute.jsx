import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { isEmployee } from "../Auth/AuthService.jsx";

// Only lets members of the Parse "Employee" role through. This is a UI guard; the data itself
// is protected by class-level permissions on Back4App (see scripts/seed.mjs).
const EmployeeRoute = ({ element: Component }) => {
    const [state, setState] = useState("checking");

    useEffect(() => {
        let cancelled = false;
        isEmployee()
            .then((ok) => !cancelled && setState(ok ? "allowed" : "denied"))
            .catch(() => !cancelled && setState("denied"));
        return () => {
            cancelled = true;
        };
    }, []);

    if (state === "checking") {
        return <p className="employee-status" role="status">Checking access…</p>;
    }
    if (state === "denied") {
        return <Navigate to="/employee/login" replace />;
    }
    return <Component />;
};

export default EmployeeRoute;
