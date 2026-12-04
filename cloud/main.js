function serializeDate(value) {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toDate(value) {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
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
    console.log("findCustomerForCurrentUser: no customer link", { userId: request.user.id });
    return { status: "not-found" };
  }
  if (customers.length > 1) {
    console.log("findCustomerForCurrentUser: duplicate customer links", {
      userId: request.user.id,
      matchCount: customers.length,
    });
    return { status: "duplicate", matchCount: customers.length };
  }

  const customer = customers[0];
  const customerService = customer.get("service");
  const service = customerService
    ? {
        id: customerService.id,
        name: customerService.get("name") || "",
        description: customerService.get("description") || "",
        frequency: customerService.get("frequency") || "",
        price: customerService.get("price") ?? null,
      }
    : null;

  const appointmentQuery = new Parse.Query("Appointment");
  appointmentQuery.equalTo("customer", customer);
  appointmentQuery.include("service");
  appointmentQuery.limit(100);
  const appointments = await appointmentQuery.find({ useMasterKey: true });
  const now = new Date();

  console.log("findCustomerForCurrentUser: appointment query results", {
    userId: request.user.id,
    customerId: customer.id,
    appointmentCount: appointments.length,
  });
  for (const appointment of appointments) {
    const status = String(appointment.get("status") || "").toLowerCase();
    const completedDate = appointment.get("completedDate");
    const customerPointerId = appointment.get("customer")?.id || null;

    console.log("findCustomerForCurrentUser: appointment diagnostic", {
      appointmentId: appointment.id,
      status: appointment.get("status") || "",
      scheduledDate: serializeDate(appointment.get("scheduledDate")),
      completedDate: serializeDate(completedDate),
      customerPointerId,
      completedFilterConditions: {
        statusMatchesCompleted: status === "completed",
        completedDateParses: toDate(completedDate) !== null,
        customerPointerMatchesCurrentCustomer: customerPointerId === customer.id,
      },
    });
  }

  const upcoming = appointments
    .filter((appointment) => {
      const status = String(appointment.get("status") || "").toLowerCase();
      const scheduledDate = toDate(appointment.get("scheduledDate"));
      return status === "scheduled" &&
        scheduledDate &&
        scheduledDate.getTime() > now.getTime();
    })
    .sort((first, second) =>
      toDate(first.get("scheduledDate")).getTime() -
      toDate(second.get("scheduledDate")).getTime(),
    );

  const completed = appointments
    .filter((appointment) => {
      const status = String(appointment.get("status") || "").toLowerCase();
      const completedDate = toDate(appointment.get("completedDate"));
      return status === "completed" &&
        completedDate;
    })
    .sort((first, second) =>
      toDate(second.get("completedDate")).getTime() -
      toDate(first.get("completedDate")).getTime(),
    );
  console.log("findCustomerForCurrentUser: completed appointment filter", {
    userId: request.user.id,
    customerId: customer.id,
    matchingAppointmentCount: completed.length,
  });

  const nextAppointment = upcoming.length ? serializeAppointment(upcoming[0]) : null;
  const previousAppointment = completed.length ? serializeAppointment(completed[0]) : null;
  const completedAppointments = completed.map(serializeAppointment);
  console.log("findCustomerForCurrentUser: selected previous appointment", {
    userId: request.user.id,
    customerId: customer.id,
    appointmentId: previousAppointment?.id || null,
  });

  return {
    status: "matched",
    customer: {
      id: customer.id,
      firstName: customer.get("firstName") || "",
      lastName: customer.get("lastName") || "",
      email: customer.get("email") || "",
      preference: customer.get("preference") || "",
      service,
      appointments: {
        next: nextAppointment,
        previous: previousAppointment,
        completed: completedAppointments,
      },
    },
    service,
    nextAppointment,
    previousAppointment,
  };
}

Parse.Cloud.define("findCustomerForCurrentUser", findCustomerForCurrentUser);

async function createServiceRequest(request) {
  if (!request.user) {
    throw new Error("Authentication is required.");
  }

  const requestedServiceId = request.params?.requestedServiceId;
  const description = String(request.params?.description || "").trim();
  const preferredDateValue = request.params?.preferredDate;

  if (!requestedServiceId) {
    throw new Error("A requested service is required.");
  }
  if (!description) {
    throw new Error("A description is required.");
  }
  if (!preferredDateValue) {
    throw new Error("A preferred date is required.");
  }

  const preferredDate = new Date(preferredDateValue);
  if (Number.isNaN(preferredDate.getTime())) {
    throw new Error("The preferred date is invalid.");
  }

  const customerQuery = new Parse.Query("Customer");
  customerQuery.equalTo("user", request.user);
  customerQuery.limit(2);
  const customers = await customerQuery.find({ useMasterKey: true });
  if (customers.length === 0) {
    throw new Error("No customer record is linked to this account.");
  }
  if (customers.length > 1) {
    throw new Error("Multiple customer records are linked to this account.");
  }

  const serviceQuery = new Parse.Query("Service");
  const requestedService = await serviceQuery.get(requestedServiceId, { useMasterKey: true });

  const serviceRequest = new Parse.Object("ServiceRequest");
  serviceRequest.set("customer", customers[0]);
  serviceRequest.set("requestedService", requestedService);
  serviceRequest.set("description", description);
  serviceRequest.set("preferredDate", preferredDate);
  serviceRequest.set("status", "new");
  await serviceRequest.save(null, { useMasterKey: true });

  console.log("createServiceRequest: request created", {
    userId: request.user.id,
    customerId: customers[0].id,
  });

  return {
    status: "created",
    id: serviceRequest.id,
  };
}

Parse.Cloud.define("createServiceRequest", createServiceRequest);
