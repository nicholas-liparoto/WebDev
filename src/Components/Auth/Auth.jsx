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
    <main className="auth-page auth-page--portal">
      <section className="auth-card portal-card" aria-labelledby="portal-title">
        <p className="auth-eyebrow">Smart Scheduler</p>
        <h1 id="portal-title">Customer portal</h1>
        <p className="auth-intro">
          Sign in or create an account to access customer services.
        </p>
        <nav className="portal-actions" aria-label="Customer account">
          <Link className="portal-link portal-link--primary" to="/customer/login">
            Customer sign in
          </Link>
          <Link className="portal-link portal-link--secondary" to="/customer/register">
            Create a customer account
          </Link>
        </nav>
        <div className="portal-employee">
          <p>For employees</p>
          <Link to="/employee/login">Employee internal-tool sign in</Link>
        </div>
      </section>
    </main>
  );
};

export default Auth;
