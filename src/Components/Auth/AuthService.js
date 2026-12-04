import Parse from "parse";

// used in auth register component
export const createUser = (newUser) => {
  const user = new Parse.User();

  user.set("username", newUser.email);
  user.set("firstName", newUser.firstName);
  user.set("lastName", newUser.lastName);
  user.set("password", newUser.password);
  user.set("email", newUser.email);

  return user.signUp();
};

// used in auth login component
export const loginUser = (currUser) => {
  return Parse.User.logIn(currUser.email, currUser.password);
};

export const checkUser = () => {
  return Parse.User.current()?.authenticated;
};

// logout user
export const logoutUser = () => {
    return Parse.User.logOut();
};

// true when the signed-in user belongs to the Parse "Employee" role
export const isEmployee = async () => {
    const user = Parse.User.current();
    if (!user?.authenticated()) {
        return false;
    }
    const query = new Parse.Query(Parse.Role);
    query.equalTo("name", "Employee");
    query.equalTo("users", user);
    return Boolean(await query.first());
};
