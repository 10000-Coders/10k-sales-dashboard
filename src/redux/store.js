'use client';
import { configureStore } from '@reduxjs/toolkit';
import { persistStore, persistReducer, createTransform } from 'redux-persist';
import storage from './storage'; // custom storage with SSR support
import rootReducer from './reducers';

// Never write the access token to storage; keep it in memory only.
const stripAccessToken = createTransform(
  (inboundState) => ({ ...inboundState, access: null }),
  (outboundState) => ({ ...outboundState, access: null }),
  { whitelist: ['userAuth'] }
);

const persistConfig = {
  key: 'sales-dashboard',
  storage,
  whitelist: ['userAuth'], // Only persist auth; salesData is transient
  transforms: [stripAccessToken],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: ['persist/PERSIST', 'persist/REHYDRATE'],
      },
    }),
  devTools: process.env.NODE_ENV !== 'production',
});

const persistor = persistStore(store);
export {store, persistor};
