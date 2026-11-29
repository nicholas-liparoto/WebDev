import Parse from "parse";

// save a new customer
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
