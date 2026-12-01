function serializeDate(value) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function serializeAppointment(appointment) {
  const service = appointment.get("service");

  return {
    id: appointment.id,
    status: appointment.get("status") || "",
    scheduledDate: serializeDate(appointment.get("scheduledDate")),
    completedDate: serializeDate(appointment.get("completedDate")),
    notes: appointment.get("notes") || "",
    service: service
      ? { id: service.id, name: service.get("name") || "" }
      : null,
  };
}

async function findCustomerForCurrentUser(request) {
  if (!request.user) {
    throw new Error("Authentication is required.");
  }

  const customerQuery = new Parse.Query("Customer");
  customerQuery.equalTo("user", request.user);
  customerQuery.include("service");
  customerQuery.limit(2);

  const customers = await customerQuery.find({ useMasterKey: true });
  if (customers.length === 0) {
    return { status: "not-found" };
  }
  if (customers.length > 1) {
    return { status: "duplicate", matchCount: customers.length };
  }

  const customer = customers[0];
  const service = customer.get("service");

  const upcomingQuery = new Parse.Query("Appointment");
  upcomingQuery.equalTo("customer", customer);
  upcomingQuery.equalTo("status", "Scheduled");
  upcomingQuery.greaterThan("scheduledDate", new Date());
  upcomingQuery.ascending("scheduledDate");
  upcomingQuery.include("service");
  const nextAppointment = await upcomingQuery.first({ useMasterKey: true });

  const historyQuery = new Parse.Query("Appointment");
  historyQuery.equalTo("customer", customer);
  historyQuery.equalTo("status", "Completed");
  historyQuery.exists("completedDate");
  historyQuery.descending("completedDate");
  historyQuery.include("service");
  historyQuery.limit(10);
  const completedAppointments = await historyQuery.find({ useMasterKey: true });

  return {
    status: "matched",
    customer: {
      id: customer.id,
      firstName: customer.get("firstName") || "",
      lastName: customer.get("lastName") || "",
      preference: customer.get("preference") || "",
      service: service
        ? { id: service.id, name: service.get("name") || "" }
        : null,
      appointments: {
        next: nextAppointment ? serializeAppointment(nextAppointment) : null,
        previous: completedAppointments.length
          ? serializeAppointment(completedAppointments[0])
          : null,
        completed: completedAppointments.map(serializeAppointment),
      },
    },
  };
}

Parse.Cloud.define("findCustomerForCurrentUser", findCustomerForCurrentUser);
