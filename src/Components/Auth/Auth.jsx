import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { checkUser } from "./AuthService";

const Auth = () => {
  const navigate = useNavigate();

  // redirect already authenticated users back to home
  useEffect(() => {
    if (checkUser()) {
      alert("You are already logged in");
      navigate("/");
    }
  }, [navigate]);

  return (
    <div>
      <h1>Customer portal</h1>
      <p>Sign in or create an account to access customer services.</p>
      <p><Link to="/customer/login">Customer sign in</Link></p>
      <p><Link to="/customer/register">Create a customer account</Link></p>
      <hr />
      <h2>Employees</h2>
      <p><Link to="/employee/login">Employee internal-tool sign in</Link></p>
    </div>
  );
};

export default Auth;
