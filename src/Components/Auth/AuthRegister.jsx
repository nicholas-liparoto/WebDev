import React, { useEffect, useState } from "react";
import { checkUser, createUser } from "./AuthService";
import AuthForm from "./AuthForm";
import { Link, useNavigate } from "react-router-dom";

const AuthRegister = () => {
  const navigate = useNavigate();

  const [newUser, setNewUser] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // redirect already authenticated users back to home
  useEffect(() => {
    if (checkUser()) {
      navigate("/");
    }
  }, [navigate]);

  const onChangeHandler = (e) => {
    const { name, value: newValue } = e.target;
    setNewUser({
      ...newUser,
      [name]: newValue,
    });
  };

  const onSubmitHandler = async (e) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await createUser(newUser);
      navigate("/");
    } catch (registrationError) {
      setError(registrationError.message || "Unable to create your account. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page auth-page--register">
      <section className="auth-card" aria-labelledby="customer-register-title">
        <p className="auth-eyebrow">Customer portal</p>
        <h1 id="customer-register-title">Create a customer account</h1>
        <p className="auth-intro">Registration provides customer access only.</p>
        <AuthForm
          user={newUser}
          onChildChange={onChangeHandler}
          onSubmit={onSubmitHandler}
          error={error}
          isSubmitting={isSubmitting}
        />
        <nav className="auth-links" aria-label="Account options">
          <p><Link to="/customer/login">Already have an account? Sign in</Link></p>
        </nav>
        {isSubmitting && <p className="auth-status" role="status">Creating account...</p>}
      </section>
    </main>
  );
};

export default AuthRegister;
