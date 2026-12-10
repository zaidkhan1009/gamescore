// Who may use the app. The database enforces it; this only picks which screen to show.
export type Access = "open" | "signIn" | "notMember";

type Failure = { code?: string } | null;

/** For someone signed in: are they on the members list? An unreachable server lets them carry on offline. */
export function memberAccess(rows: unknown[] | null, error: Failure): Access {
  if (error) return "open";
  return rows?.length ? "open" : "notMember";
}

/** For someone not signed in: ask for it only if the database refuses anonymous reads. */
export function anonymousAccess(error: Failure): Access {
  return error?.code === "42501" ? "signIn" : "open";
}
