import { Link } from "react-router-dom";
import { logoutUser } from "../Auth/AuthService.jsx";

const Footer = () => (
    <footer className="site-footer">
        <nav className="footer-nav" aria-label="Customer navigation">
            <ul className="footer-links">
                <li>
                    <Link className="footer-link" to="/">Home</Link>
                </li>
                <li>
                    <Link className="footer-link" to="/about">Add Customers</Link>
                </li>
                <li>
                    <Link className="footer-link" to="/customer" onClick={logoutUser}>
                        Customer sign out
                    </Link>
                </li>
            </ul>
        </nav>
    </footer>
)

export default Footer;