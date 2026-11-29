import React, { useEffect, useState } from "react";
import { checkUser, loginUser } from "./AuthService";
import AuthForm from "./AuthForm";
import { Link, useNavigate } from "react-router-dom";

const AuthLogin = () => {
  const navigate = useNavigate();

  // redirect already authenticated users back to home
  const [currentUser, setCurrentUser] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (checkUser()) {
      navigate("/");
    }
  }, [navigate]);

  const onChangeHandler = (e) => {
    const { name, value: newValue } = e.target;
    setCurrentUser({
      ...currentUser,
      [name]: newValue,
    });
  };

  const onSubmitHandler = async (e) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await loginUser(currentUser);
      navigate("/");
    } catch (loginError) {
      setError(loginError.message || "Unable to sign in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page auth-page--login">
      <section className="auth-card" aria-labelledby="customer-login-title">
        <p className="auth-eyebrow">Customer portal</p>
        <h1 id="customer-login-title">Customer sign in</h1>
        <p className="auth-intro">Sign in with the email and password associated with your account.</p>
        <AuthForm
          user={currentUser}
          isLogin={true}
          onChildChange={onChangeHandler}
          onSubmit={onSubmitHandler}
          error={error}
          isSubmitting={isSubmitting}
        />
        <nav className="auth-links" aria-label="Account options">
          <p><Link to="/customer/register">Create a customer account</Link></p>
          <p className="auth-secondary-link"><Link to="/employee/login">Employee internal-tool sign in</Link></p>
        </nav>
        {isSubmitting && <p className="auth-status" role="status">Signing in...</p>}
      </section>
    </main>
  );
};

export default AuthLogin;
