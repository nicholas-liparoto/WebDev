// Not used in Feature 6 production: kept from an earlier course feature.
// No route renders this page now; customers no longer enter their own records.
import CustomerForm from "./CustomerForm";

export default function About() {
    return (
        <section>
            <h1>Enter New Customers</h1>
            <p>Enter Customer Details Below</p>
            <CustomerForm />
        </section>
    );
}