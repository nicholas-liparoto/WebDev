// Back4App keys come from .env (see .env.example). Vite exposes only VITE_* variables to the browser.
export const ENV = {
  APPLICATION_ID: import.meta.env.VITE_PARSE_APP_ID,
  JAVASCRIPT_KEY: import.meta.env.VITE_PARSE_JS_KEY,
  SERVER_URL: import.meta.env.VITE_PARSE_SERVER_URL ?? "https://parseapi.back4app.com",
};
