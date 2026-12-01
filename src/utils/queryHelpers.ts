export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildDateRangeFilter(
  startDate?: string,
  endDate?: string
): { $gte?: Date; $lte?: Date } | undefined {
  const filter: { $gte?: Date; $lte?: Date } = {};

  if (startDate) {
    const start = new Date(startDate);
    if (!Number.isNaN(start.getTime())) {
      start.setUTCHours(0, 0, 0, 0);
      filter.$gte = start;
    }
  }

  if (endDate) {
    const end = new Date(endDate);
    if (!Number.isNaN(end.getTime())) {
      end.setUTCHours(23, 59, 59, 999);
      filter.$lte = end;
    }
  }

  return Object.keys(filter).length > 0 ? filter : undefined;
}
