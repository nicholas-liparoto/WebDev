import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import Parse from "parse";
import { createUser } from "../src/Components/Auth/AuthService.js";

const cloudCode = await readFile(new URL("../cloud/main.js", import.meta.url), "utf8");

function registerLookup({ customers = [], appointments = [] }) {
  let lookup;
  class Query {
    constructor(className) {
      this.records = className === "Customer" ? customers : appointments;
      this.filters = [];
    }

    equalTo(field, value) {
      this.filters.push((record) => {
        const actual = record[field];
        if (actual && value && typeof actual === "object" && typeof value === "object") {
          return actual.id === value.id;
        }
        return actual === value;
      });
      return this;
    }

    greaterThan(field, value) {
      this.filters.push((record) => new Date(record[field]) > value);
      return this;
    }

    exists(field) {
      this.filters.push((record) => record[field] !== undefined && record[field] !== null);
      return this;
    }

    include() {
      return this;
    }

    ascending(field) {
      this.sortField = field;
      this.sortDirection = 1;
      return this;
    }

    descending(field) {
      this.sortField = field;
      this.sortDirection = -1;
      return this;
    }

    limit(count) {
      this.maxResults = count;
      return this;
    }

    results() {
      let results = this.records.filter((record) =>
        this.filters.every((filter) => filter(record)),
      );
      if (this.sortField) {
        results = results.sort((first, second) =>
          this.sortDirection *
          (new Date(first[this.sortField]) - new Date(second[this.sortField])),
        );
      }
      if (this.maxResults !== undefined) {
        results = results.slice(0, this.maxResults);
      }
      return results.map((record) => ({
        id: record.id,
        get: (field) => {
          const value = record[field];
          if (field === "service" && value) {
            return { id: value.id, get: (serviceField) => value[serviceField] };
          }
          return value;
        },
      }));
    }

    async find(options) {
      assert.equal(options.useMasterKey, true);
      assert.deepEqual(Object.keys(options), ["useMasterKey"]);
      return this.results();
    }

    async first(options) {
      assert.equal(options.useMasterKey, true);
      assert.deepEqual(Object.keys(options), ["useMasterKey"]);
      return this.results()[0] || null;
    }
  }

  runInNewContext(cloudCode, {
    Parse: {
      Query,
      Cloud: {
        define: (name, handler) => {
          assert.equal(name, "findCustomerForCurrentUser");
          lookup = handler;
        },
      },
    },
  });
  return lookup;
}

test("user pointer lookup returns the customer, upcoming appointment, and completed history", async () => {
  const user = { id: "user-1" };
  const customer = {
    id: "customer-1",
    user,
    email: "not-used-for-linking@example.com",
    firstName: "Casey",
    lastName: "Customer",
    preference: "Morning",
    service: { id: "service-1", name: "Lawn Mow" },
  };
  const nextDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const completedDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const lookup = registerLookup({
    customers: [customer],
    appointments: [
      {
        id: "upcoming-1",
        customer,
        service: customer.service,
        status: "Scheduled",
        scheduledDate: nextDate,
        notes: "Front lawn",
      },
      {
        id: "completed-1",
        customer,
        service: customer.service,
        status: "Completed",
        completedDate,
        notes: "Mowed and edged",
      },
      {
        id: "other-customer",
        customer: { id: "customer-2" },
        status: "Scheduled",
        scheduledDate: nextDate,
      },
    ],
  });

  const result = await lookup({ user });

  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    status: "matched",
    customer: {
      id: "customer-1",
      firstName: "Casey",
      lastName: "Customer",
      preference: "Morning",
      service: { id: "service-1", name: "Lawn Mow" },
      appointments: {
        next: {
          id: "upcoming-1",
          status: "Scheduled",
          scheduledDate: nextDate.toISOString(),
          completedDate: null,
          notes: "Front lawn",
          service: { id: "service-1", name: "Lawn Mow" },
        },
        previous: {
          id: "completed-1",
          status: "Completed",
          scheduledDate: null,
          completedDate: completedDate.toISOString(),
          notes: "Mowed and edged",
          service: { id: "service-1", name: "Lawn Mow" },
        },
        completed: [{
          id: "completed-1",
          status: "Completed",
          scheduledDate: null,
          completedDate: completedDate.toISOString(),
          notes: "Mowed and edged",
          service: { id: "service-1", name: "Lawn Mow" },
        }],
      },
    },
  });
});

test("user pointer lookup does not fall back to matching email", async () => {
  const lookup = registerLookup({
    customers: [{
      id: "customer-1",
      user: { id: "different-user" },
      email: "account@example.com",
    }],
  });

  const result = await lookup({
    user: { id: "user-1", get: () => "account@example.com" },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { status: "not-found" });
});

test("user pointer lookup reports duplicate customer links without choosing one", async () => {
  const user = { id: "user-1" };
  const lookup = registerLookup({
    customers: [
      { id: "customer-1", user },
      { id: "customer-2", user },
    ],
  });

  const result = await lookup({ user });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    status: "duplicate",
    matchCount: 2,
  });
});

test("linked customer with no appointments gets empty appointment data", async () => {
  const lookup = registerLookup({
    customers: [{ id: "customer-1", user: { id: "user-1" } }],
  });

  const result = await lookup({ user: { id: "user-1" } });
  assert.deepEqual(JSON.parse(JSON.stringify(result.customer.appointments)), {
    next: null,
    previous: null,
    completed: [],
  });
});

test("registration creates a Parse user without creating a Customer", async (t) => {
  const originalUser = Parse.User;
  const originalObject = Parse.Object;
  let customerCreationAttempts = 0;
  let signedUp = false;

  class User {
    set() {}

    async signUp() {
      signedUp = true;
    }
  }

  Parse.User = User;
  Parse.Object = class {
    constructor(className) {
      if (className === "Customer") {
        customerCreationAttempts += 1;
      }
    }
  };
  t.after(() => {
    Parse.User = originalUser;
    Parse.Object = originalObject;
  });

  await createUser({
    email: "new@example.com",
    firstName: "New",
    lastName: "User",
    password: "example-password",
  });

  assert.equal(signedUp, true);
  assert.equal(customerCreationAttempts, 0);
});
