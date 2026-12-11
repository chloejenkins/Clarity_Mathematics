// "Add to Google Calendar" links. Opens Google Calendar with the lesson filled
// in, ready to save. No location: the lesson address is never published.

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function googleCalendarUrl(lesson: {
  title: string;
  scheduledAt: string | Date;
  durationMinutes?: number | null;
}): string {
  const start = new Date(lesson.scheduledAt);
  const end = new Date(start.getTime() + (lesson.durationMinutes ?? 60) * 60_000);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: lesson.title,
    dates: `${stamp(start)}/${stamp(end)}`,
    details: `Manage this lesson at ${window.location.origin}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
