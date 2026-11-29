import { Link } from "react-router-dom";

const EmployeeLogin = () => (
  <main>
    <h1>Employee internal-tool sign in</h1>
    <p role="status">
      Employee sign-in is not available in this application. No employee tool
      or trusted employee authorization is configured here.
    </p>
    <p>Contact your administrator for access to the internal tool.</p>
    <p><Link to="/customer">Customer portal</Link></p>
  </main>
);

export default EmployeeLogin;
