import React from "react";

const AuthForm = ({
  user,
  isLogin = false,
  onChildChange,
  onSubmit,
  error,
  isSubmitting,
}) => {
  return (
    <form
      className={`auth-form ${isLogin ? "auth-form--login" : "auth-form--register"}`}
      onSubmit={onSubmit}
      autoComplete="off"
    >
      {!isLogin ? (
        <div className="auth-name-fields">
          <div className="auth-field">
            <label htmlFor="first-name-input">First name</label>
            <input
              type="text"
              className="form-control"
              id="first-name-input"
              value={user.firstName}
              onChange={onChildChange}
              name="firstName"
              required
            />
          </div>
          <div className="auth-field">
            <label htmlFor="last-name-input">Last name</label>
            <input
              type="text"
              className="form-control"
              id="last-name-input"
              value={user.lastName}
              onChange={onChildChange}
              name="lastName"
              required
            />
          </div>
        </div>
      ) : (
        null
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="auth-field">
          <label htmlFor="email-input">Email</label>
          <input
            type="email"
            className="form-control"
            id="email-input"
            value={user.email}
            onChange={onChildChange}
            name="email"
            required
          />
      </div>
      <div className="auth-field">
          <label htmlFor="password-input">Password</label>
          <input
            type="password"
            className="form-control"
            id="password-input"
            value={user.password}
            onChange={onChildChange}
            name="password"
            required
          />
      </div>
      <div className="auth-submit">
        <button type="submit" className="auth-submit-button" disabled={isSubmitting}>
          {isLogin ? "Sign in" : "Create customer account"}
        </button>
      </div>
    </form>
  );
};

export default AuthForm;
