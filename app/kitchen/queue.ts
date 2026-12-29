type QueueItem = {
  id: string;
  status: string;
  response_deadline_at: string;
  pickup_starts_at: string;
};

export function responseWindow(deadline: string, now: number) {
  const remaining = Date.parse(deadline) - now;
  return { overdue: remaining <= 0, minutes: Math.max(0, Math.ceil(Math.abs(remaining) / 60_000)) };
}

export function queueOrder<T extends QueueItem>(items: T[]): T[] {
  return [...items].sort((left, right) => {
    const waiting = Number(right.status === "requested") - Number(left.status === "requested");
    if (waiting !== 0) return waiting;
    if (left.status === "requested" && right.status === "requested") {
      const deadline = Date.parse(left.response_deadline_at) - Date.parse(right.response_deadline_at);
      if (deadline !== 0) return deadline;
    }
    const pickup = Date.parse(left.pickup_starts_at) - Date.parse(right.pickup_starts_at);
    if (pickup !== 0) return pickup;
    return left.id.localeCompare(right.id);
  });
}

export function responseLabel(deadline: string, now: number) {
  const { overdue, minutes } = responseWindow(deadline, now);
  if (overdue) {
    return minutes === 0
      ? "The response deadline has passed. This request expires automatically."
      : `The response deadline passed ${duration(minutes)} ago. This request expires automatically.`;
  }
  return minutes === 0
    ? "Respond now. Servings release automatically when the deadline passes."
    : `Respond within ${duration(minutes)}. Servings release automatically when the deadline passes.`;
}

function duration(minutes: number) {
  return minutes >= 120 ? `${Math.ceil(minutes / 60)} h` : `${minutes} min`;
}

export function newRequests(previous: string[], current: string[]) {
  const seen = new Set(previous);
  return current.filter(id => !seen.has(id));
}
