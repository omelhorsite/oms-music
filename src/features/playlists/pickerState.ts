interface Request {
  isError: boolean;
  isPending: boolean;
  isPaused: boolean;
  isPlaceholderData: boolean;
}

/** Cached rows can paint before membership is known. A partial preview of
 * only read-only playlists is not evidence that no editable ones exist. */
export function pickerState(lists: Request, memberships: Request, hasRows: boolean) {
  if (lists.isError || lists.isPaused) return "error";
  if (lists.isPending || (!hasRows && lists.isPlaceholderData)) return "loading";
  if (!hasRows) return "empty";
  if (memberships.isError || memberships.isPaused) return "error";
  if (memberships.isPending) return "loading";
  return "ready";
}
