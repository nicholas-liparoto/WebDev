import Parse from "parse";
import CustomerChat from "../Chat/CustomerChat.jsx";

export default function Home() {
    const user = Parse.User.current();
    const firstName = user?.get("firstName");
    const lastName = user?.get("lastName");
    const customerName = [firstName, lastName].filter(Boolean).join(" ");

    return (
        <main className="customer-dashboard">
            <header className="dashboard-header">
                <div>
                    <p className="dashboard-eyebrow">Customer portal</p>
                    <h1>Welcome back{firstName ? `, ${firstName}` : ""}.</h1>
                    <p className="dashboard-intro">
                        {customerName
                            ? `Here’s your service overview, ${customerName}.`
                            : "Here’s your personal service overview."}
                    </p>
                </div>
                <span className="dashboard-account">
                    {user?.get("email") || user?.get("username")}
                </span>
            </header>

            <section className="dashboard-summary" aria-label="Service summary">
                <article className="dashboard-summary-card">
                    <p>Upcoming appointments</p>
                    <strong aria-label="Not available">—</strong>
                    <span>Appointment data not connected</span>
                </article>
                <article className="dashboard-summary-card">
                    <p>Completed services</p>
                    <strong aria-label="Not available">—</strong>
                    <span>Service history not connected</span>
                </article>
            </section>

            <div className="dashboard-content">
                <div className="dashboard-main-column">
                    <section className="dashboard-panel" aria-labelledby="next-appointment-title">
                        <div className="dashboard-panel-heading">
                            <div>
                                <p className="dashboard-eyebrow">Coming up</p>
                                <h2 id="next-appointment-title">Next appointment</h2>
                            </div>
                            <span className="dashboard-data-badge">Not connected</span>
                        </div>
                        <div className="dashboard-empty-state">
                            <h3>Your appointment details will appear here</h3>
                            <p>
                                This portal is not connected to customer-owned appointment records yet.
                                No appointment has been assumed or marked as scheduled.
                            </p>
                        </div>
                    </section>

                    <section className="dashboard-panel" aria-labelledby="service-history-title">
                        <div className="dashboard-panel-heading">
                            <div>
                                <p className="dashboard-eyebrow">Your services</p>
                                <h2 id="service-history-title">Recent activity</h2>
                            </div>
                        </div>
                        <div className="dashboard-empty-state dashboard-empty-state--compact">
                            <h3>No service history is available in this portal yet</h3>
                            <p>
                                Completed jobs will appear here after the customer and job data
                                relationships are configured.
                            </p>
                        </div>
                    </section>
                </div>

                <aside className="dashboard-panel dashboard-request-panel">
                    <p className="dashboard-eyebrow">Need a hand?</p>
                    <h2>Request a service</h2>
                    <p>
                        Online service requests are not set up yet. The existing customer-entry
                        form does not create a request linked to your account.
                    </p>
                    <button className="dashboard-request-button" type="button" disabled>
                        Request a service
                    </button>
                    <p className="dashboard-prerequisite">
                        Contact your service provider to arrange service while this feature is being
                        set up.
                    </p>
                </aside>
            </div>
            <CustomerChat />
        </main>
    );
}
