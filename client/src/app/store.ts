import { configureStore } from "@reduxjs/toolkit";
import {
  persistStore,
  persistReducer,
  FLUSH,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
  REHYDRATE,
} from "redux-persist";
import sessionStorage from "redux-persist/lib/storage/session";
import fireReducer from "./fireSlice";

// Only lightweight metadata is persisted. `fireData` is deliberately excluded:
// it is hundreds of KB, gets rewritten on every update, and is refetched on
// mount anyway (`status` starts as "idle"), so persisting it bought a brief
// flash of stale points at the cost of a synchronous serialize per update and
// a real risk of blowing the ~5 MB sessionStorage quota.
const persistConfig = {
  key: "fire",
  storage: sessionStorage,
  whitelist: ["lastUpdated", "dataCount"],
};

const persistedFireReducer = persistReducer(persistConfig, fireReducer);

export const store = configureStore({
  reducer: {
    fire: persistedFireReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export const persistor = persistStore(store);
