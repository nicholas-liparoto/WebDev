import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthForm from "./AuthForm";
import { isEmployee, loginUser, logoutUser } from "./AuthService";

const EmployeeLogin = () => {
  const navigate = useNavigate();
  const [credentials, setCredentials] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // already signed in as an employee -> straight to the jobs board
  useEffect(() => {
    isEmployee().then((ok) => ok && navigate("/employee/jobs")).catch(() => {});
  }, [navigate]);

  const onChangeHandler = (e) => {
    const { name, value } = e.target;
    setCredentials({ ...credentials, [name]: value });
  };

  const onSubmitHandler = async (e) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await loginUser(credentials);
      if (await isEmployee()) {
        navigate("/employee/jobs");
      } else {
        await logoutUser();
        setError("This account doesn't have employee access.");
      }
    } catch (loginError) {
      setError(loginError.message || "Unable to sign in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page auth-page--login">
      <section className="auth-card" aria-labelledby="employee-login-title">
        <p className="auth-eyebrow">Internal tool</p>
        <h1 id="employee-login-title">Employee sign in</h1>
        <p className="auth-intro">Sign in with your employee account to manage jobs and crew schedules.</p>
        <AuthForm
          user={credentials}
          isLogin={true}
          onChildChange={onChangeHandler}
          onSubmit={onSubmitHandler}
          error={error}
          isSubmitting={isSubmitting}
        />
        <nav className="auth-links" aria-label="Other sign-in options">
          <p className="auth-secondary-link"><Link to="/customer">Customer portal</Link></p>
        </nav>
        {isSubmitting && <p className="auth-status" role="status">Signing in...</p>}
      </section>
    </main>
  );
};

export default EmployeeLogin;
