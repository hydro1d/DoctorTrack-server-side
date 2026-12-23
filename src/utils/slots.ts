import type { IDoctorAvailability } from '../models/Doctor';

export interface GeneratedSlot {
  time: string;
  available: boolean;
  reason?: 'booked' | 'past';
}

function toMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  return Number(hStr) * 60 + Number(mStr);
}

function toHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildSlotTimestamp(dateStr: string, timeSlot: string): Date {
  return new Date(`${dateStr}T${timeSlot}:00.000Z`);
}

export function generateDoctorSlotsForDate(
  availability: IDoctorAvailability[],
  dateStr: string,
  bookedSlots: Set<string>,
  now: Date = new Date()
): GeneratedSlot[] {
  const dateObj = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(dateObj.getTime())) return [];

  const dayOfWeek = dateObj.getUTCDay();
  const schedule = availability.find((a) => a.dayOfWeek === dayOfWeek);
  if (!schedule || !schedule.isActive) return [];

  const startMin = toMinutes(schedule.startTime);
  const endMin = toMinutes(schedule.endTime);
  const step = Math.max(15, schedule.slotDurationMinutes || 30);

  if (Number.isNaN(startMin) || Number.isNaN(endMin) || startMin >= endMin) {
    return [];
  }

  const slots: GeneratedSlot[] = [];
  for (let current = startMin; current + step <= endMin; current += step) {
    const time = toHHMM(current);
    const slotTimestamp = buildSlotTimestamp(dateStr, time);
    if (bookedSlots.has(time)) {
      slots.push({ time, available: false, reason: 'booked' });
    } else if (slotTimestamp.getTime() <= now.getTime()) {
      slots.push({ time, available: false, reason: 'past' });
    } else {
      slots.push({ time, available: true });
    }
  }

  return slots;
}
