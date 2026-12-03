// src/hooks/useRequireAuth.ts
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { API_BASE } from "../lib/api";

// The three role names used by the backend.
type RoleName = "USER" | "AGENT" | "ADMIN";

/** The logged-in user as the frontend uses it. */
export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
  avatarUrl?: string | null;
  roles?: { name?: RoleName }[];
}

// Shape of the GET /auth/me response.
interface MeResponse {
  authenticated: boolean;
  id?: string;
  email?: string;
  name?: string | null;
  avatarUrl?: string | null;
  roles?: { name?: RoleName }[];
}

/**
 * React hook that loads the current user from GET /auth/me. If nobody is logged in it redirects to "/"
 * (except on the public pages /, /login and /forbidden).
 * Returns { user (null until loaded or when logged out), loading (true while checking), error (message if the request failed) }.
 */
export function useRequireAuth() {
  // The logged-in user, or null.
  const [user, setUser] = useState<AuthUser | null>(null);
  // True until the first check finishes.
  const [loading, setLoading] = useState(true);
  // Error message when the auth request fails.
  const [error, setError] = useState<string | null>(null);

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Set to true on cleanup so a late response does not update an unmounted component.
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        setError(null);

        const res = await fetch(`${API_BASE}/auth/me`, {
          credentials: "include",
        });

        if (!res.ok) {
          throw new Error(`Failed to load auth (${res.status})`);
        }

        // Response body of /auth/me.
        const data: MeResponse = await res.json();

        // ❌ ไม่ authenticate → เคลียร์ user + redirect ไปหน้า login (`/`)
        if (!data.authenticated || !data.email) {
          if (!cancelled) {
            setUser(null);
          }

          // อย่า loop redirect ตัวเอง (เผื่อหน้า login ใช้ hook ด้วย)
          // True on pages that must not redirect (prevents a redirect loop).
          const isOnPublicPage =
            location.pathname === "/" ||
            location.pathname === "/login" ||
            location.pathname === "/forbidden";

          if (!isOnPublicPage) {
            navigate("/", { replace: true });
          }
          return;
        }

        // ✅ login แล้ว
        if (!cancelled) {
          setUser({
            id: data.id!,
            email: data.email,
            name: data.name ?? null,
            avatarUrl: data.avatarUrl ?? null,
            roles: data.roles ?? [],
          });
        }
      } catch (e: any) {
        console.error(e);
        if (!cancelled) setError(e.message ?? "Auth error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, location.pathname]);

  return { user, loading, error };
}
