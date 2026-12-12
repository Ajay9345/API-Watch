"use client";

import { createContext, useContext } from "react";
import type { AuthStatus } from "@/lib/types";

export const AuthContext = createContext<{ status: AuthStatus | null; refresh: () => Promise<void> }>({
  status: null,
  refresh: async () => {},
});

export const useAuth = () => useContext(AuthContext);
