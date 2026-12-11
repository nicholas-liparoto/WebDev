import Parse from "parse";

export const findCustomerForCurrentUser = async () => {
  try {
    const result = await Parse.Cloud.run("findCustomerForCurrentUser");
    const appointmentIsValid = (appointment) =>
      appointment === null ||
      (
        typeof appointment?.id === "string" &&
        typeof appointment.status === "string" &&
        typeof appointment.notes === "string" &&
        (appointment.scheduledDate === null ||
          typeof appointment.scheduledDate === "string") &&
        (appointment.completedDate === null ||
          typeof appointment.completedDate === "string") &&
        (appointment.service === null ||
          typeof appointment.service?.name === "string")
      );

    if (
      result?.status === "not-found" ||
      (result?.status === "duplicate" && result.matchCount >= 2) ||
      (
        result?.status === "matched" &&
        typeof result.customer?.id === "string" &&
        typeof result.customer.firstName === "string" &&
        typeof result.customer.lastName === "string" &&
        typeof result.customer.preference === "string" &&
        (result.customer.service === null ||
          typeof result.customer.service?.name === "string") &&
        appointmentIsValid(result.customer.appointments?.next) &&
        appointmentIsValid(result.customer.appointments?.previous) &&
        Array.isArray(result.customer.appointments?.completed) &&
        result.customer.appointments.completed.every(appointmentIsValid) &&
        // pendingJobs is newer than the rest; an older Cloud Code deploy simply omits it
        (result.customer.pendingJobs === undefined ||
          (Array.isArray(result.customer.pendingJobs) &&
            result.customer.pendingJobs.every((job) =>
              typeof job?.id === "string" && typeof job.weekOf === "string")))
      )
    ) {
      return result;
    }

    throw new Error("The customer lookup returned an invalid response.");
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    throw new Error(
      `Secure customer lookup is unavailable. Deploy the authenticated ` +
      `findCustomerForCurrentUser Cloud Code function; do not make Customer records ` +
      `publicly readable.${detail}`,
    );
  }
};

export const askCustomerAssistant = async (message, history) => {
  if (!Parse.User.current()) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  if (typeof message !== "string" || !message.trim()) {
    throw new Error("Please enter a question.");
  }
  if (!Array.isArray(history) || history.length > 20) {
    throw new Error("Conversation history is invalid or too long. Start a new chat to continue.");
  }

  const result = await Parse.Cloud.run("askCustomerAssistant", {
    message: message.trim(),
    history,
  });

  if (
    !result ||
    typeof result !== "object" ||
    typeof result.response !== "string" ||
    !result.response.trim()
  ) {
    throw new Error("The assistant returned an invalid response.");
  }

  return result.response.trim();
};

export const createServiceRequest = async ({ requestedServiceId, description, preferredDate }) => {
  if (!Parse.User.current()) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  try {
    return await Parse.Cloud.run("createServiceRequest", {
      requestedServiceId,
      description,
      preferredDate,
    });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    throw new Error(`The service request could not be submitted.${detail}`);
  }
};

// save a new customer
// Not used in Feature 6 production: kept from an earlier course feature.
// Only the unused CustomerForm calls this.
export const createCustomer = (firstName, lastName, email, serviceId, preference) => {
  const customer = new Parse.Object("Customer");
  customer.set("firstName", firstName);
  customer.set("lastName", lastName);
  customer.set("email", email);
  customer.set("preference", preference);

  // pointer to the service they picked
  const service = new Parse.Object("Service");
  service.id = serviceId;
  customer.set("service", service);

  return customer.save();
};
