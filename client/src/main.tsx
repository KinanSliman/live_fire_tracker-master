import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Vite compiles the SCSS directly (sass is a dependency), so the .scss files are
// the single source of truth — no committed, hand-compiled style.css to go stale.
import "./scss/style.scss";
import App from "./App";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import { store, persistor } from "./app/store";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Provider store={store}>
      <PersistGate loading={null} persistor={persistor}>
        <App />
      </PersistGate>
    </Provider>
  </StrictMode>
);
