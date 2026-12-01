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