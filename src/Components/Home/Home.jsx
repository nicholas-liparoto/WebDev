import { useEffect, useState } from "react";
import Parse from "parse";
import {
    createServiceRequest,
    findCustomerForCurrentUser,
} from "../../Services/CustomerModel";
import { getAllServices } from "../../Services/ServiceModel";
import CustomerChat from "../Chat/CustomerChat.jsx";

function formatAppointmentDate(value) {
    return new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function AppointmentDetails({ appointment, date }) {
    return (
        <div className="dashboard-empty-state">
            <h3>{appointment.service?.name || "Service appointment"}</h3>
            <p>{formatAppointmentDate(date)}</p>
            <p>Status: {appointment.status}</p>
            {appointment.notes && <p>{appointment.notes}</p>}
        </div>
    );
}

function formatWeekOf(weekOf) {
    return new Date(`${weekOf}T12:00:00`).toLocaleDateString(undefined, {
        month: "long",
        day: "numeric",
    });
}

function describeJob(job) {
    const mulch = job.mulchYards
        ? `${job.mulchYards} yd${job.mulchColor ? ` ${job.mulchColor}` : ""} mulch`
        : "";
    return [job.service?.name || "Service visit", mulch].filter(Boolean).join(" · ");
}

/** A job the dispatcher has planned for a week but not yet given a day and time. */
function PendingJobDetails({ job }) {
    return (
        <div className="dashboard-empty-state">
            <h3>Scheduled for the week of {formatWeekOf(job.weekOf)}</h3>
            <p>{describeJob(job)}</p>
            <p>You will be notified when your appointment is finalized.</p>
            <p>Reach out if there are any days or times that don’t work for you this week.</p>
        </div>
    );
}

export default function Home() {
    const user = Parse.User.current();
    const [lookup, setLookup] = useState({ status: "loading" });
    const [services, setServices] = useState([]);
    const [requestForm, setRequestForm] = useState({
        requestedServiceId: "",
        preferredDate: "",
        description: "",
    });
    const [requestState, setRequestState] = useState({ status: "idle", message: "" });

    useEffect(() => {
        let isActive = true;

        if (!user) {
            setLookup({
                status: "error",
                message: "Your session has expired or is missing. Please sign in again.",
            });
            return;
        }

        findCustomerForCurrentUser()
            .then((result) => {
                if (isActive) {
                    setLookup(result);
                }
            })
            .catch((error) => {
                if (isActive) {
                    setLookup({ status: "error", message: error.message });
                }
            });

        getAllServices()
            .then((records) => {
                if (isActive) {
                    setServices(records);
                }
            })
            .catch((error) => {
                if (isActive) {
                    setRequestState({
                        status: "error",
                        message: `Could not load available services. ${error.message}`,
                    });
                }
            });

        return () => {
            isActive = false;
        };
    }, [user?.id]);

    const customer = lookup.status === "matched" ? lookup.customer : null;
    const service = lookup.service || customer?.service || null;
    const nextAppointment = lookup.nextAppointment || customer?.appointments?.next || null;
    const pendingJobs = customer?.pendingJobs ?? [];
    const pendingJob = pendingJobs[0] ?? null;
    const previousAppointment = lookup.previousAppointment || customer?.appointments?.previous || null;
    const firstName = customer?.firstName || user?.get("firstName");
    const lastName = customer?.lastName || user?.get("lastName");
    const customerName = [firstName, lastName].filter(Boolean).join(" ");

    const onRequestChange = (event) => {
        const { name, value } = event.target;
        setRequestForm((current) => ({ ...current, [name]: value }));
    };

    const onRequestSubmit = async (event) => {
        event.preventDefault();
        setRequestState({ status: "submitting", message: "" });

        try {
            await createServiceRequest(requestForm);
            setRequestForm({
                requestedServiceId: "",
                preferredDate: "",
                description: "",
            });
            setRequestState({
                status: "success",
                message: "Your service request was submitted successfully.",
            });
        } catch (error) {
            setRequestState({
                status: "error",
                message: error.message || "Unable to submit the service request.",
            });
        }
    };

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

            {lookup.status === "loading" && (
                <p className="dashboard-lookup-message" role="status">
                    Looking up your customer record…
                </p>
            )}
            {lookup.status === "not-found" && (
                <section className="dashboard-lookup-message" role="status">
                    <h2>No linked customer record found</h2>
                    <p>
                        No Customer record points to this Parse account. Ask your service provider
                        to set the existing record’s user pointer to this account; the portal does
                        not create or modify customer records.
                    </p>
                </section>
            )}
            {lookup.status === "duplicate" && (
                <section className="dashboard-lookup-message dashboard-lookup-message--warning" role="alert">
                    <h2>Customer links need attention</h2>
                    <p>
                        At least {lookup.matchCount} Customer records point to this account. We
                        haven’t selected one. Contact your service provider to resolve the duplicate
                        links.
                    </p>
                </section>
            )}
            {lookup.status === "error" && (
                <section className="dashboard-lookup-message dashboard-lookup-message--warning" role="alert">
                    <h2>Customer data is unavailable</h2>
                    <p>{lookup.message}</p>
                </section>
            )}

            <section className="dashboard-summary" aria-label="Service summary">
                <article className="dashboard-summary-card">
                    <p>Next appointment</p>
                    <strong>
                        {nextAppointment
                            ? formatAppointmentDate(nextAppointment.scheduledDate)
                            : pendingJob
                                ? `Week of ${formatWeekOf(pendingJob.weekOf)}`
                                : "—"}
                    </strong>
                    <span>
                        {nextAppointment
                            ? nextAppointment.service?.name || "Scheduled"
                            : pendingJob
                                ? "Day and time to be confirmed"
                                : customer
                                ? "No future scheduled appointment"
                                : "No linked customer data"}
                    </span>
                </article>
                <article className="dashboard-summary-card">
                    <p>Service on file</p>
                    <strong>{service?.name || "—"}</strong>
                    <span>
                        {customer
                            ? "Existing customer record; not a scheduled appointment"
                            : "No customer service record available"}
                    </span>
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
                            <span className="dashboard-data-badge">Appointments</span>
                        </div>
                        {nextAppointment && (
                            <AppointmentDetails
                                appointment={nextAppointment}
                                date={nextAppointment.scheduledDate}
                            />
                        )}
                        {pendingJobs.map((job) => (
                            <PendingJobDetails key={job.id} job={job} />
                        ))}
                        {!nextAppointment && !pendingJob && (
                            <div className="dashboard-empty-state">
                                <h3>
                                    {customer
                                        ? "No upcoming scheduled appointment"
                                        : "Link your customer record to view appointments"}
                                </h3>
                                <p>
                                    {customer
                                        ? "No future Appointment with Scheduled status was found."
                                        : "Appointments are shown only for the Customer record linked to your Parse account."}
                                </p>
                            </div>
                        )}
                    </section>

                    <section className="dashboard-panel" aria-labelledby="service-history-title">
                        <div className="dashboard-panel-heading">
                            <div>
                                <p className="dashboard-eyebrow">Previous activity</p>
                                <h2 id="service-history-title">Most recent previous appointment</h2>
                            </div>
                            <span className="dashboard-data-badge">Completed</span>
                        </div>
                        {previousAppointment ? (
                            <AppointmentDetails
                                appointment={previousAppointment}
                                date={previousAppointment.completedDate}
                            />
                        ) : (
                            <div className="dashboard-empty-state dashboard-empty-state--compact">
                                <h3>
                                    {customer
                                        ? "No completed appointment is on file"
                                        : "Link your customer record to view appointments"}
                                </h3>
                                <p>
                                    {customer
                                        ? "Completed appointments with a completion date will appear here."
                                        : "Appointment history is loaded from the Customer record linked to your Parse account."}
                                </p>
                            </div>
                        )}
                    </section>

                    <section className="dashboard-panel" aria-labelledby="completed-history-title">
                        <div className="dashboard-panel-heading">
                            <div>
                                <p className="dashboard-eyebrow">Service history</p>
                                <h2 id="completed-history-title">Recent completed appointments</h2>
                            </div>
                        </div>
                        {customer?.appointments?.completed?.length ? (
                            <ul className="dashboard-history-list">
                                {customer.appointments.completed.map((appointment) => (
                                    <li key={appointment.id}>
                                        <strong>
                                            {appointment.service?.name || "Service appointment"}
                                        </strong>
                                        <span>
                                            {formatAppointmentDate(appointment.completedDate)}
                                        </span>
                                        {appointment.notes && <p>{appointment.notes}</p>}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <div className="dashboard-empty-state dashboard-empty-state--compact">
                                <h3>
                                    {customer
                                        ? "No completed services are on file"
                                        : "Link your customer record to view service history"}
                                </h3>
                                <p>
                                    {customer
                                        ? "Completed Appointment records will appear here."
                                        : "Service history is loaded from the Customer record linked to your Parse account."}
                                </p>
                            </div>
                        )}
                    </section>

                    <section className="dashboard-panel" aria-labelledby="service-record-title">
                        <div className="dashboard-panel-heading">
                            <div>
                                <p className="dashboard-eyebrow">Customer record</p>
                                <h2 id="service-record-title">Service on file</h2>
                            </div>
                        </div>
                        {customer ? (
                            <div className="dashboard-empty-state dashboard-empty-state--compact">
                                <h3>{service?.name || "No service linked"}</h3>
                                {customer.preference && (
                                    <p>Recorded preferred time: {customer.preference}</p>
                                )}
                                {service?.description && <p>{service.description}</p>}
                                {service?.frequency && <p>Frequency: {service.frequency}</p>}
                                {service?.price != null && <p>Price: ${service.price}</p>}
                                <p>
                                    This is the service linked to the employee-created customer
                                    record. It is not evidence that a visit has been scheduled or
                                    completed.
                                </p>
                            </div>
                        ) : (
                            <div className="dashboard-empty-state dashboard-empty-state--compact">
                                <h3>No customer service record available</h3>
                                <p>
                                    Service details will appear here only when exactly one matching
                                    customer record is found.
                                </p>
                            </div>
                        )}
                    </section>
                </div>

                <aside className="dashboard-panel dashboard-request-panel">
                    <p className="dashboard-eyebrow">Need a hand?</p>
                    <h2>Request a service</h2>
                    {customer ? (
                        <form className="dashboard-request-form" onSubmit={onRequestSubmit}>
                            <label>
                                Service
                                <select
                                    name="requestedServiceId"
                                    value={requestForm.requestedServiceId}
                                    onChange={onRequestChange}
                                    required
                                >
                                    <option value="">Select a service</option>
                                    {services.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {item.get("name") || "Unnamed service"}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Preferred date
                                <input
                                    type="datetime-local"
                                    name="preferredDate"
                                    value={requestForm.preferredDate}
                                    onChange={onRequestChange}
                                    required
                                />
                            </label>
                            <label>
                                Description
                                <textarea
                                    name="description"
                                    value={requestForm.description}
                                    onChange={onRequestChange}
                                    placeholder="Describe the service you need"
                                    rows="4"
                                    required
                                />
                            </label>
                            {requestState.status === "success" && (
                                <p className="dashboard-request-success" role="status">
                                    {requestState.message}
                                </p>
                            )}
                            {requestState.status === "error" && (
                                <p className="dashboard-request-error" role="alert">
                                    {requestState.message}
                                </p>
                            )}
                            <button
                                className="dashboard-request-button"
                                type="submit"
                                disabled={requestState.status === "submitting"}
                            >
                                {requestState.status === "submitting"
                                    ? "Submitting..."
                                    : "Request a service"}
                            </button>
                        </form>
                    ) : (
                        <p className="dashboard-prerequisite">
                            Link a customer record to your account before submitting a service request.
                        </p>
                    )}
                </aside>
            </div>
            <CustomerChat />
        </main>
    );
}
